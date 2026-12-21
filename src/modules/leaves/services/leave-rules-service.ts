import type { AnnualLeaveAccrualMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { KOSOVO_REGULAR_MEDICAL_LEAVE_WORKING_DAYS } from "@/modules/leaves/constants/kosovo-law";
import { deriveBaseAnnualDaysFromWorkweek } from "@/modules/leaves/engine/kosovo-annual-quota";
import { syncLeaveBalancesForCompanyYear } from "@/modules/leaves/services/leave-balance-service";
import {
  ensureDefaultLeavePolicyParameterSet,
  resolveLeavePolicyParameterSet,
} from "@/modules/leaves/services/leave-policy-service";

/**
 * The rules the leave engine is running on, read from the two places they live
 * (the company configuration and the leave policy row) so the Rregullat tab can
 * state them in one place instead of sending people to Konfigurimet to find out.
 */
export type LeaveRulesSummary = {
  /** The base the engine uses: max(legal minimum, workweek × 4, company default). */
  annualBaseDays: number;
  workingDaysPerWeek: number;
  policyMinimumDays: number;
  companyAnnualDefault: number | null;
  tenureEnabled: boolean;
  tenureEveryYears: number;
  tenureDaysPerBlock: number;
  accrualMode: AnnualLeaveAccrualMode;
  monthlyAccrualDays: number;
  carryOverExpiryMonth: number;
  carryOverExpiryDay: number;
  medicalDays: number;
  allowNegativeBalance: boolean;
  /** Half-day annual leave (0.5 day, half the hours) may be registered. */
  allowHalfDay: boolean;
  warnInsufficientBalance: boolean;
  warnCarryOverExpiry: boolean;
  enforceSplitLeaveRule: boolean;
  splitLeaveMinWorkingDays: number;
  upcomingHolidays: { iso: string; name: string }[];
};

export async function loadLeaveRulesSummary(
  companyId: string,
  now = new Date(),
): Promise<LeaveRulesSummary> {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [policy, cfg, holidays] = await Promise.all([
    resolveLeavePolicyParameterSet(companyId, now),
    prisma.companyConfiguration.findUnique({
      where: { companyId },
      select: {
        workingDaysPerWeek: true,
        annualLeaveDaysDefault: true,
        medicalLeaveDaysDefault: true,
        annualLeaveAccrualMode: true,
        allowNegativeAnnualLeaveBalance: true,
        allowHalfDayAnnualLeave: true,
      },
    }),
    prisma.companyHoliday.findMany({
      where: { companyId, isActive: true, observedOn: { gte: today } },
      orderBy: { observedOn: "asc" },
      take: 5,
      select: { observedOn: true, name: true },
    }),
  ]);

  const wdpw = cfg?.workingDaysPerWeek?.toNumber();
  const workingDaysPerWeek = wdpw != null && wdpw > 0 ? wdpw : 5;
  const policyMinimumDays = policy.minimumAnnualWorkingDays.toNumber();
  const companyAnnualDefault = cfg?.annualLeaveDaysDefault?.toNumber() ?? null;
  const fromWorkweek = deriveBaseAnnualDaysFromWorkweek(workingDaysPerWeek, policyMinimumDays);

  return {
    annualBaseDays: Math.max(fromWorkweek, companyAnnualDefault ?? 0),
    workingDaysPerWeek,
    policyMinimumDays,
    companyAnnualDefault,
    tenureEnabled: policy.enableTenureBonus,
    tenureEveryYears: policy.tenureBonusEveryYears,
    tenureDaysPerBlock: policy.tenureBonusDaysPerBlock.toNumber(),
    accrualMode: cfg?.annualLeaveAccrualMode ?? "MONTHLY",
    monthlyAccrualDays: policy.monthlyAccrualDays.toNumber(),
    carryOverExpiryMonth: policy.carryOverExpiryMonth,
    carryOverExpiryDay: policy.carryOverExpiryDay,
    medicalDays: cfg?.medicalLeaveDaysDefault?.toNumber() ?? KOSOVO_REGULAR_MEDICAL_LEAVE_WORKING_DAYS,
    allowNegativeBalance: cfg?.allowNegativeAnnualLeaveBalance ?? false,
    allowHalfDay: cfg?.allowHalfDayAnnualLeave ?? false,
    warnInsufficientBalance: policy.warnInsufficientBalance,
    warnCarryOverExpiry: policy.warnCarryOverExpiry,
    enforceSplitLeaveRule: policy.enforceSplitLeaveRule,
    splitLeaveMinWorkingDays: policy.splitLeaveMinWorkingDays,
    upcomingHolidays: holidays.map((h) => ({
      iso: h.observedOn.toISOString().slice(0, 10),
      name: h.name,
    })),
  };
}

export type LeaveRulesUpdate = {
  tenureEnabled: boolean;
  carryOverExpiryMonth: number;
  carryOverExpiryDay: number;
  allowNegativeBalance: boolean;
  allowHalfDay?: boolean;
  warnInsufficientBalance: boolean;
  warnCarryOverExpiry: boolean;
  enforceSplitLeaveRule: boolean;
};

/**
 * Writes the switches the Rregullat tab owns.
 *
 * Every policy row of the company is updated, as the existing tenure toggle
 * does: the screen offers one company-wide rule, not per-period history. The
 * negative-balance switch lives on the company configuration, which the
 * validator reads ahead of the policy row, so it is written there.
 *
 * Tenure and the carry-over date change what balances contain, so the current
 * year is recomputed when either moves; the warning switches only change what
 * is shown and need no recompute.
 */
export async function updateLeaveRules(
  companyId: string,
  input: LeaveRulesUpdate,
  now = new Date(),
): Promise<{ ok: true; recomputed: boolean } | { ok: false; code: "NO_CONFIGURATION" }> {
  const before = await ensureDefaultLeavePolicyParameterSet(companyId);
  const balancesMove =
    before.enableTenureBonus !== input.tenureEnabled ||
    before.carryOverExpiryMonth !== input.carryOverExpiryMonth ||
    before.carryOverExpiryDay !== input.carryOverExpiryDay;

  const cfgUpdate = await prisma.$transaction(async (tx) => {
    await tx.leavePolicyParameterSet.updateMany({
      where: { companyId },
      data: {
        enableTenureBonus: input.tenureEnabled,
        carryOverExpiryMonth: input.carryOverExpiryMonth,
        carryOverExpiryDay: input.carryOverExpiryDay,
        warnInsufficientBalance: input.warnInsufficientBalance,
        warnCarryOverExpiry: input.warnCarryOverExpiry,
        enforceSplitLeaveRule: input.enforceSplitLeaveRule,
      },
    });
    return tx.companyConfiguration.updateMany({
      where: { companyId },
      data: {
        allowNegativeAnnualLeaveBalance: input.allowNegativeBalance,
        ...(input.allowHalfDay !== undefined ? { allowHalfDayAnnualLeave: input.allowHalfDay } : {}),
      },
    });
  });
  if (cfgUpdate.count === 0 && (input.allowNegativeBalance || input.allowHalfDay)) {
    return { ok: false, code: "NO_CONFIGURATION" };
  }

  if (balancesMove) {
    await syncLeaveBalancesForCompanyYear(companyId, now.getUTCFullYear());
  }
  return { ok: true, recomputed: balancesMove };
}
