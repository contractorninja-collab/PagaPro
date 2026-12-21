"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import {
  PHONE_SELECT,
  PhoneFilterButton,
  PhoneFilterField,
  PhoneFilterSheet,
} from "@/components/patterns/phone-filter-sheet";

export interface FilterEmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  /** Former employees are listed in their own group. */
  isFormer?: boolean;
}

export interface FilterAuthorOption {
  id: string | null;
  displayName: string | null;
  email: string | null;
}

export interface DocumentsListFiltersProps {
  defaults: {
    q: string;
    employeeId: string;
    documentCategory: string;
    month: string;
    archived: string;
    authorId: string;
  };
  employees: FilterEmployeeOption[];
  authors: FilterAuthorOption[];
  /** Rows behind the register, for the toolbar's count. */
  total?: number;
  /** Company-wide counts, shown at the right of the toolbar. */
  summary?: string;
}

const FORM_ID = "documents-filters";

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

/** The last 24 months as `YYYY-MM`, plus the selected one if it is older. */
function monthOptions(selected: string): { value: string; label: string }[] {
  const now = new Date();
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  const match = /^(\d{4})-(\d{2})$/.exec(selected);
  if (match && !out.some((o) => o.value === selected)) {
    out.push({
      value: selected,
      label: `${MONTHS[Number(match[2]) - 1] ?? match[2]} ${match[1]}`,
    });
  }
  return out;
}

/**
 * The register's toolbar: a GET form, so it still works without JavaScript.
 * The selects submit themselves; the search submits on Enter. The category is
 * chosen by the sub-bar tabs and carried here as a hidden field. On phones the
 * selects move into a bottom sheet applied with one button.
 */
export function DocumentsListFilters(props: DocumentsListFiltersProps) {
  const { defaults } = props;
  const [sheetOpen, setSheetOpen] = useState(false);
  const submitNow = (
    event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>,
  ) => {
    event.currentTarget.form?.requestSubmit();
  };
  const archivedActive = Boolean(defaults.archived && defaults.archived !== "all");
  const hasFilters = Boolean(
    defaults.q || defaults.employeeId || defaults.month || archivedActive || defaults.authorId,
  );
  const activeCount = [defaults.employeeId, defaults.month, archivedActive ? "x" : "", defaults.authorId].filter(
    Boolean,
  ).length;
  const currentEmployees = props.employees.filter((e) => !e.isFormer);
  const formerEmployees = props.employees.filter((e) => e.isFormer);
  const employeeOption = (e: FilterEmployeeOption) => (
    <option key={e.id} value={e.id}>
      {e.lastName} {e.firstName}
    </option>
  );
  const clearHref = defaults.documentCategory
    ? `/dokumentet?documentCategory=${encodeURIComponent(defaults.documentCategory)}`
    : "/dokumentet";

  /** The same selects inline (desktop, submit on change) and in the phone sheet. */
  function fields(variant: "inline" | "sheet") {
    const sheet = variant === "sheet";
    const id = (base: string) => (sheet ? `${base}-m` : base);
    const cls = (extra = "") => (sheet ? PHONE_SELECT : `${SELECT} ${extra}`);
    const common = sheet ? { form: FORM_ID } : { disabled: sheetOpen, onChange: submitNow };
    const any = (prefix: string, value: string) => (sheet ? value : `${prefix}: ${value}`);
    const wrap = (label: string, forId: string, el: React.ReactNode) =>
      sheet ? (
        <PhoneFilterField key={forId} label={label} htmlFor={forId}>
          {el}
        </PhoneFilterField>
      ) : (
        <Fragment key={forId}>{el}</Fragment>
      );

    return (
      <>
        {wrap(
          "Punonjësi",
          id("df-emp"),
          <select
            id={id("df-emp")}
            name="employeeId"
            aria-label="Punonjësi"
            defaultValue={defaults.employeeId}
            className={cls("max-w-[200px]")}
            {...common}
          >
            <option value="">{any("Punonjësi", "Të gjithë")}</option>
            {currentEmployees.length > 0 && formerEmployees.length > 0 ? (
              <>
                <optgroup label="Aktivë">{currentEmployees.map(employeeOption)}</optgroup>
                <optgroup label="Ish-punonjës">{formerEmployees.map(employeeOption)}</optgroup>
              </>
            ) : (
              props.employees.map(employeeOption)
            )}
          </select>,
        )}
        {wrap(
          "Muaji",
          id("df-month"),
          <select
            id={id("df-month")}
            name="month"
            aria-label="Muaji"
            defaultValue={defaults.month}
            className={cls()}
            {...common}
          >
            <option value="">{any("Muaji", "Të gjithë")}</option>
            {monthOptions(defaults.month).map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>,
        )}
        {wrap(
          "Arkivi",
          id("df-archived"),
          <select
            id={id("df-archived")}
            name="archived"
            aria-label="Arkivi"
            defaultValue={defaults.archived}
            className={cls()}
            {...common}
          >
            <option value="all">{any("Arkivi", "Të gjitha")}</option>
            <option value="no">{sheet ? "Jo të arkivuara" : "Arkivi: Jo të arkivuara"}</option>
            <option value="yes">{sheet ? "Vetëm të arkivuarat" : "Arkivi: Vetëm të arkivuarat"}</option>
          </select>,
        )}
        {wrap(
          "Gjeneruar nga",
          id("df-author"),
          <select
            id={id("df-author")}
            name="authorId"
            aria-label="Gjeneruar nga"
            defaultValue={defaults.authorId}
            className={cls("max-w-[200px]")}
            {...common}
          >
            <option value="">{any("Autori", "Të gjithë")}</option>
            {props.authors.map((a) => (
              <option key={a.id ?? "unknown"} value={a.id ?? ""}>
                {a.displayName?.trim() || a.email || a.id || "—"}
              </option>
            ))}
          </select>,
        )}
      </>
    );
  }

  return (
    <form
      id={FORM_ID}
      method="get"
      action="/dokumentet"
      className="z-10 border-b border-line bg-white px-4 py-2 md:sticky md:top-11 md:px-6"
    >
      {defaults.documentCategory ? (
        <input type="hidden" name="documentCategory" value={defaults.documentCategory} />
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <h2 className="mr-1.5 flex-1 text-[14px] font-semibold text-ink-900 sm:flex-none sm:text-[13px]">
          Regjistri
          {props.total != null ? (
            <span className="ml-1.5 font-normal tabular-nums text-ink-400">{props.total}</span>
          ) : null}
        </h2>

        <PhoneFilterButton activeCount={activeCount} onClick={() => setSheetOpen(true)} />

        <div className="relative order-last w-full sm:order-none sm:w-[220px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400 sm:left-2 sm:h-3.5 sm:w-3.5"
            aria-hidden
          />
          {/* 16px on phones so iOS does not zoom in on focus. */}
          <input
            name="q"
            type="search"
            aria-label="Kërko"
            placeholder="Kërko titull, skedar…"
            defaultValue={defaults.q}
            className="h-10 w-full rounded-btn border border-line-strong bg-white pl-8 pr-2 text-[16px] text-ink-900 placeholder:text-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 sm:h-7 sm:pl-7 sm:text-[12.5px]"
          />
        </div>

        <div className="hidden sm:contents">{fields("inline")}</div>

        <noscript>
          <button
            type="submit"
            className="h-7 rounded-btn border border-line-strong bg-white px-2.5 text-[12.5px] text-ink-700"
          >
            Filtro
          </button>
        </noscript>

        {hasFilters ? (
          <Link
            href={clearHref}
            className="hidden px-1 text-[12.5px] font-medium text-brand-blue hover:underline sm:inline"
          >
            Pastro filtrat
          </Link>
        ) : null}

        {props.summary ? (
          <span className="ml-auto hidden text-[12px] tabular-nums text-ink-400 lg:inline">
            {props.summary}
          </span>
        ) : null}
      </div>
      <PhoneFilterSheet open={sheetOpen} onOpenChange={setSheetOpen} formId={FORM_ID} resetHref={clearHref}>
        {fields("sheet")}
      </PhoneFilterSheet>
    </form>
  );
}
