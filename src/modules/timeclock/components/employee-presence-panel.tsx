"use client";

import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getEmployeePresenceMonthAction } from "@/modules/timeclock/actions/timeclock-actions";
import type { PresenceEmployeeDto } from "@/modules/timeclock/services/timeclock-presence-service";

const NAV_BTN =
  "inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-white text-ink-700 transition-colors hover:bg-fill-hover";

const h = (minutes: number): string => (minutes / 60).toFixed(1).replace(/\.0$/, "");
const hhmm = (iso: string | null): string => (iso ? iso.slice(11, 16) : "—");

/**
 * The Prezenca tab on the employee profile — one person's clocked month.
 * Self-fetching like AnnexPanel, so the profile page pays nothing for it until
 * the tab is opened.
 */
export function EmployeePresencePanel({ employeeId }: { employeeId: string }) {
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [data, setData] = useState<PresenceEmployeeDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await getEmployeePresenceMonthAction({ employeeId, year, month });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setData(r.data ?? null);
    } finally {
      setLoading(false);
    }
  }, [employeeId, year, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const step = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth() + 1);
  };

  // Fixed Albanian names: browsers without sq locale data print English.
  const monthLabel = payrollMonthLabel(year, month);

  return (
    <div className="rounded-lg border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-1.5">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Muaji paraprak" className={NAV_BTN} onClick={() => step(-1)}>
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          </button>
          <h3 className="min-w-[112px] text-center text-[13px] font-semibold text-ink-900">
            {monthLabel}
          </h3>
          <button type="button" aria-label="Muaji tjetër" className={NAV_BTN} onClick={() => step(1)}>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        {data ? (
          <p className="text-[12px] tabular-nums text-ink-500">
            {h(data.totals.workedMinutes)} orë të punuara
            {data.totals.overtimeMinutes > 0 ? ` · ${h(data.totals.overtimeMinutes)} shtesë` : ""}
            {data.totals.reviewDays > 0 ? ` · ${data.totals.reviewDays} për rishikim` : ""}
          </p>
        ) : null}
      </div>

      {data && data.flags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 border-b border-line-soft px-4 py-1.5.5">
          {data.flags.map((f, i) => (
            <span
              key={i}
              title={f.detail}
              className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                f.severity === "warn" ? "bg-tone-danger-bg text-tone-danger-fg" : "bg-tone-info-bg text-tone-info-fg"
              }`}
            >
              {f.article} · {f.label}
            </span>
          ))}
        </div>
      ) : null}

      {loading ? (
        <p className="px-4 py-8 text-center text-[13px] text-ink-500">Duke ngarkuar…</p>
      ) : error ? (
        <p className="px-4 py-8 text-center text-[13px] text-tone-danger-fg">{error}</p>
      ) : !data || data.days.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-ink-500">
          Asnjë skanim për këtë muaj.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-line-soft bg-fill-faint text-left text-[11.5px] font-medium text-ink-500">
                <th className="px-4 py-1.5">Data</th>
                <th className="px-2 py-1.5">Hyrja</th>
                <th className="px-2 py-1.5">Dalja</th>
                <th className="px-2 py-1.5 text-right">Orë</th>
                <th className="px-2 py-1.5 text-right">Shtesë</th>
                <th className="px-2 py-1.5 text-right">Natë</th>
                <th className="px-4 py-1.5">Statusi</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.workDateIso} className="border-b border-line-soft last:border-0">
                  <td className="px-4 py-1.5 tabular-nums font-medium text-ink-900">
                    {d.workDateIso.split("-").reverse().join(".")}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">{hhmm(d.firstInAtIso)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{hhmm(d.lastOutAtIso)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{h(d.workedMinutes)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-tone-warning-fg">
                    {d.overtimeMinutes > 0 ? h(d.overtimeMinutes) : ""}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-ink-700">
                    {d.nightMinutes + d.nightStackMinutes > 0
                      ? h(d.nightMinutes + d.nightStackMinutes)
                      : ""}
                  </td>
                  <td className="px-4 py-1.5">
                    {d.status === "NEEDS_REVIEW" ? (
                      <span
                        title={d.reviewReason ?? undefined}
                        className="rounded bg-tone-warning-bg px-1.5 py-0.5 text-[10.5px] font-medium text-tone-warning-fg"
                      >
                        Për rishikim
                      </span>
                    ) : (
                      <span className="rounded bg-tone-success-bg px-1.5 py-0.5 text-[10.5px] font-medium text-tone-success-fg">
                        Në rregull
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
