import { prisma } from "@/lib/prisma";
import { formatLeaveRange } from "@/modules/leaves/helpers/leave-date-range";
import { LEAVE_TYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { companySenderName, queueEmployeeWhatsApp } from "./employee-whatsapp-queue";
import { sendQueuedWhatsAppSoon } from "./send-soon";

/**
 * Tells employees their leave request was decided. Best effort: a failure here
 * is logged and never undoes or blocks the approval itself.
 */
export async function notifyLeaveDecisions(
  companyId: string,
  leaveIds: string[],
  decision: "approved" | "rejected",
): Promise<void> {
  if (leaveIds.length === 0) return;
  try {
    const leaves = await prisma.leaveRequest.findMany({
      where: { companyId, id: { in: leaveIds } },
      select: { id: true, employeeId: true, type: true, startDate: true, endDate: true, dayPart: true },
    });
    if (leaves.length === 0) return;
    const company = await companySenderName(companyId);
    const summary = await queueEmployeeWhatsApp(
      companyId,
      leaves.map((l) => {
        const label = LEAVE_TYPE_LABELS_SQ[l.type] ?? "pushim";
        return {
          employeeId: l.employeeId,
          topic: "LEAVE_DECIDED" as const,
          payload: {
            template: decision === "approved" ? ("leave_approved" as const) : ("leave_rejected" as const),
            params: [
              company,
              label.charAt(0).toLocaleLowerCase("sq") + label.slice(1),
              formatLeaveRange(l.startDate.toISOString(), l.endDate.toISOString(), l.dayPart),
            ],
          },
          dedupeKey: `leave_${decision}:${l.id}`,
        };
      }),
    );
    if (summary.queued > 0) sendQueuedWhatsAppSoon(companyId);
  } catch (err) {
    console.error("[pagapro] whatsapp: queueing leave decision failed", err);
  }
}
