"use client";

import Link from "next/link";
import { Search } from "lucide-react";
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

  return (
    <form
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
        <div className="relative w-full min-w-0 sm:w-[260px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
            aria-hidden
          />
          <input
            id="emp-q"
            name="q"
            type="search"
            aria-label="Kërko punonjës"
            placeholder={contractors ? "Kërko kontraktor…" : leavers ? "Kërko ish-punonjës…" : "Kërko: emër, numër personal, email…"}
            defaultValue={defaults.q}
            className="h-7 w-full rounded-btn border border-line-strong bg-white pl-8 pr-2.5 text-[12.5px] text-ink-900 placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
          />
        </div>

        {leavers ? null : (
        <select
          id="emp-status"
          name="status"
          aria-label="Statusi"
          defaultValue={defaults.status}
          onChange={submitOnChange}
          className={SELECT}
        >
          <option value="">Statusi: Në listë</option>
          <option value="ACTIVE">Aktiv</option>
          <option value="INACTIVE">Jo aktiv</option>
          <option value="ON_LEAVE">Në pushim</option>
          <option value="SUSPENDED">Pezulluar</option>
          <option value="TERMINATED">I larguar</option>
          <option value="ALL">Të gjithë, me të larguarit</option>
        </select>
        )}

        {contractors ? null : (
        <select
          id="emp-type"
          name="employmentType"
          aria-label="Lloji"
          defaultValue={defaults.employmentType}
          onChange={submitOnChange}
          className={SELECT}
        >
          <option value="">Lloji: Të gjitha</option>
          <option value="EMPLOYEE">Punonjës</option>
          <option value="CONTRACTOR">Kontraktor</option>
        </select>
        )}

        <select
          id="emp-dept"
          name="departmentId"
          aria-label="Departamenti"
          defaultValue={defaults.departmentId}
          onChange={submitOnChange}
          className={SELECT}
        >
          <option value="">Departamenti: Të gjitha</option>
          <option value={UNASSIGNED_DEPARTMENT_FILTER}>Pa departament</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        {contractors ? (
          <>
            <select
              id="emp-basis"
              name="basis"
              aria-label="Baza e pagesës"
              defaultValue={defaults.basis ?? ""}
              onChange={submitOnChange}
              className={SELECT}
            >
              <option value="">Baza: Të gjitha</option>
              <option value="MONTHLY">Mujore</option>
              <option value="HOURLY">Orare</option>
            </select>
            <select
              id="emp-contract"
              name="kontrata"
              aria-label="Kontrata"
              defaultValue={defaults.contract ?? ""}
              onChange={submitOnChange}
              className={SELECT}
            >
              <option value="">Kontrata: Të gjitha</option>
              <option value="skadon">Skadon brenda 60 ditëve</option>
              <option value="paafat">Pa afat</option>
            </select>
          </>
        ) : null}

        {leavers ? (
          <>
            <select
              id="emp-leave-type"
              name="largimi"
              aria-label="Lloji i largimit"
              defaultValue={defaults.leaveType ?? ""}
              onChange={submitOnChange}
              className={SELECT}
            >
              <option value="">Largimi: Çdo lloj</option>
              {Object.entries(TERMINATION_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              id="emp-leave-year"
              name="viti"
              aria-label="Viti i largimit"
              defaultValue={defaults.leaveYear ?? ""}
              onChange={submitOnChange}
              className={SELECT}
            >
              <option value="">Larguar: Çdo vit</option>
              {leaveYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </>
        ) : null}

        <div className="flex shrink-0 items-center gap-2">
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
    </form>
  );
}
