"use server";

import { revalidatePath } from "next/cache";
import { notifyLeaveDecisions } from "@/modules/notifications/services/leave-decision-whatsapp";
import { prisma } from "@/lib/prisma";
import { companyContextErrorMessage, getCompanyContext, requireCapability } from "@/server/company-context";
import {
  approveLeaveRequest,
  cancelLeaveRequest,
  createDraftLeaveRequest,
  InsufficientLeaveBalanceError,
  rejectLeaveRequest,
  type LeaveApprovalDocumentOutcome,
  revokeApprovedLeaveRequest,
  submitLeaveRequest,
} from "@/modules/leaves/services/leave-workflow-service";
import { generateLeavePdfArtifact } from "@/modules/leaves/services/leave-document-service";
import { syncLeaveBalancesForCompanyYear } from "@/modules/leaves/services/leave-balance-service";
import { computeLeaveMetrics } from "@/modules/leaves/services/leave-calculation-service";
import { LEAVE_ENGINE_RULE_VERSION } from "@/modules/leaves/constants/rule-versions";
import {
  leaveBulkApproveSchema,
  leaveGenerateDocSchema,
  leaveInterruptLinkSchema,
  leaveRangePreviewSchema,
  leaveRejectSchema,
  leaveRequestCreateSchema,
  leaveRequestIdSchema,
  leaveRevokeSchema,
} from "@/modules/leaves/validators/leave-schemas";
import { linkApprovedSickInterruptingAnnualLeave } from "@/modules/leaves/services/leave-interruption-service";

export type LeaveModuleActionResult<T = undefined> =
  | { ok: true; data?: T }
  | {
      ok: false;
      error: string;
      /** Set when the only obstacle is the accumulated balance — the UI offers the written override. */
      code?: "INSUFFICIENT_BALANCE";
    };

function safeRev(path: string) {
  try {
    revalidatePath(path);
  } catch {
    /* ignore */
  }
}

async function activeMembershipId(userId: string, companyId: string): Promise<string | null> {
  const membership = await prisma.userCompanyMembership.findUnique({
    where: { userId_companyId: { userId, companyId } },
    select: { id: true },
  });
  return membership?.id ?? null;
}

export async function linkSickInterruptingAnnualLeaveAction(
  raw: unknown,
): Promise<LeaveModuleActionResult> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed = leaveInterruptLinkSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Të dhëna të pavlefshme." };
  try {
    await linkApprovedSickInterruptingAnnualLeave({
      companyId,
      annualLeaveId: parsed.data.annualLeaveId,
      sickLeaveId: parsed.data.sickLeaveId,
      actorUserId: user.id,
    });
    safeRev("/pushimet");
    safeRev(`/pushimet/${parsed.data.annualLeaveId}`);
    safeRev(`/pushimet/${parsed.data.sickLeaveId}`);
    safeRev("/pagat");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Lidhja dështoi." };
  }
}

/**
 * Half-day annual leave is opt-in per company (Konfigurime → Pushimet) and
 * only for annual leave. Null when allowed, else the message to show.
 */
async function halfDayNotAllowed(companyId: string, type: string): Promise<string | null> {
  if (type !== "PUSHIM_VJETOR") return "Gjysmë dite lejohet vetëm për pushimin vjetor.";
  const cfg = await prisma.companyConfiguration.findUnique({
    where: { companyId },
    select: { allowHalfDayAnnualLeave: true },
  });
  return cfg?.allowHalfDayAnnualLeave
    ? null
    : "Pushimi gjysmë dite nuk është i aktivizuar për këtë kompani (Konfigurime → Pushimet).";
}

export async function createLeaveRequestAction(
  raw: unknown,
): Promise<LeaveModuleActionResult<{ id: string }>> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed = leaveRequestCreateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Të dhëna të pavlefshme." };
  const start = new Date(parsed.data.startDateIso);
  const dayPart = parsed.data.dayPart ?? null;
  // A half day is one date: the end follows the start whatever the form sent.
  const end = dayPart ? start : new Date(parsed.data.endDateIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { ok: false, error: "Datat nuk janë valide." };
  }
  if (dayPart) {
    const halfDayError = await halfDayNotAllowed(companyId, parsed.data.type);
    if (halfDayError) return { ok: false, error: halfDayError };
  }
  const { id } = await createDraftLeaveRequest({
    companyId,
    employeeId: parsed.data.employeeId,
    type: parsed.data.type,
    subtype: parsed.data.subtype ?? undefined,
    startDate: start,
    endDate: end,
    reason: parsed.data.reason,
    createdByUserId: user.id,
    balanceOverrideApprovedBy: parsed.data.balanceOverrideApprovedBy ?? null,
    dayPart,
  });
  try {
    await submitLeaveRequest({ companyId, leaveId: id });
    safeRev("/pushimet");
    safeRev("/paneli");
    return { ok: true, data: { id } };
  } catch (e) {
    // The draft was created only to be submitted — a blocked submit would
    // otherwise leave a stray DRAFT behind on every retry of the dialog.
    await prisma.leaveRequest.deleteMany({ where: { id, companyId, status: "DRAFT" } });
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Dështoi ruajtja.",
      ...(e instanceof InsufficientLeaveBalanceError ? { code: "INSUFFICIENT_BALANCE" as const } : {}),
    };
  }
}

export async function approveLeaveRequestAction(
  raw: unknown,
): Promise<LeaveModuleActionResult<{ document: LeaveApprovalDocumentOutcome }>> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed =
    typeof raw === "string"
      ? leaveRequestIdSchema.safeParse({ leaveId: raw })
      : leaveRequestIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "ID e pavlefshme." };
  try {
    const document = await approveLeaveRequest({
      companyId,
      leaveId: parsed.data.leaveId,
      decidedByMembershipId: await activeMembershipId(user.id, companyId),
      actorUserId: user.id,
    });
    await notifyLeaveDecisions(companyId, [parsed.data.leaveId], "approved");
    safeRev("/pushimet");
    safeRev("/paneli");
    safeRev("/pagat");
    safeRev("/dokumentet");
    return { ok: true, data: { document } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Miratimi dështoi." };
  }
}

export interface BulkApproveOutcome {
  /** How many actually flipped to APPROVED. */
  approved: number;
  /** Every request that did not, with the reason the workflow gave. */
  failures: { leaveId: string; error: string }[];
}

/**
 * Approves a selection of pending requests, one after another — never in
 * parallel. The order matters: two pending requests from the same employee
 * share one balance, and the second approval must be validated against a world
 * where the first has already happened. `approveLeaveRequest` re-reads all
 * state per call, so a sequential loop gets that for free.
 *
 * One failure does not stop the rest. Each request passes or fails on its own
 * merits, and the caller receives the full account instead of an aborted
 * batch's guesswork.
 */
export async function bulkApproveLeaveRequestsAction(
  raw: unknown,
): Promise<LeaveModuleActionResult<BulkApproveOutcome>> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;

  const parsed = leaveBulkApproveSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Lista e ID-ve është e pavlefshme." };
  }

  const decidedByMembershipId = await activeMembershipId(user.id, companyId);
  const failures: BulkApproveOutcome["failures"] = [];
  let approved = 0;
  const approvedIds: string[] = [];

  for (const leaveId of parsed.data.leaveIds) {
    try {
      // Scoped to companyId inside the service — a foreign id fails as "not found".
      await approveLeaveRequest({
        companyId,
        leaveId,
        decidedByMembershipId,
        actorUserId: user.id,
      });
      approved += 1;
      approvedIds.push(leaveId);
    } catch (e) {
      failures.push({ leaveId, error: e instanceof Error ? e.message : "Miratimi dështoi." });
    }
  }

  await notifyLeaveDecisions(companyId, approvedIds, "approved");

  // Even a fully-failed run revalidates: a stale queue is how double-clicks happen.
  safeRev("/pushimet");
  safeRev("/paneli");
  safeRev("/pagat");

  return { ok: true, data: { approved, failures } };
}

export async function rejectLeaveRequestAction(raw: unknown): Promise<LeaveModuleActionResult> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed =
    typeof raw === "string"
      ? leaveRejectSchema.safeParse({ leaveId: raw })
      : leaveRejectSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Të dhëna të pavlefshme." };
  try {
    await rejectLeaveRequest({
      companyId,
      leaveId: parsed.data.leaveId,
      rejectionReason: parsed.data.rejectionReason,
      decidedByMembershipId: await activeMembershipId(user.id, companyId),
    });
    await notifyLeaveDecisions(companyId, [parsed.data.leaveId], "rejected");
    safeRev("/pushimet");
    safeRev("/paneli");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Refuzimi dështoi." };
  }
}

export async function cancelLeaveRequestAction(raw: unknown): Promise<LeaveModuleActionResult> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId } = ctx.context;
  const parsed =
    typeof raw === "string"
      ? leaveRequestIdSchema.safeParse({ leaveId: raw })
      : leaveRequestIdSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "ID e pavlefshme." };
  try {
    await cancelLeaveRequest({ companyId, leaveId: parsed.data.leaveId });
    safeRev("/pushimet");
    safeRev("/paneli");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Anulimi dështoi." };
  }
}

export async function revokeLeaveRequestAction(raw: unknown): Promise<LeaveModuleActionResult> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed =
    typeof raw === "string"
      ? leaveRevokeSchema.safeParse({ leaveId: raw })
      : leaveRevokeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Të dhëna të pavlefshme." };
  try {
    await revokeApprovedLeaveRequest({
      companyId,
      leaveId: parsed.data.leaveId,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });
    safeRev("/pushimet");
    safeRev(`/pushimet/${parsed.data.leaveId}`);
    safeRev("/paneli");
    safeRev("/pagat");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Revokimi dështoi." };
  }
}

export async function generateLeaveDocumentAction(
  raw: unknown,
): Promise<LeaveModuleActionResult<{ artifactId: string }>> {
  const ctx = await requireCapability("documents.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId, user } = ctx.context;
  const parsed = leaveGenerateDocSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Të dhëna të pavlefshme." };
  try {
    const artifactId = await generateLeavePdfArtifact({
      companyId,
      leaveRequestId: parsed.data.leaveRequestId,
      documentTemplateId: parsed.data.documentTemplateId,
      actorUserId: user.id,
    });
    safeRev("/pushimet");
    safeRev(`/pushimet/${parsed.data.leaveRequestId}`);
    return { ok: true, data: { artifactId } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gjenerimi dështoi." };
  }
}

/**
 * Recompute every leave balance for one year on demand.
 *
 * The Pushimet page used to run this on every render — a serial per-employee
 * loop before any markup was produced. The write paths already keep balances
 * correct, so it is now an explicit action for the cases they cannot cover
 * (a policy change applied outside the app, a restored backup).
 */
export async function refreshLeaveBalancesAction(
  year: number,
): Promise<LeaveModuleActionResult<{ synced: number }>> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId } = ctx.context;

  const y = Number(year);
  if (!Number.isInteger(y) || y < 1970 || y > 2100) {
    return { ok: false, error: "Vit i pavlefshëm." };
  }

  try {
    const synced = await syncLeaveBalancesForCompanyYear(companyId, y);
    safeRev("/pushimet");
    return { ok: true, data: { synced } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Rifreskimi dështoi." };
  }
}

export interface LeaveRangePreview {
  workingDays: number;
  calendarDays: number;
  totalHours: string;
  /** Public holidays that fall on a weekday inside the range, by name. */
  holidayNames: string[];
  /** Null when the type carries no balance, or no balance row exists yet. */
  remainingBefore: string | null;
  remainingAfter: string | null;
  /** Colleagues already approved or pending off during the same span. */
  colleaguesOff: number;
  /** True when the end date precedes the start — the form allows it. */
  reversed: boolean;
}

/**
 * What the request would mean, before it is submitted.
 *
 * Today the operator learns about an insufficient balance only after sending it
 * and reading a rejection, and learns about colleagues being away not at all.
 * All of this is DB-bound — holidays, hours-per-day, balances — so it cannot run
 * inside the client dialog; one action answers the lot in a single round trip.
 */
export async function previewLeaveRangeAction(
  raw: unknown,
): Promise<LeaveModuleActionResult<LeaveRangePreview>> {
  try {
    const ctx = await getCompanyContext();
    if (!ctx.ok) return { ok: false, error: companyContextErrorMessage(ctx.reason) };
    const { companyId } = ctx.context;

    const parsed = leaveRangePreviewSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Vlera jo valide." };

    const start = new Date(parsed.data.startDateIso);
    const dayPart = parsed.data.dayPart ?? null;
    const end = dayPart ? start : new Date(parsed.data.endDateIso);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { ok: false, error: "Datat nuk janë valide." };
    }
    if (end < start) {
      return {
        ok: true,
        data: {
          workingDays: 0,
          calendarDays: 0,
          totalHours: "0",
          holidayNames: [],
          remainingBefore: null,
          remainingAfter: null,
          colleaguesOff: 0,
          reversed: true,
        },
      };
    }

    // Same rule version the draft will be written with, so the strip cannot
    // promise a different number of days than the saved record.
    const metrics = await computeLeaveMetrics(companyId, start, end, LEAVE_ENGINE_RULE_VERSION, dayPart);

    const [holidays, balance, colleaguesOff] = await Promise.all([
      metrics.weekdayHolidayDatesInRange.length > 0
        ? prisma.companyHoliday.findMany({
            where: {
              companyId,
              isActive: true,
              // The engine hands back YYYY-MM-DD; the column is a DateTime.
              observedOn: {
                in: metrics.weekdayHolidayDatesInRange.map((iso) => new Date(`${iso}T00:00:00.000Z`)),
              },
            },
            select: { name: true },
          })
        : Promise.resolve([] as Array<{ name: string }>),
      prisma.leaveBalance.findFirst({
        where: {
          companyId,
          employeeId: parsed.data.employeeId,
          leaveType: parsed.data.type,
          year: start.getUTCFullYear(),
        },
        select: { remainingDays: true },
      }),
      prisma.leaveRequest.count({
        where: {
          companyId,
          employeeId: { not: parsed.data.employeeId },
          status: { in: ["APPROVED", "PENDING"] },
          startDate: { lte: end },
          endDate: { gte: start },
        },
      }),
    ]);

    const before = balance ? Number(balance.remainingDays) : null;
    const after = before == null ? null : before - metrics.workingDays;

    return {
      ok: true,
      data: {
        workingDays: metrics.workingDays,
        calendarDays: metrics.calendarDays,
        totalHours: metrics.totalHours,
        holidayNames: holidays.map((h) => h.name),
        remainingBefore: before == null ? null : before.toFixed(2),
        remainingAfter: after == null ? null : after.toFixed(2),
        colleaguesOff,
        reversed: false,
      },
    };
  } catch (err) {
    console.error("[previewLeaveRangeAction] failed:", err);
    return { ok: false, error: "Llogaritja e periudhës dështoi." };
  }
}
