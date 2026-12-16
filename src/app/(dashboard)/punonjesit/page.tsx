import type { Metadata } from "next";
import { EmployeesFilters, type EmployeesFilterValues } from "@/modules/employees/components/employees-filters";
import { EmployeesPageClient } from "@/modules/employees/components/employees-page-client";
import type { EmployeeFiltersDto } from "@/modules/employees/types";
import { getEmployeesPageData } from "@/modules/employees/services/employee-service";
import { isTimeClockEnabled } from "@/modules/timeclock/services/timeclock-entitlement";
import { requireCompanyContextPage } from "@/server/company-context";
import type { SubNavTab } from "@/components/layout/sub-nav-tabs";
import { countOpenTerminations } from "@/modules/terminations/services/termination-queries";
import { getHoursThisMonth, getLeaverCases } from "@/modules/employees/services/employee-list-extras";
import { contractEndState } from "@/modules/employees/helpers/employee-list-views";
import type { EmployeesListView } from "@/modules/employees/components/employees-table";
import type { ContractorHoursMap, LeaverCaseMap } from "@/modules/employees/types";
import { TERMINATION_TYPE_LABELS } from "@/modules/terminations/types";

export const metadata: Metadata = {
  title: "Punonjësit",
};

// "ALL" is not a status — it lifts the default hiding of leavers.
const STATUSES = new Set(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED", "ALL"]);
const TYPES = new Set(["EMPLOYEE", "CONTRACTOR"]);

function first(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

export default async function PunonjesitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;

  const sp = await searchParams;
  const q = first(sp.q);
  const statusRaw = first(sp.status);
  const employmentTypeRaw = first(sp.employmentType);
  const departmentId = first(sp.departmentId);
  const documentsMissing = first(sp.documentsMissing) === "1";

  const filters: EmployeeFiltersDto = {
    search: q || undefined,
    status: STATUSES.has(statusRaw) ? (statusRaw as EmployeeFiltersDto["status"]) : "",
    employmentType: TYPES.has(employmentTypeRaw) ? (employmentTypeRaw as EmployeeFiltersDto["employmentType"]) : "",
    departmentId: departmentId || "",
    documentsMissing: documentsMissing || undefined,
  };

  let data;
  try {
    data = await getEmployeesPageData(companyId, filters, { salaryAccess: context.salaryAccess });
  } catch (err) {
    console.error("[pagapro] PunonjesitPage: getEmployeesPageData failed", err);
    return (
      <div className="mx-auto max-w-xl py-12">
        <p className="text-sm font-medium text-destructive">
          Nuk mund të lexohen punonjësit. Verifikoni databazën dhe ekzekutoni{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">npx prisma migrate deploy</code>.
        </p>
      </div>
    );
  }

  /**
   * Kontraktorët and Ish-punonjësit get their own columns and filters. The
   * extra filters narrow the already-scoped rows here rather than in the
   * shared query: they depend on data (departure cases, expiry windows) only
   * these two views load.
   */
  const view: EmployeesListView =
    filters.status === "TERMINATED"
      ? "leavers"
      : filters.employmentType === "CONTRACTOR"
        ? "contractors"
        : "default";
  const basis = ["MONTHLY", "HOURLY"].includes(first(sp.basis)) ? first(sp.basis) : "";
  const contract = ["skadon", "paafat"].includes(first(sp.kontrata)) ? first(sp.kontrata) : "";
  const leaveType = Object.hasOwn(TERMINATION_TYPE_LABELS, first(sp.largimi)) ? first(sp.largimi) : "";
  const leaveYear = /^\d{4}$/.test(first(sp.viti)) ? first(sp.viti) : "";
  const todayIso = new Date().toISOString();
  const timeClockEnabled = await isTimeClockEnabled(companyId);

  let employees = data.employees;
  let hoursById: ContractorHoursMap | undefined;
  let leaverCases: LeaverCaseMap | undefined;
  let leaveYears: number[] = [];

  // Contract term applies to everyone still here (the Dokumentet menu's
  // "Kontrata që skadojnë" lands on the default view with kontrata=skadon).
  if (view !== "leavers") {
    if (contract === "paafat") employees = employees.filter((e) => !e.contractEndDate);
    if (contract === "skadon") {
      employees = employees
        .filter((e) => {
          const k = contractEndState(e.contractEndDate, todayIso).kind;
          return k === "soon" || k === "expired";
        })
        // Soonest (or longest overdue) first.
        .sort((a, b) => (a.contractEndDate ?? "").localeCompare(b.contractEndDate ?? ""));
    }
  }

  if (view === "contractors") {
    if (basis) {
      employees = employees.filter((e) => (e.compensationBasis === "HOURLY_GROSS") === (basis === "HOURLY"));
    }
    if (timeClockEnabled) {
      hoursById = await getHoursThisMonth(
        companyId,
        employees.filter((e) => e.compensationBasis === "HOURLY_GROSS").map((e) => e.id),
      ).catch(() => ({}));
    }
  } else if (view === "leavers") {
    leaverCases = await getLeaverCases(companyId, employees.map((e) => e.id)).catch(() => ({}));
    const cases = leaverCases;
    const leftOn = (id: string, fallback: string | null) => cases[id]?.terminationDate ?? fallback;
    leaveYears = [
      ...new Set(
        employees
          .map((e) => leftOn(e.id, e.terminationDate))
          .filter((d): d is string => Boolean(d))
          .map((d) => new Date(d).getUTCFullYear()),
      ),
    ].sort((a, b) => b - a);
    if (leaveType) employees = employees.filter((e) => cases[e.id]?.type === leaveType);
    if (leaveYear) {
      employees = employees.filter((e) => {
        const d = leftOn(e.id, e.terminationDate);
        return d ? String(new Date(d).getUTCFullYear()) === leaveYear : false;
      });
    }
    // Most recent departures first — the order HR looks for them in.
    employees = [...employees].sort((a, b) =>
      (leftOn(b.id, b.terminationDate) ?? "").localeCompare(leftOn(a.id, a.terminationDate) ?? ""),
    );
  }

  const defaults: EmployeesFilterValues = {
    q,
    status: filters.status ?? "",
    employmentType: filters.employmentType ?? "",
    departmentId: filters.departmentId ?? "",
    documentsMissing,
    basis,
    contract,
    leaveType,
    leaveYear,
  };

  /**
   * Each stat card is a filter. Building its href from the *current* query
   * means clicking one narrows the view instead of discarding the search or
   * department the user already picked — and clicking the active card clears
   * just that dimension.
   */
  function cardHref(patch: { status?: string; employmentType?: string; documentsMissing?: boolean }) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (filters.departmentId) params.set("departmentId", filters.departmentId);

    const status = "status" in patch ? patch.status : filters.status;
    const type = "employmentType" in patch ? patch.employmentType : filters.employmentType;
    const docs = "documentsMissing" in patch ? patch.documentsMissing : documentsMissing;

    if (status) params.set("status", status);
    if (type) params.set("employmentType", type);
    if (docs) params.set("documentsMissing", "1");

    const qs = params.toString();
    return qs ? `/punonjesit?${qs}` : "/punonjesit";
  }

  const activeStatus = filters.status ?? "";
  const unfiltered = !activeStatus && !filters.employmentType && !documentsMissing;
  const hint = (active: boolean) =>
    active ? "Filtri aktiv — kliko për ta hequr" : "Kliko për të filtruar";
  const openTerminations = await countOpenTerminations(companyId).catch(() => 0);

  const tabs: SubNavTab[] = [
    {
      key: "total",
      label: "Të gjithë",
      count: data.counts.total,
      href: cardHref({ status: "", employmentType: "", documentsMissing: false }),
      active: unfiltered,
      title: unfiltered ? "E gjithë lista" : "Kliko për të pastruar filtrat",
    },
    {
      key: "active",
      label: "Aktivë",
      count: data.counts.active,
      href: cardHref({ status: activeStatus === "ACTIVE" ? "" : "ACTIVE" }),
      active: activeStatus === "ACTIVE",
      title: hint(activeStatus === "ACTIVE"),
    },
    {
      key: "onLeave",
      label: "Në pushim",
      count: data.counts.onLeave,
      href: cardHref({ status: activeStatus === "ON_LEAVE" ? "" : "ON_LEAVE" }),
      active: activeStatus === "ON_LEAVE",
      title: hint(activeStatus === "ON_LEAVE"),
    },
    {
      key: "contractors",
      label: "Kontraktorët",
      count: data.counts.contractors,
      href: cardHref({ employmentType: filters.employmentType === "CONTRACTOR" ? "" : "CONTRACTOR" }),
      active: filters.employmentType === "CONTRACTOR",
      title: hint(filters.employmentType === "CONTRACTOR"),
    },
    {
      key: "documentsMissing",
      label: "Dokumente mungojnë",
      count: data.counts.documentsMissing,
      warn: data.counts.documentsMissing > 0,
      href: cardHref({ documentsMissing: !documentsMissing }),
      active: documentsMissing,
      title: hint(documentsMissing),
    },
    {
      key: "terminated",
      label: "Ish-punonjësit",
      count: data.counts.terminated,
      href: cardHref({ status: activeStatus === "TERMINATED" ? "" : "TERMINATED" }),
      active: activeStatus === "TERMINATED",
      title: hint(activeStatus === "TERMINATED"),
    },
    {
      key: "largimet",
      label: "Largimet",
      count: openTerminations > 0 ? `${openTerminations} hapur` : null,
      href: "/largimet",
      active: false,
    },
  ];

  return (
    <EmployeesPageClient
      employees={employees}
      view={view}
      todayIso={todayIso}
      showContractEnd={view === "default" && contract !== ""}
      hoursById={hoursById}
      leaverCases={leaverCases}
      counts={data.counts}
      departments={data.departments}
      jobTitles={data.jobTitles}
      tabs={tabs}
      hiddenTerminated={
        activeStatus === "" && data.counts.terminated > 0 ? data.counts.terminated : 0
      }
      showAllHref={cardHref({ status: "ALL" })}
      filters={
        <EmployeesFilters
          departments={data.departments}
          defaults={defaults}
          view={view}
          leaveYears={leaveYears}
        />
      }
      timeClockEnabled={timeClockEnabled}
    />
  );
}
