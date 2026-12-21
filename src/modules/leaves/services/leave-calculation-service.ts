import type { LeaveDayPart } from "@prisma/client";
import { applyDayPart } from "@/modules/leaves/engine/day-part";
import { countCalendarDaysInclusiveUtc, computeWorkingDaysInRange, utcDateOnly } from "@/modules/leaves/engine/working-days";
import {
  getHoursPerWorkingDayForCompany,
  getMergedHolidayIsoSetForUtcRange,
} from "@/modules/leaves/services/leave-working-time-service";
import {
  LEAVE_ENGINE_RULE_VERSION,
  LEAVE_ENGINE_RULE_VERSION_V2,
  resolveLeaveEngineRuleVersion,
  type LeaveEngineRuleVersion,
} from "@/modules/leaves/constants/rule-versions";

export interface LeaveMetricsComputed {
  calendarDays: number;
  workingDays: number;
  totalHours: string;
  hoursPerDay: string;
  weekdayHolidayDatesInRange: string[];
}

export { countCalendarDaysInclusiveUtc } from "@/modules/leaves/engine/working-days";

/**
 * `dayPart` set = a half-day annual leave: the (single) day counts 0.5 working
 * days and half its hours. Every caller holding a request passes its dayPart.
 */
export async function computeLeaveMetrics(
  companyId: string,
  startDate: Date,
  endDate: Date,
  requestedRuleVersion: string = LEAVE_ENGINE_RULE_VERSION,
  dayPart: LeaveDayPart | null = null,
): Promise<LeaveMetricsComputed> {
  const ruleVersion: LeaveEngineRuleVersion = resolveLeaveEngineRuleVersion(requestedRuleVersion);
  const fixedWeekdayRule = ruleVersion === LEAVE_ENGINE_RULE_VERSION_V2;
  const s = utcDateOnly(startDate);
  const e = utcDateOnly(endDate);
  if (e.getTime() < s.getTime()) {
    return {
      calendarDays: 0,
      workingDays: 0,
      totalHours: "0",
      hoursPerDay: "8",
      weekdayHolidayDatesInRange: [],
    };
  }

  const hoursPerDay = fixedWeekdayRule ? 8 : await getHoursPerWorkingDayForCompany(companyId);

  const rangePadStart = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate(), 0, 0, 0, 0));
  const rangePadEnd = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate(), 23, 59, 59, 999));

  const holidays = await getMergedHolidayIsoSetForUtcRange(companyId, rangePadStart, rangePadEnd);

  const { workingDays, weekdayHolidayDatesInRange, totalHours } = computeWorkingDaysInRange(
    startDate,
    endDate,
    holidays,
    hoursPerDay,
    { excludeWeekdayHolidays: !fixedWeekdayRule },
  );

  const calendarDays = countCalendarDaysInclusiveUtc(startDate, endDate);

  return applyDayPart(
    {
      calendarDays,
      workingDays,
      totalHours,
      hoursPerDay: String(hoursPerDay),
      weekdayHolidayDatesInRange,
    },
    dayPart,
  );
}
