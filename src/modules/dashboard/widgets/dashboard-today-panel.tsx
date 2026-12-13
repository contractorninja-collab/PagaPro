import Link from "next/link";
import { ArrowRight, CalendarDays, ScanLine, Sparkles } from "lucide-react";
import { formatEur, formatSqDate } from "@/modules/employees/components/employees-labels";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import type { DashboardContractorSlice, DashboardTodaySlice } from "../types/dashboard-types";

const CARD = "rounded-lg border border-line bg-white";
const HEAD = "flex min-h-10 items-center justify-between gap-3 border-b border-line px-4 py-1.5";
const TITLE = "flex items-center gap-2 text-[13px] font-semibold text-ink-900";
const LINK = "inline-flex items-center gap-1 text-[12px] font-medium text-brand-blue hover:underline";
const STAT_DT = "text-[11.5px] text-ink-500";
const STAT_DD = "font-display text-[16px] font-bold tabular-nums";

const CONTRACTOR_STATUS_SQ: Record<"DRAFT" | "LOCKED" | "ARCHIVED", string> = {
  DRAFT: "Draft",
  LOCKED: "I kyçur",
  ARCHIVED: "I arkivuar",
};

/**
 * "Is today normal?" — who is away, who has scanned in, and what is coming.
 *
 * The header of the old action centre printed "Sot: N miratuar · N refuzuar",
 * which counts *decisions taken* today and reads as if it were telling you who
 * is absent. This answers the question that was being asked.
 */
export function DashboardTodayPanel({
  today,
  contractor,
}: {
  today: DashboardTodaySlice;
  contractor: DashboardContractorSlice;
}) {
  const remaining = today.onLeaveTotal - today.onLeave.length;

  return (
    <section className="space-y-3" aria-label="Sot">
      <div className={CARD}>
        <div className={HEAD}>
          <h3 className={TITLE}>
            <CalendarDays className="h-3.5 w-3.5 text-ink-400" aria-hidden />
            Sot në pushim
          </h3>
          <span className="rounded-full bg-fill px-1.5 text-[11.5px] font-medium tabular-nums text-ink-700">
            {today.onLeaveTotal}
          </span>
        </div>

        {today.onLeave.length === 0 ? (
          <p className="px-4 py-3 text-[12.5px] text-ink-500">
            Askush nuk është në pushim sot — i gjithë ekipi është në dispozicion.
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-line-soft p-0">
            {today.onLeave.map((row) => (
              <li key={row.leaveId} className="px-4 py-1.5">
                <Link
                  href={`/punonjesit/${row.employeeId}`}
                  className="flex items-baseline justify-between gap-3 hover:underline"
                >
                  <span className="min-w-0 truncate text-[13px] font-medium text-ink-900">
                    {row.employeeName}
                  </span>
                  <span className="shrink-0 text-[11.5px] text-ink-500">{row.typeLabel}</span>
                </Link>
                <p className="text-[11.5px] text-ink-500">
                  kthehet pas {formatSqDate(row.endDateIso)}
                </p>
              </li>
            ))}
            {remaining > 0 ? (
              <li className="px-4 py-1.5">
                <Link
                  href="/pushimet"
                  className={LINK}
                >
                  edhe {remaining} të tjerë
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </li>
            ) : null}
          </ul>
        )}

        {today.nextHoliday ? (
          <p className="border-t border-line-soft bg-fill-faint px-4 py-1.5 text-[12px] text-ink-500">
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5 align-[-2px] text-ink-400" aria-hidden />
            Festa e radhës: <strong className="font-semibold text-ink-700">
              {today.nextHoliday.name}
            </strong>{" "}
            · {formatSqDate(today.nextHoliday.dateIso)}
          </p>
        ) : null}
      </div>

      {today.timeClock ? (
        <div className={CARD}>
          <div className={HEAD}>
            <h3 className={TITLE}>
              <ScanLine className="h-3.5 w-3.5 text-ink-400" aria-hidden />
              Ora e punës
            </h3>
          </div>
          <dl className="grid grid-cols-3 gap-2 px-4 py-2.5">
            <div>
              <dt className={STAT_DT}>
                Brenda
              </dt>
              <dd className={`${STAT_DD} text-ink-900`}>
                {today.timeClock.clockedIn}
              </dd>
            </div>
            <div>
              <dt className={STAT_DT}>
                Skanime
              </dt>
              <dd className={`${STAT_DD} text-ink-900`}>
                {today.timeClock.punchesToday}
              </dd>
            </div>
            <div>
              <dt className={STAT_DT}>
                Për rishikim
              </dt>
              <dd
                className={`${STAT_DD} ${
                  today.timeClock.needsReview > 0 ? "text-tone-warning-fg" : "text-ink-900"
                }`}
              >
                {today.timeClock.needsReview}
              </dd>
            </div>
          </dl>
          {today.timeClock.needsReview > 0 ? (
            <p className="border-t border-line-soft bg-tone-warning-bg px-4 py-1.5 text-[11.5px] text-tone-warning-fg">
              Ditë me skanime të papërputhura — orët nuk llogariten derisa të rregullohen.
            </p>
          ) : null}
        </div>
      ) : null}

      {contractor.enabled ? (
        <div className={CARD}>
          <div className={HEAD}>
            <h3 className={TITLE}>Payroll kontraktorësh</h3>
          </div>
          {contractor.latest ? (
            <div className="px-4 py-2.5">
              <p className="text-[12px] text-ink-500">
                {payrollMonthLabel(contractor.latest.year, contractor.latest.month)} ·{" "}
                {CONTRACTOR_STATUS_SQ[contractor.latest.status]}
              </p>
              <p className="mt-0.5 font-display text-[18px] font-bold tabular-nums text-ink-900">
                <MaskedAmount value={formatEur(contractor.latest.totalGross)} />
              </p>
              <p className="text-[11.5px] text-ink-500">
                {contractor.latest.entryCount} kontraktorë
              </p>
              <Link
                href={`/pagat/kontraktor/${contractor.latest.id}`}
                className={`mt-1.5 ${LINK}`}
              >
                Hap periudhën
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="px-4 py-2.5">
              <p className="text-[12.5px] text-ink-500">Ende asnjë periudhë kontraktorësh.</p>
              <Link
                href="/pagat/kontraktor"
                className={`mt-1.5 ${LINK}`}
              >
                Krijo periudhën e parë
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
