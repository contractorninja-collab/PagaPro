"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { useCan } from "@/components/layout/capability-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getEmployeeDetailAction } from "@/modules/employees/actions/employee-actions";
import type {
  DepartmentOptionDto,
  EmployeeCountsDto,
  EmployeeDetailDto,
  EmployeeListRowDto,
  JobTitleOptionDto,
} from "@/modules/employees/types";
import { EmployeeFormSheet } from "@/modules/employees/components/employee-form-sheet";
import { EmployeeImportDialog } from "@/modules/employees/components/employee-import-dialog";
import { EmployeesTable } from "@/modules/employees/components/employees-table";
import {
  SalaryVisibilityProvider,
  SalaryVisibilityToggle,
} from "@/modules/employees/components/salary-visibility";

export interface EmployeeStatCard {
  key: string;
  label: string;
  value: number;
  href: string;
  active: boolean;
  /** What clicking does from here — the unfiltered card is not "a filter to remove". */
  hint: string;
  tone?: "warning";
}

/**
 * The list's views, as tabs: a count and a filter in one control. The numbers
 * are company-wide totals, not a summary of the current query, so they read the
 * same whatever else is filtered. Clicking the active tab clears just that view.
 */
function ViewTabs({ cards }: { cards: EmployeeStatCard[] }) {
  return (
    <nav aria-label="Pamjet e punonjësve" className="-mb-px flex gap-5 overflow-x-auto border-b border-line">
      {cards.map((card) => {
        const warning = card.tone === "warning" && card.value > 0;
        return (
          <Link
            key={card.key}
            href={card.href}
            title={card.hint}
            aria-current={card.active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 pb-2.5 pt-1 text-[13.5px] font-semibold transition-colors",
              card.active
                ? "border-brand-blue text-ink-900"
                : "border-transparent text-ink-500 hover:border-line hover:text-ink-700",
            )}
          >
            {card.label}
            <span
              className={cn(
                "rounded-full px-1.5 py-px text-[11.5px] font-bold tabular-nums",
                warning
                  ? "bg-[#fef0c7] text-[#b54708]"
                  : card.active
                    ? "bg-[#dbe6fe] text-[#1d4ed8]"
                    : "bg-fill text-ink-500",
              )}
            >
              {card.value}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function EmployeesPageClient(props: {
  employees: EmployeeListRowDto[];
  counts: EmployeeCountsDto;
  cards: EmployeeStatCard[];
  departments: DepartmentOptionDto[];
  jobTitles: JobTitleOptionDto[];
  filters?: ReactNode;
  /** Leavers kept out of the default view — stated, never silently dropped. */
  hiddenTerminated?: number;
  showAllHref?: string;

  timeClockEnabled?: boolean;
}) {
  const {
    employees,
    cards,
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
  const filtered = ["q", "status", "employmentType", "departmentId", "documentsMissing"].some((k) =>
    Boolean(searchParams.get(k)),
  );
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
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {loadingDetail ? <Skeleton className="h-9 w-36" /> : null}
            <SalaryVisibilityToggle />
            {canWriteEmployees ? (
              <>
                <Button type="button" variant="outlinePrimary" onClick={() => setImportOpen(true)} disabled={loadingDetail}>
                  <Upload className="h-4 w-4" aria-hidden />
                  Importo CSV
                </Button>
                <Button type="button" onClick={openCreate} disabled={loadingDetail}>
                  Shto punonjës
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="space-y-4">
        <ViewTabs cards={cards} />

        {filters}

        {hiddenTerminated > 0 ? (
          <p className="text-[11.5px] text-ink-400">
            {hiddenTerminated === 1
              ? "1 punonjës i larguar nuk shfaqet në këtë listë."
              : `${hiddenTerminated} punonjës të larguar nuk shfaqen në këtë listë.`}{" "}
            <Link href={showAllHref} className="font-medium text-brand-blue hover:underline">
              Shfaqi edhe ata
            </Link>
          </p>
        ) : null}

        <EmployeesTable
          rows={employees}
          onEdit={(row) => void openEdit(row)}
          highlightId={highlightId}
          onAdd={canWriteEmployees ? openCreate : undefined}
          filtered={filtered}
        />
      </div>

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
