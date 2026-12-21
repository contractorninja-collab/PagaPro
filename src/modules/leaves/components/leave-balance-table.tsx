"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import type { LeaveType } from "@prisma/client";
import { cn } from "@/lib/utils";
import { matchesQuery } from "@/lib/search";
import { LEAVE_TYPE_TONES } from "@/modules/leaves/components/leave-ui";
import { LEAVE_TYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { fmtDays, plannedNextYearLabel, toNum } from "@/modules/leaves/helpers/leave-balance-view";
import {
  collapseCohorts,
  compareAttention,
  evaluateBalanceAttention,
  type AttentionContext,
  type AttentionEntry,
} from "@/modules/leaves/helpers/leave-balance-attention";
import type { PushimetBalanceRowDto } from "@/modules/leaves/types/pushimet";

const TH_BASE =
  "h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const NUM = "text-right tabular-nums";

const SEARCH =
  "h-10 w-full sm:h-7 rounded-btn border border-line-strong bg-white pl-8 pr-2.5 text-[12.5px] text-ink-900 placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

/** Days that can be spent this year: the quota plus whatever was carried in. */
function entitlementOf(row: PushimetBalanceRowDto): number {
  return toNum(row.yearlyQuota) + toNum(row.carryOverDays);
}

/** "22" or "22 (20 +2 vjetërsi)": the tenure and category days the quota hides. */
function entitlementBreakdown(row: PushimetBalanceRowDto): string | null {
  const bd = row.entitlementBreakdown;
  if (!bd || (bd.tenure <= 0 && bd.special <= 0)) return null;
  const parts = [String(bd.base)];
  if (bd.tenure > 0) parts.push(`+${bd.tenure} vjetërsi`);
  if (bd.special > 0) parts.push(`+${bd.special} kategori`);
  return parts.join(" ");
}

function UsageBar({ used, of }: { used: number; of: number }) {
  const pct = of > 0 ? (used / of) * 100 : 0;
  const over = pct > 100;
  return (
    <span className="flex items-center gap-2">
      <span className="relative h-1.5 w-20 overflow-hidden rounded-full bg-fill" aria-hidden>
        <span
          className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-tone-danger-fg" : "bg-brand-blue")}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </span>
      <span className={cn("w-9 text-right text-[12px] tabular-nums", over ? "text-tone-danger-fg" : "text-ink-500")}>
        {Math.round(pct)}%
      </span>
    </span>
  );
}

/**
 * The balance sheet as a table — one line per person (or per person and quota),
 * every figure in its own column, the people who need a decision first.
 *
 * It replaces an attention-only list that folded everyone else behind a
 * "Shfaq të gjithë" button. The attention rules are the same ones: they now
 * order the rows and fill the "Vëmendje" column, and the toggle narrows the
 * table to them, instead of deciding what may be seen.
 */
export function LeaveBalanceTable({
  rows,
  attention,
  variant,
  title,
  actions,
  stickyHead = false,
  footer,
}: {
  rows: PushimetBalanceRowDto[];
  attention: AttentionContext;
  /** Annual rows carry carry-over and accrual; the other quotas do not. */
  variant: "annual" | "other";
  title: ReactNode;
  actions?: ReactNode;
  /** The first table on the tab pins its toolbar and head under the top bar. */
  stickyHead?: boolean;
  /** A totals row (annual) — read from the DB, never summed from these rows. */
  footer?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [onlyAttention, setOnlyAttention] = useState(false);
  const annual = variant === "annual";

  /**
   * A condition most of the company shares (every untouched employee trips the
   * year-end surplus on 1 October) is one campaign, not N decisions: it is said
   * once above the table and drawn muted in the rows. The people left after
   * that are the ones the toggle and the ordering are about.
   */
  const { entries, cohorts, cohortKeys, individualIds } = useMemo(() => {
    const all: AttentionEntry[] = rows.map((row) => ({ row, verdict: evaluateBalanceAttention(row, attention) }));
    const collapsed = collapseCohorts(all);
    const ids = new Set(collapsed.rows.map((e) => e.row.id));
    const individual = [...collapsed.rows].sort(compareAttention);
    const rest = all
      .filter((e) => !ids.has(e.row.id))
      .sort((a, b) => a.row.employeeName.localeCompare(b.row.employeeName, "sq-AL"));
    return {
      entries: [...individual, ...rest],
      cohorts: collapsed.cohorts,
      cohortKeys: new Set(collapsed.cohorts.map((c) => c.key)),
      individualIds: ids,
    };
  }, [rows, attention]);
  const attentionCount = individualIds.size;

  const visible = useMemo(
    () =>
      entries.filter(
        (e) =>
          (!onlyAttention || individualIds.has(e.row.id)) &&
          matchesQuery(query, e.row.employeeName, e.row.departmentName),
      ),
    [entries, individualIds, onlyAttention, query],
  );

  const TH = cn(TH_BASE, stickyHead && "sticky top-[89px] z-[5]");

  return (
    <section className="-mx-4 border-y border-line bg-white md:-mx-6">
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 border-b border-line bg-white px-4 py-2 md:px-6",
          stickyHead && "z-10 md:sticky md:top-11",
        )}
      >
        <h2 className="mr-1.5 text-[13px] font-semibold text-ink-900">
          {title}
          <span className="ml-1.5 font-normal tabular-nums text-ink-400">{rows.length}</span>
        </h2>
        <div className="relative w-full min-w-0 sm:w-[240px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Kërko punonjës ose departament…"
            aria-label="Kërko punonjës ose departament"
            className={SEARCH}
          />
        </div>
        <button
          type="button"
          aria-pressed={onlyAttention}
          onClick={() => setOnlyAttention((v) => !v)}
          disabled={attentionCount === 0 && !onlyAttention}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-btn border px-2 text-[12.5px] transition-colors disabled:opacity-50",
            onlyAttention
              ? "border-tone-warning-border bg-tone-warning-bg font-medium text-tone-warning-fg"
              : "border-line-strong bg-white text-ink-700 hover:bg-fill-faint",
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              attentionCount > 0 ? "bg-tone-warning-dot" : "bg-tone-success-dot",
            )}
            aria-hidden
          />
          {attentionCount === 0
            ? "Asnjë s'kërkon vëmendje"
            : `Vetëm ata që kërkojnë vëmendje (${attentionCount})`}
        </button>
        {actions ? <div className="ml-auto flex items-center gap-1.5">{actions}</div> : null}
      </div>

      {cohorts.map((cohort) => (
        <p
          key={cohort.key}
          className="flex items-center gap-2 border-b border-line-soft bg-fill-faint px-4 py-1.5 text-[12.5px] text-ink-700 md:px-6"
        >
          <span
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              cohort.tone === "destructive" ? "bg-tone-danger-fg" : "bg-tone-warning-dot",
            )}
            aria-hidden
          />
          {cohort.label}
        </p>
      ))}

      {visible.length === 0 ? (
        <p className="px-6 py-10 text-center text-[13px] text-ink-500">
          {query ? "Asnjë përputhje për kërkimin." : "Askush nuk kërkon vëmendje."}
        </p>
      ) : (
        <>
        {/* Phones: one row per person — who, what is left, and why it needs a look.
            The full ledger (accrued, carried, year end…) stays in the table from sm up. */}
        <ul className="divide-y divide-line-soft sm:hidden">
          {visible.map(({ row, verdict }) => {
            const top = verdict.reasons[0] ?? null;
            const muted = top != null && cohortKeys.has(top.key);
            const remaining = toNum(row.remainingDays);
            const of = annual ? entitlementOf(row) : toNum(row.yearlyQuota);
            const planned = plannedNextYearLabel(row);
            return (
              <li key={row.id}>
                <Link
                  href={`/punonjesit/${row.employeeId}`}
                  className="flex items-center gap-3 px-4 py-2.5 active:bg-fill-faint"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-ink-900">{row.employeeName}</p>
                    <p className="truncate text-[12.5px] text-ink-500">
                      {annual ? (row.departmentName ?? "Pa departament") : LEAVE_TYPE_LABELS_SQ[row.leaveType as LeaveType]}
                      {" · "}përdorur {fmtDays(toNum(row.usedDays))} nga {fmtDays(of)}
                      {toNum(row.pendingDays) > 0 ? ` · ${fmtDays(toNum(row.pendingDays))} në pritje` : ""}
                    </p>
                    {planned ? (
                      <p className="truncate text-[12.5px] font-medium text-brand-blue">{planned}</p>
                    ) : null}
                    {top ? (
                      <p
                        className={cn(
                          "mt-0.5 truncate text-[12.5px] font-medium",
                          muted
                            ? "font-normal text-ink-500"
                            : top.tone === "destructive"
                              ? "text-tone-danger-fg"
                              : top.tone === "warning"
                                ? "text-tone-warning-fg"
                                : "text-ink-700",
                        )}
                      >
                        {top.label}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={cn(
                        "text-[17px] font-semibold tabular-nums",
                        remaining < 0 ? "text-tone-danger-fg" : "text-ink-900",
                      )}
                    >
                      {fmtDays(remaining)}
                    </p>
                    <p className="text-[11.5px] text-ink-400">mbetur</p>

                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className={cn("hidden overflow-x-auto sm:block", stickyHead && "lg:overflow-visible")}>
          <table className="w-full min-w-[980px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={TH}>Punonjësi</th>
                {annual ? null : <th className={TH}>Lloji</th>}
                <th className={cn(TH, "text-right")}>E drejta</th>
                {annual ? <th className={cn(TH, "text-right")}>Bartur</th> : null}
                {annual ? <th className={cn(TH, "text-right")}>Akumuluar</th> : null}
                <th className={cn(TH, "text-right")}>Përdorur</th>
                <th className={cn(TH, "text-right")}>Në pritje</th>
                <th className={cn(TH, "text-right")}>Mbetur</th>
                {annual ? <th className={cn(TH, "text-right")}>Fund viti</th> : null}
                <th className={TH}>Shfrytëzimi</th>
                <th className={TH}>Vëmendje</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ row, verdict }) => {
                const top = verdict.reasons[0] ?? null;
                const muted = top != null && cohortKeys.has(top.key);
                const remaining = toNum(row.remainingDays);
                const breakdown = entitlementBreakdown(row);
                const planned = plannedNextYearLabel(row);
                const detail = [...verdict.reasons.map((r) => r.label), ...(verdict.needsAttention ? row.warnings : [])];
                return (
                  <tr key={row.id} className="transition-colors hover:bg-fill-faint">
                    <td className={TD}>
                      <Link
                        href={`/punonjesit/${row.employeeId}`}
                        className="font-medium text-ink-900 hover:text-brand-blue hover:underline"
                      >
                        {row.employeeName}
                      </Link>
                      <span className="ml-2 text-[12px] text-ink-400">{row.departmentName ?? "Pa departament"}</span>
                    </td>
                    {annual ? null : (
                      <td className={TD}>
                        <span className="inline-flex items-center gap-1.5 text-ink-700">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${LEAVE_TYPE_TONES[row.leaveType as LeaveType].dot}`}
                            aria-hidden
                          />
                          {LEAVE_TYPE_LABELS_SQ[row.leaveType as LeaveType]}
                        </span>
                      </td>
                    )}
                    <td className={cn(TD, NUM, "text-ink-700")} title={breakdown ?? undefined}>
                      {fmtDays(row.yearlyQuota)}
                      {breakdown ? <span className="ml-1 text-[11px] text-ink-400">*</span> : null}
                    </td>
                    {annual ? <td className={cn(TD, NUM, "text-ink-700")}>{zeroDash(row.carryOverDays)}</td> : null}
                    {annual ? <td className={cn(TD, NUM, "text-ink-700")}>{fmtDays(row.accruedDays)}</td> : null}
                    <td className={cn(TD, NUM, "text-ink-700")}>{zeroDash(row.usedDays)}</td>
                    <td className={cn(TD, NUM, "text-ink-700")}>{zeroDash(row.pendingDays)}</td>
                    <td
                      className={cn(
                        TD,
                        NUM,
                        "font-semibold",
                        remaining < 0 ? "text-tone-danger-fg" : "text-ink-900",
                      )}
                    >
                      {fmtDays(remaining)}
                      {planned ? (
                        <span className="block whitespace-nowrap text-[11.5px] font-medium text-brand-blue">
                          {planned}
                        </span>
                      ) : null}
                    </td>
                    {annual ? (
                      <td className={cn(TD, NUM, "text-ink-500")}>
                        {row.projectedYearEndDays != null ? fmtDays(row.projectedYearEndDays) : "—"}
                      </td>
                    ) : null}
                    <td className={TD}>
                      <UsageBar used={toNum(row.usedDays)} of={annual ? entitlementOf(row) : toNum(row.yearlyQuota)} />
                    </td>
                    <td className={cn(TD, "max-w-[280px] truncate")} title={detail.join("\n") || undefined}>
                      {top ? (
                        <span
                          className={cn(
                            "text-[12.5px] font-medium",
                            muted
                              ? "font-normal text-ink-500"
                              : top.tone === "destructive"
                              ? "text-tone-danger-fg"
                              : top.tone === "warning"
                                ? "text-tone-warning-fg"
                                : "text-ink-700",
                          )}
                        >
                          {top.label}
                          {verdict.reasons.length > 1 ? (
                            <span className="font-normal text-ink-400"> +{verdict.reasons.length - 1}</span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-ink-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {footer ? <tfoot>{footer}</tfoot> : null}
          </table>
        </div>
        </>
      )}
    </section>
  );
}

function zeroDash(value: string): string {
  const v = toNum(value);
  return v === 0 ? "—" : fmtDays(v);
}

/** Totals row cell styles, for the panel that builds the footer. */
export const TOTAL_TD =
  "h-9 whitespace-nowrap bg-fill-faint px-3 align-middle text-[12.5px] font-semibold tabular-nums text-ink-900 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
