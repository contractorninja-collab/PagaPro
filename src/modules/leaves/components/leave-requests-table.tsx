"use client";

import Link from "next/link";
import { FileText, MoreHorizontal } from "lucide-react";
import { LeaveStatusBadge } from "@/modules/leaves/components/leave-status-badge";
import { useCan } from "@/components/layout/capability-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LEAVE_TYPE_LABELS_SQ, LEAVE_SUBTYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { payrollImpactLabel } from "@/modules/leaves/helpers/payroll-impact-label";
import { formatLeaveRange } from "@/modules/leaves/helpers/leave-date-range";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import { LEAVE_TYPE_TONES, type LeaveConflictFlag } from "@/modules/leaves/components/leave-ui";
import type { PushimetLeaveRowDto } from "@/modules/leaves/types/pushimet";

const TH =
  "sticky top-[89px] z-[5] h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";

/**
 * Whether this leave has a document in the archive.
 *
 * Until now the only way to answer that was to open the request. Generating one
 * was already offered in the row menu, so the archive could create documents it
 * then refused to show.
 *
 * `documents === null` means the query did not load them, which is not the same
 * as "none" and must not be drawn as an invitation to generate a second copy.
 */
function LeaveDocumentCell({
  row,
  onGenerate,
}: {
  row: PushimetLeaveRowDto;
  onGenerate: (id: string) => void;
}) {
  const canWriteDocuments = useCan("documents.write");
  const docs = row.documents;
  if (docs === null) return <span className="text-ink-300">—</span>;

  const newest = docs[0];
  if (newest) {
    return (
      <Link
        href={`/dokumentet/${newest.artifactId}`}
        className="inline-flex items-center gap-1 whitespace-nowrap text-[12.5px] font-medium text-brand-blue hover:underline"
      >
        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Hape
        {docs.length > 1 ? (
          <span className="font-medium text-ink-400">+{docs.length - 1}</span>
        ) : null}
      </Link>
    );
  }

  // Only an approved leave can be documented, so nothing else offers the action.
  if (row.status === "APPROVED" && canWriteDocuments) {
    return (
      <button
        type="button"
        onClick={() => onGenerate(row.id)}
        className="whitespace-nowrap text-[12.5px] font-medium text-ink-500 underline-offset-2 transition-colors hover:text-brand-blue hover:underline"
      >
        Gjenero
      </button>
    );
  }

  return <span className="text-ink-300">—</span>;
}

export function LeaveRequestsTable(props: {
  rows: PushimetLeaveRowDto[];
  /** Decision-support warnings, rendered on the row itself. */
  flagsFor?: (row: PushimetLeaveRowDto) => LeaveConflictFlag[];
  /** The row currently running a mutation — blocks a second click. */
  busyId?: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onCancel: (id: string) => void;
  onGenerate: (id: string) => void;
}) {
  const { rows, flagsFor, busyId, onApprove, onReject, onCancel, onGenerate } = props;
  /**
   * The menu keeps its two read links (the request and the employee profile),
   * so its mutations are disabled rather than removed — a menu that changes
   * length by role is harder to learn than one whose items grey out.
   */
  const canWriteLeave = useCan("leave.write");
  const canWriteDocs = useCan("documents.write");

  if (rows.length === 0) {
    return (
      <div className="hidden px-6 py-12 text-center md:block">
        <p className="text-[13px] font-semibold text-ink-900">Asnjë kërkesë për këto filtra.</p>
        <p className="mt-1 text-[12.5px] text-ink-500">
          Ndryshoni muajin ose statusin, ose pastroni filtrat.
        </p>
      </div>
    );
  }

  return (
    <div className="hidden md:block">
      <div className="overflow-x-auto lg:overflow-visible">
        <table className="w-full min-w-[920px] border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={TH}>Punonjësi</th>
              <th className={TH}>Lloji</th>
              <th className={TH}>Periudha</th>
              <th className={`${TH} text-right`}>Ditë</th>
              <th className={TH}>Statusi</th>
              <th className={TH}>Pagat</th>
              <th className={TH}>Dokumenti</th>
              <th className={`${TH} w-10`}>
                <span className="sr-only">Veprime</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const tone = LEAVE_TYPE_TONES[row.type];
              // "Ndikon në pagë" is the Pagat column's job; the row only
              // repeats warnings that change the decision.
              const flags = (flagsFor?.(row) ?? []).filter((f) => f.key !== "payroll");
              const busy = busyId === row.id;
              const days = row.workingDays ?? row.totalDays;
              return (
                <tr key={row.id} className="group transition-colors hover:bg-fill-faint">
                  <td className={TD}>
                    <Link
                      href={`/pushimet/${row.id}`}
                      className="font-medium text-ink-900 hover:text-brand-blue hover:underline"
                    >
                      {row.employeeName}
                    </Link>
                    {row.departmentName ? (
                      <span className="ml-2 text-[12px] text-ink-400">{row.departmentName}</span>
                    ) : null}
                    {flags.map((f) => (
                      <span
                        key={f.key}
                        className={`ml-2 text-[12px] font-medium ${
                          f.tone === "destructive" ? "text-tone-danger-fg" : "text-tone-warning-fg"
                        }`}
                      >
                        {f.label}
                      </span>
                    ))}
                  </td>
                  <td className={TD}>
                    <span className="inline-flex items-center gap-1.5 text-ink-700">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden />
                      {LEAVE_TYPE_LABELS_SQ[row.type]}
                      {row.subtype !== "NONE" ? (
                        <span className="text-[12px] text-ink-400">· {LEAVE_SUBTYPE_LABELS_SQ[row.subtype]}</span>
                      ) : null}
                    </span>
                  </td>
                  <td className={`${TD} tabular-nums text-ink-700`}>
                    {formatLeaveRange(row.startDateIso, row.endDateIso, row.dayPart)}
                  </td>
                  <td className={`${TD} text-right tabular-nums text-ink-700`}>
                    {days ? fmtDays(days) : "—"}
                  </td>
                  <td className={TD}>
                    <LeaveStatusBadge status={row.status} />
                  </td>
                  <td className={`${TD} text-[12.5px] text-ink-500`}>{payrollImpactLabel(row)}</td>
                  <td className={TD}>
                    <LeaveDocumentCell row={row} onGenerate={onGenerate} />
                  </td>
                  <td className={`${TD} text-right`}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="Veprime"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-btn text-ink-400 transition-colors hover:bg-fill-hover hover:text-ink-900"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem asChild>
                          <Link href={`/pushimet/${row.id}`}>Shiko detajet</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/punonjesit/${row.employeeId}`}>Profili i punonjësit</Link>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {row.status === "PENDING" ? (
                          <>
                            <DropdownMenuItem disabled={busy || !canWriteLeave} onClick={() => onApprove(row.id)}>
                              Mirato
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={!canWriteLeave} onClick={() => onReject(row.id)}>
                              Refuzo…
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        {row.status === "DRAFT" || row.status === "PENDING" ? (
                          <DropdownMenuItem disabled={busy || !canWriteLeave} onClick={() => onCancel(row.id)}>
                            Anulo kërkesën
                          </DropdownMenuItem>
                        ) : null}
                        {row.status === "APPROVED" ? (
                          <DropdownMenuItem disabled={!canWriteDocs} onClick={() => onGenerate(row.id)}>
                            Gjenero dokument…
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
