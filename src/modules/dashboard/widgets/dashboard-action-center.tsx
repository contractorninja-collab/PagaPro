"use client";

import { useState, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { StatusPill } from "@/components/patterns/status-pill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCan } from "@/components/layout/capability-provider";
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatSqDate } from "@/modules/employees/components/employees-labels";
import { approveLeaveRequestAction } from "@/modules/leaves/actions/leave-actions";
import { LeaveRejectDialog } from "@/modules/leaves/components/leave-reject-dialog";
import { LEAVE_STATUS_LABELS_SQ } from "@/modules/leaves/helpers/leave-status-labels";
import type {
  ContractExpiryRow,
  LeavePendingRow,
  LeaveTodayCounts,
  OperationalAlert,
} from "../types/dashboard-types";
import { CONTRACT_TERM_LABELS } from "@/modules/annex/types";
import { LEAVE_TYPE_LABELS_SQ } from "../helpers/dashboard-labels";

/** ATK monthly-declaration deadline row — computed server-side and passed in. */
export interface AtkDeadlineItem {
  title: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  href: string;
}

type QueueTone = "critical" | "warning" | "info" | "neutral";

const TONE_STYLES: Record<QueueTone, { tile: string }> = {
  critical: { tile: "text-tone-danger-fg" },
  warning: { tile: "text-tone-warning-fg" },
  info: { tile: "text-brand-blue" },
  neutral: { tile: "text-ink-400" },
};

const TONE_RANK: Record<QueueTone, number> = { critical: 0, warning: 1, info: 2, neutral: 3 };

/** Enough to be a to-do list, few enough to still read as one. */
const VISIBLE_QUEUE_ITEMS = 6;

const ALERT_CHIP_LABELS: Record<OperationalAlert["severity"], string> = {
  critical: "Kritike",
  warning: "Vëmendje",
  info: "Info",
};

const ALERT_ICONS: Record<OperationalAlert["severity"], LucideIcon> = {
  critical: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

/** Touch-sized on phones, the compact D size from sm up. */
const PHONE_BTN = "h-10 px-3.5 text-[14px] sm:h-6 sm:px-2.5 sm:text-[12px]";
const BTN_PRIMARY = cn(buttonVariants({ size: "sm" }), PHONE_BTN);
const BTN_SECONDARY = cn(buttonVariants({ variant: "secondary", size: "sm" }), PHONE_BTN);
const BTN_APPROVE = cn(
  "inline-flex h-6 items-center justify-center whitespace-nowrap rounded-btn border border-tone-success-border bg-tone-success-bg px-2.5 text-[12px] font-medium text-tone-success-fg transition-colors hover:brightness-95 disabled:opacity-50",
  PHONE_BTN,
);
const BTN_REJECT = cn(buttonVariants({ variant: "destructiveOutline", size: "sm" }), PHONE_BTN);
const LINK_ACTION = "text-[12px] font-medium text-brand-blue hover:underline";

interface QueueItem {
  key: string;
  tone: QueueTone;
  icon: LucideIcon;
  title: ReactNode;
  chip?: { label: string; tone: QueueTone };
  detail?: ReactNode;
  anchorId?: string;
  action?: ReactNode;
}

function QueueRow({ item }: { item: QueueItem }) {
  const t = TONE_STYLES[item.tone];
  const Icon = item.icon;

  return (
    <li
      id={item.anchorId}
      className={cn(
        "flex flex-col gap-1.5 px-4 py-2 sm:min-h-[44px] sm:flex-row sm:items-center sm:gap-3",
        item.anchorId ? "scroll-mt-24" : undefined,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
        <Icon className={cn("mt-0.5 h-4 w-4 flex-none sm:mt-0", t.tile)} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[13px] font-medium leading-snug text-ink-900">{item.title}</span>
            {item.chip ? (
              <StatusPill
                tone={item.chip.tone === "critical" ? "destructive" : item.chip.tone}
                size="sm"
              >
                {item.chip.label}
              </StatusPill>
            ) : null}
          </div>
          {item.detail ? (
            <p className="truncate text-[12px] text-ink-500">{item.detail}</p>
          ) : null}
        </div>
      </div>

      {item.action ? (
        <div className="flex flex-none flex-wrap items-center gap-1.5 pl-[26px] sm:pl-0">
          {item.action}
        </div>
      ) : null}
    </li>
  );
}

/**
 * "Qendra e veprimeve" — the 1b urgency-ranked queue unifying operational alerts,
 * pending leave approvals, expiring contracts and the ATK deadline. Presentation
 * only: reuses the existing DTO slices and leave approve/reject server actions.
 */
export function DashboardActionCenter(props: {
  alerts: OperationalAlert[];
  leavePending: LeavePendingRow[];
  today: LeaveTodayCounts;
  contractExpiries: ContractExpiryRow[];
  atkDeadline: AtkDeadlineItem | null;
  /** Totalet e vërteta nga summary — rreshtat për-artikull janë të kufizuar (take: N). */
  pendingLeaveTotal?: number;
  expiringContractsTotal?: number;
}) {
  const router = useRouter();

  const canWriteLeave = useCan("leave.write");
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function approveLeave(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const r = await approveLeaveRequestAction(id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Pushimi u miratua.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const items: QueueItem[] = [];

  // Operational alerts — the aggregate leave/contract rows are superseded by the
  // richer per-request / per-contract rows below, POR vetëm kur rreshtat i mbulojnë
  // të gjitha (slices janë të kufizuara me take: N — mbi kufi, totali i plotë duhet
  // të mbetet i dukshëm përmes alertit agregat).
  const leaveFullyListed =
    props.leavePending.length >= (props.pendingLeaveTotal ?? props.leavePending.length);
  const contractsFullyListed =
    props.contractExpiries.length >= (props.expiringContractsTotal ?? props.contractExpiries.length);
  for (const alert of props.alerts) {
    if (alert.id === "leave-backlog" && props.leavePending.length > 0 && leaveFullyListed) continue;
    if (alert.id === "contracts-expiring" && props.contractExpiries.length > 0 && contractsFullyListed) continue;
    const tone: QueueTone = alert.severity;
    items.push({
      key: `alert-${alert.id}`,
      tone,
      icon: ALERT_ICONS[alert.severity],
      title: alert.title,
      chip: { label: ALERT_CHIP_LABELS[alert.severity], tone },
      detail: alert.detail,
      action: alert.href ? (
        <Link href={alert.href} className={tone === "info" ? BTN_SECONDARY : BTN_PRIMARY}>
          {alert.actionLabel ?? "Shiko detajet"}
        </Link>
      ) : undefined,
    });
  }

  // Expiring contracts — one row per contract, ranked by urgency bucket.
  props.contractExpiries.forEach((c, idx) => {
    const expired = c.urgency === "expired";
    const tone: QueueTone =
      expired || c.urgency === "7" ? "critical" : c.urgency === "14" ? "warning" : "neutral";
    items.push({
      key: `contract-${c.employeeId}`,
      tone,
      icon: FileText,
      title: expired
        ? `Kontrata e ${c.employeeName} ka skaduar ${-c.daysRemaining === 1 ? "dje" : `para ${-c.daysRemaining} ditësh`}`
        : `Kontrata e ${c.employeeName} skadon ${c.daysRemaining === 0 ? "sot" : `për ${c.daysRemaining} ditë`}`,
      chip: {
        label: expired
          ? "Ka skaduar"
          : c.urgency === "7"
            ? "Kritike"
            : c.urgency === "14"
              ? "≤ 14 ditë"
              : c.urgency === "30"
                ? "≤ 30 ditë"
                : "≤ 60 ditë",
        tone,
      },
      detail: `${c.jobTitle ?? "Pa pozitë"} · ${CONTRACT_TERM_LABELS[c.contractTerm]} · ${expired ? "skadoi" : "skadon"} ${formatSqDate(c.endDateIso)}`,
      anchorId: idx === 0 ? "contracts-expiry" : undefined,
      action: (
        <>
          <Link href="/dokumentet" className={tone === "critical" ? BTN_PRIMARY : BTN_SECONDARY}>
            Rinovo
          </Link>
          <Link href={`/punonjesit/${c.employeeId}`} className={LINK_ACTION}>
            Hap profilin
          </Link>
        </>
      ),
    });
  });

  // Pending leave approvals — keep the inline approve/reject server actions.
  props.leavePending.forEach((row, idx) => {
    items.push({
      key: `leave-${row.id}`,
      tone: "warning",
      icon: CalendarDays,
      title: (
        <>
          <Link href={`/punonjesit/${row.employeeId}`} className="hover:underline">
            {row.employeeName}
          </Link>
          {" — "}
          {LEAVE_TYPE_LABELS_SQ[row.type]}
        </>
      ),
      chip: { label: LEAVE_STATUS_LABELS_SQ[row.status], tone: "warning" },
      detail: `${formatSqDate(row.startDateIso)} – ${formatSqDate(row.endDateIso)} · kërkesë pushimi`,
      anchorId: idx === 0 ? "leave-requests" : undefined,
      // The row stays — it is the dashboard telling you a decision is waiting,
      // which is worth knowing even if somebody else has to make it. Only the
      // two buttons go.
      action: canWriteLeave ? (
        <>
          <button
            type="button"
            className={BTN_APPROVE}
            disabled={busyId === row.id}
            onClick={() => void approveLeave(row.id)}
          >
            Mirato
          </button>
          <button type="button" className={BTN_REJECT} onClick={() => setRejectId(row.id)}>
            Refuzo
          </button>
        </>
      ) : null,
    });
  });

  // ATK monthly declaration deadline.
  if (props.atkDeadline) {
    items.push({
      key: "atk-deadline",
      tone: props.atkDeadline.severity,
      icon: Clock,
      title: props.atkDeadline.title,
      chip: { label: "Afati ATK", tone: props.atkDeadline.severity },
      detail: props.atkDeadline.detail,
      action: (
        <Link href={props.atkDeadline.href} className={LINK_ACTION}>
          Shiko →
        </Link>
      ),
    });
  }

  items.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);

  // A queue that scrolls for two screens stops being a queue. The most urgent
  // handful stay inline; the rest are reachable, and the count never lies.
  const visible = items.slice(0, VISIBLE_QUEUE_ITEMS);
  const hidden = items.length - visible.length;

  return (
    <section aria-label="Qendra e veprimeve" className="rounded-lg border border-line bg-white">
      <header className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 border-b border-line px-4 py-1.5">
        <h2 className="text-[13px] font-semibold text-ink-900">
          Qendra e veprimeve
          <span className="ml-1.5 font-normal text-ink-500 tabular-nums">{items.length}</span>
        </h2>
        <p className="text-[11.5px] text-ink-500">
          Renditur sipas urgjencës
          {props.today.approved + props.today.rejected > 0 ? (
            <>
              <span className="mx-1.5 text-ink-300" aria-hidden>
                ·
              </span>
              Vendime sot: {props.today.approved} miratuar · {props.today.rejected} refuzuar
            </>
          ) : null}
        </p>
      </header>

      {items.length === 0 ? (
        <div className="flex items-center gap-2.5 px-4 py-3">
          <CheckCircle2 className="h-4 w-4 flex-none text-tone-success-fg" aria-hidden />
          <p className="text-[13px] text-ink-900">
            <span className="font-medium">Gjithçka në rregull</span>
            <span className="text-ink-500"> — nuk ka çështje që kërkojnë vëmendje.</span>
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line-soft">
            {visible.map((item) => (
              <QueueRow key={item.key} item={item} />
            ))}
          </ul>
          {hidden > 0 ? (
            <p className="border-t border-line-soft bg-fill-faint px-4 py-1.5 text-[12px] text-ink-500">
              edhe {hidden} çështje të tjera me përparësi më të ulët —{" "}
              <Link href="/pushimet" className="font-medium text-brand-blue hover:underline">
                Pushimet
              </Link>{" "}
              dhe{" "}
              <Link href="/punonjesit" className="font-medium text-brand-blue hover:underline">
                Punonjësit
              </Link>{" "}
              i listojnë të plota.
            </p>
          ) : null}
        </>
      )}

      <LeaveRejectDialog
        leaveId={rejectId}
        onOpenChange={(o) => !o && setRejectId(null)}
        onRejected={() => router.refresh()}
      />
    </section>
  );
}
