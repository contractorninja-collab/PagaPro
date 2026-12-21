"use client";

import Link from "next/link";
import { LeaveStatusBadge } from "@/modules/leaves/components/leave-status-badge";
import { useCan } from "@/components/layout/capability-provider";
import { Button } from "@/components/ui/button";
import { LEAVE_TYPE_LABELS_SQ, LEAVE_SUBTYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { payrollImpactLabel } from "@/modules/leaves/helpers/payroll-impact-label";
import { formatLeaveRange } from "@/modules/leaves/helpers/leave-date-range";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import { LEAVE_TYPE_TONES, type LeaveConflictFlag } from "@/modules/leaves/components/leave-ui";
import type { PushimetLeaveRowDto } from "@/modules/leaves/types/pushimet";

/** Card actions: thumb-sized on phones, compact from sm up. */
const CARD_BTN = "h-9 px-3 text-[13px] sm:h-6 sm:px-2 sm:text-[12px]";

export function LeaveRequestsMobileList(props: {
  rows: PushimetLeaveRowDto[];
  /** Decision-support warnings — the same set the table and the queue show. */
  flagsFor?: (row: PushimetLeaveRowDto) => LeaveConflictFlag[];
  /** The row currently running a mutation — blocks a second tap. */
  busyId?: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onCancel: (id: string) => void;
  onGenerate: (id: string) => void;
}) {
  const { rows, flagsFor, busyId, onApprove, onReject, onCancel, onGenerate } = props;
  // Hidden rather than disabled here: on a card the buttons are the row's own
  // chrome, and a card of greyed-out buttons reads as broken rather than
  // restricted.
  const canWriteLeave = useCan("leave.write");
  const canWriteDocs = useCan("documents.write");

  if (rows.length === 0) {
    return (
      <div className="px-4 py-10 text-center text-[13px] text-ink-500 md:hidden">
        Asnjë kërkesë për këto filtra.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line-soft md:hidden">
      {rows.map((row) => {
        const flags = (flagsFor?.(row) ?? []).filter((f) => f.key !== "payroll");
        const busy = busyId === row.id;
        const docCount = row.documents?.length ?? 0;
        const newestDocument = row.documents?.[0] ?? null;
        const days = row.workingDays ?? row.totalDays;
        const impact = payrollImpactLabel(row);
        const canApprove = row.status === "PENDING" && canWriteLeave;
        const canCancel = (row.status === "DRAFT" || row.status === "PENDING") && canWriteLeave;
        const canGenerate = row.status === "APPROVED" && canWriteDocs;
        return (
          <li key={row.id} className="px-4 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/pushimet/${row.id}`}
                className="min-w-0 truncate text-[13px] font-medium text-ink-900"
              >
                {row.employeeName}
              </Link>
              <LeaveStatusBadge status={row.status} />
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-500">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${LEAVE_TYPE_TONES[row.type].dot}`} aria-hidden />
              <span className="text-ink-700">{LEAVE_TYPE_LABELS_SQ[row.type]}</span>
              {row.subtype !== "NONE" ? <span>· {LEAVE_SUBTYPE_LABELS_SQ[row.subtype]}</span> : null}
              <span className="tabular-nums">· {formatLeaveRange(row.startDateIso, row.endDateIso, row.dayPart)}</span>
              {days ? <span className="tabular-nums">· {fmtDays(days)} ditë</span> : null}
            </p>
            {impact !== "—" || row.departmentName ? (
              <p className="mt-0.5 text-[12px] text-ink-400">
                {[row.departmentName, impact !== "—" ? impact : null].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            {flags.length > 0 ? (
              <p className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] font-medium">
                {flags.map((f) => (
                  <span
                    key={f.key}
                    className={f.tone === "destructive" ? "text-tone-danger-fg" : "text-tone-warning-fg"}
                  >
                    {f.label}
                  </span>
                ))}
              </p>
            ) : null}
            {/* Mirrors the desktop Dokumenti column — the card used to offer
                "Gjenero dokument…" without ever saying one already existed. */}
            {newestDocument || canApprove || canCancel || canGenerate ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {canApprove ? (
                  <>
                    <Button type="button" size="sm" className={CARD_BTN} disabled={busy} onClick={() => onApprove(row.id)}>
                      Mirato
                    </Button>
                    <Button type="button" size="sm" className={CARD_BTN} variant="destructiveOutline" onClick={() => onReject(row.id)}>
                      Refuzo
                    </Button>
                  </>
                ) : null}
                {canCancel ? (
                  <Button type="button" size="sm" className={CARD_BTN} variant="secondary" disabled={busy} onClick={() => onCancel(row.id)}>
                    Anulo
                  </Button>
                ) : null}
                {newestDocument ? (
                  <Button asChild size="sm" className={CARD_BTN} variant="secondary">
                    <Link href={`/dokumentet/${newestDocument.artifactId}`}>
                      Dokumenti{docCount > 1 ? ` (${docCount})` : ""}
                    </Link>
                  </Button>
                ) : null}
                {canGenerate ? (
                  <Button type="button" size="sm" className={CARD_BTN} variant="secondary" onClick={() => onGenerate(row.id)}>
                    Gjenero dokument…
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
