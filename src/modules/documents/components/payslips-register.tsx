"use client";

import Link from "next/link";
import { Download, Eye, Lock, ReceiptText } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export interface PayslipRow {
  id: string;
  employeeId: string | null;
  employeeLabel: string | null;
  /** "Dhjetor 2026" — formatted on the server. */
  periodLabel: string;
  filename: string;
  /** Formatted on the server — avoids client locale hydration mismatches. */
  generatedAtLabel: string;
}

export interface PayslipEmployeeFilterOption {
  id: string;
  label: string;
  count: number;
  isFormer: boolean;
}

export interface PayslipsRegisterProps {
  /** Payslips print the bank account and salary; without the right they stay hidden. */
  allowed: boolean;
  rows: PayslipRow[];
  employees: PayslipEmployeeFilterOption[];
  years: number[];
  defaults: { employeeId: string; year: string };
  page: { page: number; pageCount: number; total: number };
}

const SELECT =
  "h-7 shrink-0 rounded-btn border border-line-strong bg-white px-2 text-[12.5px] text-ink-700 transition-colors hover:bg-fill-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";
const TH =
  "sticky top-0 z-[5] h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:top-[89px] md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const ICON_BTN = buttonVariants({ variant: "ghost", size: "sm" });

function pdfHref(id: string, inline: boolean) {
  return `/api/payroll-documents/${encodeURIComponent(id)}${inline ? "?inline=1" : ""}`;
}

/**
 * The "Paga" view of Dokumentet: every payslip the payroll runs produced,
 * newest month first, narrowed to one employee (and optionally one year).
 * A GET form, so the selects work without JavaScript too.
 */
export function PayslipsRegister(props: PayslipsRegisterProps) {
  if (!props.allowed) {
    return (
      <div className="-mx-4 border-b border-line bg-white px-4 py-10 md:-mx-6 md:px-6">
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <Lock className="h-5 w-5 text-ink-400" aria-hidden />
          <p className="mt-2 text-[13px] font-semibold text-ink-900">
            Fletëpagesat janë të kufizuara
          </p>
          <p className="mt-0.5 text-[12.5px] text-ink-500">
            Ato tregojnë pagën dhe llogarinë bankare, prandaj i shohin vetëm
            përdoruesit që përgatisin pagat.
          </p>
        </div>
      </div>
    );
  }

  const { defaults } = props;
  const selectedEmployee =
    props.employees.find((e) => e.id === defaults.employeeId) ?? null;
  const submitNow = (event: React.ChangeEvent<HTMLSelectElement>) => {
    event.currentTarget.form?.requestSubmit();
  };
  const pageHref = (page: number) => {
    const params = new URLSearchParams({ documentCategory: "PAYROLL" });
    if (defaults.employeeId) params.set("employeeId", defaults.employeeId);
    if (defaults.year) params.set("year", defaults.year);
    params.set("page", String(page));
    return `/dokumentet?${params.toString()}`;
  };
  const active = props.employees.filter((e) => !e.isFormer);
  const former = props.employees.filter((e) => e.isFormer);

  return (
    <div className="-mx-4 md:-mx-6">
      <form
        method="get"
        action="/dokumentet"
        className="z-10 border-b border-line bg-white px-4 py-2 md:sticky md:top-11 md:px-6"
      >
        <input type="hidden" name="documentCategory" value="PAYROLL" />
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="mr-1.5 text-[13px] font-semibold text-ink-900">
            Fletëpagesat
            <span className="ml-1.5 font-normal tabular-nums text-ink-400">
              {props.page.total}
            </span>
          </h2>

          <select
            name="employeeId"
            aria-label="Punonjësi"
            defaultValue={defaults.employeeId}
            onChange={submitNow}
            className={cn(SELECT, "w-full sm:w-auto sm:max-w-[260px]")}
          >
            <option value="">Punonjësi: Të gjithë</option>
            {active.length > 0 ? (
              <optgroup label="Aktivë">
                {active.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label} ({e.count})
                  </option>
                ))}
              </optgroup>
            ) : null}
            {former.length > 0 ? (
              <optgroup label="Ish-punonjës">
                {former.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label} ({e.count})
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>

          <select
            name="year"
            aria-label="Viti"
            defaultValue={defaults.year}
            onChange={submitNow}
            className={SELECT}
          >
            <option value="">Viti: Të gjithë</option>
            {props.years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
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

          {defaults.employeeId || defaults.year ? (
            <Link
              href="/dokumentet?documentCategory=PAYROLL"
              className="px-1 text-[12.5px] font-medium text-brand-blue hover:underline"
            >
              Pastro filtrat
            </Link>
          ) : null}

          {selectedEmployee?.id ? (
            <Link
              href={`/punonjesit/${selectedEmployee.id}`}
              className="ml-auto hidden text-[12.5px] font-medium text-brand-blue hover:underline sm:inline"
            >
              Profili i punonjësit
            </Link>
          ) : null}
        </div>
      </form>

      {props.rows.length === 0 ? (
        <div className="border-b border-line bg-white px-4 py-10 text-center md:px-6">
          <ReceiptText className="mx-auto h-5 w-5 text-ink-400" aria-hidden />
          <p className="mt-2 text-[13px] font-semibold text-ink-900">
            {defaults.employeeId || defaults.year
              ? "Asnjë fletëpagesë për këtë zgjedhje"
              : "Ende nuk ka fletëpagesa"}
          </p>
          <p className="mt-0.5 text-[12.5px] text-ink-500">
            Fletëpagesat krijohen te Pagat, kur gjenerohen dokumentet e muajit.
          </p>
          <Link
            href="/pagat"
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "mt-3",
            )}
          >
            Shko te Pagat
          </Link>
        </div>
      ) : (
        <>
          {/* Mobile list */}
          <ul className="m-0 list-none divide-y divide-line-soft border-b border-line bg-white p-0 md:hidden">
            {props.rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink-900">
                    {r.employeeLabel ?? "Punonjës i fshirë"}
                  </p>
                  <p className="truncate text-[12px] text-ink-500">
                    {r.periodLabel}
                  </p>
                </div>
                <a
                  href={pdfHref(r.id, true)}
                  target="_blank"
                  rel="noreferrer"
                  className={ICON_BTN}
                  aria-label={`Shiko fletëpagesën — ${r.periodLabel}`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                </a>
                <a
                  href={pdfHref(r.id, false)}
                  className={ICON_BTN}
                  aria-label={`Shkarko fletëpagesën — ${r.periodLabel}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                </a>
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden bg-white md:block">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className={TH}>Punonjësi</th>
                  <th className={TH}>Muaji</th>
                  <th className={TH}>Skedari</th>
                  <th className={TH}>Gjeneruar</th>
                  <th className={cn(TH, "w-[88px]")}>
                    <span className="sr-only">Veprime</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {props.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-fill-hover">
                    <td className={cn(TD, "font-medium text-ink-900")}>
                      {r.employeeId && !defaults.employeeId ? (
                        <Link
                          href={`/dokumentet?documentCategory=PAYROLL&employeeId=${encodeURIComponent(r.employeeId)}`}
                          className="hover:text-brand-blue hover:underline"
                          title="Shfaq vetëm fletëpagesat e këtij punonjësi"
                        >
                          {r.employeeLabel}
                        </Link>
                      ) : (
                        (r.employeeLabel ?? "Punonjës i fshirë")
                      )}
                    </td>
                    <td className={cn(TD, "text-ink-700")}>{r.periodLabel}</td>
                    <td
                      className={cn(
                        TD,
                        "max-w-[320px] truncate text-[12.5px] text-ink-400",
                      )}
                    >
                      {r.filename}
                    </td>
                    <td className={cn(TD, "tabular-nums text-ink-500")}>
                      {r.generatedAtLabel}
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <div className="inline-flex items-center gap-0.5">
                        <a
                          href={pdfHref(r.id, true)}
                          target="_blank"
                          rel="noreferrer"
                          className={ICON_BTN}
                          title="Shiko"
                          aria-label={`Shiko fletëpagesën — ${r.employeeLabel ?? ""} ${r.periodLabel}`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden />
                        </a>
                        <a
                          href={pdfHref(r.id, false)}
                          className={ICON_BTN}
                          title="Shkarko"
                          aria-label={`Shkarko fletëpagesën — ${r.employeeLabel ?? ""} ${r.periodLabel}`}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {props.page.pageCount > 1 ? (
            <div className="flex items-center justify-between border-b border-line bg-white px-4 py-2 text-[12.5px] text-ink-500 md:px-6">
              <span className="tabular-nums">
                Faqja {props.page.page} nga {props.page.pageCount}
              </span>
              <div className="flex gap-1.5">
                {props.page.page > 1 ? (
                  <Link
                    href={pageHref(props.page.page - 1)}
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    Mëparshmja
                  </Link>
                ) : null}
                {props.page.page < props.page.pageCount ? (
                  <Link
                    href={pageHref(props.page.page + 1)}
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    Tjetra
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
