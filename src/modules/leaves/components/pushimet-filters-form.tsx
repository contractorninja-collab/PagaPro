"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LeaveRequestStatus, LeaveType } from "@prisma/client";
import { LEAVE_TYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { LEAVE_STATUS_LABELS_SQ } from "@/modules/leaves/helpers/leave-status-labels";
import type { PushimetDepartmentOptionDto, PushimetEmployeeOptionDto } from "@/modules/leaves/types/pushimet";

const LEAVE_TYPES: LeaveType[] = [
  "PUSHIM_VJETOR",
  "PUSHIM_MJEKESOR",
  "PUSHIM_PERSONAL",
  "PUSHIM_PA_PAGESE",
  "PUSHIM_LEHONIE",
  "TJETER",
];

const STATUSES: LeaveRequestStatus[] = ["DRAFT", "PENDING", "APPROVED", "REJECTED", "CANCELLED"];

const SELECT =
  "h-7 shrink-0 rounded-btn border border-line-strong bg-white px-2 text-[12.5px] text-ink-700 transition-colors hover:bg-fill-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

const MONTHS = [
  "Janar",
  "Shkurt",
  "Mars",
  "Prill",
  "Maj",
  "Qershor",
  "Korrik",
  "Gusht",
  "Shtator",
  "Tetor",
  "Nëntor",
  "Dhjetor",
];

export type PushimetFilterDefaults = {
  employeeId: string;
  departmentId: string;
  type: string;
  status: string;
  year: string;
  month: string;
};

export function PushimetFiltersForm(props: {
  employees: PushimetEmployeeOptionDto[];
  departments: PushimetDepartmentOptionDto[];
  defaults: PushimetFilterDefaults;
  /** Rows behind the list, for the toolbar's count. */
  total?: number;
}) {
  const { employees, departments, defaults } = props;
  const [employeeId, setEmployeeId] = useState(defaults.employeeId);

  const yearsForEmployee = (id: string): number[] => {
    if (id) return employees.find((employee) => employee.id === id)?.eligibleYears ?? [];
    return [...new Set(employees.flatMap((employee) => employee.eligibleYears))].sort(
      (a, b) => b - a,
    );
  };

  const initialYears = yearsForEmployee(defaults.employeeId);
  const [year, setYear] = useState(() =>
    initialYears.includes(Number(defaults.year))
      ? defaults.year
      : String(initialYears[0] ?? defaults.year),
  );
  const eligibleYears = yearsForEmployee(employeeId);

  /**
   * The selects submit themselves. A change that also moves the year (picking
   * someone hired this year) must submit after React has written the new year
   * into the form, so the submit waits for the next commit.
   */
  const formRef = useRef<HTMLFormElement>(null);
  const [submitQueued, setSubmitQueued] = useState(false);
  useEffect(() => {
    if (!submitQueued) return;
    setSubmitQueued(false);
    formRef.current?.requestSubmit();
  }, [submitQueued]);
  const submitNow = (event: React.ChangeEvent<HTMLSelectElement>) => {
    event.currentTarget.form?.requestSubmit();
  };

  function changeEmployee(nextEmployeeId: string) {
    const nextYears = yearsForEmployee(nextEmployeeId);
    setEmployeeId(nextEmployeeId);
    if (!nextYears.includes(Number(year))) {
      setYear(nextYears[0] != null ? String(nextYears[0]) : "");
    }
    setSubmitQueued(true);
  }

  const hasFilters = Boolean(
    defaults.employeeId || defaults.departmentId || defaults.type || defaults.status || defaults.month === "0",
  );

  return (
    <form
      ref={formRef}
      action="/pushimet"
      method="get"
      className="z-10 border-b border-line bg-white px-4 py-2 md:sticky md:top-11 md:px-6"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <h2 className="mr-1.5 text-[13px] font-semibold text-ink-900">
          Historiku
          {props.total != null ? (
            <span className="ml-1.5 font-normal tabular-nums text-ink-400">{props.total}</span>
          ) : null}
        </h2>
        <select
          id="pf-emp"
          name="employeeId"
          aria-label="Punonjësi"
          value={employeeId}
          onChange={(event) => changeEmployee(event.target.value)}
          className={`${SELECT} max-w-[200px]`}
        >
          <option value="">Punonjësi: Të gjithë</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>
        <select
          id="pf-dept"
          name="departmentId"
          aria-label="Departamenti"
          defaultValue={defaults.departmentId}
          onChange={submitNow}
          className={SELECT}
        >
          <option value="">Departamenti: Të gjitha</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          id="pf-type"
          name="type"
          aria-label="Lloji i pushimit"
          defaultValue={defaults.type}
          onChange={submitNow}
          className={SELECT}
        >
          <option value="">Lloji: Të gjitha</option>
          {LEAVE_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAVE_TYPE_LABELS_SQ[t]}
            </option>
          ))}
        </select>
        <select
          id="pf-status"
          name="status"
          aria-label="Statusi"
          defaultValue={defaults.status}
          onChange={submitNow}
          className={SELECT}
        >
          <option value="">Statusi: Të gjitha</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAVE_STATUS_LABELS_SQ[s]}
            </option>
          ))}
        </select>
        <select
          id="pf-month"
          name="month"
          aria-label="Muaji"
          defaultValue={defaults.month}
          onChange={submitNow}
          className={SELECT}
        >
          {/* The list can span the whole year; the calendar still draws one month. */}
          <option value="0">Muaji: Gjithë viti</option>
          {MONTHS.map((label, i) => (
            <option key={label} value={String(i + 1)}>
              {label}
            </option>
          ))}
        </select>
        <select
          id="pf-year"
          name="year"
          aria-label="Viti"
          value={year}
          onChange={(event) => {
            setYear(event.target.value);
            setSubmitQueued(true);
          }}
          disabled={eligibleYears.length === 0}
          className={`${SELECT} tabular-nums`}
        >
          {eligibleYears.length === 0 ? <option value="">Pa vite të pranueshme</option> : null}
          {eligibleYears.map((eligibleYear) => (
            <option key={eligibleYear} value={String(eligibleYear)}>
              {eligibleYear}
            </option>
          ))}
        </select>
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
            href="/pushimet"
            className="inline-flex h-7 items-center justify-center rounded-btn px-2 text-[12.5px] font-medium text-ink-500 transition-colors hover:bg-fill hover:text-ink-900"
          >
            Pastro filtrat
          </Link>
        ) : null}
      </div>
    </form>
  );
}
