import { AppSubBar } from "@/components/layout/app-sub-bar";
import {
  SalaryVisibilityProvider,
  SalaryVisibilityToggle,
} from "@/modules/employees/components/salary-visibility";
import type { DepartmentOptionDto } from "@/modules/employees/types";
import type { DashboardOperationalPayload } from "../types/dashboard-types";
import { buildAtkDeadline } from "../helpers/atk-deadline";
import { DailyTasksPanel } from "@/modules/tasks/components/daily-tasks-panel";
import type { DailyTasksView } from "@/modules/tasks/types";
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
  /** "Sot për ty"; null when it failed to load (the rest of Paneli still renders). */
  tasks: DailyTasksView | null;
  /** READ_ONLY members see the list but cannot snooze or dismiss. */
  canActOnTasks: boolean;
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
          <DailyTasksPanel view={props.tasks} canAct={props.canActOnTasks} />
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
