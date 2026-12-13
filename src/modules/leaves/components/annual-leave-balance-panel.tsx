import { useMemo, type ReactNode } from "react";
import type { PushimetBalanceRowDto } from "@/modules/leaves/types/pushimet";
import type { LeaveBalanceTotals } from "@/modules/leaves/services/leave-query-service";
import { LeaveBalanceTable, TOTAL_TD } from "@/modules/leaves/components/leave-balance-table";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import type { AttentionContext } from "@/modules/leaves/helpers/leave-balance-attention";

/**
 * The company's annual leave position: a strip of totals, then the full sheet.
 *
 * Every total reads the DB aggregate. They used to be summed on the client from
 * the row array, which is capped: past roughly 130 employees the totals and the
 * rows beneath them were adding up different populations and quietly
 * disagreeing on the same screen.
 */
export function AnnualLeaveBalancePanel({
  balances,
  companyTotals,
  year,
  attention,
  action,
}: {
  balances: PushimetBalanceRowDto[];
  /** Company position from a DB aggregate — the list below may be capped. */
  companyTotals: LeaveBalanceTotals;
  year: number;
  /**
   * Server-supplied date and the company's policy switches. Built by the caller
   * so both balance panels judge rows against exactly the same context, and so
   * neither reads a clock of its own.
   */
  attention: AttentionContext;
  /** Toolbar slot — carries the explicit "Rifresko balancat" control. */
  action?: ReactNode;
}) {
  const annual = useMemo(
    () => balances.filter((b) => b.leaveType === "PUSHIM_VJETOR"),
    [balances],
  );

  if (annual.length === 0) {
    return (
      <div className="rounded-[8px] border border-line bg-white px-4 py-8 text-center text-[13px] text-ink-500">
        <p>
          Nuk ka bilance të pushimit vjetor për vitin {year} — plotësohen kur regjistrohen
          punonjës dhe pushime.
        </p>
        {action ? <div className="mt-3 flex justify-center">{action}</div> : null}
      </div>
    );
  }

  const alarms =
    companyTotals.negativeCount + companyTotals.carryExpiringSoonCount > 0
      ? [
          companyTotals.negativeCount > 0 ? `${companyTotals.negativeCount} në minus` : null,
          companyTotals.carryExpiringSoonCount > 0
            ? `${companyTotals.carryExpiringSoonCount} me ditë të bartura që skadojnë`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  return (
    <div>
      <div className="-mx-4 -mt-4 grid grid-cols-2 border-b border-line bg-white md:-mx-6 lg:grid-cols-4">
        <Stat label="Ditë të mbetura gjithsej" value={fmtDays(companyTotals.remainingDays)} sub={`${companyTotals.employees} punonjës · pushimi vjetor ${year}`} />
        <Stat label={`Të përdorura në ${year}`} value={fmtDays(companyTotals.usedDays)} sub={`Akumuluar deri sot ${fmtDays(companyTotals.accruedYtd)}`} />
        <Stat label="Në pritje të miratimit" value={fmtDays(companyTotals.pendingDays)} sub="Ditë në kërkesat e hapura" />
        <Stat
          label="Kërkojnë vëmendje"
          value={companyTotals.negativeCount + companyTotals.carryExpiringSoonCount}
          warn={alarms != null}
          sub={alarms ?? "Askush në minus, asgjë s'skadon"}
        />
      </div>

      <div className="pt-4">
        <LeaveBalanceTable
          rows={annual}
          attention={attention}
          variant="annual"
          title={`Pushimi vjetor ${year}`}
          actions={action}
          stickyHead
          footer={
            <tr>
              <td className={TOTAL_TD}>Totali · {companyTotals.employees} punonjës</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.yearlyQuota)}</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.carryOverDays)}</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.accruedYtd)}</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.usedDays)}</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.pendingDays)}</td>
              <td className={`${TOTAL_TD} text-right`}>{fmtDays(companyTotals.remainingDays)}</td>
              <td className={TOTAL_TD} colSpan={3} />
            </tr>
          }
        />

        <div className="space-y-1 px-0 pt-2 text-[11.5px] leading-relaxed text-ink-400">
          {/* Two engine versions in one column do not add up to one meaning. */}
          {companyTotals.ruleVersions.length > 1 ? (
            <p className="font-medium text-tone-warning-fg">
              Këto bilance janë llogaritur me {companyTotals.ruleVersions.length} versione rregullash (
              {companyTotals.ruleVersions.join(", ")}). Totali i mbledh të dyja — rifreskoni bilancet për t&apos;i
              njësuar.
            </p>
          ) : null}
          {/* Shown whenever the list is short of the company: an incomplete list
              matters most when somebody is looking for one person. */}
          {companyTotals.employees > annual.length ? (
            <p>
              Po shfaqen {annual.length} nga {companyTotals.employees} punonjës — kërkimi mbulon vetëm këta.
            </p>
          ) : null}
          <p>
            &quot;Mbetur&quot; = ditët e akumuluara deri sot minus të përdorurat (plus ditët e bartura, nëse
            aktive). &quot;Fund viti&quot; është projeksioni deri më 31 dhjetor. * = kuota përfshin ditë për
            vjetërsi ose kategori (shihni duke qëndruar mbi numër). Festat zyrtare dhe pushimi mjekësor gjatë
            pushimit vjetor nuk zbriten (Neni 34).
          </p>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  warn = false,
}: {
  label: string;
  value: ReactNode;
  sub: string;
  warn?: boolean;
}) {
  return (
    <div className="min-w-0 border-b border-r border-line-soft px-4 py-2.5 md:px-6 lg:border-b-0 lg:last:border-r-0">
      <p className="truncate text-[11.5px] font-medium text-ink-500">{label}</p>
      <p
        className={`mt-0.5 font-display text-[18px] font-bold leading-tight tabular-nums ${
          warn ? "text-tone-warning-fg" : "text-ink-900"
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11.5px] text-ink-500">{sub}</p>
    </div>
  );
}
