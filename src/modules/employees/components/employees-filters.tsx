"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { DepartmentOptionDto } from "@/modules/employees/types";
import type { EmployeesListView } from "@/modules/employees/components/employees-table";
import { TERMINATION_TYPE_LABELS } from "@/modules/terminations/types";
import { UNASSIGNED_DEPARTMENT_FILTER } from "@/modules/employees/filters/department-filter";

export interface EmployeesFilterValues {
  q: string;
  status: string;
  employmentType: string;
  departmentId: string;
  documentsMissing: boolean;
  /** Kontraktorët: MONTHLY | HOURLY. */
  basis?: string;
  /** Kontraktorët: "skadon" (within 60 days or past) | "paafat". */
  contract?: string;
  /** Ish-punonjësit: a TerminationType. */
  leaveType?: string;
  /** Ish-punonjësit: a year. */
  leaveYear?: string;
}

const FORM_ID = "emp-filters";

/** Phone sheet: full width, 44px tall, 16px text so iOS does not zoom on focus. */
const SHEET_SELECT =
  "h-11 w-full rounded-btn border border-line-strong bg-white px-3 text-[16px] text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

const SELECT =
  "h-7 shrink-0 rounded-btn border border-line-strong bg-white px-2 text-[12.5px] text-ink-700 transition-colors hover:bg-fill-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

/**
 * Server-side filtering through a plain GET form — still works without
 * JavaScript, where the submit button is the fallback. With JS the selects
 * submit themselves on change, so there is nothing to press.
 *
 * The "Dok. mungojnë" quick filter lives on its stat card, not here; having it
 * in both places meant two controls doing one thing a few pixels apart.
 */
export function EmployeesFilters(props: {
  departments: DepartmentOptionDto[];
  defaults: EmployeesFilterValues;
  view?: EmployeesListView;
  /** Ish-punonjësit: the years anyone left in, newest first. */
  leaveYears?: number[];
}) {
  const { departments, defaults, view = "default", leaveYears = [] } = props;
  const contractors = view === "contractors";
  const leavers = view === "leavers";
  // A tab's own parameter is the view, not a filter: "Pastro" returns to the tab.
  const baseHref = contractors
    ? "/punonjesit?employmentType=CONTRACTOR"
    : leavers
      ? "/punonjesit?status=TERMINATED"
      : "/punonjesit";
  const hasFilters = Boolean(
    defaults.q ||
      defaults.departmentId ||
      defaults.documentsMissing ||
      defaults.basis ||
      defaults.contract ||
      defaults.leaveType ||
      defaults.leaveYear ||
      (!leavers && defaults.status) ||
      (!contractors && defaults.employmentType),
  );

  const submitOnChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    event.currentTarget.form?.requestSubmit();
  };

  // On phones the selects live in a bottom sheet; while it is open the inline
  // copies are disabled so each field is submitted once.
  const [sheetOpen, setSheetOpen] = useState(false);
  const activeCount = [
    !leavers && defaults.status,
    !contractors && defaults.employmentType,
    defaults.departmentId,
    defaults.basis,
    defaults.contract,
    defaults.leaveType,
    defaults.leaveYear,
  ].filter(Boolean).length;

  /** The same selects for the inline bar (desktop) and the phone sheet. */
  function fields(variant: "inline" | "sheet") {
    const sheet = variant === "sheet";
    const common = sheet
      ? { form: FORM_ID, className: SHEET_SELECT }
      : { onChange: submitOnChange, className: SELECT, disabled: sheetOpen };
    const id = (base: string) => (sheet ? `${base}-m` : base);
    const any = (prefix: string, value: string) => (sheet ? value : `${prefix}: ${value}`);
    const wrap = (label: string, forId: string, el: React.ReactNode) =>
      sheet ? (
        <div key={forId} className="space-y-1">
          <label htmlFor={forId} className="text-[13px] font-medium text-ink-700">
            {label}
          </label>
          {el}
        </div>
      ) : (
        <Fragment key={forId}>{el}</Fragment>
      );

    return (
      <>
        {leavers
          ? null
          : wrap(
              "Statusi",
              id("emp-status"),
              <select id={id("emp-status")} name="status" aria-label="Statusi" defaultValue={defaults.status} {...common}>
                <option value="">{any("Statusi", "Në listë")}</option>
                <option value="ACTIVE">Aktiv</option>
                <option value="INACTIVE">Jo aktiv</option>
                <option value="ON_LEAVE">Në pushim</option>
                <option value="SUSPENDED">Pezulluar</option>
                <option value="TERMINATED">I larguar</option>
                <option value="ALL">Të gjithë, me të larguarit</option>
              </select>,
            )}

        {contractors
          ? null
          : wrap(
              "Lloji",
              id("emp-type"),
              <select
                id={id("emp-type")}
                name="employmentType"
                aria-label="Lloji"
                defaultValue={defaults.employmentType}
                {...common}
              >
                <option value="">{any("Lloji", "Të gjitha")}</option>
                <option value="EMPLOYEE">Punonjës</option>
                <option value="CONTRACTOR">Kontraktor</option>
              </select>,
            )}

        {wrap(
          "Departamenti",
          id("emp-dept"),
          <select
            id={id("emp-dept")}
            name="departmentId"
            aria-label="Departamenti"
            defaultValue={defaults.departmentId}
            {...common}
          >
            <option value="">{any("Departamenti", "Të gjitha")}</option>
            <option value={UNASSIGNED_DEPARTMENT_FILTER}>Pa departament</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>,
        )}

        {contractors ? (
          <>
            {wrap(
              "Baza e pagesës",
              id("emp-basis"),
              <select
                id={id("emp-basis")}
                name="basis"
                aria-label="Baza e pagesës"
                defaultValue={defaults.basis ?? ""}
                {...common}
              >
                <option value="">{any("Baza", "Të gjitha")}</option>
                <option value="MONTHLY">Mujore</option>
                <option value="HOURLY">Orare</option>
              </select>,
            )}
            {wrap(
              "Kontrata",
              id("emp-contract"),
              <select
                id={id("emp-contract")}
                name="kontrata"
                aria-label="Kontrata"
                defaultValue={defaults.contract ?? ""}
                {...common}
              >
                <option value="">{any("Kontrata", "Të gjitha")}</option>
                <option value="skadon">Skadon brenda 60 ditëve</option>
                <option value="paafat">Pa afat</option>
              </select>,
            )}
          </>
        ) : null}

        {leavers ? (
          <>
            {wrap(
              "Lloji i largimit",
              id("emp-leave-type"),
              <select
                id={id("emp-leave-type")}
                name="largimi"
                aria-label="Lloji i largimit"
                defaultValue={defaults.leaveType ?? ""}
                {...common}
              >
                <option value="">{any("Largimi", "Çdo lloj")}</option>
                {Object.entries(TERMINATION_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>,
            )}
            {wrap(
              "Viti i largimit",
              id("emp-leave-year"),
              <select
                id={id("emp-leave-year")}
                name="viti"
                aria-label="Viti i largimit"
                defaultValue={defaults.leaveYear ?? ""}
                {...common}
              >
                <option value="">{any("Larguar", "Çdo vit")}</option>
                {leaveYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>,
            )}
          </>
        ) : null}
      </>
    );
  }

  return (
    <form
      id={FORM_ID}
      action="/punonjesit"
      method="get"
      className="sticky top-11 z-10 border-b border-line bg-white px-4 py-2 md:px-6"
    >
      {defaults.documentsMissing ? (
        <input type="hidden" name="documentsMissing" value="1" />
      ) : null}
      {contractors ? <input type="hidden" name="employmentType" value="CONTRACTOR" /> : null}
      {leavers ? <input type="hidden" name="status" value="TERMINATED" /> : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-0 flex-1 sm:w-[260px] sm:flex-none">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400 sm:h-3.5 sm:w-3.5"
            aria-hidden
          />
          {/* 16px on phones: iOS zooms the page into any smaller input on focus. */}
          <input
            id="emp-q"
            name="q"
            type="search"
            aria-label="Kërko punonjës"
            placeholder={contractors ? "Kërko kontraktor…" : leavers ? "Kërko ish-punonjës…" : "Kërko: emër, numër personal, email…"}
            defaultValue={defaults.q}
            className="h-10 w-full rounded-btn border border-line-strong bg-white pl-8 pr-2.5 text-[16px] text-ink-900 placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 sm:h-7 sm:text-[12.5px]"
          />
        </div>

        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-btn border px-3 text-[14px] font-medium sm:hidden",
            activeCount > 0
              ? "border-brand-blue/40 bg-tone-info-bg text-brand-blue"
              : "border-line-strong bg-white text-ink-700",
          )}
          aria-haspopup="dialog"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
          Filtro
          {activeCount > 0 ? (
            <span className="rounded-full bg-brand-blue px-1.5 text-[11.5px] font-semibold leading-[18px] text-white">
              {activeCount}
            </span>
          ) : null}
        </button>

        <div className="hidden sm:contents">{fields("inline")}</div>

        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          {/* Fallback for no-JS; the selects submit themselves otherwise. */}
          <noscript>
            <button
              type="submit"
              className="inline-flex h-7 items-center justify-center rounded-btn bg-brand-blue px-2.5 text-[12.5px] font-semibold text-white"
            >
              Filtro
            </button>
          </noscript>
          {hasFilters ? (
            <Link
              href={baseHref}
              className="inline-flex h-7 items-center justify-center rounded-btn px-2 text-[12.5px] font-medium text-ink-500 transition-colors hover:bg-fill hover:text-ink-900"
            >
              Pastro filtrat
            </Link>
          ) : null}
        </div>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="sm:hidden"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
          <SheetTitle className="px-5 pb-1 pt-3 text-[15px]">Filtrat</SheetTitle>
          <div className="space-y-3 overflow-y-auto px-5 pb-3 pt-2">{fields("sheet")}</div>
          <div className="flex gap-2 border-t border-line px-5 py-3">
            <Link
              href={baseHref}
              onClick={() => setSheetOpen(false)}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-btn border border-line-strong text-[15px] font-medium text-ink-700"
            >
              Pastro
            </Link>
            <button
              type="submit"
              form={FORM_ID}
              className="inline-flex h-11 flex-[2] items-center justify-center rounded-btn bg-brand-blue text-[15px] font-semibold text-white"
            >
              Apliko filtrat
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </form>
  );
}
