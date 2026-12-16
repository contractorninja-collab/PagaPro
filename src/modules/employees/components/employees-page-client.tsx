"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Fragment, useEffect, useRef, useState } from "react";
import { MoreVertical, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { useCan } from "@/components/layout/capability-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PhoneFab } from "@/components/layout/phone-fab";
import { Skeleton } from "@/components/ui/skeleton";
import { SubNavTabs, type SubNavTab } from "@/components/layout/sub-nav-tabs";
import { getEmployeeDetailAction } from "@/modules/employees/actions/employee-actions";
import type {
  ContractorHoursMap,
  LeaverCaseMap,
  DepartmentOptionDto,
  EmployeeCountsDto,
  EmployeeDetailDto,
  EmployeeListRowDto,
  JobTitleOptionDto,
} from "@/modules/employees/types";
import { EmployeeFormSheet } from "@/modules/employees/components/employee-form-sheet";
import { EmployeeImportDialog } from "@/modules/employees/components/employee-import-dialog";
import { EmployeesTable, type EmployeesListView } from "@/modules/employees/components/employees-table";
import {
  SalaryVisibilityProvider,
  SalaryVisibilityToggle,
} from "@/modules/employees/components/salary-visibility";

function rosterSummary(c: EmployeeCountsDto): string {
  const parts = [`${c.active} aktivë`];
  if (c.onLeave > 0) parts.push(`${c.onLeave} në pushim`);
  if (c.contractors > 0) parts.push(`${c.contractors} kontraktorë`);
  return parts.join(" · ");
}

export function EmployeesPageClient(props: {
  employees: EmployeeListRowDto[];
  counts: EmployeeCountsDto;
  tabs: SubNavTab[];
  departments: DepartmentOptionDto[];
  jobTitles: JobTitleOptionDto[];
  filters?: ReactNode;
  /** Leavers kept out of the default view — stated, never silently dropped. */
  hiddenTerminated?: number;
  showAllHref?: string;

  timeClockEnabled?: boolean;
  view?: EmployeesListView;
  todayIso?: string;
  /** Default view filtered by contract term: show "Kontrata deri" instead of "Punësuar". */
  showContractEnd?: boolean;
  hoursById?: ContractorHoursMap;
  leaverCases?: LeaverCaseMap;
}) {
  const {
    employees,
    tabs,
    departments,
    jobTitles,
    filters,
    hiddenTerminated = 0,
    showAllHref = "/punonjesit?status=ALL",
  } = props;
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [editId, setEditId] = useState<string | undefined>();
  const [detail, setDetail] = useState<EmployeeDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const editFetchGeneration = useRef(0);

  const openCreate = () => {
    editFetchGeneration.current += 1;
    setLoadingDetail(false);
    setMode("create");
    setEditId(undefined);
    setDetail(null);
    setSheetOpen(true);
  };

  // `?shto=1` opens the new-employee wizard on arrival — deep-linked from the
  // Konfigurimet onboarding dead-ends ("+ Shto Punonjës" under Përfaqësuesit).
  /**
   * One question, one answer. `canImportEmployees` was threaded from the page as
   * a prop and was literally `can(subject, "employees.write")` — the same
   * capability every other control on this screen needs. The three import API
   * routes still call that predicate server-side; only the duplicate journey to
   * the UI is gone.
   */
  const canWriteEmployees = useCan("employees.write");

  const searchParams = useSearchParams();
  const filtered = [
    "q",
    "status",
    "employmentType",
    "departmentId",
    "documentsMissing",
    "basis",
    "kontrata",
    "largimi",
    "viti",
  ]
    // A tab's own parameter picks the view; it is not a filter.
    .filter((k) => !(props.view === "contractors" && k === "employmentType"))
    .filter((k) => !(props.view === "leavers" && k === "status"))
    .some((k) => Boolean(searchParams.get(k)));
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current) return;
    // Gated as well as the button: `?shto=1` opens the sheet without a click, so
    // a link would otherwise hand a read-only member a form they cannot save.
    if (!canWriteEmployees) return;
    if (searchParams.get("shto") === "1") {
      autoOpened.current = true;
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, canWriteEmployees]);

  const openEdit = async (row: EmployeeListRowDto) => {
    if (row.status === "TERMINATED") {
      toast.message("Punonjësit e larguar përditësohen vetëm përmes moduleve të dedikuara.");
      return;
    }
    const generation = ++editFetchGeneration.current;
    setLoadingDetail(true);
    setMode("edit");
    setEditId(row.id);
    try {
      const d = await getEmployeeDetailAction(row.id);
      if (generation !== editFetchGeneration.current) {
        return;
      }
      if (!d) {
        toast.error("Punonjësi nuk u gjet.");
        setSheetOpen(false);
        setEditId(undefined);
        setDetail(null);
        return;
      }
      setDetail(d);
      setSheetOpen(true);
    } catch (err) {
      if (generation !== editFetchGeneration.current) {
        return;
      }
      console.error("[EmployeesPageClient] openEdit failed:", err);
      toast.error("Nuk mund të ngarkohen të dhënat e punonjësit. Provoni përsëri.");
      setSheetOpen(false);
      setEditId(undefined);
      setDetail(null);
    } finally {
      if (generation === editFetchGeneration.current) {
        setLoadingDetail(false);
      }
    }
  };

  return (
    <SalaryVisibilityProvider>
      <AppSubBar
        title="Punonjësit"
        description={rosterSummary(props.counts)}
        flush
        actions={
          <>
            {loadingDetail ? <Skeleton className="h-7 w-28" /> : null}
            <SalaryVisibilityToggle />
            {canWriteEmployees ? (
              <>
                <Button type="button" variant="secondary" onClick={() => setImportOpen(true)} disabled={loadingDetail}>
                  <Upload aria-hidden />
                  Importo CSV
                </Button>
                <Button type="button" onClick={openCreate} disabled={loadingDetail}>
                  <Plus aria-hidden />
                  Shto punonjës
                </Button>
              </>
            ) : null}
          </>
        }
        phoneActions={
          <>
            <SalaryVisibilityToggle iconOnly />
            {canWriteEmployees ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 w-10 p-0 [&_svg]:h-5 [&_svg]:w-5"
                    aria-label="Më shumë veprime"
                  >
                    <MoreVertical aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem className="h-10 cursor-pointer" onSelect={() => setImportOpen(true)}>
                    <Upload className="mr-2 h-4 w-4" aria-hidden />
                    Importo CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
        tabs={<SubNavTabs tabs={tabs} label="Pamjet e punonjësve" />}
      />

      {/* The page is the table: filters sit on its top edge, full width. */}
      <section className="-mx-4 border-b border-line bg-white md:-mx-6">
        <Fragment key="filters">{filters}</Fragment>
        <EmployeesTable
          rows={employees}
          onEdit={(row) => void openEdit(row)}
          highlightId={highlightId}
          onAdd={canWriteEmployees ? openCreate : undefined}
          filtered={filtered}
          view={props.view}
          todayIso={props.todayIso}
          showContractEnd={props.showContractEnd}
          hoursById={props.hoursById}
          leaverCases={props.leaverCases}
          footerNote={
            hiddenTerminated > 0 ? (
              <>
                {hiddenTerminated === 1
                  ? "1 ish-punonjës nuk shfaqet."
                  : `${hiddenTerminated} ish-punonjës nuk shfaqen.`}{" "}
                <Link href={showAllHref} className="font-medium text-brand-blue hover:underline">
                  Shfaqi
                </Link>
              </>
            ) : null
          }
        />
      </section>
      {canWriteEmployees ? (
        <PhoneFab icon={Plus} label="Shto punonjës" onClick={openCreate} disabled={loadingDetail} />
      ) : null}

      <EmployeeFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        mode={mode}
        employeeId={editId}
        initialDetail={detail}
        departments={departments}
        jobTitles={jobTitles}
        timeClockEnabled={props.timeClockEnabled}
        onSuccess={(id) => {
          // The saved row stays marked where it landed.
          setHighlightId(id ?? null);
          router.refresh();
        }}
      />
      <EmployeeImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => router.refresh()}
      />
    </SalaryVisibilityProvider>
  );
}
