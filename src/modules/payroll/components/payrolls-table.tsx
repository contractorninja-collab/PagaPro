"use client";

import { buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { useCan } from "@/components/layout/capability-provider";
import type { PayrollPeriodStatus } from "@prisma/client";
import { ArrowRight, Check } from "lucide-react";
import { PayrollStatusBadge } from "@/modules/payroll/components/payroll-status-badge";
import { formatIsoDateUtcDdMmYyyy } from "@/modules/payroll/helpers/display-date";
import { cn } from "@/lib/utils";

type PayrollStep = {
  key: PayrollPeriodStatus | "DONE";
  label: string;
};

const PAYROLL_STEPS: PayrollStep[] = [
  { key: "DRAFT", label: "Draft" },
  { key: "REVIEWED", label: "Shqyrtim" },
  { key: "APPROVED", label: "Miratim" },
  { key: "LOCKED", label: "Kyçur" },
  { key: "ARCHIVED", label: "Arkivuar" },
];

const STATUS_ORDER: Record<PayrollPeriodStatus, number> = {
  DRAFT: 0,
  REVIEWED: 1,
  APPROVED: 2,
  LOCKED: 3,
  ARCHIVED: 4,
};

const BTN_PRIMARY = buttonVariants({ size: "default" });
const BTN_SECONDARY = buttonVariants({ variant: "secondary", size: "default" });
/** Phones: thumb-sized, sharing the row; from sm up the compact D size. */
const PHONE_BTN = "h-11 flex-1 text-[14px] sm:h-7 sm:flex-none sm:text-[12.5px]";

type PrimaryAction = {
  label: string;
  handler: (id: string) => void;
} | null;

function getPrimaryAction(
  status: PayrollPeriodStatus,
  handlers: {
    onReview: (id: string) => void;
    onApprove: (id: string) => void;
    onLock: (id: string) => void;
    onArchive: (id: string) => void;
  },
): PrimaryAction {
  switch (status) {
    case "DRAFT":
      return { label: "Shëno të shqyrtuar →", handler: handlers.onReview };
    case "REVIEWED":
      return { label: "Mirato →", handler: handlers.onApprove };
    case "APPROVED":
      return { label: "Kyç payroll →", handler: handlers.onLock };
    case "LOCKED":
      return { label: "Arkivo", handler: handlers.onArchive };
    default:
      return null;
  }
}

/** Plain payroll decimal string → EUR display (e.g. €91,640.00). */
function formatListEuro(raw: string | null): string {
  if (raw == null) return "—"; // redacted for this viewer
  const n = Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(n)) return `€${raw}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/** 5-step rail Draft→Shqyrtim→Miratim→Kyçur→Arkivuar, one compact line. */
function StageRail({ status }: { status: PayrollPeriodStatus }) {
  const currentIndex = STATUS_ORDER[status];

  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-1 p-0" aria-label="Hapat e payroll">
      {PAYROLL_STEPS.map((step, i) => {
        const isDone = i < currentIndex;
        const isActive = i === currentIndex;
        return (
          <li
            key={step.key}
            className="flex items-center gap-1.5"
            aria-current={isActive ? "step" : undefined}
          >
            {i > 0 ? (
              <span
                className={cn("h-px w-5 sm:w-8", i <= currentIndex ? "bg-tone-success-dot" : "bg-line-strong")}
                aria-hidden
              />
            ) : null}
            <span
              className={cn(
                "flex h-[18px] w-[18px] items-center justify-center rounded-full border text-[10.5px] font-semibold",
                isDone && "border-tone-success-dot bg-tone-success-dot text-white",
                isActive && "border-brand-blue bg-brand-blue text-white",
                !isDone && !isActive && "border-line-strong bg-white text-ink-400",
              )}
              aria-hidden
            >
              {isDone ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : i + 1}
            </span>
            <span
              className={cn(
                "text-[12px]",
                isActive ? "font-semibold text-ink-900" : isDone ? "text-ink-700" : "text-ink-400",
                !isActive && "hidden sm:inline",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export type PayrollListRow = {
  id: string;
  year: number;
  month: number;
  monthLabel: string;
  companyLabel: string;
  employeeCount: number;
  totalGross: string | null;
  totalNet: string | null;
  status: PayrollPeriodStatus;
  createdAt: string;
};

type RowHandlers = {
  onRegenerate: (id: string) => void;
  onReview: (id: string) => void;
  onApprove: (id: string) => void;
  onLock: (id: string) => void;
  onArchive: (id: string) => void;
  onPdf: (id: string) => void;
};

function HeroStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border-r border-line-soft px-3 py-2.5 last:border-r-0 sm:px-4">
      <div className="truncate text-[11.5px] font-medium text-ink-500">{label}</div>
      <div
        className={cn(
          "mt-0.5 whitespace-nowrap font-display text-[16px] font-bold sm:truncate sm:text-[18px] leading-tight text-ink-900 [font-variant-numeric:tabular-nums]",
          accent && "text-brand-blue",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/** The month in progress: period, status, figures, stage rail and the next action. */
function ActiveRunHero({ row, handlers }: { row: PayrollListRow; handlers: RowHandlers }) {
  const canPreparePayroll = useCan("payroll.prepare");
  const canSignOffPayroll = useCan("payroll.signoff");
  const primary = canSignOffPayroll ? getPrimaryAction(row.status, handlers) : null;

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-white" aria-label="Periudha aktive">
      <div className="flex flex-col gap-3 border-b border-line-soft lg:flex-row lg:items-stretch lg:justify-between">
        <div className="min-w-0 px-4 pt-3 lg:pb-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[11.5px] font-medium text-ink-500">Periudha aktive</span>
            <PayrollStatusBadge status={row.status} />
          </div>
          <h2 className="m-0 mt-0.5 font-display text-[19px] font-bold leading-tight tracking-[-0.01em] text-ink-900">
            <Link href={`/pagat/${row.id}`} className="hover:text-brand-blue">
              {row.monthLabel}
            </Link>
          </h2>
        </div>
        <div className="grid grid-cols-[auto_1fr_1fr] border-t border-line-soft sm:grid-cols-3 lg:border-l lg:border-t-0">
          <HeroStat label="Punonjës" value={String(row.employeeCount)} />
          <HeroStat label="Bruto" value={formatListEuro(row.totalGross)} />
          <HeroStat label="Neto" value={formatListEuro(row.totalNet)} accent />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-2.5">
        <StageRail status={row.status} />
        <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto">
          {row.status === "DRAFT" && canPreparePayroll ? (
            <button type="button" className={cn(BTN_SECONDARY, PHONE_BTN)} onClick={() => handlers.onRegenerate(row.id)}>
              Llogarit Pagat
            </button>
          ) : null}
          {(row.status === "APPROVED" || row.status === "LOCKED") && canPreparePayroll ? (
            <button type="button" className={cn(BTN_SECONDARY, PHONE_BTN)} onClick={() => handlers.onPdf(row.id)}>
              Gjenero PDF
            </button>
          ) : null}
          {primary ? (
            <button type="button" className={cn(BTN_SECONDARY, PHONE_BTN)} onClick={() => primary.handler(row.id)}>
              {primary.label}
            </button>
          ) : null}
          <Link href={`/pagat/${row.id}`} className={cn(BTN_PRIMARY, PHONE_BTN, "basis-full sm:basis-auto")}>
            Vazhdo shqyrtimin
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>
      <p className="border-t border-line-soft bg-fill-faint px-4 py-1.5 text-[11.5px] text-ink-400 [font-variant-numeric:tabular-nums]">
        Krijuar {formatIsoDateUtcDdMmYyyy(row.createdAt)}
      </p>
    </section>
  );
}

const TH =
  "h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const ROW_LINK = "whitespace-nowrap text-[12.5px] font-medium text-brand-blue hover:underline";
const ROW_LINK_MUTED = "whitespace-nowrap text-[12.5px] font-medium text-ink-500 hover:text-ink-900 hover:underline";

function RegisterRow({ row, handlers }: { row: PayrollListRow; handlers: RowHandlers }) {
  const canPreparePayroll = useCan("payroll.prepare");
  const canSignOffPayroll = useCan("payroll.signoff");
  const primary = canSignOffPayroll ? getPrimaryAction(row.status, handlers) : null;

  return (
    <tr className="transition-colors hover:bg-fill-faint">
      <td className={TD}>
        <Link href={`/pagat/${row.id}`} className="font-medium text-ink-900 hover:text-brand-blue">
          {row.monthLabel}
        </Link>
      </td>
      <td className={TD}>
        <PayrollStatusBadge status={row.status} />
      </td>
      <td className={cn(TD, "text-right tabular-nums text-ink-700")}>{row.employeeCount}</td>
      <td className={cn(TD, "text-right tabular-nums text-ink-900")}>{formatListEuro(row.totalGross)}</td>
      <td className={cn(TD, "text-right font-medium tabular-nums text-ink-900")}>{formatListEuro(row.totalNet)}</td>
      <td className={cn(TD, "tabular-nums text-ink-500")}>{formatIsoDateUtcDdMmYyyy(row.createdAt)}</td>
      <td className={cn(TD, "text-right")}>
        <span className="inline-flex items-center justify-end gap-x-3">
          {primary ? (
            <button type="button" className={ROW_LINK} onClick={() => primary.handler(row.id)}>
              {primary.label}
            </button>
          ) : null}
          {row.status === "DRAFT" && canPreparePayroll ? (
            <button type="button" className={ROW_LINK_MUTED} onClick={() => handlers.onRegenerate(row.id)}>
              Llogarit Pagat
            </button>
          ) : null}
          {(row.status === "APPROVED" || row.status === "LOCKED") && canPreparePayroll ? (
            <button type="button" className={ROW_LINK} onClick={() => handlers.onPdf(row.id)}>
              Gjenero PDF
            </button>
          ) : null}
          <Link href={`/pagat/${row.id}`} className={ROW_LINK_MUTED}>
            Hap detajet
          </Link>
        </span>
      </td>
    </tr>
  );
}

export function PayrollsTable(props: {
  rows: PayrollListRow[];
  onRegenerate: (id: string) => void;
  onReview: (id: string) => void;
  onApprove: (id: string) => void;
  onLock: (id: string) => void;
  onArchive: (id: string) => void;
  onPdf: (id: string) => void;
}) {
  const { rows, ...handlers } = props;

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-white py-10 text-center text-[13px] text-ink-500">
        Nuk ka periudha pagë për këtë vit. Krijoni një payroll për të filluar.
      </div>
    );
  }

  // Rows arrive ordered year desc / month desc — the first non-archived one is the active run.
  const hero = rows.find((r) => r.status !== "ARCHIVED") ?? null;
  const rest = hero ? rows.filter((r) => r.id !== hero.id) : rows;

  return (
    <div className="space-y-5">
      {hero ? <ActiveRunHero row={hero} handlers={handlers} /> : null}

      {rest.length > 0 ? (
        <section className="-mx-4 border-t border-line bg-white md:-mx-6">
          <h2 className="flex h-10 items-center px-4 text-[13px] font-semibold text-ink-900 md:px-6">
            {hero ? "Periudhat e mëparshme" : "Periudhat"}
            <span className="ml-1.5 font-normal tabular-nums text-ink-400">{rest.length}</span>
          </h2>
          <ul className="divide-y divide-line-soft border-t border-line-soft sm:hidden">
            {rest.map((row) => (
              <li key={row.id}>
                <Link href={`/pagat/${row.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-fill-faint">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-ink-900">{row.monthLabel}</span>
                    <span className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-500">
                      <PayrollStatusBadge status={row.status} />
                      <span className="tabular-nums">{row.employeeCount} punonjës</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[15px] font-semibold tabular-nums text-ink-900">
                      {formatListEuro(row.totalNet)}
                    </span>
                    <span className="block text-[11.5px] tabular-nums text-ink-500">
                      neto · bruto {formatListEuro(row.totalGross)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  <th className={TH}>Periudha</th>
                  <th className={TH}>Statusi</th>
                  <th className={cn(TH, "text-right")}>Punonjës</th>
                  <th className={cn(TH, "text-right")}>Bruto</th>
                  <th className={cn(TH, "text-right")}>Neto</th>
                  <th className={TH}>Krijuar</th>
                  <th className={TH}>
                    <span className="sr-only">Veprime</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rest.map((row) => (
                  <RegisterRow key={row.id} row={row} handlers={handlers} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
