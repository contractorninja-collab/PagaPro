import type { Metadata } from "next";
import { LargimetWorkspaceClient } from "@/modules/terminations/components/largimet-workspace-client";
import type {
  TerminationCaseDetail,
  TerminationCaseListItem,
} from "@/modules/terminations/components/largimet-workspace-client";
import type { TerminationEmployeeOption } from "@/modules/terminations/components/termination-dialogs";
import { computeTerminationProgress } from "@/modules/terminations/helpers/termination-progress";
import {
  getTerminationDetailBundle,
  getUnusedAnnualLeaveForTermination,
  listEmployeesForTerminationPicker,
  listTerminationsForCompany,
} from "@/modules/terminations/services/termination-queries";
import { requireCompanyContextPage } from "@/server/company-context";

export const metadata: Metadata = {
  title: "Largimet",
};

function first(sp: Record<string, string | string[] | undefined>, key: string): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return typeof v === "string" ? v : "";
}

export default async function LargimetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;
  const sp = await searchParams;
  const requested = first(sp, "rasti") || null;

  let cases: TerminationCaseListItem[];
  let employees: TerminationEmployeeOption[];
  let detail: TerminationCaseDetail | null = null;
  let selectedId: string | null;
  try {
    const [rows, pickerRows] = await Promise.all([
      listTerminationsForCompany(companyId, {}),
      listEmployeesForTerminationPicker(companyId),
    ]);

    const items = rows.map((r) => {
      const progress = computeTerminationProgress(r);
      return {
        id: r.id,
        employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
        initials: `${r.employee.firstName?.[0] ?? ""}${r.employee.lastName?.[0] ?? ""}`.toUpperCase(),
        type: r.type,
        status: r.status,
        lastWorkingDay: r.lastWorkingDay.toISOString(),
        progress: {
          done: progress.done,
          total: progress.total,
          next: progress.next,
          closed: progress.closed,
        },
      };
    });
    // Open cases first (soonest last day on top), then closed ones, newest first.
    const open = items
      .filter((c) => !c.progress.closed)
      .sort((a, b) => a.lastWorkingDay.localeCompare(b.lastWorkingDay));
    const closed = items.filter((c) => c.progress.closed);
    cases = [...open, ...closed];

    employees = pickerRows.map((e) => ({
      id: e.id,
      firstName: e.firstName,
      lastName: e.lastName,
      personalId: e.personalId,
      jobTitle: e.jobTitle,
      hireDate: e.hireDate.toISOString(),
    }));

    selectedId = requested ?? cases[0]?.id ?? null;
    if (selectedId) {
      const bundle = await getTerminationDetailBundle(companyId, selectedId, {
        salaryAccess: context.salaryAccess,
      });
      if (bundle) {
        const unusedLeave = await getUnusedAnnualLeaveForTermination(
          companyId,
          bundle.termination.employeeId,
          bundle.termination.lastWorkingDay,
        );
        detail = JSON.parse(JSON.stringify({ ...bundle, unusedLeave })) as TerminationCaseDetail;
      }
    }
  } catch (err) {
    console.error("[pagapro] LargimetPage load failed", err);
    return (
      <div className="mx-auto max-w-xl py-12">
        <p className="text-sm text-destructive">Nuk mund të ngarkohen largimet.</p>
      </div>
    );
  }

  return (
    <LargimetWorkspaceClient
      cases={cases}
      selectedId={selectedId}
      explicitSelection={requested != null}
      detail={detail}
      employees={employees}
    />
  );
}
