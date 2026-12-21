"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Download, FileText, Info, MoreVertical, RefreshCw } from "lucide-react";
import type { LeaveType } from "@prisma/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LeaveWallchart } from "@/modules/leaves/wallchart/leave-wallchart";
import { AnnualLeaveBalancePanel } from "@/modules/leaves/components/annual-leave-balance-panel";
import { OtherLeaveBalancePanel } from "@/modules/leaves/components/other-leave-balance-panel";
import { useCan } from "@/components/layout/capability-provider";
import type { AttentionContext } from "@/modules/leaves/helpers/leave-balance-attention";
import type { LeaveQueueDecision } from "@/modules/leaves/services/leave-queue-decision-service";
import type {
  PayrollSyncSkipRow,
  LeaveBalanceTotals,
} from "@/modules/leaves/services/leave-query-service";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { LeaveRequestsMobileList } from "@/modules/leaves/components/leave-requests-mobile-list";
import { LeaveRequestsTable } from "@/modules/leaves/components/leave-requests-table";
import { LeaveRejectDialog } from "@/modules/leaves/components/leave-reject-dialog";
import {
  LEAVE_TYPE_TONES,
  TonePill,
  type LeaveConflictFlag,
  type SemanticTone,
} from "@/modules/leaves/components/leave-ui";
import { formatLeaveRange } from "@/modules/leaves/helpers/leave-date-range";
import { formatSqDate } from "@/modules/employees/components/employees-labels";
import {
  approveLeaveRequestAction,
  bulkApproveLeaveRequestsAction,
  cancelLeaveRequestAction,
  generateLeaveDocumentAction,
  refreshLeaveBalancesAction,
  type BulkApproveOutcome,
} from "@/modules/leaves/actions/leave-actions";
import { LEAVE_TYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { LeaveRulesPanel } from "@/modules/leaves/components/leave-rules-panel";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import type { LeaveRulesSummary } from "@/modules/leaves/services/leave-rules-service";
import {
  PUSHIMET_TABS,
  parsePushimetTab,
  type PushimetTab,
} from "@/modules/leaves/helpers/pushimet-tabs";
import type {
  PushimetEmployeeOptionDto,
  PushimetBalanceRowDto,
  PushimetCalendarChipDto,
  PushimetLeaveRowDto,
  PushimetTemplateOptionDto,
  PushimetWallchartEmployeeDto,
} from "@/modules/leaves/types/pushimet";

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export function PushimetDashboardClient(props: {
  stats: { pending: number; approvedThisUtcMonth: number; draft: number };
  /** Everything that is not pending, paged. */
  rows: PushimetLeaveRowDto[];
  /** Pinned to the top, never paged, and not narrowed by the period — see listLeaveRequestsPage. */
  pendingRows: PushimetLeaveRowDto[];
  /** Balance, coverage, payroll state and waiting age, keyed by leave id. */
  queueDecisions: Record<string, LeaveQueueDecision>;
  /** Rows behind the payroll-sync-skip count, shown in a Sheet. */
  payrollSyncSkips: PayrollSyncSkipRow[];
  /** Company position for the year, from a DB aggregate — not the capped list. */
  balanceTotals: LeaveBalanceTotals;
  /** Computed from today on the server, not from the month being viewed. */
  onLeaveToday: PushimetLeaveRowDto[];
  chips: PushimetCalendarChipDto[];
  /** Every current employee — the wallchart also shows who is present. */
  wallchartEmployees: PushimetWallchartEmployeeDto[];
  /** UTC today as YYYY-MM-DD, decided on the server like every other date. */
  todayIso: string;
  holidayIsoDates: string[];
  calendarYear: number;
  calendarMonth: number;
  balances: PushimetBalanceRowDto[];
  templates: PushimetTemplateOptionDto[];
  page: { page: number; pageCount: number; total: number };
  health: {
    payrollSyncSkips: number;
    lastAccrual: { year: number; month: number } | null;
  };
  /**
   * Leave policy switches, so the balance panels respect a company that turned
   * a warning off instead of showing it alerts it asked not to see.
   */
  leavePolicy: {
    splitLeaveMinWorkingDays: number;
    warnCarryOverExpiry: boolean;
    warnInsufficientBalance: boolean;
  };
  /** The history list's filters, rendered above it on the Kërkesat tab. */
  filtersSlot?: ReactNode;
  /** True when the URL narrows the list (and the wallchart) by person, department, type or status. */
  filtersActive: boolean;
  /** Approved leave starting in the next 30 days. */
  upcoming: PushimetLeaveRowDto[];
  /** Kept for callers; the register form now lives behind the header button only. */
  employees: PushimetEmployeeOptionDto[];
  /** The header's own actions (the "Regjistro pushim" dialog), rendered in the sub-bar. */
  headerActions?: ReactNode;
  /** Phones: the main action as a floating button, after the content. */
  phoneFab?: ReactNode;
  rules: LeaveRulesSummary;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pendingUi, startTransition] = useTransition();

  const shikoParam = searchParams.get("shiko");
  const [tab, setTab] = useState<PushimetTab>(() => parsePushimetTab(shikoParam));
  // A link that changes `?shiko=` (the stale-accrual note, a bookmark) moves the tab.
  useEffect(() => {
    setTab(parsePushimetTab(shikoParam));
  }, [shikoParam]);

  /**
   * Switching tabs is instant — every tab's data is already on the page — and
   * the URL follows, so a tab can be bookmarked or sent and the month arrows,
   * which copy the query string, keep you on the tab you were on.
   */
  function selectTab(next: PushimetTab) {
    setTab(next);
    const p = new URLSearchParams(window.location.search);
    if (next === "kerkesat") p.delete("shiko");
    else p.set("shiko", next);
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `/pushimet?${qs}` : "/pushimet");
  }

  const [rejectId, setRejectId] = useState<string | null>(null);
  const [skipsOpen, setSkipsOpen] = useState(false);

  const [genId, setGenId] = useState<string | null>(null);
  const [genTemplateId, setGenTemplateId] = useState(props.templates[0]?.id ?? "");

  /** The request currently mutating — `Mirato` had no pending state, so a
   *  double-click fired the action twice. */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /**
   * Bulk approval. Selection lives on ids, not rows — after a refresh the
   * approved ones vanish from `pendingRows` and stale ids simply stop counting.
   * The dialog is confirm-then-result: it opens to state what will happen and,
   * when anything fails, stays open with the per-request account instead of
   * compressing five different failures into one toast.
   */
  const canWriteLeave = useCan("leave.write");
  const canWriteDocuments = useCan("documents.write");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkApproveOutcome | null>(null);

  const selectedRows = useMemo(
    () => props.pendingRows.filter((r) => selected.has(r.id)),
    [props.pendingRows, selected],
  );

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulkApprove() {
    if (bulkRunning || selectedRows.length === 0) return;
    setBulkRunning(true);
    try {
      // Display order — startDate ascending, the order the queue argues for.
      const r = await bulkApproveLeaveRequestsAction({
        leaveIds: selectedRows.map((row) => row.id),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const outcome = r.data;
      if (!outcome) return;
      if (outcome.failures.length === 0) {
        toast.success(
          outcome.approved === 1
            ? "1 kërkesë u miratua."
            : `${outcome.approved} kërkesa u miratuan.`,
        );
        setBulkOpen(false);
        setSelected(new Set());
        refresh();
      } else {
        // Keep the dialog open with the account; the queue refreshes behind it.
        setBulkResult(outcome);
        setSelected(new Set(outcome.failures.map((f) => f.leaveId)));
        refresh();
      }
    } finally {
      setBulkRunning(false);
    }
  }

  const prevHref = useMemo(() => {
    const { year, month } = shiftMonth(props.calendarYear, props.calendarMonth, -1);
    const p = new URLSearchParams(searchParams.toString());
    p.set("year", String(year));
    p.set("month", String(month));
    return `/pushimet?${p.toString()}`;
  }, [props.calendarMonth, props.calendarYear, searchParams]);

  const nextHref = useMemo(() => {
    const { year, month } = shiftMonth(props.calendarYear, props.calendarMonth, 1);
    const p = new URLSearchParams(searchParams.toString());
    p.set("year", String(year));
    p.set("month", String(month));
    return `/pushimet?${p.toString()}`;
  }, [props.calendarMonth, props.calendarYear, searchParams]);

  /** Back to the current month, keeping every other filter as it is. */
  const todayMonthHref = useMemo(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("year");
    p.delete("month");
    p.delete("page");
    const qs = p.toString();
    return qs ? `/pushimet?${qs}` : "/pushimet";
  }, [searchParams]);

  /**
   * The export carries the filters currently on screen, minus paging — a CSV of
   * page 3 would be a surprising thing to receive. The route re-reads these with
   * the same parser the page uses, so the file matches the list.
   */
  const exportHref = useMemo(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("page");
    const qs = p.toString();
    return qs ? `/api/leaves/export?${qs}` : "/api/leaves/export";
  }, [searchParams]);

  /**
   * Who is off today, deduplicated by employee. This used to be filtered out of
   * the calendar's chips, so paging to another month answered a question about
   * today with that month's absences.
   */
  const todayOff = useMemo(() => {
    const seen = new Set<string>();
    return props.onLeaveToday.filter((r) => {
      if (seen.has(r.employeeId)) return false;
      seen.add(r.employeeId);
      return true;
    });
  }, [props.onLeaveToday]);

  const balanceIndex = useMemo(() => {
    const m = new Map<string, PushimetBalanceRowDto>();
    for (const b of props.balances) m.set(`${b.employeeId}:${b.leaveType}`, b);
    return m;
  }, [props.balances]);

  function conflictFlags(row: PushimetLeaveRowDto): LeaveConflictFlag[] {
    const flags: LeaveConflictFlag[] = [];
    if (row.affectsPayroll) flags.push({ key: "payroll", label: "Ndikon në pagë", tone: "info" });
    const bal = balanceIndex.get(`${row.employeeId}:${row.type}`);
    if (bal) {
      const remaining = Number(bal.remainingDays);
      const requested = Number(row.workingDays ?? row.totalDays ?? "0");
      if (Number.isFinite(remaining)) {
        if (remaining < 0) {
          flags.push({
            key: "negative",
            label: `Balancë negative (${bal.remainingDays})`,
            tone: "destructive",
          });
        } else if (Number.isFinite(requested) && requested > remaining) {
          flags.push({
            key: "low",
            label: `Balancë e ulët (${bal.remainingDays} ditë)`,
            tone: "warning",
          });
        }
      }
    }
    return flags;
  }

  /**
   * Shared by both balance panels. Built once here because it is the same
   * question for both, and because the panels must never read a clock of their
   * own — todayIso comes from the server for exactly that reason.
   */
  const attentionContext = useMemo<AttentionContext>(
    () => ({
      todayIso: props.todayIso,
      currentYear: Number(props.todayIso.slice(0, 4)),
      splitLeaveMinWorkingDays: props.leavePolicy.splitLeaveMinWorkingDays,
      warnCarryOverExpiry: props.leavePolicy.warnCarryOverExpiry,
      warnInsufficientBalance: props.leavePolicy.warnInsufficientBalance,
    }),
    [props.todayIso, props.leavePolicy],
  );

  /**
   * The accrual job has no scheduler, so "posted a while ago" is the only
   * signal that nobody has run it. Two months of silence is worth a line.
   */
  const accrualStale = useMemo(() => {
    const last = props.health.lastAccrual;
    if (!last) return true;
    const now = new Date();
    const monthsBehind =
      (now.getUTCFullYear() - last.year) * 12 + (now.getUTCMonth() + 1 - last.month);
    return monthsBehind >= 2;
  }, [props.health.lastAccrual]);

  const pageHref = (page: number) => {
    const p = new URLSearchParams(searchParams.toString());
    p.set("page", String(Math.max(1, page)));
    return `/pushimet?${p.toString()}`;
  };

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function runApprove(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const r = await approveLeaveRequestAction(id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.data?.document.generated === false) {
        toast.warning(`Pushimi u miratua, por vendimi nuk u gjenerua: ${r.data.document.reason}`);
      } else {
        toast.success("Pushimi u miratua. Vendimi është te Dokumentet.");
      }
      refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function runCancel(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const r = await cancelLeaveRequestAction(id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Kërkesa u anulua.");
      refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function confirmGenerate() {
    if (!genId || !genTemplateId) {
      toast.error("Zgjidhni një shabllon dokumenti.");
      return;
    }
    const r = await generateLeaveDocumentAction({
      leaveRequestId: genId,
      documentTemplateId: genTemplateId,
    });
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Dokumenti u gjenerua.");
    setGenId(null);
    refresh();
  }

  async function runRefreshBalances() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const r = await refreshLeaveBalancesAction(props.calendarYear);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Balancat u rifreskuan për ${props.calendarYear}.`);
      refresh();
    } finally {
      setRefreshing(false);
    }
  }

  function openGenerate(id: string) {
    setGenTemplateId(props.templates[0]?.id ?? "");
    setGenId(id);
  }

  const attentionTotal =
    props.balanceTotals.carryExpiringSoonCount + props.balanceTotals.negativeCount;

  const todayNames = todayOff.map((r) => r.employeeName.split(/\s+/)[0]).slice(0, 3).join(", ");
  const showBulk = props.pendingRows.length > 1 && canWriteLeave;
  // The queue ignores the period but follows the person/department/type
  // filters; the company-wide count follows nothing. Saying both keeps
  // "0 in the queue" from reading as "nothing to decide".
  const pendingTotal = Math.max(props.stats.pending, props.pendingRows.length);
  const pendingElsewhere = pendingTotal - props.pendingRows.length;

  return (
    <div className={pendingUi ? "opacity-80 transition-opacity" : ""}>
      <AppSubBar
        title="Pushimet"
        description={headerSummary(pendingTotal, todayOff.length, props.calendarYear)}
        flush
        actions={
          <>
            <a href={exportHref} className={buttonVariants({ variant: "secondary" })} download>
              <Download aria-hidden />
              Eksporto CSV
            </a>
            {props.headerActions}
          </>
        }
        phoneActions={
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
              <DropdownMenuItem asChild className="h-10 cursor-pointer">
                <a href={exportHref} download>
                  <Download className="mr-2 h-4 w-4" aria-hidden />
                  Eksporto CSV
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        tabs={
          <div
            role="tablist"
            aria-label="Pushimet"
            className="-mb-px flex gap-5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onKeyDown={(e) => {
              const i = PUSHIMET_TABS.findIndex((t) => t.id === tab);
              const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const next = PUSHIMET_TABS[(i + d + PUSHIMET_TABS.length) % PUSHIMET_TABS.length]!.id;
              selectTab(next);
              document.getElementById(`pushimet-tab-${next}`)?.focus();
            }}
          >
            {PUSHIMET_TABS.map((t) => {
              const active = t.id === tab;
              const count =
                t.id === "kerkesat" && pendingTotal > 0
                  ? pendingTotal
                  : t.id === "bilancet" && attentionTotal > 0
                    ? attentionTotal
                    : null;
              return (
                <button
                  key={t.id}
                  id={`pushimet-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`pushimet-panel-${t.id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => selectTab(t.id)}
                  className={`flex shrink-0 items-center gap-1.5 border-b-2 pb-2 pt-1 text-[13px] transition-colors ${
                    active
                      ? "border-brand-blue font-semibold text-ink-900"
                      : "border-transparent font-medium text-ink-500 hover:text-ink-900"
                  }`}
                >
                  {t.label}
                  {count != null ? (
                    <span
                      className={`rounded-[4px] px-1.5 text-[11px] font-semibold tabular-nums leading-[18px] ${
                        t.id === "bilancet"
                          ? "bg-tone-warning-bg text-tone-warning-fg"
                          : "bg-tone-info-bg text-tone-info-fg"
                      }`}
                    >
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        }
      />

      {/* ---------------------------------------------------------------- Kërkesat */}
      <div
        role="tabpanel"
        id="pushimet-panel-kerkesat"
        aria-labelledby="pushimet-tab-kerkesat"
        hidden={tab !== "kerkesat"}
      >
        {/* The company's position today, in one line of numbers. */}
        {/* On phones it is one short row of the three day-to-day numbers, so the
            decision queue starts on the first screen; balances live in Bilancet. */}
        <div className="-mx-4 grid grid-cols-3 border-b border-line bg-white md:-mx-6 xl:grid-cols-5">
          <StripCell
            label="Presin vendim"
            value={pendingTotal}
            tone={pendingTotal > 0 ? "warning" : undefined}
            sub={
              pendingElsewhere > 0
                ? `${pendingElsewhere} jashtë filtrave të zgjedhur`
                : pendingTotal > 0
                  ? "Radha është më poshtë"
                  : "Asnjë kërkesë e hapur"
            }
          />
          <StripCell
            label="Sot në pushim"
            value={todayOff.length}
            sub={todayOff.length > 0 ? `${todayNames}${todayOff.length > 3 ? "…" : ""}` : "Të gjithë në punë"}
          />
          <StripCell
            className="max-md:border-r-0"
            label="Fillojnë në 30 ditë"
            value={props.upcoming.length}
            sub={
              <button
                type="button"
                className="font-medium text-brand-blue hover:underline"
                onClick={() => selectTab("kalendari")}
              >
                Hap kalendarin
              </button>
            }
          />
          <StripCell
            desktopOnly
            label={`Ditë të mbetura ${props.calendarYear}`}
            value={fmtDays(props.balanceTotals.remainingDays, 1)}
            sub={`Përdorur ${fmtDays(props.balanceTotals.usedDays)} · pushim vjetor`}
          />
          <StripCell
            desktopOnly
            label="Në minus ose skadojnë"
            value={attentionTotal}
            tone={attentionTotal > 0 ? "warning" : undefined}
            sub={
              <button
                type="button"
                className="font-medium text-brand-blue hover:underline"
                onClick={() => selectTab("bilancet")}
              >
                Shiko bilancet
              </button>
            }
          />
        </div>

        <div className="space-y-5 pb-6 pt-4">
          {props.health.payrollSyncSkips > 0 || accrualStale ? (
            <div className="space-y-2">
              {props.health.payrollSyncSkips > 0 ? (
                <Notice
                  tone="warning"
                  title={`${props.health.payrollSyncSkips} ndryshime pushimi nuk arritën te pagat`}
                  text="Orët e pushimit në ato paga janë të vjetruara."
                  action={
                    <Button type="button" variant="secondary" size="sm" onClick={() => setSkipsOpen(true)}>
                      Shiko listën
                    </Button>
                  }
                />
              ) : null}
              {accrualStale ? (
                <Notice
                  tone="neutral"
                  title={
                    props.health.lastAccrual
                      ? `Akumulimi mujor u postua së fundi për ${String(props.health.lastAccrual.month).padStart(2, "0")}/${props.health.lastAccrual.year}`
                      : "Akumulimi mujor nuk është postuar asnjëherë"
                  }
                  text="Postohet vetë çdo natë. Nëse vonesa vazhdon, postojeni nga Rregullat."
                  action={
                    <Button type="button" variant="secondary" size="sm" onClick={() => selectTab("rregullat")}>
                      Hap Rregullat
                    </Button>
                  }
                />
              ) : null}
            </div>
          ) : null}

          {props.pendingRows.length > 0 ? (
            <section aria-labelledby="pushimet-queue" className={BOX}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  {showBulk ? (
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-brand-blue"
                      checked={selectedRows.length === props.pendingRows.length}
                      onChange={() =>
                        setSelected(
                          selectedRows.length === props.pendingRows.length
                            ? new Set()
                            : new Set(props.pendingRows.map((r) => r.id)),
                        )
                      }
                      aria-label="Zgjidh të gjitha kërkesat në pritje"
                    />
                  ) : null}
                  <h2 id="pushimet-queue" className="text-[13px] font-semibold text-ink-900">
                    Presin vendimin tuaj
                    <span className="ml-1.5 font-normal tabular-nums text-ink-400">
                      {props.pendingRows.length}
                    </span>
                  </h2>
                  <span className="hidden text-[12px] text-ink-400 md:inline">
                    · Pas miratimit vendimi gjenerohet vetë dhe orët kalojnë te pagat.
                  </span>
                </div>
                {showBulk ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={selectedRows.length === 0}
                    onClick={() => {
                      setBulkResult(null);
                      setBulkOpen(true);
                    }}
                  >
                    Mirato të zgjedhurat ({selectedRows.length})
                  </Button>
                ) : null}
              </div>
              <ul className="divide-y divide-line-soft">
                {props.pendingRows.map((row) => {
                  const flags = conflictFlags(row).filter((f) => f.key !== "payroll");
                  const d = props.queueDecisions[row.id];
                  // The rail states the worst thing about the row before it is read.
                  const rail =
                    d?.severity === "block"
                      ? "border-l-tone-danger-fg"
                      : d?.severity === "warn"
                        ? "border-l-tone-warning-dot"
                        : "border-l-transparent";
                  const days = row.workingDays ?? row.totalDays;
                  return (
                    <li
                      key={row.id}
                      className={`flex flex-col gap-2 border-l-2 py-2 pl-2.5 pr-3 transition-colors hover:bg-fill-faint sm:flex-row sm:items-center ${rail}`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        {showBulk ? (
                          <input
                            type="checkbox"
                            className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-brand-blue"
                            checked={selected.has(row.id)}
                            onChange={() => toggleSelected(row.id)}
                            aria-label={`Zgjidh kërkesën e ${row.employeeName}`}
                          />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
                            <Link
                              href={`/pushimet/${row.id}`}
                              className="font-medium text-ink-900 hover:text-brand-blue hover:underline"
                            >
                              {row.employeeName}
                            </Link>
                            <TypeDot type={row.type} />
                            <span className="tabular-nums text-ink-700">
                              {formatLeaveRange(row.startDateIso, row.endDateIso, row.dayPart)}
                              {days ? <span className="text-ink-500"> · {fmtDays(days)} ditë</span> : null}
                            </span>
                            {row.departmentName ? (
                              <span className="text-[12px] text-ink-400">{row.departmentName}</span>
                            ) : null}
                          </p>
                          {/* The things the decision actually turns on, printed
                            rather than left behind a click. */}
                          {d || flags.length > 0 ? (
                            <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink-500">
                              {flags.map((f) => (
                                <Fact key={f.key} tone={f.tone}>
                                  {f.label}
                                </Fact>
                              ))}
                              {d?.balanceAfter != null ? (
                                <Fact tone={d.goesNegative ? "destructive" : "neutral"}>
                                  {d.goesNegative
                                    ? `Shkon në ${d.balanceAfter} ditë`
                                    : `Mbetur ${d.balanceBefore} → ${d.balanceAfter}`}
                                </Fact>
                              ) : null}
                              {d ? (
                                <Fact tone="neutral">
                                  {d.departmentHeadcount != null && d.departmentLabel
                                    ? `${d.departmentOff} nga ${d.departmentHeadcount} në ${d.departmentLabel} jashtë`
                                    : `${d.departmentOff} kolegë jashtë atë periudhë`}
                                </Fact>
                              ) : null}
                              {d ? (
                                <Fact tone={d.payrollLocked ? "destructive" : "neutral"}>
                                  {d.payrollLocked
                                    ? `Paga ${d.payrollLabel} është e kyçur — miratimi s'shkon te payroll-i`
                                    : `Prek pagën ${d.payrollLabel}`}
                                </Fact>
                              ) : null}
                              {d && d.waitingDays > 0 ? (
                                <Fact tone={d.waitingDays > 7 ? "destructive" : "neutral"}>
                                  Pret prej {d.waitingDays} ditësh
                                </Fact>
                              ) : null}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      {/* Phones: thumb-sized decisions across the row; desktop keeps the compact trio. */}
                      <div className="flex shrink-0 items-center gap-2 sm:gap-1.5">
                        {canWriteLeave ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              className="h-10 flex-1 text-[14px] sm:h-6 sm:flex-none sm:text-[12px]"
                              disabled={busyId === row.id}
                              onClick={() => void runApprove(row.id)}
                            >
                              Mirato
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructiveOutline"
                              className="h-10 flex-1 text-[14px] sm:h-6 sm:flex-none sm:text-[12px]"
                              onClick={() => setRejectId(row.id)}
                            >
                              Refuzo
                            </Button>
                          </>
                        ) : null}
                        <Button asChild size="sm" variant="ghost" className="h-10 text-[14px] sm:h-6 sm:text-[12px]">
                          <Link href={`/pushimet/${row.id}`}>Detajet</Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section aria-labelledby="pushimet-upcoming" className={BOX}>
              <BoxHeader id="pushimet-upcoming" title="Të miratuara, fillojnë në 30 ditët e ardhshme" count={props.upcoming.length} />
              {props.upcoming.length === 0 ? (
                <p className="px-3 py-4 text-[12.5px] text-ink-500">
                  Asnjë pushim i miratuar nuk fillon në 30 ditët e ardhshme.
                </p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {props.upcoming.map((row) => {
                    const doc = row.documents?.[0];
                    return (
                      <li
                        key={row.id}
                        className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-[13px]"
                      >
                        <Link
                          href={`/pushimet/${row.id}`}
                          className="min-w-0 max-w-[200px] truncate font-medium text-ink-900 hover:text-brand-blue hover:underline"
                        >
                          {row.employeeName}
                        </Link>
                        <TypeDot type={row.type} />
                        <span className="tabular-nums text-ink-700">
                          {formatLeaveRange(row.startDateIso, row.endDateIso, row.dayPart)}
                          {row.workingDays ? (
                            <span className="text-ink-500"> · {fmtDays(row.workingDays)} ditë</span>
                          ) : null}
                        </span>
                        <span className="ml-auto shrink-0">
                          {doc ? (
                            <Link
                              href={`/dokumentet/${doc.artifactId}`}
                              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-blue hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" aria-hidden />
                              Vendimi
                            </Link>
                          ) : canWriteDocuments ? (
                            <Button type="button" size="sm" variant="secondary" onClick={() => openGenerate(row.id)}>
                              Gjenero vendimin
                            </Button>
                          ) : (
                            <span className="text-[12px] text-ink-400">Pa dokument</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="pushimet-today" className={BOX}>
              <BoxHeader id="pushimet-today" title="Sot në pushim" count={todayOff.length} />
              {todayOff.length === 0 ? (
                <p className="px-3 py-4 text-[12.5px] text-ink-500">Askush nuk është në pushim sot.</p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {todayOff.map((c) => (
                    <li key={c.id}>
                      <Link
                        href={`/pushimet/${c.id}`}
                        className="flex min-h-[34px] items-center gap-2 px-3 py-1.5 text-[13px] transition-colors hover:bg-fill-faint"
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${LEAVE_TYPE_TONES[c.type].dot}`}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 truncate font-medium text-ink-900">{c.employeeName}</span>
                        <span className="shrink-0 text-[12px] tabular-nums text-ink-500">
                          deri {formatSqDate(c.endDateIso)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        {/* History: the page is the table — full width, sticky filters and head. */}
        <section aria-label="Historiku i kërkesave" className="-mx-4 border-t border-line bg-white md:-mx-6">
          {props.filtersSlot}
          <LeaveRequestsTable
            rows={props.rows}
            flagsFor={conflictFlags}
            busyId={busyId}
            onApprove={(id) => void runApprove(id)}
            onReject={(id) => setRejectId(id)}
            onCancel={(id) => void runCancel(id)}
            onGenerate={(id) => openGenerate(id)}
          />
          <LeaveRequestsMobileList
            rows={props.rows}
            flagsFor={conflictFlags}
            busyId={busyId}
            onApprove={(id) => void runApprove(id)}
            onReject={(id) => setRejectId(id)}
            onCancel={(id) => void runCancel(id)}
            onGenerate={(id) => openGenerate(id)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft px-4 py-2 text-[12px] text-ink-500 md:px-6">
            <span className="tabular-nums">
              {props.page.total} {props.page.total === 1 ? "kërkesë" : "kërkesa"}
              {props.page.pageCount > 1 ? ` · faqja ${props.page.page} nga ${props.page.pageCount}` : ""}
            </span>
            {props.page.pageCount > 1 ? (
              <div className="flex items-center gap-1.5">
                <Button
                  asChild
                  size="sm"
                  variant="secondary"
                  className={props.page.page <= 1 ? "pointer-events-none opacity-50" : ""}
                >
                  <Link href={pageHref(props.page.page - 1)} aria-disabled={props.page.page <= 1}>
                    E mëparshmja
                  </Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="secondary"
                  className={props.page.page >= props.page.pageCount ? "pointer-events-none opacity-50" : ""}
                >
                  <Link
                    href={pageHref(props.page.page + 1)}
                    aria-disabled={props.page.page >= props.page.pageCount}
                  >
                    Tjetra
                  </Link>
                </Button>
              </div>
            ) : null}
          </div>
        </section>
      </div>
      {/* ---------------------------------------------------------------- Kalendari */}
      <div
        role="tabpanel"
        id="pushimet-panel-kalendari"
        aria-labelledby="pushimet-tab-kalendari"
        hidden={tab !== "kalendari"}
        className="-mx-4 pb-6 md:-mx-6"
      >
        {props.filtersActive ? (
          <p className="border-b border-line bg-tone-warning-bg px-4 py-1.5 text-[12.5px] text-ink-700 md:px-6">
            Kalendari tregon vetëm atë që përputhet me filtrat e Historikut.{" "}
            <Link
              href="/pushimet?shiko=kalendari"
              className="font-semibold text-brand-blue hover:underline"
            >
              Hiq filtrat
            </Link>
          </p>
        ) : null}
        <LeaveWallchart
          year={props.calendarYear}
          month={props.calendarMonth}
          employees={props.wallchartEmployees}
          chips={props.chips}
          holidayIsoDates={props.holidayIsoDates}
          todayIso={props.todayIso}
          prevHref={prevHref}
          nextHref={nextHref}
          todayHref={todayMonthHref}
        />
      </div>

      {/* ---------------------------------------------------------------- Bilancet */}
      <div
        role="tabpanel"
        id="pushimet-panel-bilancet"
        aria-labelledby="pushimet-tab-bilancet"
        hidden={tab !== "bilancet"}
        className="space-y-5 pb-6 pt-4"
      >
        <AnnualLeaveBalancePanel
          balances={props.balances}
          companyTotals={props.balanceTotals}
          year={props.calendarYear}
          attention={attentionContext}
          action={
            !canWriteLeave ? null : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={refreshing}
                onClick={() => void runRefreshBalances()}
                title="Rillogarit kuotat dhe mbetjet nga akumulimi dhe pushimet e miratuara"
              >
                <RefreshCw className={refreshing ? "animate-spin" : ""} aria-hidden />
                Rifresko balancat
              </Button>
            )
          }
        />

        <OtherLeaveBalancePanel balances={props.balances} attention={attentionContext} />

      </div>

      {/* ---------------------------------------------------------------- Rregullat */}
      <div
        role="tabpanel"
        id="pushimet-panel-rregullat"
        aria-labelledby="pushimet-tab-rregullat"
        hidden={tab !== "rregullat"}
        className="pb-6 pt-4"
      >
        <LeaveRulesPanel rules={props.rules} lastAccrual={props.health.lastAccrual} />
      </div>

      {/* Who, why and when — the rows behind the payroll-skip count. */}
      <Sheet open={skipsOpen} onOpenChange={setSkipsOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Ndryshime që nuk arritën te pagat</SheetTitle>
          </SheetHeader>
          {props.payrollSyncSkips.length === 0 ? (
            <p className="px-1 py-6 text-[13px] text-ink-500">
              Asgjë për të shfaqur në 60 ditët e fundit.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-fill overflow-y-auto">
              {props.payrollSyncSkips.map((s) => (
                <li key={s.id} className="py-3">
                  <p className="text-[13px] font-semibold text-ink-900">{s.employeeName}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-500">{s.reason}</p>
                  <p className="mt-1 text-[11.5px] tabular-nums text-ink-400">
                    {formatSqDate(s.occurredAtIso)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SheetContent>
      </Sheet>

      <LeaveRejectDialog
        leaveId={rejectId}
        onOpenChange={(o) => !o && setRejectId(null)}
        onRejected={refresh}
      />

      {/* Bulk approval: confirm first, and after a partial run stay open with
          the per-request account — five different failures do not fit a toast. */}
      <Dialog
        open={bulkOpen}
        onOpenChange={(o) => {
          if (!o && !bulkRunning) {
            setBulkOpen(false);
            setBulkResult(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {bulkResult ? "Rezultati i miratimit" : `Mirato ${selectedRows.length} kërkesa?`}
            </DialogTitle>
          </DialogHeader>

          {bulkResult ? (
            <div className="space-y-3">
              <p className="text-sm">
                {bulkResult.approved === 1
                  ? "1 kërkesë u miratua."
                  : `${bulkResult.approved} kërkesa u miratuan.`}{" "}
                <span className="font-semibold text-tone-danger-fg">
                  {bulkResult.failures.length === 1
                    ? "1 dështoi:"
                    : `${bulkResult.failures.length} dështuan:`}
                </span>
              </p>
              <ul className="max-h-56 space-y-2 overflow-y-auto">
                {bulkResult.failures.map((f) => {
                  const row = props.pendingRows.find((r) => r.id === f.leaveId);
                  return (
                    <li
                      key={f.leaveId}
                      className="rounded-btn border border-tone-danger-border bg-tone-danger-bg px-3 py-2 text-[12.5px]"
                    >
                      <p className="font-semibold text-ink-900">
                        {row ? row.employeeName : "Kërkesë"}
                        {row
                          ? ` · ${formatSqDate(row.startDateIso)} → ${formatSqDate(row.endDateIso)}`
                          : ""}
                      </p>
                      <p className="mt-0.5 text-tone-danger-fg">{f.error}</p>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[12px] text-ink-500">
                Kërkesat e dështuara mbeten të zgjedhura në listë — trajtojini një nga një.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-ink-700">
                Çdo kërkesë miratohet veç e veç, në radhë — bilanci dhe mbivendosjet validohen për
                secilën. Nëse ndonjëra bllokohet, të tjerat vazhdojnë.
              </p>
              <ul className="max-h-56 space-y-1.5 overflow-y-auto">
                {selectedRows.map((row) => {
                  const d = props.queueDecisions[row.id];
                  return (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-2 text-[12.5px]"
                    >
                      <span className="min-w-0 truncate font-medium text-ink-900">
                        {row.employeeName}
                        <span className="text-ink-400">
                          {" "}
                          · {formatSqDate(row.startDateIso)} → {formatSqDate(row.endDateIso)}
                        </span>
                      </span>
                      {d && d.severity !== "clean" ? (
                        <TonePill
                          tone={d.severity === "block" ? "destructive" : "warning"}
                          size="sm"
                        >
                          {d.severity === "block" ? "Bllokim" : "Kujdes"}
                        </TonePill>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              disabled={bulkRunning}
              onClick={() => {
                setBulkOpen(false);
                setBulkResult(null);
              }}
            >
              Mbyll
            </Button>
            {bulkResult ? null : (
              <Button type="button" disabled={bulkRunning} onClick={() => void runBulkApprove()}>
                {bulkRunning ? "Duke miratuar…" : `Mirato ${selectedRows.length}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={genId != null} onOpenChange={(o) => !o && setGenId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gjenero dokumentin e pushimit</DialogTitle>
          </DialogHeader>
          {props.templates.length === 0 ? (
            <p className="text-[13px] text-ink-500">
              Nuk ka shabllone aktive në kategorinë LEAVE. Ngarkoni një shabllon te Dokumentet dhe
              publikoni një version.
            </p>
          ) : (
            <div className="space-y-2">
              <label htmlFor="gen-template" className="text-[12px] font-medium text-ink-500">
                Shablloni
              </label>
              <select
                id="gen-template"
                value={genTemplateId}
                onChange={(e) => setGenTemplateId(e.target.value)}
                className="h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
              >
                {props.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" onClick={() => setGenId(null)}>
              Mbyll
            </Button>
            <Button
              type="button"
              disabled={props.templates.length === 0}
              onClick={() => void confirmGenerate()}
            >
              Gjenero
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {props.phoneFab}
    </div>
  );
}

/* ------------------------------------------------------------------ pieces */

const BOX = "overflow-hidden rounded-[8px] border border-line bg-white";

/** "2 presin vendim · 1 sot në pushim · viti 2026" — what the page is about, in a line. */
function headerSummary(pending: number, today: number, year: number): string {
  const parts = [
    pending === 0 ? "Asnjë kërkesë në pritje" : `${pending} ${pending === 1 ? "pret" : "presin"} vendim`,
    today === 0 ? "askush në pushim sot" : `${today} në pushim sot`,
    `bilancet e vitit ${year}`,
  ];
  return parts.join(" · ");
}

function StripCell({
  label,
  value,
  sub,
  tone,
  desktopOnly,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "warning";
  /** Hidden on phones, where the strip keeps only the day-to-day numbers. */
  desktopOnly?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`min-w-0 border-r border-line-soft px-3 py-2 md:border-b md:px-6 md:py-2.5 xl:border-b-0 xl:last:border-r-0 ${
        desktopOnly ? "hidden md:block" : ""
      } ${className}`}
    >
      <p className="truncate text-[11.5px] font-medium text-ink-500">{label}</p>
      <p
        className={`mt-0.5 font-display text-[18px] font-bold leading-tight tabular-nums ${
          tone === "warning" ? "text-tone-warning-fg" : "text-ink-900"
        }`}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 hidden truncate text-[11.5px] text-ink-500 md:block">{sub}</p> : null}
    </div>
  );
}

/** A slim, one-line alert — the page keeps its height for the work. */
function Notice({
  tone,
  title,
  text,
  action,
}: {
  tone: "warning" | "neutral";
  title: string;
  text: string;
  action?: ReactNode;
}) {
  const Icon = tone === "warning" ? AlertTriangle : Info;
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[8px] border px-3 py-2 ${
        tone === "warning"
          ? "border-tone-warning-border bg-tone-warning-bg"
          : "border-line bg-fill-faint"
      }`}
    >
      <Icon
        className={`h-3.5 w-3.5 shrink-0 ${tone === "warning" ? "text-tone-warning-fg" : "text-ink-500"}`}
        aria-hidden
      />
      <p className="min-w-0 flex-1 text-[12.5px] text-ink-700">
        <span className="font-semibold text-ink-900">{title}.</span> {text}
      </p>
      {action}
    </div>
  );
}

function BoxHeader({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <div className="flex h-9 items-center border-b border-line-soft px-3">
      <h2 id={id} className="truncate text-[13px] font-semibold text-ink-900">
        {title}
        <span className="ml-1.5 font-normal tabular-nums text-ink-400">{count}</span>
      </h2>
    </div>
  );
}

/** Leave type as dot + label: the type is a fact, not a status. */
function TypeDot({ type }: { type: LeaveType }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-ink-700">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${LEAVE_TYPE_TONES[type].dot}`} aria-hidden />
      {LEAVE_TYPE_LABELS_SQ[type]}
    </span>
  );
}

/** One fact on a queue row; colour only where it changes the decision. */
function Fact({ tone, children }: { tone: SemanticTone; children: ReactNode }) {
  const cls =
    tone === "destructive"
      ? "font-medium text-tone-danger-fg"
      : tone === "warning"
        ? "font-medium text-tone-warning-fg"
        : "text-ink-500";
  return <span className={cls}>{children}</span>;
}

