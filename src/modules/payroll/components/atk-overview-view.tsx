import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { StatusPill, type StatusTone } from "@/components/patterns/status-pill";
import {
  formatEur,
  formatSqDate,
} from "@/modules/employees/components/employees-labels";
import {
  payrollMonthLabel,
  payrollMonthNameSq,
} from "@/modules/payroll/helpers/month-label";
import { PayrollStatusBadge } from "@/modules/payroll/components/payroll-status-badge";
import { AtkFilingDialog } from "@/modules/payroll/components/atk-filing-dialog";
import type {
  AtkOverview,
  AtkOverviewMonth,
} from "@/modules/payroll/atk/services/atk-overview-service";

const MICRO = "text-[11.5px] font-medium text-ink-500";
const STRIP_CELL =
  "min-w-0 border-b border-r border-line-soft px-4 py-2.5 md:px-6 xl:border-b-0 xl:last:border-r-0";
const STRIP_VALUE =
  "mt-0.5 font-display text-[18px] font-bold leading-tight tabular-nums";
const TH =
  "h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD =
  "h-[38px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const NUM = "text-right tabular-nums";
const NAV_BTN =
  "inline-flex h-7 w-7 items-center justify-center rounded-btn border border-line-strong bg-white text-ink-700 transition-colors hover:bg-fill-hover";

function stateMark(m: AtkOverviewMonth): { tone: StatusTone; label: string } {
  if (m.state === "done")
    return { tone: "success", label: "Deklaruar & paguar" };
  if (m.state === "open") return { tone: "neutral", label: "Muaji në vazhdim" };
  if (m.overdue) {
    const label =
      m.state === "missing"
        ? "Afati kaloi · pa pagë"
        : m.state === "in_progress"
          ? "Afati kaloi · pa miratim"
          : m.state === "declared"
            ? "Afati kaloi · pa pagesë"
            : "Afati kaloi · pa deklarim";
    return { tone: "destructive", label };
  }
  if (m.state === "declared")
    return { tone: "warning", label: "Deklaruar · pa pagesë" };
  if (m.state === "ready") return { tone: "info", label: "Gati për deklarim" };
  if (m.state === "no_file")
    return { tone: "warning", label: "Gjenero skedarin" };
  if (m.state === "in_progress")
    return { tone: "warning", label: "Paga pa miratuar" };
  return { tone: "neutral", label: "Pa pagë" };
}

function daysHint(m: AtkOverviewMonth): string | null {
  if (m.state === "done") return null;
  if (m.daysLeft === 0) return "sot";
  if (m.daysLeft === 1) return "nesër";
  if (m.daysLeft > 1) return `pas ${m.daysLeft} ditësh`;
  return m.daysLeft === -1 ? "kaloi 1 ditë" : `kaloi ${-m.daysLeft} ditë`;
}

/** A month can be marked once its payroll is approved. */
function canMark(m: AtkOverviewMonth): boolean {
  return (
    m.payrollId != null &&
    (m.state === "done" ||
      m.state === "declared" ||
      m.state === "ready" ||
      m.state === "no_file")
  );
}

function filingText(m: AtkOverviewMonth): string | null {
  const { declaredOn, paidOn } = m.filing;
  if (!declaredOn && !paidOn) return null;
  const parts = [
    declaredOn ? `Deklaruar ${formatSqDate(declaredOn)}` : "Pa deklaruar",
    paidOn ? `paguar ${formatSqDate(paidOn)}` : "pa pagesë",
  ];
  return parts.join(" · ");
}

function FilingButton({ m, today }: { m: AtkOverviewMonth; today: string }) {
  const by = (who: string | null) => (who ? ` · ${who}` : "");
  return (
    <AtkFilingDialog
      payrollId={m.payrollId!}
      monthLabel={payrollMonthLabel(m.year, m.month)}
      today={today}
      minDate={`${m.year}-${String(m.month).padStart(2, "0")}-01`}
      declaredOn={m.filing.declaredOn}
      declaredReference={m.filing.declaredReference}
      declaredSummary={
        m.filing.declaredOn
          ? `${formatSqDate(m.filing.declaredOn)}${m.filing.declaredReference ? ` · ${m.filing.declaredReference}` : ""}${by(m.filing.declaredByLabel)}`
          : null
      }
      paidOn={m.filing.paidOn}
      paidSummary={
        m.filing.paidOn
          ? `${formatSqDate(m.filing.paidOn)}${by(m.filing.paidByLabel)}`
          : null
      }
    />
  );
}

function YearStep(props: {
  year: number;
  enabled: boolean;
  label: string;
  children: React.ReactNode;
}) {
  if (!props.enabled) {
    return (
      <span
        className={cn(NAV_BTN, "pointer-events-none opacity-40")}
        aria-hidden
      >
        {props.children}
      </span>
    );
  }
  return (
    <Link
      href={`/pagat/atk?viti=${props.year}`}
      className={NAV_BTN}
      aria-label={props.label}
    >
      {props.children}
    </Link>
  );
}

function atkHref(id: string) {
  return `/api/payroll/atk-exports/${encodeURIComponent(id)}`;
}

/**
 * Every month of a year against its ATK declaration, server-rendered: the
 * labels depend on today's date and on Albanian month names, so they are fixed
 * here rather than in the browser.
 */
export function AtkOverviewView({
  overview,
  canDownload,
  canRecord,
  today,
}: {
  overview: AtkOverview;
  /** The workbook route asks for payroll.prepare + salaries.full. */
  canDownload: boolean;
  /** Recording a declaration or payment asks for payroll.prepare. */
  canRecord: boolean;
  /** Today in Kosovo, YYYY-MM-DD. */
  today: string;
}) {
  const { months } = overview;
  const ended = months.filter((m) => m.monthEnded);
  const settled = ended.filter((m) => m.state === "done").length;
  const overdue = months.filter((m) => m.overdue);
  const next = [...months]
    .filter((m) => m.state !== "done" && m.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft)[0];
  const money = (v: string | null) =>
    overview.amountsVisible ? formatEur(v) : "—";

  return (
    <div className="-mx-4 md:-mx-6">
      <dl className="grid grid-cols-2 border-b border-line bg-white xl:grid-cols-4">
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Afati i radhës</dt>
          <dd className={cn(STRIP_VALUE, "text-ink-900")}>
            {next ? formatSqDate(next.dueDate) : "—"}
          </dd>
          <dd className="mt-0.5 truncate text-[12px] text-ink-500">
            {next
              ? `${payrollMonthLabel(next.year, next.month)} · ${daysHint(next)}`
              : "Asnjë afat i hapur"}
          </dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Të vonuara</dt>
          <dd
            className={cn(
              STRIP_VALUE,
              overdue.length > 0 ? "text-tone-danger-fg" : "text-ink-900",
            )}
          >
            {overdue.length}
          </dd>
          <dd className="mt-0.5 truncate text-[12px] text-ink-500">
            {overdue.length > 0
              ? overdue
                  .map((m) => payrollMonthNameSq(m.month))
                  .slice(0, 3)
                  .join(", ") + (overdue.length > 3 ? "…" : "")
              : "Asnjë muaj pas afatit"}
          </dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Deklaruar & paguar</dt>
          <dd className={cn(STRIP_VALUE, "text-ink-900")}>
            {settled}
            <span className="text-[13px] font-medium text-ink-400">
              {" "}
              / {ended.length}
            </span>
          </dd>
          <dd className="mt-0.5 truncate text-[12px] text-ink-500">
            muaj të mbyllur në {overview.year}
          </dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Tatim + pension në {overview.year}</dt>
          <dd className={cn(STRIP_VALUE, "text-ink-900")}>
            {overview.amountsVisible ? formatEur(overview.yearTotal) : "—"}
          </dd>
          <dd className="mt-0.5 truncate text-[12px] text-ink-500">
            {overview.amountsVisible
              ? "TAP + pensioni 5% + 5%"
              : "Shumat janë të fshehura për ju"}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2 md:px-6">
        <div className="flex items-center gap-1">
          <YearStep
            year={overview.year - 1}
            enabled={overview.years.some((y) => y < overview.year)}
            label="Viti paraprak"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          </YearStep>
          <span className="min-w-[44px] text-center text-[13px] font-semibold tabular-nums text-ink-900">
            {overview.year}
          </span>
          <YearStep
            year={overview.year + 1}
            enabled={overview.years.some((y) => y > overview.year)}
            label="Viti pasues"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </YearStep>
        </div>
        <p className="flex items-start gap-1.5 text-[12px] text-ink-500 sm:items-center">
          <Info className="mt-px h-3.5 w-3.5 shrink-0 sm:mt-0" aria-hidden />
          Afati për deklarim dhe pagesë është data 15 e muajit pasues. Dorëzimi
          bëhet në EDI të ATK-së; këtu shënohet me dorë. Kontraktorët nuk
          përfshihen.
        </p>
      </div>

      {months.length === 0 ? (
        <p className="border-b border-line bg-white px-4 py-10 text-center text-[13px] text-ink-500 md:px-6">
          {overview.noPayrolls
            ? "Ende nuk ka paga. Muajt shfaqen këtu sapo të llogaritet paga e parë."
            : `Asnjë muaj për t'u deklaruar në ${overview.year}.`}
        </p>
      ) : (
        <>
          {/* Mobile list */}
          <ul className="m-0 list-none divide-y divide-line-soft border-b border-line bg-white p-0 md:hidden">
            {months.map((m) => {
              const mark = stateMark(m);
              const hint = daysHint(m);
              return (
                <li key={m.month} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-ink-900">
                      {payrollMonthLabel(m.year, m.month)}
                    </p>
                    <StatusPill tone={mark.tone}>{mark.label}</StatusPill>
                  </div>
                  <p className="mt-0.5 text-[12px] text-ink-500">
                    Afati {formatSqDate(m.dueDate)}
                    {hint ? ` · ${hint}` : ""}
                    {m.payrollId && overview.amountsVisible
                      ? ` · ${money(m.total)}`
                      : ""}
                  </p>
                  {filingText(m) ? (
                    <p className="mt-0.5 text-[12px] text-ink-700">
                      {filingText(m)}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {canRecord && canMark(m) ? (
                      <FilingButton m={m} today={today} />
                    ) : null}
                    {m.payrollId ? (
                      <Link
                        href={`/pagat/${m.payrollId}`}
                        className={buttonVariants({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        Hap pagën
                      </Link>
                    ) : null}
                    {m.activeExport && canDownload ? (
                      <a
                        href={atkHref(m.activeExport.id)}
                        className={buttonVariants({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden />
                        Skedari ATK
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto bg-white md:block">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className={TH}>Muaji</th>
                  <th className={TH}>Paga</th>
                  <th className={cn(TH, "text-right")}>Punonjës</th>
                  <th className={cn(TH, "text-right")}>TAP</th>
                  <th className={cn(TH, "text-right")}>Pension 5% + 5%</th>
                  <th className={cn(TH, "text-right")}>Gjithsej</th>
                  <th className={TH}>Afati</th>
                  <th className={TH}>Gjendja</th>
                  <th className={TH}>Deklarimi · pagesa</th>
                  <th className={TH}>Skedari ATK</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => {
                  const mark = stateMark(m);
                  const hint = daysHint(m);
                  return (
                    <tr
                      key={m.month}
                      className={cn(
                        "hover:bg-fill-hover",
                        m.overdue && "bg-tone-danger-bg/40",
                      )}
                    >
                      <td className={cn(TD, "font-semibold text-ink-900")}>
                        {m.payrollId ? (
                          <Link
                            href={`/pagat/${m.payrollId}`}
                            className="hover:text-brand-blue hover:underline"
                          >
                            {payrollMonthLabel(m.year, m.month)}
                          </Link>
                        ) : (
                          payrollMonthLabel(m.year, m.month)
                        )}
                      </td>
                      <td className={TD}>
                        {m.payrollStatus ? (
                          <PayrollStatusBadge status={m.payrollStatus} />
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td className={cn(TD, NUM, "text-ink-700")}>
                        {m.payrollId ? m.employeeCount : "—"}
                      </td>
                      <td className={cn(TD, NUM, "text-ink-700")}>
                        {m.payrollId ? money(m.pit) : "—"}
                      </td>
                      <td
                        className={cn(TD, NUM, "text-ink-700")}
                        title={
                          m.payrollId && overview.amountsVisible
                            ? `Punëmarrësi ${money(m.pensionEmployee)} · punëdhënësi ${money(m.pensionEmployer)}`
                            : undefined
                        }
                      >
                        {m.payrollId ? money(m.pensionTotal) : "—"}
                      </td>
                      <td className={cn(TD, NUM, "font-semibold text-ink-900")}>
                        {m.payrollId ? money(m.total) : "—"}
                      </td>
                      <td className={cn(TD, "tabular-nums text-ink-700")}>
                        {formatSqDate(m.dueDate)}
                        {hint ? (
                          <span
                            className={cn(
                              "ml-1.5 text-[12px]",
                              m.overdue
                                ? "text-tone-danger-fg"
                                : m.daysLeft <= 3
                                  ? "text-tone-warning-fg"
                                  : "text-ink-400",
                            )}
                          >
                            {hint}
                          </span>
                        ) : null}
                      </td>
                      <td className={TD}>
                        <StatusPill tone={mark.tone}>{mark.label}</StatusPill>
                      </td>
                      <td className={TD}>
                        <div className="flex items-center gap-2">
                          {canRecord && canMark(m) ? (
                            <FilingButton m={m} today={today} />
                          ) : null}
                          <span className="text-[12.5px] text-ink-700">
                            {filingText(m) ??
                              (canMark(m) ? (
                                ""
                              ) : (
                                <span className="text-ink-400">—</span>
                              ))}
                          </span>
                        </div>
                      </td>
                      <td className={cn(TD, "max-w-[220px]")}>
                        {m.activeExport ? (
                          canDownload ? (
                            <a
                              href={atkHref(m.activeExport.id)}
                              className="inline-flex max-w-full items-center gap-1.5 text-[12.5px] font-medium text-brand-blue hover:underline"
                              title={m.activeExport.filename}
                            >
                              <Download
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden
                              />
                              <span className="truncate">
                                {m.activeExport.filename}
                              </span>
                            </a>
                          ) : (
                            <span className="text-[12.5px] text-ink-500">
                              Gjeneruar
                            </span>
                          )
                        ) : m.payrollId && m.state === "no_file" ? (
                          <Link
                            href={`/pagat/${m.payrollId}`}
                            className="text-[12.5px] font-medium text-brand-blue hover:underline"
                          >
                            Gjenero te paga
                          </Link>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
