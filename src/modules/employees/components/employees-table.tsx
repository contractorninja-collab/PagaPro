"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FileText, MoreHorizontal } from "lucide-react";
import {
  DocumentPreviewSheet,
  type PreviewArtifact,
} from "@/modules/documents/components/document-preview-sheet";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  archiveEmployeeAction,
  deleteEmployeeAction,
} from "@/modules/employees/actions/employee-actions";
import type {
  ContractorHoursMap,
  EmployeeListRowDto,
  LeaverCaseDto,
  LeaverCaseMap,
} from "@/modules/employees/types";
import { contractEndState, formatTenure } from "@/modules/employees/helpers/employee-list-views";
import {
  formatEur,
  formatSqDate,
} from "@/modules/employees/components/employees-labels";
import { EmployeeStatusBadge } from "@/modules/employees/components/employee-status-badge";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import { TerminateEmployeeDialog } from "@/modules/employees/components/terminate-employee-dialog";

const TH =
  "sticky top-[89px] z-[5] h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD = "h-[34px] whitespace-nowrap px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const ROSTER_TEXT = "whitespace-normal py-1 leading-4 [overflow-wrap:anywhere]";
const ROSTER_DETAIL = "block text-[11.5px] font-normal leading-[13px] text-ink-500";

/** Which column set the list shows — the tab decides. */
export type EmployeesListView = "default" | "contractors" | "leavers";

function isHourly(row: EmployeeListRowDto): boolean {
  return row.compensationBasis === "HOURLY_GROSS";
}

/** A contractor's fee as agreed: net per hour or net per month. */
function ContractorRate({ row }: { row: EmployeeListRowDto }) {
  if (row.salaryPending) {
    return <span className="text-[12px] font-medium text-tone-warning-fg">Tarifa mungon</span>;
  }
  if (isHourly(row)) {
    return <MaskedAmount value={row.hourlyRate ? `${formatEur(row.hourlyRate)}/orë` : "—"} />;
  }
  return <MaskedAmount value={row.baseSalaryMonthly ? `${formatEur(row.baseSalaryMonthly)}/muaj` : "—"} />;
}

function ContractEnd({ endIso, todayIso }: { endIso: string | null; todayIso: string }) {
  const state = contractEndState(endIso, todayIso);
  if (state.kind === "none") return <span className="text-ink-400">Pa afat</span>;
  return (
    <span className="tabular-nums text-ink-700">
      {formatSqDate(endIso)}
      {state.kind === "soon" ? (
        <span className="text-tone-warning-fg">
          {" "}
          · {state.daysLeft === 0 ? "sot" : state.daysLeft === 1 ? "1 ditë" : `${state.daysLeft} ditë`}
        </span>
      ) : state.kind === "expired" ? (
        <span className="font-medium text-tone-danger-fg"> · skadoi</span>
      ) : null}
    </span>
  );
}

function leaveDateOf(row: EmployeeListRowDto, c: LeaverCaseDto | undefined): string | null {
  return c?.terminationDate ?? row.terminationDate;
}

/**
 * Every departure opens its case in Largimet — one place, whether or not a
 * decision was generated. The decision itself is a preview (the PDF), never the
 * document's technical page with its placeholder values.
 */
function LeaverFile({
  c,
  onPreview,
}: {
  c: LeaverCaseDto | undefined;
  onPreview: (c: LeaverCaseDto) => void;
}) {
  if (!c) return <span className="text-ink-400">Regjistruar pa dosje</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <Link
        href={`/largimet?rasti=${c.terminationId}`}
        onClick={(e) => e.stopPropagation()}
        className="font-medium text-brand-blue hover:underline"
      >
        Shiko rastin
      </Link>
      {c.documentId ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview(c);
          }}
          className="inline-flex h-6 w-6 items-center justify-center rounded-btn text-ink-500 transition-colors hover:bg-fill hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
          title={`Shiko vendimin${c.documentTitle ? ` — ${c.documentTitle}` : ""}`}
          aria-label="Shiko vendimin për largim"
        >
          <FileText className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

function EmployeeAvatar({ row }: { row: EmployeeListRowDto }) {
  const initials = `${row.firstName.charAt(0)}${row.lastName.charAt(0)}`.toUpperCase();
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-navy text-[11px] font-semibold text-white"
    >
      {initials}
    </span>
  );
}

function RowActions(props: {
  row: EmployeeListRowDto;
  onEdit: (row: EmployeeListRowDto) => void;
  onRefresh: () => void;
}) {
  const { row, onEdit, onRefresh } = props;
  const canWriteEmployees = useCan("employees.write");
  const router = useRouter();
  const [termOpen, setTermOpen] = useState(false);
  const [confirmInactiveOpen, setConfirmInactiveOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const label = `${row.firstName} ${row.lastName}`;

  const inactive = async () => {
    setPending(true);
    try {
      const res = await archiveEmployeeAction(row.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Punonjësi u shënua si jo aktiv.");
      setConfirmInactiveOpen(false);
      router.refresh();
      onRefresh();
    } finally {
      setPending(false);
    }
  };

  const remove = async () => {
    setPending(true);
    try {
      const res = await deleteEmployeeAction(row.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Punonjësi u fshi.");
      setConfirmDeleteOpen(false);
      router.refresh();
      onRefresh();
    } finally {
      setPending(false);
    }
  };

  const terminated = row.status === "TERMINATED";

  /**
   * Every item in this menu mutates, and there is deliberately no read item —
   * the row and the name already open the profile (see below). So for a member
   * without employees.write the menu has nothing in it, and an empty menu is
   * worse than no menu. The header cell is fixed at w-10, so the row keeps its
   * shape when the trigger goes.
   */
  if (!canWriteEmployees) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-ink-400" aria-label="Veprime">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        {/* No "Shiko profilin" here — the row and the name already open it. */}
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem disabled={terminated} onClick={() => onEdit(row)}>
            Ndrysho
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={terminated || row.status === "INACTIVE"} onClick={() => setConfirmInactiveOpen(true)}>
            Shëno jo aktiv
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={terminated}
            className="text-destructive focus:text-destructive"
            onClick={() => setTermOpen(true)}
          >
            Largo punonjësin
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={terminated}
            className="text-destructive focus:text-destructive"
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Fshi (kushte)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <TerminateEmployeeDialog
        employeeId={row.id}
        employeeLabel={label}
        open={termOpen}
        onOpenChange={setTermOpen}
        onSuccess={() => {
          router.refresh();
          onRefresh();
        }}
      />

      <Dialog open={confirmInactiveOpen} onOpenChange={setConfirmInactiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Jo aktiv?</DialogTitle>
            <DialogDescription>
              {label} do të shfaqet si jo aktiv. Mund të riaktivizohet më vonë duke përditur statusin në formularin e
              ndryshimit.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmInactiveOpen(false)}>
              Anulo
            </Button>
            <Button type="button" disabled={pending} onClick={() => void inactive()}>
              {pending ? "…" : "Konfirmo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fshi punonjësin?</DialogTitle>
            <DialogDescription>
              Lejohet vetëm nëse nuk ka hyrje payroll dhe nuk ka kontrata të lidhura. Ky veprim është i pakthyeshëm.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmDeleteOpen(false)}>
              Anulo
            </Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void remove()}>
              {pending ? "…" : "Fshi përfundimisht"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EmployeesTable(props: {
  rows: EmployeeListRowDto[];
  onEdit: (row: EmployeeListRowDto) => void;
  /** Just saved — marked and scrolled to, so the person sees where it landed. */
  highlightId?: string | null;
  /** Shown in the empty state; omitted for viewers who cannot add. */
  onAdd?: () => void;
  /** True when a search or filter is narrowing the list. */
  filtered?: boolean;
  /** A line under the table, beside the count (e.g. hidden leavers). */
  footerNote?: React.ReactNode;
  view?: EmployeesListView;
  /** Server "today", so expiry warnings do not depend on the viewer's clock. */
  todayIso?: string;
  /** Contractors tab: hours this month; undefined hides the column (no time clock). */
  showContractEnd?: boolean;
  hoursById?: ContractorHoursMap;
  /** Ish-punonjësit tab: the departure case behind each row. */
  leaverCases?: LeaverCaseMap;
}) {
  const {
    rows,
    onEdit,
    highlightId,
    onAdd,
    filtered = false,
    footerNote,
    view = "default",
    todayIso = new Date().toISOString(),
    showContractEnd = false,
    hoursById,
    leaverCases = {},
  } = props;
  const contractors = view === "contractors";
  const leavers = view === "leavers";
  const roster = view === "default";
  const [preview, setPreview] = useState<PreviewArtifact | null>(null);
  const showHours = contractors && hoursById !== undefined;
  const noun = (n: number) =>
    contractors
      ? n === 1 ? "1 kontraktor" : `${n} kontraktorë`
      : leavers
        ? `${n} ish-punonjës`
        : n === 1 ? "1 punonjës" : `${n} punonjës`;
  const router = useRouter();

  useEffect(() => {
    if (!highlightId) return;
    // The specialized views render a separate phone list; scroll to the visible row.
    const visible = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-employee-row="${CSS.escape(highlightId)}"]`),
    ).find((el) => el.offsetParent !== null);
    visible?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlightId, rows]);

  if (rows.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="text-[13.5px] font-semibold text-ink-900">
          {filtered
            ? contractors
              ? "Asnjë kontraktor nuk përputhet me filtrat."
              : leavers
                ? "Asnjë ish-punonjës nuk përputhet me filtrat."
                : "Asnjë punonjës nuk përputhet me filtrat."
            : contractors
              ? "Ende asnjë kontraktor."
              : leavers
                ? "Askush nuk është larguar ende."
                : "Ende asnjë punonjës."}
        </p>
        <p className="mt-1.5 text-[13px] text-ink-500">
          {filtered
            ? "Ndryshoni kërkimin ose hiqni filtrat."
            : leavers
              ? "Largimet e përfunduara te Largimet shfaqen këtu."
              : "Shtoni të parin. Mjaftojnë emri, numri personal, pozita dhe paga."}
        </p>
        {onAdd && !filtered && !leavers ? (
          <Button type="button" className="mt-4" onClick={onAdd}>
            Shto punonjës
          </Button>
        ) : filtered ? (
          <Button asChild variant="secondary" className="mt-4">
            <Link
              href={
                contractors
                  ? "/punonjesit?employmentType=CONTRACTOR"
                  : leavers
                    ? "/punonjesit?status=TERMINATED"
                    : "/punonjesit"
              }
            >
              Hiq filtrat
            </Link>
          </Button>
        ) : null}
      </div>
    );
  }

  const footer = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[12px] text-ink-500 md:px-6">
      <span>{noun(rows.length)}</span>
      {contractors ? (
        <>
          <span className="text-ink-400">·</span>
          <span>paguhen të plota — pa tatim, pa Trust, jashtë deklarimit në ATK</span>
        </>
      ) : null}
      {footerNote ? <span className="text-ink-400">·</span> : null}
      {footerNote ? <span>{footerNote}</span> : null}
    </div>
  );

  return (
    <>
      <div className={roster ? undefined : "hidden md:block"}>
        <div
          className={cn("overflow-x-auto md:overflow-visible", roster && "max-md:max-h-[65dvh] max-md:overflow-auto")}
          role={roster ? "region" : undefined}
          aria-label={roster ? "Lista e punonjësve" : undefined}
          tabIndex={roster ? 0 : undefined}
        >
          <table className={cn("w-full border-separate border-spacing-0", roster ? "min-w-[660px] md:min-w-0" : "min-w-[860px]")}>
            <thead>
              <tr>
                <th scope="col" className={cn(TH, roster && "w-[27%] max-md:left-0 max-md:top-0 max-md:z-[6] max-md:w-[144px] max-md:border-r")}>
                  Emri
                </th>
                <th scope="col" className={cn(TH, roster && "w-[30%] max-md:top-0")}>
                  {roster ? "Pozita dhe departamenti" : "Pozita"}
                </th>
                {roster ? null : <th scope="col" className={TH}>Departamenti</th>}
                {contractors ? (
                  <>
                    <th className={TH}>Baza</th>
                    <th className={cn(TH, "text-right")}>Tarifa</th>
                    {showHours ? <th className={cn(TH, "text-right")}>Orë këtë muaj</th> : null}
                    <th className={TH}>Kontrata deri</th>
                    <th className={TH}>Statusi</th>
                  </>
                ) : leavers ? (
                  <>
                    <th className={TH}>Punësuar</th>
                    <th className={TH}>Larguar</th>
                    <th className={cn(TH, "text-right")}>Kohëzgjatja</th>
                    <th className={TH}>Lloji i largimit</th>
                    <th className={TH}>Dosja e largimit</th>
                  </>
                ) : (
                  <>
                    <th scope="col" className={cn(TH, "max-md:top-0")}>Statusi</th>
                    <th scope="col" className={cn(TH, "text-right max-md:top-0")}>Paga bruto</th>
                    <th scope="col" className={cn(TH, "max-md:top-0")}>{showContractEnd ? "Kontrata deri" : "Punësuar"}</th>
                  </>
                )}
                {leavers ? null : (
                  <th scope="col" className={cn(TH, "w-10", roster && "max-md:right-0 max-md:top-0 max-md:z-[6] max-md:border-l")}>
                    <span className="sr-only">Veprime</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  data-employee-row={row.id}
                  onClick={() => router.push(`/punonjesit/${row.id}`)}
                  className={cn(
                    "group cursor-pointer transition-colors hover:bg-fill-faint [&>td]:border-b [&>td]:border-line-soft",
                    row.id === highlightId &&
                      "bg-tone-info-bg shadow-[inset_3px_0_0_theme(colors.brand.blue.DEFAULT)] hover:bg-tone-info-bg",
                  )}
                >
                  <td className={cn(
                    TD,
                    roster && ROSTER_TEXT,
                    roster && "h-[38px] max-md:sticky max-md:left-0 max-md:z-[1] max-md:h-11 max-md:border-r max-md:bg-white max-md:group-hover:bg-fill-faint",
                    roster && row.id === highlightId && "max-md:bg-tone-info-bg max-md:group-hover:bg-tone-info-bg",
                  )}>
                    <Link
                      href={`/punonjesit/${row.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className={cn("text-ink-900 hover:text-brand-blue hover:underline", roster ? "block font-semibold" : "font-medium")}
                    >
                      {row.firstName} {row.lastName}
                    </Link>
                    {roster ? (
                      <span className={cn(ROSTER_DETAIL, "tabular-nums")}>
                        {row.personalId ? `•••• ${row.personalId.slice(-4)}` : "—"}
                        {row.employmentType === "CONTRACTOR" && row.status !== "ACTIVE" ? " · Kontraktor" : null}
                      </span>
                    ) : (
                      <span className="ml-2 text-[11.5px] tabular-nums text-ink-400">{row.personalId}</span>
                    )}
                  </td>
                  {roster ? (
                    <td className={cn(TD, ROSTER_TEXT, "text-ink-700")}>
                      {row.jobTitle ?? "—"}
                      <span className={ROSTER_DETAIL}>{row.departmentName ?? "—"}</span>
                    </td>
                  ) : (
                    <>
                      <td className={cn(TD, "max-w-[220px] truncate text-ink-700")}>{row.jobTitle ?? "—"}</td>
                      <td className={cn(TD, "text-ink-500")}>{row.departmentName ?? "—"}</td>
                    </>
                  )}
                  {contractors ? (
                    <>
                      <td className={cn(TD, "text-ink-700")}>{isHourly(row) ? "Orare" : "Mujore"}</td>
                      <td className={cn(TD, "text-right tabular-nums text-ink-900")}>
                        <ContractorRate row={row} />
                      </td>
                      {showHours ? (
                        <td className={cn(TD, "text-right tabular-nums text-ink-700")}>
                          {isHourly(row) ? (
                            String(hoursById?.[row.id] ?? 0).replace(".", ",")
                          ) : (
                            <span className="text-ink-400">—</span>
                          )}
                        </td>
                      ) : null}
                      <td className={TD}>
                        <ContractEnd endIso={row.contractEndDate} todayIso={todayIso} />
                      </td>
                      <td className={TD}>
                        {/* Exceptions only: on this tab every row is a contractor, and active is the norm. */}
                        {row.status === "ACTIVE" && !row.onLeaveUntil ? null : (
                          <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} onLeaveUntil={row.onLeaveUntil} />
                        )}
                      </td>
                    </>
                  ) : leavers ? (
                    (() => {
                      const c = leaverCases[row.id];
                      const left = leaveDateOf(row, c);
                      return (
                        <>
                          <td className={cn(TD, "tabular-nums text-ink-500")}>{formatSqDate(row.hireDate)}</td>
                          <td className={cn(TD, "tabular-nums text-ink-900")}>{left ? formatSqDate(left) : "—"}</td>
                          <td className={cn(TD, "text-right tabular-nums text-ink-700")}>
                            {left ? formatTenure(row.hireDate, left) : "—"}
                          </td>
                          <td className={cn(TD, "text-ink-700")}>{c?.typeLabel ?? "—"}</td>
                          <td className={TD}>
                            <LeaverFile
                              c={c}
                              onPreview={(lc) =>
                                setPreview({
                                  id: lc.documentId!,
                                  title: lc.documentTitle ?? "Vendimi për largim",
                                  documentCategory: "TERMINATION",
                                  employeeLabel: `${row.firstName} ${row.lastName}`,
                                  hasPdf: lc.documentHasPdf,
                                })
                              }
                            />
                          </td>
                        </>
                      );
                    })()
                  ) : (
                    <>
                      <td className={TD}>
                        <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} onLeaveUntil={row.onLeaveUntil} />
                      </td>
                      <td className={cn(TD, "text-right font-semibold tabular-nums text-ink-900")}>
                        {row.salaryPending ? (
                          <span
                            className="text-[12px] font-medium text-tone-warning-fg"
                            title="Profili u krijua pa pagë — Financa duhet ta plotësojë."
                          >
                            Paga mungon
                          </span>
                        ) : (
                          <MaskedAmount value={formatEur(row.baseSalaryMonthly)} />
                        )}
                      </td>
                      <td className={cn(TD, "tabular-nums text-ink-500")}>
                        {showContractEnd ? (
                          <ContractEnd endIso={row.contractEndDate} todayIso={todayIso} />
                        ) : (
                          formatSqDate(row.hireDate)
                        )}
                      </td>
                    </>
                  )}
                  {leavers ? null : (
                    <td
                      className={cn(
                        TD,
                        "w-10 text-right",
                        roster && "max-md:sticky max-md:right-0 max-md:z-[1] max-md:border-l max-md:bg-white max-md:group-hover:bg-fill-faint",
                        roster && row.id === highlightId && "max-md:bg-tone-info-bg max-md:group-hover:bg-tone-info-bg",
                      )}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className={cn("inline-flex", !roster && "opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100")}>
                        <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer}
      </div>

      {roster ? null : (
        <ul className="divide-y divide-line-soft md:hidden">
          {rows.map((row) => (
            <li
              key={row.id}
              data-employee-row={row.id}
              className={cn("flex items-center gap-3 px-4 py-2.5", row.id === highlightId && "bg-tone-info-bg")}
            >
              <EmployeeAvatar row={row} />
              <Link href={`/punonjesit/${row.id}`} className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-ink-900">
                  {row.firstName} {row.lastName}
                </span>
                <span className="block truncate text-[12px] text-ink-500">
                  {[row.jobTitle, row.departmentName].filter(Boolean).join(" · ") || "—"}
                </span>
              </Link>
              {leavers ? (
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-[12px] tabular-nums">
                  <span className="text-ink-900">
                    {(() => {
                      const left = leaveDateOf(row, leaverCases[row.id]);
                      return left ? formatSqDate(left) : "—";
                    })()}
                  </span>
                  <span className="text-ink-500">{leaverCases[row.id]?.typeLabel ?? "Pa dosje"}</span>
                </div>
              ) : (
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-[12.5px] tabular-nums text-ink-900">
                    <ContractorRate row={row} />
                  </span>
                  {row.status !== "ACTIVE" || row.onLeaveUntil ? (
                    <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} onLeaveUntil={row.onLeaveUntil} />
                  ) : row.contractEndDate ? (
                    <span className="text-[11.5px]">
                      <ContractEnd endIso={row.contractEndDate} todayIso={todayIso} />
                    </span>
                  ) : null}
                </div>
              )}
              {leavers ? null : <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />}
            </li>
          ))}
          <li className="list-none">{footer}</li>
        </ul>
      )}
      <DocumentPreviewSheet artifact={preview} onOpenChange={(o) => !o && setPreview(null)} />
    </>
  );
}
