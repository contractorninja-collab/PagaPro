"use client";

import Link from "next/link";
import { Search } from "lucide-react";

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
 * chosen by the sub-bar tabs and carried here as a hidden field.
 */
export function DocumentsListFilters(props: DocumentsListFiltersProps) {
  const { defaults } = props;
  const submitNow = (
    event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>,
  ) => {
    event.currentTarget.form?.requestSubmit();
  };
  const hasFilters = Boolean(
    defaults.q ||
    defaults.employeeId ||
    defaults.month ||
    (defaults.archived && defaults.archived !== "all") ||
    defaults.authorId,
  );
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

  return (
    <form
      method="get"
      action="/dokumentet"
      className="z-10 border-b border-line bg-white px-4 py-2 md:sticky md:top-11 md:px-6"
    >
      {defaults.documentCategory ? (
        <input
          type="hidden"
          name="documentCategory"
          value={defaults.documentCategory}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <h2 className="mr-1.5 text-[13px] font-semibold text-ink-900">
          Regjistri
          {props.total != null ? (
            <span className="ml-1.5 font-normal tabular-nums text-ink-400">
              {props.total}
            </span>
          ) : null}
        </h2>

        <div className="relative w-full sm:w-[220px]">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
            aria-hidden
          />
          <input
            name="q"
            type="search"
            aria-label="Kërko"
            placeholder="Kërko titull, skedar…"
            defaultValue={defaults.q}
            className="h-7 w-full rounded-btn border border-line-strong bg-white pl-7 pr-2 text-[12.5px] text-ink-900 placeholder:text-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
          />
        </div>

        <select
          name="employeeId"
          aria-label="Punonjësi"
          defaultValue={defaults.employeeId}
          onChange={submitNow}
          className={`${SELECT} max-w-[200px]`}
        >
          <option value="">Punonjësi: Të gjithë</option>
          {currentEmployees.length > 0 && formerEmployees.length > 0 ? (
            <>
              <optgroup label="Aktivë">
                {currentEmployees.map(employeeOption)}
              </optgroup>
              <optgroup label="Ish-punonjës">
                {formerEmployees.map(employeeOption)}
              </optgroup>
            </>
          ) : (
            props.employees.map(employeeOption)
          )}
        </select>

        <select
          name="month"
          aria-label="Muaji"
          defaultValue={defaults.month}
          onChange={submitNow}
          className={SELECT}
        >
          <option value="">Muaji: Të gjithë</option>
          {monthOptions(defaults.month).map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          name="archived"
          aria-label="Arkivi"
          defaultValue={defaults.archived}
          onChange={submitNow}
          className={SELECT}
        >
          <option value="all">Arkivi: Të gjitha</option>
          <option value="no">Arkivi: Jo të arkivuara</option>
          <option value="yes">Arkivi: Vetëm të arkivuarat</option>
        </select>

        <select
          name="authorId"
          aria-label="Gjeneruar nga"
          defaultValue={defaults.authorId}
          onChange={submitNow}
          className={`${SELECT} max-w-[200px]`}
        >
          <option value="">Autori: Të gjithë</option>
          {props.authors.map((a) => (
            <option key={a.id ?? "unknown"} value={a.id ?? ""}>
              {a.displayName?.trim() || a.email || a.id || "—"}
            </option>
          ))}
        </select>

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
            className="px-1 text-[12.5px] font-medium text-brand-blue hover:underline"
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
    </form>
  );
}
