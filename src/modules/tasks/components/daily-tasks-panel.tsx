"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlarmClock,
  Banknote,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileSignature,
  FileText,
  IdCard,
  Landmark,
  Stethoscope,
  MoreHorizontal,
  UserCheck,
  Wallet,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants, Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCan } from "@/components/layout/capability-provider";
import { AtkFilingDialog } from "@/modules/payroll/components/atk-filing-dialog";
import { cn } from "@/lib/utils";
import { approveLeaveRequestAction } from "@/modules/leaves/actions/leave-actions";
import { LeaveRejectDialog } from "@/modules/leaves/components/leave-reject-dialog";
import {
  completeSubtaskAction,
  dismissTaskAction,
  snoozeTaskAction,
  startSubtaskAction,
} from "../actions/task-actions";
import { EmployeeDocumentUploadDialog } from "@/modules/employee-documents/components/employee-document-upload-dialog";
import type {
  DailyTask,
  DailyTasksView,
  SubtaskStatus,
  TaskItem,
  TaskKind,
  TaskSection,
  TaskSeverity,
} from "../types";

function ymd(iso: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

const SECTION_LABELS: Record<TaskSection, string> = {
  today: "Sot",
  week: "Këtë javë",
  later: "Më vonë",
};

/** How many rows a section shows before "Shfaq edhe N". */
const SECTION_VISIBLE: Record<TaskSection, number> = { today: 5, week: 4, later: 3 };

const KIND_ICONS: Record<TaskKind, LucideIcon> = {
  payroll: Wallet,
  "atk-declare": Landmark,
  "atk-pay": Banknote,
  "contract-expiry": FileText,
  leave: CalendarDays,
  "no-contract": FileSignature,
  "iban-missing": Banknote,
  "salary-missing": Wallet,
  "id-missing": IdCard,
  "medical-missing": Stethoscope,
  probation: UserCheck,
  alert: AlertTriangle,
};

const SEVERITY_ICON_TONE: Record<TaskSeverity, string> = {
  critical: "text-tone-danger-fg bg-tone-danger-bg",
  warning: "text-tone-warning-fg bg-tone-warning-bg",
  info: "text-brand-blue bg-fill-faint",
};

const DISMISS_REASONS: Partial<Record<TaskKind, string[]>> = {
  probation: ["Vazhdon punën", "Nuk vazhdon", "Prova u zgjat"],
  "contract-expiry": ["U rinovua jashtë sistemit", "Nuk rinovohet", "Tjetër"],
  alert: ["U zgjidh", "Nuk vlen për ne", "Tjetër"],
};

/** Touch-sized on phones, compact from sm up — same sizes as the rest of Paneli. */
const PHONE_BTN = "h-10 px-3.5 text-[14px] sm:h-7 sm:px-2.5 sm:text-[12px]";
const BTN_PRIMARY = cn(buttonVariants({ size: "sm" }), PHONE_BTN);
const BTN_SECONDARY = cn(buttonVariants({ variant: "secondary", size: "sm" }), PHONE_BTN);
const BTN_APPROVE = cn(
  "inline-flex items-center justify-center whitespace-nowrap rounded-btn border border-tone-success-border bg-tone-success-bg font-medium text-tone-success-fg transition-colors hover:brightness-95 disabled:opacity-50",
  PHONE_BTN,
);
const BTN_REJECT = cn(buttonVariants({ variant: "destructiveOutline", size: "sm" }), PHONE_BTN);

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS_SHORT = ["Jan", "Shk", "Mar", "Pri", "Maj", "Qer", "Korr", "Gush", "Sht", "Tet", "Nën", "Dhj"];

function daysFromToday(iso: string, now: Date): number {
  const [y, m, d] = ymd(iso);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.UTC(y, m - 1, d) - today) / DAY_MS);
}

function dueChip(iso: string | null, now: Date): { label: string; tone: "late" | "soon" | "plain" } | null {
  if (!iso) return null;
  const days = daysFromToday(iso, now);
  if (days < 0) return { label: days === -1 ? "Vonë 1 ditë" : `Vonë ${-days} ditë`, tone: "late" };
  if (days === 0) return { label: "Sot", tone: "soon" };
  if (days === 1) return { label: "Nesër", tone: "soon" };
  const [, m, d] = ymd(iso);
  return { label: `${d} ${MONTHS_SHORT[m - 1] ?? ""}`, tone: "plain" };
}

function minutesLabel(min: number): string {
  if (min < 60) return `rreth ${Math.max(5, Math.round(min / 5) * 5)} min`;
  const h = Math.round((min / 60) * 2) / 2;
  return `rreth ${String(h).replace(".", ",")} orë`;
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const ratio = total === 0 ? 1 : done / total;
  return (
    <div className="relative h-10 w-10 flex-none" aria-hidden>
      <svg viewBox="0 0 36 36" className="h-10 w-10 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3.5" className="stroke-line" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          className={cn(
            "transition-[stroke-dashoffset] duration-500",
            ratio >= 1 ? "stroke-tone-success-fg" : "stroke-brand-blue",
          )}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[10.5px] font-semibold tabular-nums text-ink-900">
        {total === 0 ? <Check className="h-4 w-4 text-tone-success-fg" /> : `${done}/${total}`}
      </span>
    </div>
  );
}

/**
 * "Sot për ty" — the Paneli to-do list. Every row is derived from live data,
 * so fixing the data is what closes it; the menu only snoozes or, for
 * decisions the system cannot see, marks it done.
 */
export function DailyTasksPanel({ view, canAct }: { view: DailyTasksView | null; canAct: boolean }) {
  const router = useRouter();
  const canWriteLeave = useCan("leave.write");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<DailyTask | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const canUpload = useCan("documents.write");
  const canRecordAtk = useCan("payroll.prepare");
  const canSeeSensitive = useCan("documents.sensitive");
  /** Local overrides, so a row moves the moment the server says yes. */
  const [itemStatus, setItemStatus] = useState<Record<string, SubtaskStatus | "done">>({});
  const [goneItems, setGoneItems] = useState<Set<string>>(new Set());
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [upload, setUpload] = useState<{
    employeeId: string;
    name: string;
    itemKey: string;
    type: "ID_CARD" | "MEDICAL_CERTIFICATE";
    nonce: number;
  } | null>(null);
  const now = new Date();

  if (!view) {
    return (
      <section aria-label="Sot për ty" className="rounded-lg border border-line bg-white px-4 py-3">
        <h2 className="text-[13px] font-semibold text-ink-900">Sot për ty</h2>
        <p className="mt-1 text-[12px] text-ink-500">Detyrat nuk u ngarkuan. Rifreskoni faqen.</p>
      </section>
    );
  }

  const tasks = view.tasks.filter((t) => !hidden.has(t.key));
  const bySection: Record<TaskSection, DailyTask[]> = { today: [], week: [], later: [] };
  for (const t of tasks) bySection[t.section].push(t);

  const todayOpen = bySection.today.length;
  const ringDone = view.doneToday;
  const ringTotal = ringDone + todayOpen;
  const totalMinutes = bySection.today.reduce((s, t) => s + t.minutes, 0);

  function hideLocally(key: string) {
    setHidden((prev) => new Set(prev).add(key));
  }

  async function snooze(task: DailyTask, days: 1 | 3 | 7) {
    if (busyKey) return;
    setBusyKey(task.key);
    try {
      const r = await snoozeTaskAction({ taskKey: task.key, days });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      hideLocally(task.key);
      toast.success(days === 1 ? "Do ta shihni nesër." : days === 3 ? "Kthehet pas 3 ditësh." : "Kthehet pas një jave.");
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function approveLeave(task: DailyTask) {
    if (!task.leaveId || busyKey) return;
    setBusyKey(task.key);
    try {
      const r = await approveLeaveRequestAction(task.leaveId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      hideLocally(task.key);
      toast.success("Pushimi u miratua.");
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  function startUpload(item: TaskItem) {
    if (!item.uploadType) return;
    const type = item.uploadType;
    setUpload((prev) => ({
      employeeId: item.id,
      name: item.label,
      itemKey: item.itemKey,
      type,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }

  async function completeItem(item: TaskItem) {
    if (busyItem) return;
    setBusyItem(item.itemKey);
    try {
      const r = await completeSubtaskAction({ taskKey: item.itemKey });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setItemStatus((p) => ({ ...p, [item.itemKey]: "done" }));
      // Show the tick for a moment, then take the name off the list.
      window.setTimeout(() => {
        setGoneItems((p) => new Set(p).add(item.itemKey));
        router.refresh();
      }, 900);
    } finally {
      setBusyItem(null);
    }
  }

  const sectionsShown = (Object.keys(bySection) as TaskSection[]).filter((s) => bySection[s].length > 0);
  const weekCount = bySection.week.length;

  return (
    <section aria-label="Sot për ty" className="rounded-lg border border-line bg-white">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <ProgressRing done={ringDone} total={ringTotal} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-tight text-ink-900">Sot për ty</h2>
          <p className="mt-0.5 text-[12px] text-ink-500">
            {todayOpen > 0 ? (
              <>
                {todayOpen === 1 ? "1 detyrë për sot" : `${todayOpen} detyra për sot`}
                <span className="mx-1.5 text-ink-300" aria-hidden>·</span>
                {minutesLabel(totalMinutes)}
              </>
            ) : tasks.length > 0 ? (
              [
                weekCount > 0 ? `${weekCount} këtë javë` : null,
                bySection.later.length > 0 ? `${bySection.later.length} më vonë` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            ) : (
              "Gjithçka gati."
            )}
            {weekCount > 0 && todayOpen > 0 ? (
              <>
                <span className="mx-1.5 text-ink-300" aria-hidden>·</span>
                {weekCount} këtë javë
              </>
            ) : null}
          </p>
        </div>
        {view.snoozedCount > 0 ? (
          <span className="flex flex-none items-center gap-1 text-[11.5px] text-ink-500">
            <AlarmClock className="h-3.5 w-3.5" aria-hidden />
            {view.snoozedCount} të shtyra
          </span>
        ) : null}
      </header>

      {todayOpen === 0 ? (
        <div className="flex items-start gap-3 px-4 py-3.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-tone-success-fg" aria-hidden />
          <div>
            <p className="text-[13.5px] font-medium text-ink-900">
              {ringDone > 0 ? "Mbaruat për sot. Punë e mirë." : "Sot jeni në rregull."}
            </p>
            <p className="text-[12px] text-ink-500">
              {ringDone > 0
                ? `${ringDone === 1 ? "1 detyrë e kryer" : `${ringDone} detyra të kryera`} sot.`
                : "Asgjë nuk pret vendimin tuaj sot."}
              {tasks.length > 0 ? " Më poshtë është çka vjen më pas." : ""}
            </p>
          </div>
        </div>
      ) : null}

      {sectionsShown.map((section) => {
        const rows = bySection[section];
        const isOpen = expanded[section] ?? false;
        const limit = SECTION_VISIBLE[section];
        const shown = isOpen ? rows : rows.slice(0, limit);
        const more = rows.length - shown.length;
        return (
          <div key={section} className="border-t border-line-soft first:border-t-0">
            <h3 className="flex items-center gap-2 px-4 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
              {SECTION_LABELS[section]}
              <span className="font-normal tabular-nums text-ink-400">{rows.length}</span>
            </h3>
            <ul className="divide-y divide-line-soft">
              {shown.map((task) => (
                <TaskRow
                  key={task.key}
                  task={task}
                  now={now}
                  busy={busyKey === task.key}
                  canAct={canAct}
                  canRecordAtk={canAct && canRecordAtk}
                  canWriteLeave={canWriteLeave}
                  itemsOpen={openItems[task.key] ?? false}
                  onToggleItems={() => setOpenItems((p) => ({ ...p, [task.key]: !p[task.key] }))}
                  onSnooze={(d) => void snooze(task, d)}
                  onDismiss={() => setDismissing(task)}
                  onApprove={() => void approveLeave(task)}
                  onReject={() => task.leaveId && setRejectId(task.leaveId)}
                  subtasks={{
                    status: (i) => itemStatus[i.itemKey] ?? i.status,
                    gone: goneItems,
                    busyItem,
                    canUpload: (i) =>
                      canUpload && (i.uploadType !== "MEDICAL_CERTIFICATE" || canSeeSensitive),
                    canComplete: canAct,
                    onUpload: startUpload,
                    onComplete: (i) => void completeItem(i),
                    openItems: () => setOpenItems((p) => ({ ...p, [task.key]: true })),
                  }}
                />
              ))}
            </ul>
            {more > 0 || (isOpen && rows.length > limit) ? (
              <button
                type="button"
                className="w-full px-4 py-2 text-left text-[12px] font-medium text-brand-blue hover:bg-fill-faint"
                onClick={() => setExpanded((p) => ({ ...p, [section]: !isOpen }))}
              >
                {isOpen ? "Shfaq më pak" : `Shfaq edhe ${more}`}
              </button>
            ) : null}
          </div>
        );
      })}

      <LeaveRejectDialog
        leaveId={rejectId}
        onOpenChange={(o) => !o && setRejectId(null)}
        onRejected={() => router.refresh()}
      />
      {upload ? (
        <EmployeeDocumentUploadDialog
          employeeId={upload.employeeId}
          subjectName={upload.name}
          canSeeSensitive={canSeeSensitive}
          hideTrigger
          request={{ type: upload.type, nonce: upload.nonce }}
          onUploaded={async () => {
            const key = upload.itemKey;
            const r = await startSubtaskAction({ taskKey: key });
            if (!r.ok) {
              toast.error(r.error);
              return;
            }
            setItemStatus((p) => ({ ...p, [key]: "in-progress" }));
          }}
        />
      ) : null}
      <DismissDialog
        task={dismissing}
        onClose={() => setDismissing(null)}
        onDone={(key) => {
          hideLocally(key);
          router.refresh();
        }}
      />
    </section>
  );
}

function TaskRow(props: {
  task: DailyTask;
  now: Date;
  busy: boolean;
  canAct: boolean;
  canWriteLeave: boolean;
  itemsOpen: boolean;
  onToggleItems: () => void;
  onSnooze: (days: 1 | 3 | 7) => void;
  onDismiss: () => void;
  onApprove: () => void;
  onReject: () => void;
  subtasks: SubtaskHandlers;
  canRecordAtk: boolean;
}) {
  const { task, now } = props;
  const Icon = KIND_ICONS[task.kind];
  const chip = dueChip(task.dueIso, now);
  const isLeave = task.kind === "leave" && task.leaveId;
  const items = (task.items ?? []).filter((i) => !props.subtasks.gone.has(i.itemKey));
  const single = items.length === 1 ? items[0] : undefined;
  const singleCanUpload = single?.uploadType != null && props.subtasks.canUpload(single);

  return (
    <li className="px-4 py-2.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full",
              SEVERITY_ICON_TONE[task.severity],
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {isLeave && task.leaveEmployeeId ? (
                <Link
                  href={`/punonjesit/${task.leaveEmployeeId}`}
                  className="text-[13px] font-medium leading-snug text-ink-900 hover:underline"
                >
                  {task.title}
                </Link>
              ) : (
                <span className="text-[13px] font-medium leading-snug text-ink-900">{task.title}</span>
              )}
              {chip ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10.5px] font-medium tabular-nums",
                    chip.tone === "late"
                      ? "bg-tone-danger-bg text-tone-danger-fg"
                      : chip.tone === "soon"
                        ? "bg-tone-warning-bg text-tone-warning-fg"
                        : "bg-fill-faint text-ink-500",
                  )}
                >
                  <Clock className="h-2.5 w-2.5" aria-hidden />
                  {chip.label}
                </span>
              ) : null}
            </div>
            {task.detail ? <p className="text-[12px] leading-snug text-ink-500">{task.detail}</p> : null}
            {task.amountLine ? (
              <p className="text-[12px] font-medium leading-snug text-ink-900 tabular-nums">{task.amountLine}</p>
            ) : null}
            {items.length > 1 ? (
              <button
                type="button"
                onClick={props.onToggleItems}
                aria-expanded={props.itemsOpen}
                className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-brand-blue hover:underline"
              >
                {props.itemsOpen ? "Fshih listën" : `Shiko listën (${items.length})`}
                <ChevronDown
                  className={cn("h-3 w-3 transition-transform", props.itemsOpen && "rotate-180")}
                  aria-hidden
                />
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-none items-center gap-1.5 pl-[38px] sm:pl-0">
          {isLeave ? (
            props.canWriteLeave ? (
              <>
                <button type="button" className={BTN_APPROVE} disabled={props.busy} onClick={props.onApprove}>
                  Mirato
                </button>
                <button type="button" className={BTN_REJECT} onClick={props.onReject}>
                  Refuzo
                </button>
              </>
            ) : (
              <Link href={task.href} className={BTN_SECONDARY}>
                {task.actionLabel}
              </Link>
            )
          ) : items.length > 1 ? (
            // Grouped task: the work happens person by person in the list.
            <button
              type="button"
              onClick={props.itemsOpen ? props.onToggleItems : props.subtasks.openItems}
              className={task.section === "today" ? BTN_PRIMARY : BTN_SECONDARY}
            >
              {props.itemsOpen ? "Mbyll listën" : "Fillo"}
            </button>
          ) : single && singleCanUpload && props.subtasks.status(single) === "todo" ? (
            <button
              type="button"
              onClick={() => props.subtasks.onUpload(single)}
              className={task.section === "today" ? BTN_PRIMARY : BTN_SECONDARY}
            >
              {task.actionLabel}
            </button>
          ) : (single && single.uploadType && props.subtasks.status(single) !== "todo") ||
            (task.atkFiling?.mode === "pay" && props.canRecordAtk) ? null : (
            <Link href={task.href} className={task.section === "today" ? BTN_PRIMARY : BTN_SECONDARY}>
              {task.actionLabel}
            </Link>
          )}
          {task.atkFiling && props.canRecordAtk ? (
            <AtkFilingDialog
              mode={task.atkFiling.mode}
              payrollId={task.atkFiling.payrollId}
              monthLabel={task.atkFiling.monthLabel}
              today={task.atkFiling.todayIso}
              minDate={task.atkFiling.minDate}
              declaredOn={null}
              declaredReference={null}
              declaredSummary={null}
              paidOn={null}
              paidSummary={null}
              triggerLabel={
                task.atkFiling.mode === "pay" ? (
                  task.actionLabel
                ) : (
                  <>
                    <Check className="mr-1 h-3.5 w-3.5" aria-hidden />
                    Kryer
                  </>
                )
              }
              triggerClassName={
                task.atkFiling.mode === "pay"
                  ? task.section === "today"
                    ? BTN_PRIMARY
                    : BTN_SECONDARY
                  : BTN_APPROVE
              }
            />
          ) : null}
          {props.canAct ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex h-10 w-10 items-center justify-center rounded-btn text-ink-500 hover:bg-fill-faint hover:text-ink-900 disabled:opacity-50 sm:h-7 sm:w-7"
                aria-label={`Më shumë për: ${task.title}`}
                disabled={props.busy}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[180px]">
                <DropdownMenuLabel className="text-[11px] font-medium text-ink-500">Shtyje</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => props.onSnooze(1)}>Për nesër</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => props.onSnooze(3)}>Për 3 ditë</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => props.onSnooze(7)}>Për një javë</DropdownMenuItem>
                {task.dismissible ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={props.onDismiss}>Shëno si të kryer</DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {items.length > 1 && props.itemsOpen ? (
        <SubtaskList items={items} handlers={props.subtasks} />
      ) : single && single.uploadType && props.subtasks.status(single) !== "todo" ? (
        <SubtaskList items={items} handlers={props.subtasks} />
      ) : null}
    </li>
  );
}

interface SubtaskHandlers {
  status: (item: TaskItem) => SubtaskStatus | "done";
  gone: Set<string>;
  busyItem: string | null;
  canUpload: (item: TaskItem) => boolean;
  canComplete: boolean;
  onUpload: (item: TaskItem) => void;
  onComplete: (item: TaskItem) => void;
  openItems: () => void;
}

const STATUS_LABEL: Record<SubtaskStatus | "done", string> = {
  todo: "Për t'u bërë",
  "in-progress": "Në progres",
  done: "Kryer",
};

/** ○ to do · ◐ in progress · ✓ done — the same three marks everywhere. */
function StatusMark({ status }: { status: SubtaskStatus | "done" }) {
  if (status === "done") {
    return <CheckCircle2 className="h-[18px] w-[18px] flex-none text-tone-success-fg" aria-hidden />;
  }
  if (status === "in-progress") {
    return (
      <svg viewBox="0 0 18 18" className="h-[18px] w-[18px] flex-none text-brand-blue" aria-hidden>
        <circle cx="9" cy="9" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9 3.5 A5.5 5.5 0 0 1 9 14.5 Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 18 18" className="h-[18px] w-[18px] flex-none text-ink-300" aria-hidden>
      <circle cx="9" cy="9" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SubtaskList({ items, handlers }: { items: TaskItem[]; handlers: SubtaskHandlers }) {
  const counts = { todo: 0, "in-progress": 0, done: 0 };
  for (const i of items) counts[handlers.status(i)] += 1;
  const isUpload = items.some((i) => i.uploadType);

  return (
    <div className="ml-0 mt-2.5 overflow-hidden rounded-lg border border-line sm:ml-[38px]">
      {isUpload ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-soft bg-fill-faint px-3 py-1.5 text-[11.5px] text-ink-500">
          <span className="inline-flex items-center gap-1.5">
            <StatusMark status="todo" />
            {STATUS_LABEL.todo} <span className="tabular-nums text-ink-400">{counts.todo}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <StatusMark status="in-progress" />
            {STATUS_LABEL["in-progress"]}{" "}
            <span className="tabular-nums text-ink-400">{counts["in-progress"]}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <StatusMark status="done" />
            {STATUS_LABEL.done}
          </span>
        </div>
      ) : null}
      <ul className="divide-y divide-line-soft">
        {items.map((item) => {
          const status = handlers.status(item);
          const busy = handlers.busyItem === item.itemKey;
          return (
            <li
              key={item.itemKey}
              className={cn(
                "flex min-h-12 items-center gap-2.5 px-3 py-1.5 transition-colors sm:min-h-10",
                status === "done" && "bg-tone-success-bg/50",
              )}
            >
              <StatusMark status={status} />
              <span className="sr-only">{STATUS_LABEL[status]}:</span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/punonjesit/${item.id}`}
                  className={cn(
                    "block truncate text-[13px] font-medium hover:underline",
                    status === "done" ? "text-ink-400 line-through" : "text-ink-900",
                  )}
                >
                  {item.label}
                </Link>
                {status === "in-progress" ? (
                  <p className="text-[11.5px] text-brand-blue">Skedari u ngarkua. Kontrollojeni dhe shënojeni «Kryer».</p>
                ) : item.hint ? (
                  <p className="text-[11.5px] text-ink-400">{item.hint}</p>
                ) : null}
              </div>
              {status === "done" ? (
                <span className="flex-none text-[12px] font-medium text-tone-success-fg">Kryer</span>
              ) : item.uploadType ? (
                status === "todo" ? (
                  handlers.canUpload(item) ? (
                    <button type="button" className={BTN_SECONDARY} onClick={() => handlers.onUpload(item)}>
                      <Camera className="mr-1 h-3.5 w-3.5" aria-hidden />
                      Ngarko
                    </button>
                  ) : (
                    <Link href={item.href} className={BTN_SECONDARY}>
                      Hap profilin
                    </Link>
                  )
                ) : (
                  <div className="flex flex-none items-center gap-1.5">
                    <Link
                      href={`/punonjesit/${item.id}`}
                      className="hidden text-[12px] font-medium text-brand-blue hover:underline sm:inline"
                    >
                      Shiko
                    </Link>
                    {handlers.canComplete ? (
                      <button
                        type="button"
                        className={BTN_APPROVE}
                        disabled={busy}
                        onClick={() => handlers.onComplete(item)}
                      >
                        <Check className="mr-1 h-3.5 w-3.5" aria-hidden />
                        Kryer
                      </button>
                    ) : null}
                  </div>
                )
              ) : (
                <Link href={item.href} className={BTN_SECONDARY}>
                  {item.actionLabel ?? "Hap"}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DismissDialog({
  task,
  onClose,
  onDone,
}: {
  task: DailyTask | null;
  onClose: () => void;
  onDone: (key: string) => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const options = task ? (DISMISS_REASONS[task.kind] ?? []) : [];

  async function confirm() {
    if (!task || saving) return;
    setSaving(true);
    try {
      const r = await dismissTaskAction({ taskKey: task.key, reason: reason ?? undefined });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("U shënua si e kryer.");
      onDone(task.key);
      setReason(null);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={task != null}
      onOpenChange={(o) => {
        if (!o) {
          setReason(null);
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Shëno si të kryer</DialogTitle>
        </DialogHeader>
        <p className="text-[13px] text-ink-900">{task?.title}</p>
        {options.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Arsyeja">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={reason === o}
                onClick={() => setReason(reason === o ? null : o)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12.5px] transition-colors",
                  reason === o
                    ? "border-brand-blue bg-brand-blue text-white"
                    : "border-line-strong bg-white text-ink-900 hover:bg-fill-faint",
                )}
              >
                {o}
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-[12px] text-ink-500">
          Detyra largohet nga lista. Nëse e njëjta gjë ndodh përsëri, kthehet vetë.
        </p>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="ghost" onClick={onClose}>
            Anulo
          </Button>
          <Button type="button" disabled={saving} onClick={() => void confirm()}>
            Shëno si të kryer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
