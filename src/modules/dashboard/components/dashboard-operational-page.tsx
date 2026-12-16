import { AppSubBar } from "@/components/layout/app-sub-bar";
import {
  SalaryVisibilityProvider,
  SalaryVisibilityToggle,
} from "@/modules/employees/components/salary-visibility";
import { payrollMonthLabel, payrollMonthNameSq } from "@/modules/payroll/helpers/month-label";
import type { DepartmentOptionDto } from "@/modules/employees/types";
import type { DashboardOperationalPayload } from "../types/dashboard-types";
import { daysBetweenUtc } from "../helpers/dashboard-time";
import { DashboardActionCenter, type AtkDeadlineItem } from "../widgets/dashboard-action-center";
import { ActivityLogCard } from "../widgets/activity-log-card";
import { DashboardBrutoTrendCard } from "../widgets/dashboard-trend-card";
import { DashboardEmployeeDistribution } from "../widgets/dashboard-employee-distribution";
import { DashboardFiltersBar } from "../widgets/dashboard-filters-bar";
import {
  DashboardPayrollCollapsedBar,
  DashboardPayrollPanel,
  DashboardPayrollPrompt,
} from "../widgets/dashboard-payroll-panel";
import { PayrollHeroFoldProvider, PayrollHeroFoldSwitch } from "../widgets/payroll-hero-fold";
import { DashboardQuickActions } from "../widgets/dashboard-quick-actions";
import { DashboardKpiCards } from "../widgets/dashboard-summary-cards";
import { DashboardTodayPanel } from "../widgets/dashboard-today-panel";

/**
 * Greeting by KOSOVO local time (the server runs UTC, so raw getHours() is off
 * by 1–2h): 00:01–10:30 Mirëmëngjes · 10:31–18:00 Përshëndetje ·
 * 18:01–24:00 Mirëmbrëma (midnight itself counts as evening).
 */
export function greetingForKosovoTime(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Belgrade",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const m = hour * 60 + minute;

  if (m === 0) return "Mirëmbrëma"; // exactly 00:00
  if (m <= 10 * 60 + 30) return "Mirëmëngjes"; // 00:01–10:30
  if (m <= 18 * 60) return "Përshëndetje"; // 10:31–18:00
  return "Mirëmbrëma"; // 18:01–23:59
}

/** "E enjte · 9 korrik 2026" — Albanian weekday + date eyebrow. */
function albanianDateEyebrow(now: Date): string {
  const weekdayRaw = new Intl.DateTimeFormat("sq-AL", { weekday: "long" }).format(now);
  const weekday = weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1);
  const dateLabel = new Intl.DateTimeFormat("sq-AL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  return `${weekday} · ${dateLabel}`;
}

/**
 * The ATK declaration for a month is due on the 15th of the next month, so the
 * card follows the calendar, not the month on screen: 1–15 December shows
 * November's declaration; after it is marked filed, December's (15 January).
 * An unfiled one past its 15th stays, as overdue. See `atkFocus`.
 */
function buildAtkDeadline(data: DashboardOperationalPayload, now: Date): AtkDeadlineItem | null {
  const atk = data.atk;
  if (!atk) return null;
  const due = new Date(atk.dueIso);
  const daysLeft = daysBetweenUtc(now, due);
  const period = payrollMonthLabel(atk.year, atk.month);
  const dueLabel = `15 ${payrollMonthNameSq(due.getUTCMonth() + 1)}`;
  const href = atk.payrollId ? `/pagat/${atk.payrollId}` : "/pagat";

  if (atk.overdue) {
    const late = -daysLeft;
    return {
      title: `Deklarata ATK për ${period} ka kaluar afatin`,
      detail: `Afati ishte ${dueLabel} (${late === 1 ? "1 ditë më parë" : `${late} ditë më parë`}). Dorëzojeni dhe shënojeni si të deklaruar te Pagat.`,
      severity: "critical",
      href,
    };
  }

  const remaining =
    daysLeft === 0 ? "Sot është dita e fundit" : daysLeft === 1 ? "1 ditë e mbetur" : `${daysLeft} ditë të mbetura`;
  return {
    title: `Deklarata ATK për ${period} skadon më ${dueLabel}`,
    detail: `${remaining} për deklarimin dhe pagesën e tatimit dhe kontributeve.`,
    severity: daysLeft <= 3 ? "critical" : daysLeft <= 7 ? "warning" : "info",
    href,
  };
}

/**
 * The dashboard reads in bands, most decisive first: the run you are in the
 * middle of, then the queue of things asking for a decision, then the trends
 * that explain both.
 *
 * Everything that prints money sits inside `SalaryVisibilityProvider`, so the
 * "Fshih pagat" switch the employee list already offers covers the page with the
 * largest figures in the product too.
 */
export function DashboardOperationalPage(props: {
  data: DashboardOperationalPayload;
  departments: DepartmentOptionDto[];
  userDisplayName?: string | null;
  /** Remembered hero fold, read from the cookie so the first paint is right. */
  payrollHeroCollapsed?: boolean;
}) {
  const { data, departments } = props;

  const now = new Date();
  const firstName = props.userDisplayName?.trim().split(/\s+/)[0] || null;
  const greeting = greetingForKosovoTime(now);
  const atkDeadline = buildAtkDeadline(data, now);
  const hasPayroll = data.payroll.payrollId != null && data.payroll.status != null;

  return (
    <SalaryVisibilityProvider>
      <AppSubBar
        flush
        eyebrow={albanianDateEyebrow(now)}
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        actions={
          <>
            <DashboardFiltersBar departments={departments} filters={data.filters} />
            <SalaryVisibilityToggle />
            <DashboardQuickActions />
          </>
        }
      />

      {/* The figures that qualify everything below, as one full-bleed strip. */}
      <DashboardKpiCards
        summary={data.summary}
        metrics={data.costMetrics}
        movement={data.movement}
        month={data.filters.month}
        layout="wide"
      />

      <div className="flex flex-col gap-4 pb-24 pt-4 md:pb-8">
        {/* 1 — the run. Until a payroll exists there is nothing to report, so the
            panel gives way to a one-line prompt; once it does, it can still be
            folded down to a strip. Both arrangements are rendered here, on the
            server; the client only chooses between them. */}
        {hasPayroll ? (
          <PayrollHeroFoldProvider defaultCollapsed={props.payrollHeroCollapsed ?? false}>
            <PayrollHeroFoldSwitch
              expanded={
                <DashboardPayrollPanel
                  payroll={data.payroll}
                  metrics={data.costMetrics}
                  activeEmployeeCount={data.summary.activeEmployees}
                  atkDeadline={atkDeadline}
                />
              }
              collapsed={<DashboardPayrollCollapsedBar payroll={data.payroll} />}
            />
          </PayrollHeroFoldProvider>
        ) : (
          <DashboardPayrollPrompt
            year={data.filters.year}
            month={data.filters.month}
            atkDeadline={atkDeadline}
          />
        )}

        {/* 2 — what is asking for a decision, and today beside it. On phones it
            comes first: there the dashboard is opened to act, not to read. */}
        <div className="order-first grid grid-cols-1 items-start gap-4 sm:order-none lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <DashboardActionCenter
            alerts={data.alerts}
            leavePending={data.leavePending}
            today={data.leaveToday}
            contractExpiries={data.contractExpiries}
            atkDeadline={atkDeadline}
            pendingLeaveTotal={data.summary.leaveRequestsPending}
            expiringContractsTotal={data.summary.contractsExpiring}
          />
          <DashboardTodayPanel today={data.today} contractor={data.contractor} />
        </div>

        {/* 3 — the trend */}
        <DashboardBrutoTrendCard metrics={data.costMetrics} year={data.filters.year} />

        {/* 4 — the workforce behind the cost */}
        <DashboardEmployeeDistribution
          distribution={data.distribution}
          movement={data.movement}
          year={data.filters.year}
        />

        <ActivityLogCard entries={data.timeline} />
      </div>
    </SalaryVisibilityProvider>
  );
}
