import Link from "next/link";
import type { PayrollPeriodStatus } from "@prisma/client";
import { ArrowRight, Clock, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatEur } from "@/modules/employees/components/employees-labels";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import type { DashboardPayrollSlice } from "../types/dashboard-types";
import type { DashboardCostMetrics } from "../services/dashboard-metrics-service";
import type { AtkDeadlineItem } from "./dashboard-action-center";
import { payrollPromptCopy } from "../helpers/payroll-period-alerts";
import { PayrollHeroFoldToggle } from "./payroll-hero-fold";
import { PAYROLL_STATUS_LABELS_SQ } from "../helpers/dashboard-labels";

/** Status pill tones on the light variant-D surface. */
const PILL: Record<PayrollPeriodStatus, { chip: string; dot: string }> = {
  DRAFT: { chip: "bg-tone-warning-bg text-tone-warning-fg", dot: "bg-tone-warning-dot" },
  REVIEWED: { chip: "bg-tone-info-bg text-tone-info-fg", dot: "bg-brand-blue" },
  APPROVED: { chip: "bg-tone-success-bg text-tone-success-fg", dot: "bg-tone-success-dot" },
  LOCKED: { chip: "bg-brand-navy text-white", dot: "" },
  ARCHIVED: { chip: "bg-fill text-ink-500", dot: "bg-ink-400" },
};

const STAGE_ORDER: PayrollPeriodStatus[] = ["DRAFT", "REVIEWED", "APPROVED", "LOCKED"];

/** Shared by the full panel and the folded strip, so the two never disagree. */
function StatusPill({ status }: { status: PayrollPeriodStatus | null }) {
  const pill = status ? PILL[status] : null;
  if (!status || !pill) {
    return (
      <span className="inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full bg-fill px-2 text-[11.5px] font-medium text-ink-500">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-400" aria-hidden />
        Pa payroll
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium",
        pill.chip,
      )}
    >
      {status === "LOCKED" ? (
        <Lock className="h-[11px] w-[11px]" strokeWidth={2.5} aria-hidden />
      ) : (
        <span className={cn("h-1.5 w-1.5 rounded-full", pill.dot)} aria-hidden />
      )}
      {PAYROLL_STATUS_LABELS_SQ[status]}
    </span>
  );
}

const BOX = "rounded-lg border border-line bg-white";
const BTN_PRIMARY =
  "inline-flex h-7 shrink-0 items-center gap-1 rounded-btn bg-brand-blue px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-brand-blue-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";
const BTN_SECONDARY =
  "inline-flex h-7 shrink-0 items-center gap-1 rounded-btn border border-line-strong bg-white px-3 text-[12.5px] font-medium text-ink-700 transition-colors hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

function continueLabel(status: PayrollPeriodStatus | null): string {
  return status === "LOCKED" || status === "ARCHIVED" ? "Shiko payroll-in" : "Vazhdo ciklin";
}

/**
 * The panel folded down to one line: month, stage and the gross total. Still
 * server-rendered, so the figure is formatted exactly as everywhere else.
 */
export function DashboardPayrollCollapsedBar({ payroll }: { payroll: DashboardPayrollSlice }) {
  const hasPayroll = payroll.payrollId != null && payroll.status != null;
  return (
    <section
      aria-labelledby="dashboard-payroll-hero-title"
      className={cn(BOX, "flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1.5")}
    >
      <h2 id="dashboard-payroll-hero-title" className="text-[13px] font-semibold text-ink-900">
        Cikli i pagës · {payrollMonthLabel(payroll.year, payroll.month)}
      </h2>
      <StatusPill status={payroll.status} />
      <p className="text-[13px] font-semibold text-ink-900 tabular-nums">
        <MaskedAmount value={formatEur(payroll.totals.grossSalary)} />
        <span className="ml-1 text-[11.5px] font-normal text-ink-500">bruto</span>
      </p>
      <div className="ml-auto flex items-center gap-1.5">
        <Link href={hasPayroll ? `/pagat/${payroll.payrollId}` : "/pagat"} className={BTN_SECONDARY}>
          {continueLabel(payroll.status)}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <PayrollHeroFoldToggle />
      </div>
    </section>
  );
}

function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("sq-AL", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(iso),
  );
}

/**
 * The payroll run — the object this whole product exists to produce, so it leads
 * the page. The stage rail is driven by the stored `reviewedAt` / `approvedAt` /
 * `lockedAt` timestamps, so it reports what actually happened and when.
 */
/**
 * Before a payroll exists there is nothing to report, so the panel collapses to
 * a single line.
 */
export function DashboardPayrollPrompt({
  year,
  month,
}: {
  year: number;
  month: number;
  /** Kept for callers; the ATK deadline has its own card. */
  atkDeadline?: AtkDeadlineItem | null;
}) {
  const copy = payrollPromptCopy(year, month, new Date());
  return (
    <section
      aria-labelledby="dashboard-payroll-prompt-title"
      className={cn(BOX, "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5")}
    >
      <div className="min-w-0">
        <h2 id="dashboard-payroll-prompt-title" className="text-[13px] font-semibold text-ink-900">
          {copy.title}
        </h2>
        <p className={cn("text-[12px]", copy.urgent ? "text-tone-warning-fg" : "text-ink-500")}>
          {copy.detail}
        </p>
      </div>
      <Link href="/pagat" className={copy.urgent ? BTN_PRIMARY : BTN_SECONDARY}>
        Krijo payroll
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </section>
  );
}

export function DashboardPayrollPanel({
  payroll,
  metrics,
  activeEmployeeCount,
  atkDeadline,
}: {
  payroll: DashboardPayrollSlice;
  /** Null when the viewer may not see cost aggregates. */
  metrics: DashboardCostMetrics | null;
  activeEmployeeCount: number;
  atkDeadline?: AtkDeadlineItem | null;
}) {
  const label = payrollMonthLabel(payroll.year, payroll.month);
  const hasPayroll = payroll.payrollId != null && payroll.status != null;
  const employeesOutsideCycle = Math.max(0, activeEmployeeCount - payroll.employeeCount);

  const reachedIndex = payroll.status ? STAGE_ORDER.indexOf(payroll.status) : -1;
  // ARCHIVED sits past the rail; treat it as fully complete.
  const reached = payroll.status === "ARCHIVED" ? STAGE_ORDER.length - 1 : reachedIndex;

  const stampFor: Record<PayrollPeriodStatus, string | null> = {
    DRAFT: null,
    REVIEWED: shortDate(payroll.reviewedAtIso),
    APPROVED: shortDate(payroll.approvedAtIso),
    LOCKED: shortDate(payroll.lockedAtIso),
    ARCHIVED: null,
  };

  const mom = metrics?.momEmployerCostPct ?? null;

  return (
    <section aria-labelledby="dashboard-payroll-hero-title" className={BOX}>
      <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-1.5">
        <h2 id="dashboard-payroll-hero-title" className="text-[13px] font-semibold text-ink-900">
          <span className="hidden sm:inline">Cikli i pagës · </span>
          {label}
        </h2>
        <StatusPill status={payroll.status} />
        <div className="ml-auto flex items-center gap-3 text-[12px]">
          <Link href="/pagat" className="text-ink-500 transition-colors hover:text-brand-blue">
            Të gjitha pagat
          </Link>
          {hasPayroll ? (
            <Link
              href={`/pagat/${payroll.payrollId}`}
              className="hidden text-ink-500 transition-colors hover:text-brand-blue sm:inline"
            >
              Gjenero eksporte
            </Link>
          ) : null}
          <PayrollHeroFoldToggle />
        </div>
      </header>

      <div
        id="dashboard-payroll-hero-body"
        className="grid gap-x-8 gap-y-4 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="font-display text-[24px] font-bold leading-none text-ink-900 tabular-nums">
              <MaskedAmount value={formatEur(payroll.totals.grossSalary)} />
            </p>
            {mom != null ? (
              <p
                className={cn(
                  "text-[12px] font-medium",
                  mom > 0 ? "text-tone-warning-fg" : mom < 0 ? "text-tone-success-fg" : "text-ink-500",
                )}
              >
                {mom === 0 ? (
                  "Pa ndryshim"
                ) : (
                  <>
                    {mom > 0 ? "▲" : "▼"}{" "}
                    <span className="tabular-nums">{Math.abs(mom).toFixed(1)}%</span>
                  </>
                )}
                <span className="ml-1 font-normal text-ink-500">kundrejt muajit të kaluar</span>
              </p>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] text-ink-500">
            Bruto totale · {payroll.employeeCount} punonjës
            {hasPayroll && employeesOutsideCycle > 0 ? (
              <span className="text-tone-warning-fg">
                {" "}
                · {employeesOutsideCycle} pa u përfshirë në këtë cikël
              </span>
            ) : null}
          </p>

          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <div>
              <dt className="text-[11.5px] text-ink-500">Neto</dt>
              <dd className="text-[14px] font-semibold text-ink-900 tabular-nums">
                <MaskedAmount value={formatEur(payroll.totals.netPay)} />
              </dd>
            </div>
            <div>
              <dt className="text-[11.5px] text-ink-500">Kosto punëdhënësi</dt>
              <dd className="text-[14px] font-semibold text-ink-900 tabular-nums">
                <MaskedAmount value={formatEur(payroll.totals.employerTotalCost)} />
              </dd>
            </div>
            {metrics != null && metrics.ytd.months > 0 ? (
              <div>
                <dt className="text-[11.5px] text-ink-500">
                  Kosto {payroll.year} ({metrics.ytd.months} muaj)
                </dt>
                <dd className="text-[14px] font-semibold text-ink-900 tabular-nums">
                  <MaskedAmount value={formatEur(metrics.ytd.employerCost)} />
                </dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-3">
          <ol className="flex items-stretch gap-1.5" aria-label="Ecuria e ciklit të pagës">
            {STAGE_ORDER.map((stage, idx) => {
              const done = reached >= idx && hasPayroll;
              const isCurrent = reached === idx && hasPayroll;
              const stamp = stampFor[stage];
              return (
                <li key={stage} className="min-w-0 flex-1" aria-current={isCurrent ? "step" : undefined}>
                  <div
                    className={cn("h-1 rounded-full", done ? "bg-brand-blue" : "bg-fill")}
                    aria-hidden
                  />
                  <p
                    className={cn(
                      "mt-1.5 truncate text-[11.5px]",
                      isCurrent
                        ? "font-semibold text-ink-900"
                        : done
                          ? "font-medium text-ink-700"
                          : "text-ink-400",
                    )}
                  >
                    {PAYROLL_STATUS_LABELS_SQ[stage]}
                  </p>
                  <p className="h-4 truncate text-[11px] text-ink-500 tabular-nums">{stamp ?? ""}</p>
                </li>
              );
            })}
          </ol>

          <div className="flex flex-wrap items-center gap-2">
            {atkDeadline ? (
              <p
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-1.5 text-[12px]",
                  atkDeadline.severity === "critical"
                    ? "text-tone-danger-fg"
                    : atkDeadline.severity === "warning"
                      ? "text-tone-warning-fg"
                      : "text-ink-500",
                )}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="min-w-0">{atkDeadline.title}</span>
              </p>
            ) : (
              <span className="flex-1" />
            )}
            <Link href={hasPayroll ? `/pagat/${payroll.payrollId}` : "/pagat"} className={BTN_PRIMARY}>
              {hasPayroll ? continueLabel(payroll.status) : "Krijo payroll për muajin"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function DashboardPayrollPanelSkeleton() {
  return (
    <div aria-hidden className={cn(BOX, "p-4")}>
      <div className="mb-4 flex items-center justify-between">
        <div className="h-3 w-40 animate-pulse rounded bg-fill" />
        <div className="h-5 w-20 animate-pulse rounded-full bg-fill" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="h-6 w-40 animate-pulse rounded bg-fill" />
          <div className="mt-2 h-3 w-32 animate-pulse rounded bg-fill" />
        </div>
        <div className="flex gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-1 flex-1 animate-pulse rounded-full bg-fill" />
          ))}
        </div>
      </div>
    </div>
  );
}
