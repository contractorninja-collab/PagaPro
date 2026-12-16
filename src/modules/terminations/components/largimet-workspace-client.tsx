"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { TerminationStatus, TerminationType } from "@prisma/client";
import { ArrowLeft, ArrowUpRight, CheckCircle2, Info, Search, UserMinus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { useCan } from "@/components/layout/capability-provider";
import { StatusPill, type StatusTone } from "@/components/patterns/status-pill";
import { StepCircle, type StepCircleState } from "@/components/patterns/step-circle";
import { cn } from "@/lib/utils";
import {
  DocumentPreviewSheet,
  type PreviewArtifact,
} from "@/modules/documents/components/document-preview-sheet";
import {
  approveTerminationAction,
  cancelTerminationAction,
  completeTerminationAction,
  generateTerminationDocumentActionServer,
  prepareFinalPayrollTerminationAction,
  submitTerminationAction,
} from "@/modules/terminations/actions/termination-actions";
import {
  TERMINATION_STATUS_LABELS,
  TERMINATION_TEMPLATE_OPTIONS,
  TERMINATION_TYPE_LABELS,
} from "@/modules/terminations/types";
import {
  computeTerminationProgress,
  TERMINATION_NEXT_STEP_LABELS,
  type TerminationProgress,
} from "@/modules/terminations/helpers/termination-progress";
import { formatEur, formatSqDate, formatSqDateTime } from "@/modules/employees/components/employees-labels";
import {
  EditTerminationButton,
  NewTerminationButton,
  type TerminationEmployeeOption,
} from "@/modules/terminations/components/termination-dialogs";

/* ── DTOs ─────────────────────────────────────────────────────────────── */

export interface TerminationCaseListItem {
  id: string;
  employeeName: string;
  initials: string;
  type: TerminationType;
  status: TerminationStatus;
  lastWorkingDay: string;
  progress: Pick<TerminationProgress, "done" | "total" | "next" | "closed">;
}

export interface TerminationCaseDetail {
  termination: {
    id: string;
    type: TerminationType;
    status: TerminationStatus;
    terminationDate: string;
    noticeDate: string | null;
    lastWorkingDay: string;
    noticeDays: number | null;
    severanceAmount: string | null;
    reason: string | null;
    details: string | null;
    finalPayrollRequired: boolean;
    finalPayrollId: string | null;
    generatedDocumentId: string | null;
    completedAt: string | null;
    approvedAt: string | null;
    createdAt: string;
    employee: {
      id: string;
      firstName: string;
      lastName: string;
      jobTitle: string | null;
      hireDate: string;
      status: string;
      department: { id: string; name: string } | null;
    };
    approvedBy: { displayName: string | null; email: string } | null;
    finalPayroll: { id: string; year: number; month: number; status: string } | null;
    generatedDocument: {
      id: string;
      title: string;
      displayFilename: string;
      generatedPdfStorageKey: string | null;
    } | null;
  };
  payrollEntry: { id: string; status: string; netPay: string | null; grossSalary: string | null } | null;
  timeline: Array<{ id: string; title: string; body: string | null; occurredAt: string }>;
  activities: Array<{
    id: string;
    summary: string;
    occurredAt: string;
    actor: { displayName: string | null; email: string } | null;
  }>;
  audits: Array<{
    id: string;
    action: string;
    createdAt: string | null;
    actor: { displayName: string | null; email: string } | null;
  }>;
  unusedLeave: {
    year: number;
    balance: {
      remainingDays: string;
      usedDays: string;
      pendingDays: string;
      accruedYtd: string;
      entitlementFullYear: string | null;
      updatedAt: string;
    } | null;
  };
}

/* ── Shared bits ──────────────────────────────────────────────────────── */

const CARD = "rounded-lg border border-line bg-white";
const BTN = buttonVariants({ size: "sm" });
const BTN_SECONDARY = buttonVariants({ variant: "secondary", size: "sm" });

const STATUS_TONE: Record<TerminationStatus, StatusTone> = {
  DRAFT: "neutral",
  PENDING_REVIEW: "warning",
  APPROVED: "info",
  COMPLETED: "success",
  CANCELLED: "destructive",
};

// Mirrors PayrollStatusBadge labels; display only.
const PAYROLL_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: "Draft", tone: "warning" },
  REVIEWED: { label: "Në shqyrtim", tone: "info" },
  APPROVED: { label: "E miratuar", tone: "success" },
  LOCKED: { label: "E kyçur", tone: "locked" },
  ARCHIVED: { label: "E arkivuar", tone: "neutral" },
};

const MONTHS_SQ = [
  "janar",
  "shkurt",
  "mars",
  "prill",
  "maj",
  "qershor",
  "korrik",
  "gusht",
  "shtator",
  "tetor",
  "nëntor",
  "dhjetor",
];

function monthLabel(month: number, year: number) {
  return `${MONTHS_SQ[month - 1] ?? month} ${year}`;
}

function fmtDays(raw: string) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  // Not toLocaleString: the browser and the server disagree on the separator.
  return String(Number(n.toFixed(2))).replace(".", ",");
}

function fmtDateTime(iso: string) {
  return formatSqDateTime(iso);
}

function Avatar({ initials, size = "md" }: { initials: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-brand-navy font-bold text-white",
        size === "lg" ? "h-9 w-9 text-[13px]" : "h-7 w-7 text-[11px]",
      )}
    >
      {initials}
    </span>
  );
}

function ProgressPill({ item }: { item: TerminationCaseListItem }) {
  if (item.status === "CANCELLED") return <StatusPill tone="neutral" size="sm">Anuluar</StatusPill>;
  if (item.status === "COMPLETED") return <StatusPill tone="success" size="sm">Mbyllur</StatusPill>;
  return (
    <StatusPill tone={item.progress.next === "complete" ? "success" : "info"} size="sm">
      {item.progress.done} nga {item.progress.total}
    </StatusPill>
  );
}

/* ── Workspace ────────────────────────────────────────────────────────── */

export function LargimetWorkspaceClient(props: {
  cases: TerminationCaseListItem[];
  selectedId: string | null;
  /** True when the URL named the case (hides the list on small screens). */
  explicitSelection: boolean;
  detail: TerminationCaseDetail | null;
  employees: TerminationEmployeeOption[];
}) {
  const router = useRouter();
  const canWriteEmployees = useCan("employees.write");
  const selected = props.cases.find((c) => c.id === props.selectedId) ?? null;
  const openCount = props.cases.filter((c) => !c.progress.closed).length;
  const closedCount = props.cases.length - openCount;
  // Follows the selected case until someone picks a filter themselves.
  const [viewChoice, setView] = useState<"open" | "closed" | null>(null);
  const view = viewChoice ?? (selected?.progress.closed || openCount === 0 ? "closed" : "open");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return props.cases.filter(
      (c) =>
        (view === "open" ? !c.progress.closed : c.progress.closed) &&
        (q === "" || c.employeeName.toLowerCase().includes(q)),
    );
  }, [props.cases, view, query]);

  const newButton = (
    <NewTerminationButton employees={props.employees} disabled={!canWriteEmployees} />
  );

  if (props.cases.length === 0) {
    return (
      <>
        <AppSubBar
          backHref="/punonjesit"
          backLabel="Punonjësit"
          title="Largimet"
          description="Rastet e largimit: miratimi, vendimi, paga e fundit dhe kalimi te ish-punonjësit."
          actions={newButton}
        />
        <div className={cn(CARD, "mx-auto max-w-xl px-6 py-10 text-center")}>
          <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-tone-info-bg text-brand-blue">
            <UserMinus className="h-4 w-4" aria-hidden />
          </span>
          <h2 className="mt-3 text-[14px] font-semibold text-ink-900">Asnjë largim ende</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-500">
            Kur dikush largohet, hape rastin këtu. PagaPRO të çon hap pas hapi: miratimi, vendimi,
            paga e fundit dhe kalimi te ish-punonjësit.
          </p>
          <div className="mt-5 flex justify-center">{newButton}</div>
        </div>
      </>
    );
  }

  return (
    <>
      <AppSubBar
        backHref="/punonjesit"
        backLabel="Punonjësit"
        title="Largimet"
        description={summary(openCount, closedCount)}
        actions={newButton}
        tabs={
          <div role="tablist" aria-label="Filtro rastet" className="-mb-px flex gap-5">
            {(
              [
                ["open", "Të hapura", openCount],
                ["closed", "Të mbyllura", closedCount],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => {
                  setView(key);
                  // On a phone the open case hides the list; a tab means "show me the list".
                  if (props.explicitSelection && window.matchMedia("(max-width: 1023px)").matches) {
                    router.push("/largimet", { scroll: false });
                  }
                }}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 border-b-2 pb-2 pt-1 text-[13px] transition-colors",
                  view === key
                    ? "border-brand-blue font-semibold text-ink-900"
                    : "border-transparent font-medium text-ink-500 hover:text-ink-900",
                )}
              >
                {label}
                <span
                  className={cn(
                    "rounded-[4px] px-1.5 text-[11px] font-semibold tabular-nums leading-[18px]",
                    key === "open" && count > 0 ? "bg-tone-info-bg text-tone-info-fg" : "bg-fill text-ink-500",
                  )}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Cases list */}
        <section
          aria-label="Rastet"
          className={cn(CARD, "overflow-hidden lg:sticky lg:top-[60px]", props.explicitSelection && "hidden lg:block")}
        >
          {props.cases.length > 6 ? (
            <div className="border-b border-line-soft p-2">
              <label className="relative block">
                <span className="sr-only">Kërko punonjësin</span>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
                  aria-hidden
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Kërko punonjësin…"
                  className="h-7 w-full rounded-btn border border-line-strong bg-white pl-8 pr-2.5 text-[12.5px] text-ink-900 outline-none placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue/30"
                />
              </label>
            </div>
          ) : null}
          {visible.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-ink-500">
              {view === "open" ? "Asnjë rast i hapur." : "Asnjë rast i mbyllur."}
            </p>
          ) : (
            <ul className="max-h-[calc(100vh-180px)] overflow-y-auto">
              {visible.map((c) => {
                const active = c.id === props.selectedId;
                return (
                  <li key={c.id} className="border-b border-line-soft last:border-0">
                    <Link
                      href={`/largimet?rasti=${c.id}`}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-2 transition-colors",
                        active
                          ? "bg-tone-info-bg shadow-[inset_2px_0_0_theme(colors.brand.blue.DEFAULT)]"
                          : "hover:bg-fill-faint",
                      )}
                    >
                      <Avatar initials={c.initials} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink-900">
                          {c.employeeName}
                        </span>
                        <span className="block truncate text-[11.5px] text-ink-500">
                          {TERMINATION_TYPE_LABELS[c.type]} · {formatSqDate(c.lastWorkingDay)}
                        </span>
                        {c.progress.next ? (
                          <span className="block truncate text-[11.5px] font-medium text-brand-blue">
                            {TERMINATION_NEXT_STEP_LABELS[c.progress.next]}
                          </span>
                        ) : null}
                      </span>
                      <ProgressPill item={c} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Selected case */}
        <div className="min-w-0">
          {props.explicitSelection ? (
            <Link
              href="/largimet"
              className="mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-500 hover:text-ink-700 lg:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Të gjitha rastet
            </Link>
          ) : null}
          {props.detail ? (
            <CaseView key={props.detail.termination.id} detail={props.detail} />
          ) : (
            <div className={cn(CARD, "px-6 py-10 text-center text-[13px] text-ink-500")}>
              {props.selectedId ? "Ky rast nuk u gjet." : "Zgjidh një rast nga lista."}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ── Case view ────────────────────────────────────────────────────────── */

function CaseView({ detail }: { detail: TerminationCaseDetail }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [docError, setDocError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "complete" | "cancel">(null);
  const [preview, setPreview] = useState<PreviewArtifact | null>(null);
  const canWriteEmployees = useCan("employees.write");
  const canWriteDocuments = useCan("documents.write");
  const canPreparePayroll = useCan("payroll.prepare");

  const t = detail.termination;
  const progress = computeTerminationProgress(t);
  const closed = progress.closed;
  const name = `${t.employee.firstName} ${t.employee.lastName}`;
  const initials = `${t.employee.firstName?.[0] ?? ""}${t.employee.lastName?.[0] ?? ""}`.toUpperCase();
  const lastDay = new Date(t.lastWorkingDay);
  const payMonth = monthLabel(lastDay.getUTCMonth() + 1, lastDay.getUTCFullYear());
  const templateName =
    TERMINATION_TEMPLATE_OPTIONS.find((o) => o.key === t.type)?.name ?? "Vendimi për largim";

  function run(
    ok: string,
    fn: () => Promise<{ ok: boolean; error?: string }>,
    after?: () => void,
  ) {
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Veprimi dështoi.");
      else {
        toast.success(ok);
        after?.();
      }
      router.refresh();
    });
  }

  function approve() {
    startTransition(async () => {
      if (t.status === "DRAFT") {
        const sub = await submitTerminationAction({ id: t.id });
        if (!sub.ok) {
          toast.error(sub.error);
          router.refresh();
          return;
        }
      }
      const res = await approveTerminationAction({ id: t.id });
      if (!res.ok) toast.error(res.error);
      else
        toast.success(
          t.finalPayrollRequired
            ? `Largimi u miratua. Paga e fundit u përgatit te pagat e ${payMonth}.`
            : "Largimi u miratua.",
        );
      router.refresh();
    });
  }

  function generate(force: boolean) {
    setDocError(null);
    startTransition(async () => {
      const res = await generateTerminationDocumentActionServer({ id: t.id }, force);
      if (!res.ok) {
        setDocError(res.error);
        toast.error("Vendimi nuk u gjenerua.");
      } else {
        toast.success(force ? "Vendimi u rigjenerua." : "Vendimi u gjenerua.");
      }
      router.refresh();
    });
  }

  const stepState = (key: keyof TerminationProgress["steps"]): StepCircleState =>
    progress.steps[key] === "done"
      ? "done"
      : progress.steps[key] === "active"
        ? "active"
        : progress.steps[key] === "blocked"
          ? "blocked"
          : "idle";

  const leave = detail.unusedLeave.balance;
  const remaining = leave ? Number(leave.remainingDays) : 0;
  const completeReady = progress.steps.complete !== "blocked" && t.status === "APPROVED";

  return (
    <div className="space-y-3">
      {/* Case header: who, where the case stands, and the facts it turns on */}
      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-3 px-4 pb-2.5 pt-3">
          <Avatar initials={initials} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link
                href={`/punonjesit/${t.employee.id}`}
                className="font-display text-[17px] font-bold tracking-[-0.01em] text-ink-900 hover:text-brand-blue"
              >
                {name}
              </Link>
              <StatusPill tone={STATUS_TONE[t.status]}>{TERMINATION_STATUS_LABELS[t.status]}</StatusPill>
            </div>
            <p className="m-0 text-[12.5px] text-ink-500">
              {[t.employee.jobTitle, t.employee.department?.name].filter(Boolean).join(" · ") || "—"}
              {" · "}Punësuar më {formatSqDate(t.employee.hireDate)}
            </p>
          </div>
          {!closed ? (
            <button
              type="button"
              className={buttonVariants({ variant: "destructiveOutline" })}
              disabled={pending || !canWriteEmployees}
              onClick={() => setConfirm("cancel")}
            >
              Anulo largimin
            </button>
          ) : null}
        </div>
        <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-soft px-4 py-2.5">
          <HeaderFact label="Lloji">{TERMINATION_TYPE_LABELS[t.type]}</HeaderFact>
          <HeaderFact label="Dita e fundit">{formatSqDate(t.lastWorkingDay)}</HeaderFact>
          <HeaderFact label="Njoftimi">{t.noticeDays != null ? `${t.noticeDays} ditë` : "—"}</HeaderFact>
          {!closed ? (
            <div className="min-w-[180px] flex-1">
              <dt className="flex justify-between text-[11px] text-ink-500">
                <span>
                  Hapat · {progress.done} nga {progress.total}
                </span>
                {progress.next ? (
                  <span className="font-medium text-brand-blue">
                    Tjetër: {TERMINATION_NEXT_STEP_LABELS[progress.next]}
                  </span>
                ) : null}
              </dt>
              <dd className="m-0 mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill">
                <div
                  className="h-full rounded-full bg-brand-blue transition-[width]"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {t.status === "COMPLETED" ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-tone-success-border bg-tone-success-bg px-3 py-2 text-[12.5px] text-tone-success-fg">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <p>
            Largimi u përfundua{t.completedAt ? ` më ${formatSqDate(t.completedAt)}` : ""}. {name} tani
            figuron te ish-punonjësit.{" "}
            <Link href={`/punonjesit/${t.employee.id}`} className="font-semibold underline">
              Hap profilin
            </Link>
          </p>
        </div>
      ) : t.status === "CANCELLED" ? (
        <div className="rounded-lg border border-line bg-fill-faint px-3 py-2 text-[12.5px] text-ink-600">
          Ky largim u anulua. {name} mbetet punonjës aktiv. Nëse largohet sërish, hap një rast të ri.
        </div>
      ) : null}

      {/* Checklist */}
      <ol className={cn(CARD, "divide-y divide-line-soft")}>
        <Step
          index={0}
          state={stepState("reason")}
          title="Arsyeja dhe dita e fundit"
          action={
            !closed ? (
              <EditTerminationButton termination={t} disabled={pending || !canWriteEmployees} />
            ) : null
          }
        >
          <dl className="m-0 grid max-w-3xl gap-x-8 text-[13px] sm:grid-cols-2">
            <Fact label="Lloji">{TERMINATION_TYPE_LABELS[t.type]}</Fact>
            <Fact label="Dita e fundit e punës">{formatSqDate(t.lastWorkingDay)}</Fact>
            <Fact label="Data e ndërprerjes">{formatSqDate(t.terminationDate)}</Fact>
            <Fact label="Njoftimi">
              {[t.noticeDate ? formatSqDate(t.noticeDate) : null, t.noticeDays != null ? `${t.noticeDays} ditë` : null]
                .filter(Boolean)
                .join(" · ") || "—"}
            </Fact>
            {t.severanceAmount != null ? <Fact label="Kompensimi">{formatEur(t.severanceAmount)}</Fact> : null}
          </dl>
          {t.reason || t.details ? (
            <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-700">
              {[t.reason, t.details].filter(Boolean).join("\n")}
            </p>
          ) : progress.steps.reason !== "done" ? (
            <p className="mt-2 text-[13px] font-medium text-tone-warning-fg">
              Ky lloj largimi kërkon arsyen. Pa të, vendimi nuk gjenerohet.
            </p>
          ) : null}
        </Step>

        <Step
          index={1}
          state={stepState("approval")}
          title="Miratimi"
          action={
            !closed && (t.status === "DRAFT" || t.status === "PENDING_REVIEW") ? (
              <div className="flex flex-wrap gap-2">
                {t.status === "DRAFT" ? (
                  <button
                    type="button"
                    className={BTN_SECONDARY}
                    disabled={pending || !canWriteEmployees}
                    onClick={() => run("U dërgua për shqyrtim.", () => submitTerminationAction({ id: t.id }))}
                  >
                    Dërgo për shqyrtim
                  </button>
                ) : null}
                <button
                  type="button"
                  className={BTN}
                  disabled={pending || !canWriteEmployees || progress.steps.reason !== "done"}
                  onClick={approve}
                >
                  Mirato largimin
                </button>
              </div>
            ) : null
          }
        >
          {t.approvedAt ? (
            <p className="text-[13px] text-ink-600">
              Miratuar më {formatSqDate(t.approvedAt)}
              {t.approvedBy ? ` nga ${t.approvedBy.displayName ?? t.approvedBy.email}` : ""}.
            </p>
          ) : t.status === "PENDING_REVIEW" ? (
            <p className="text-[13px] text-ink-600">Në shqyrtim. Pret miratimin nga dikush me të drejtë.</p>
          ) : t.status === "CANCELLED" ? (
            <p className="text-[13px] text-ink-500">Nuk u miratua.</p>
          ) : (
            <p className="text-[13px] text-ink-600">
              Rasti është draft.
              {t.finalPayrollRequired ? ` Miratimi përgatit edhe pagën e fundit te pagat e ${payMonth}.` : ""}
            </p>
          )}
        </Step>

        <Step
          index={2}
          state={stepState("document")}
          title="Vendimi për largim"
          action={
            t.generatedDocument ? (
              <div className="flex flex-wrap gap-2">
                {!closed ? (
                  <button
                    type="button"
                    className={BTN_SECONDARY}
                    disabled={pending || !canWriteDocuments}
                    onClick={() => generate(true)}
                  >
                    Rigjenero
                  </button>
                ) : null}
                <button
                  type="button"
                  className={BTN}
                  onClick={() =>
                    t.generatedDocument &&
                    setPreview({
                      id: t.generatedDocument.id,
                      title: t.generatedDocument.title,
                      documentCategory: "TERMINATION",
                      employeeLabel: name,
                      hasPdf: Boolean(t.generatedDocument.generatedPdfStorageKey),
                    })
                  }
                >
                  Hap dokumentin
                </button>
              </div>
            ) : !closed ? (
              <button
                type="button"
                className={progress.next === "document" ? BTN : BTN_SECONDARY}
                disabled={pending || !canWriteDocuments}
                onClick={() => generate(false)}
              >
                Gjenero vendimin
              </button>
            ) : null
          }
        >
          {t.generatedDocument ? (
            <p className="truncate text-[13px] text-ink-600">{t.generatedDocument.displayFilename}</p>
          ) : (
            <p className="text-[13px] text-ink-600">
              {templateName}, me të dhënat e kompanisë dhe të punonjësit.
            </p>
          )}
          {docError ? (
            <div
              role="alert"
              className="mt-2 rounded-[8px] border border-tone-warning-border bg-tone-warning-bg px-3 py-2 text-[12.5px] text-tone-warning-fg"
            >
              {docError}{" "}
              <Link href="/konfigurime" className="font-semibold underline">
                Plotëso të dhënat e kompanisë
              </Link>
            </div>
          ) : null}
        </Step>

        <InfoStep title="Pushimi i papërdorur">
          {leave ? (
            <>
              <p className="text-[13px] text-ink-700">
                <span className="font-semibold tabular-nums text-ink-900">
                  {fmtDays(leave.remainingDays)} ditë
                </span>{" "}
                pushim vjetor i akumuluar e i pashfrytëzuar ({detail.unusedLeave.year})
                {Number(leave.pendingDays) > 0 ? ` · ${fmtDays(leave.pendingDays)} ditë në pritje` : ""}.
              </p>
              <p className="mt-1 text-[12px] text-ink-400">
                Bilanci i përditësuar më {formatSqDate(leave.updatedAt)}.{" "}
                {remaining > 0
                  ? "Kompensimi i tyre nuk shtohet automatikisht në pagën e fundit. Nëse e paguan, shtoje te rreshti i punonjësit në pagat."
                  : "Nuk ka ditë për t’u kompensuar."}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-ink-600">
              Nuk ka bilanc pushimi për {detail.unusedLeave.year}.
            </p>
          )}
          <Link
            href="/pushimet?shiko=bilancet"
            className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-blue hover:underline"
          >
            Shiko bilancet <ArrowUpRight className="h-3 w-3" aria-hidden />
          </Link>
        </InfoStep>

        <Step
          index={3}
          state={stepState("finalPay")}
          title="Paga e fundit"
          action={
            t.finalPayroll ? (
              <Link href={`/pagat/${t.finalPayroll.id}`} className={BTN_SECONDARY}>
                Hap pagat e {monthLabel(t.finalPayroll.month, t.finalPayroll.year)}
              </Link>
            ) : !closed && t.finalPayrollRequired ? (
              <button
                type="button"
                className={t.status === "APPROVED" ? BTN : BTN_SECONDARY}
                disabled={pending || !canPreparePayroll}
                onClick={() =>
                  run(`Paga e fundit u përgatit te pagat e ${payMonth}.`, () =>
                    prepareFinalPayrollTerminationAction({ id: t.id }),
                  )
                }
              >
                Përgatit pagën e fundit
              </button>
            ) : null
          }
        >
          {!t.finalPayrollRequired ? (
            <p className="text-[13px] text-ink-600">Nuk kërkohet për këtë largim.</p>
          ) : t.finalPayroll ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-600">
              <StatusPill tone={PAYROLL_STATUS_META[t.finalPayroll.status]?.tone ?? "neutral"}>
                {PAYROLL_STATUS_META[t.finalPayroll.status]?.label ?? t.finalPayroll.status}
              </StatusPill>
              {detail.payrollEntry ? (
                detail.payrollEntry.grossSalary != null ? (
                  <span>
                    Bruto{" "}
                    <span className="font-semibold tabular-nums text-ink-900">
                      {formatEur(detail.payrollEntry.grossSalary)}
                    </span>{" "}
                    · Neto{" "}
                    <span className="font-semibold tabular-nums text-ink-900">
                      {formatEur(detail.payrollEntry.netPay)}
                    </span>
                  </span>
                ) : (
                  <span>Llogaritur pro-rata deri te dita e fundit.</span>
                )
              ) : (
                <span className="text-tone-warning-fg">
                  Punonjësi nuk ka rresht në këto paga. Kliko «Përgatit pagën e fundit» te pagat.
                </span>
              )}
            </div>
          ) : (
            <p className="text-[13px] text-ink-600">
              {t.status === "APPROVED"
                ? `Mungon. Përgatite te pagat e ${payMonth} para se ta mbyllësh rastin.`
                : `Përgatitet automatikisht te pagat e ${payMonth} kur miratohet largimi.`}
            </p>
          )}
        </Step>

        <Step
          index={4}
          state={stepState("complete")}
          title="Përfundo largimin"
          action={
            !closed ? (
              <button
                type="button"
                className={completeReady && progress.next === "complete" ? BTN : BTN_SECONDARY}
                disabled={pending || !canWriteEmployees || !completeReady}
                onClick={() => setConfirm("complete")}
              >
                Përfundo
              </button>
            ) : null
          }
        >
          {t.status === "COMPLETED" ? (
            <p className="text-[13px] text-ink-600">
              {name} u kalua te ish-punonjësit{t.completedAt ? ` më ${formatSqDate(t.completedAt)}` : ""}.
            </p>
          ) : (
            <p className="text-[13px] text-ink-600">
              {name} kalon te ish-punonjësit nga {formatSqDate(t.terminationDate)} dhe nuk përfshihet më në
              pagat e muajve pasues.
              {!completeReady && !closed
                ? t.status !== "APPROVED"
                  ? " Kërkon miratimin."
                  : " Kërkon pagën e fundit."
                : ""}
            </p>
          )}
        </Step>
      </ol>

      <History detail={detail} />

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          {confirm === "complete" ? (
            <>
              <DialogHeader>
                <DialogTitle>Përfundo largimin e {name}?</DialogTitle>
                <DialogDescription>
                  Punonjësi shënohet i larguar nga {formatSqDate(t.terminationDate)} dhe kalon te
                  ish-punonjësit. Ky hap nuk kthehet mbrapsht.
                </DialogDescription>
              </DialogHeader>
              {!t.generatedDocument ? (
                <p className="rounded-[8px] border border-tone-warning-border bg-tone-warning-bg px-3 py-2 text-[12.5px] text-tone-warning-fg">
                  Vendimi për largim nuk është gjeneruar ende.
                </p>
              ) : null}
              <DialogFooter>
                <button type="button" className={BTN_SECONDARY} onClick={() => setConfirm(null)}>
                  Kthehu
                </button>
                <button
                  type="button"
                  className={BTN}
                  disabled={pending}
                  onClick={() =>
                    run(
                      `${name} u kalua te ish-punonjësit.`,
                      () => completeTerminationAction({ id: t.id }),
                      () => setConfirm(null),
                    )
                  }
                >
                  Po, përfundo
                </button>
              </DialogFooter>
            </>
          ) : confirm === "cancel" ? (
            <>
              <DialogHeader>
                <DialogTitle>Anulo largimin e {name}?</DialogTitle>
                <DialogDescription>
                  Rasti mbyllet si i anuluar dhe punonjësi mbetet aktiv. Dokumentet e gjeneruara ruhen.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <button type="button" className={BTN_SECONDARY} onClick={() => setConfirm(null)}>
                  Kthehu
                </button>
                <button
                  type="button"
                  className={buttonVariants({ variant: "destructive", size: "sm" })}
                  disabled={pending}
                  onClick={() =>
                    run("Largimi u anulua.", () => cancelTerminationAction({ id: t.id }), () => setConfirm(null))
                  }
                >
                  Po, anuloje
                </button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <DocumentPreviewSheet artifact={preview} onOpenChange={(o) => !o && setPreview(null)} />
    </div>
  );
}

function Step(props: {
  index: number;
  state: StepCircleState;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex gap-3 px-4 py-3",
        props.state === "active" && "bg-tone-info-bg/40",
      )}
      aria-current={props.state === "active" ? "step" : undefined}
    >
      <StepCircle state={props.state} index={props.index} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h3
            className={cn(
              "pt-1 text-[13px] font-semibold",
              props.state === "idle" || props.state === "blocked" ? "text-ink-500" : "text-ink-900",
            )}
          >
            {props.title}
          </h3>
          {props.action ? <div className="shrink-0">{props.action}</div> : null}
        </div>
        <div className="mt-1">{props.children}</div>
      </div>
    </li>
  );
}

function InfoStep({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-fill text-ink-400">
        <Info className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="pt-1 text-[13px] font-semibold text-ink-900">
          {title} <span className="text-[12px] font-medium text-ink-400">· për informim</span>
        </h3>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-b border-line-soft py-1.5">
      <dt className="text-ink-500">{label}</dt>
      <dd className="m-0 min-w-0 text-ink-900">{children}</dd>
    </div>
  );
}

function HeaderFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-ink-500">{label}</dt>
      <dd className="m-0 font-display text-[15px] font-bold leading-tight tabular-nums text-ink-900">{children}</dd>
    </div>
  );
}

/** "1 rast i hapur · 2 të mbyllura" — the page's state in a line. */
function summary(open: number, closed: number): string {
  const o = open === 0 ? "Asnjë rast i hapur" : open === 1 ? "1 rast i hapur" : `${open} raste të hapura`;
  const c = closed === 1 ? "1 i mbyllur" : `${closed} të mbyllura`;
  return `${o} · ${c}`;
}

function History({ detail }: { detail: TerminationCaseDetail }) {
  const count = detail.activities.length;
  return (
    <details className={cn(CARD, "group")}>
      <summary className="flex h-10 cursor-pointer list-none items-center justify-between px-4 text-[13px] font-semibold text-ink-900">
        Historiku i rastit
        <span className="text-[12px] font-medium text-ink-400 group-open:hidden">
          {count} ngjarje · Shfaq
        </span>
        <span className="hidden text-[12px] font-medium text-ink-400 group-open:inline">Fshih</span>
      </summary>
      <div className="grid gap-5 border-t border-line-soft px-4 py-3 md:grid-cols-2">
        <div>
          <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400">Aktiviteti</h4>
          {detail.activities.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-500">Asnjë aktivitet.</p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {detail.activities.map((a) => (
                <li key={a.id}>
                  <p className="text-[13px] text-ink-900">{a.summary}</p>
                  <p className="text-[12px] tabular-nums text-ink-400">
                    {fmtDateTime(a.occurredAt)} · {a.actor?.displayName ?? a.actor?.email ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400">
            Në profilin e punonjësit
          </h4>
          {detail.timeline.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-500">Asnjë ngjarje.</p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {detail.timeline.map((ev) => (
                <li key={ev.id}>
                  <p className="text-[13px] text-ink-900">{ev.title}</p>
                  <p className="text-[12px] tabular-nums text-ink-400">{fmtDateTime(ev.occurredAt)}</p>
                </li>
              ))}
            </ul>
          )}
          {detail.audits.length > 0 ? (
            <>
              <h4 className="mt-4 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400">
                Regjistri i auditimit
              </h4>
              <ul className="mt-2 space-y-1.5">
                {detail.audits.map((a) => (
                  <li key={a.id} className="text-[12px] text-ink-500">
                    <span className="font-semibold text-ink-700">{a.action}</span> ·{" "}
                    <span className="tabular-nums">{a.createdAt ? fmtDateTime(a.createdAt) : "—"}</span>
                    {a.actor ? ` · ${a.actor.displayName ?? a.actor.email}` : ""}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
    </details>
  );
}
