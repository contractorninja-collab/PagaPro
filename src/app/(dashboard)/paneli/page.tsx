import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DashboardOperationalPage } from "@/modules/dashboard/components/dashboard-operational-page";
import { PAYROLL_HERO_COOKIE } from "@/modules/dashboard/helpers/dashboard-cookies";
import { loadDashboardOperationalData } from "@/modules/dashboard/services/dashboard-data-service";
import { parseDashboardFilters } from "@/modules/dashboard/helpers/dashboard-time";
import { listDepartmentsForCompany } from "@/modules/employees/services/employee-service";
import { requireCompanyContextPage } from "@/server/company-context";
import { canSeeSalaryAggregates } from "@/server/salary-redaction";
import { prisma } from "@/lib/prisma";
import { redactDashboardPayload } from "@/server/salary-redaction";
import { loadDailyTasksView } from "@/modules/tasks/services/daily-tasks-loader";

export const metadata: Metadata = {
  title: "Paneli",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PaneliPage({ searchParams }: Props) {
  const context = await requireCompanyContextPage();
  const { companyId, user } = context;
  const sp = await searchParams;
  const filters = parseDashboardFilters(sp);
  // Presentation preference only — never trusted for anything, so an absent or
  // junk value simply means "expanded".
  const payrollHeroCollapsed = (await cookies()).get(PAYROLL_HERO_COOKIE)?.value === "1";

  try {
    const [departments, rawData, confidentialCount] = await Promise.all([
      listDepartmentsForCompany(companyId),
      loadDashboardOperationalData(companyId, filters),
      prisma.employee.count({ where: { companyId, salaryConfidential: true } }),
    ]);
    // The loader is viewer-free (and request-cached); the viewer's tier is
    // applied here, at the page seam.
    // The task list must never take Paneli down with it.
    const loaded = await loadDailyTasksView({ companyId, data: rawData }).catch((err) => {
      console.error("[pagapro] PaneliPage: tasks failed", err);
      return null;
    });
    // ATK amounts are company-wide salary aggregates: same rule as the ATK page.
    const showAmounts = canSeeSalaryAggregates(
      { salaryAccess: context.salaryAccess },
      { anyConfidential: confidentialCount > 0 },
    );
    const tasks =
      loaded && !showAmounts
        ? { ...loaded, tasks: loaded.tasks.map((t) => ({ ...t, amountLine: undefined })) }
        : loaded;
    const data = redactDashboardPayload(rawData, { salaryAccess: context.salaryAccess }, {
      anyConfidential: confidentialCount > 0,
    });
    // `phone-touch`: the filter, "Fshih pagat", list toggles and feed tabs reach 40px on phones.
    return (
      <div className="phone-touch">
        <DashboardOperationalPage
          data={data}
          departments={departments}
          userDisplayName={user.displayName}
          payrollHeroCollapsed={payrollHeroCollapsed}
          tasks={tasks}
          canActOnTasks={context.role !== "READ_ONLY"}
        />
      </div>
    );
  } catch (err) {
    console.error("[pagapro] PaneliPage: load failed", err);
    return (
      <div className="mx-auto max-w-xl space-y-4 py-12">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Paneli</h1>
        <p className="text-sm leading-relaxed text-destructive">
          Nuk mund të ngarkohen të dhënat operative. Verifikoni databazën dhe migrimet:{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">npx prisma migrate deploy</code>
        </p>
      </div>
    );
  }
}
