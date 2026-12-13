"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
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
import type { EmployeeListRowDto } from "@/modules/employees/types";
import {
  formatEur,
  formatSqDate,
} from "@/modules/employees/components/employees-labels";
import { EmployeeStatusBadge, EmployeeTypeBadge } from "@/modules/employees/components/employee-status-badge";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import { TerminateEmployeeDialog } from "@/modules/employees/components/terminate-employee-dialog";

const TH =
  "h-10 whitespace-nowrap px-4 text-left align-middle text-[11px] font-bold uppercase tracking-[0.04em] text-ink-400";

function EmployeeAvatar({ row }: { row: EmployeeListRowDto }) {
  const initials = `${row.firstName.charAt(0)}${row.lastName.charAt(0)}`.toUpperCase();
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-navy text-[12px] font-semibold text-white"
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
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Veprime">
            <MoreHorizontal className="h-4 w-4" />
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
}) {
  const { rows, onEdit, highlightId, onAdd, filtered = false } = props;
  const router = useRouter();

  useEffect(() => {
    if (!highlightId) return;
    // The table (desktop) and the cards (phone) both render; scroll to the one shown.
    const visible = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-employee-row="${CSS.escape(highlightId)}"]`),
    ).find((el) => el.offsetParent !== null);
    visible?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlightId, rows]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-white px-6 py-16 text-center shadow-card">
        <p className="text-sm font-semibold text-ink-900">
          {filtered ? "Asnjë punonjës nuk përputhet me filtrat." : "Ende asnjë punonjës."}
        </p>
        <p className="mt-2 text-[13px] text-ink-500">
          {filtered
            ? "Ndryshoni kërkimin ose hiqni filtrat."
            : "Shtoni të parin. Mjaftojnë emri, numri personal, pozita dhe paga."}
        </p>
        {onAdd && !filtered ? (
          <Button type="button" className="mt-4" onClick={onAdd}>
            Shto punonjës
          </Button>
        ) : filtered ? (
          <Button asChild variant="secondary" className="mt-4">
            <Link href="/punonjesit">Hiq filtrat</Link>
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className="hidden rounded-xl border border-line bg-white shadow-card md:block">
        <div className="overflow-x-auto">
          {/* Six columns rather than eight: Pozita sits under the name and the
              status badge already carries the employment type, which kills the
              horizontal scroll on a laptop. */}
          <table className="w-full min-w-[720px] caption-bottom">
            <thead>
              <tr className="border-b border-line-soft bg-fill-faint">
                <th className={TH}>Punonjësi</th>
                <th className={TH}>Pozita &amp; departamenti</th>
                <th className={TH}>Statusi</th>
                <th className={cn(TH, "text-right")}>Paga bruto</th>
                <th className={TH}>Punësimi</th>
                <th className={cn(TH, "w-10 text-right")}>
                  <span className="sr-only">Veprime</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  data-employee-row={row.id}
                  onClick={() => router.push(`/punonjesit/${row.id}`)}
                  className={cn(
                    "cursor-pointer border-b border-fill transition-colors last:border-0 hover:bg-fill-faint",
                    row.id === highlightId && "bg-tone-info-bg shadow-[inset_3px_0_0_theme(colors.brand.blue.DEFAULT)] hover:bg-tone-info-bg",
                  )}
                >
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <EmployeeAvatar row={row} />
                      <div className="min-w-0">
                        <Link
                          href={`/punonjesit/${row.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="block truncate text-[13.5px] font-semibold text-ink-900 hover:text-brand-blue"
                        >
                          {row.firstName} {row.lastName}
                        </Link>
                        <p className="truncate text-xs tabular-nums text-ink-400">{row.personalId}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <p className="truncate text-[13px] text-ink-700">{row.jobTitle ?? "—"}</p>
                    <p className="truncate text-xs text-ink-400">{row.departmentName ?? "—"}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} />
                      {row.employmentType === "CONTRACTOR" ? (
                        <EmployeeTypeBadge employmentType={row.employmentType} />
                      ) : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-[13px] font-semibold tabular-nums text-ink-900">
                    {row.salaryPending ? (
                      <span
                        className="rounded-full bg-tone-warning-bg px-2 py-0.5 text-[11px] font-bold text-tone-warning-fg"
                        title="Profili u krijua pa pagë — Financa duhet ta plotësojë."
                      >
                        Paga mungon
                      </span>
                    ) : (
                      <MaskedAmount value={formatEur(row.baseSalaryMonthly)} />
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[13px] tabular-nums text-ink-500">
                    {formatSqDate(row.hireDate)}
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-line-soft px-4 py-3">
          <p className="text-[12.5px] text-ink-500">
            Shfaqen <span className="font-semibold text-ink-900">{rows.length}</span> punonjës
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <div
            key={row.id}
            data-employee-row={row.id}
            className={cn(
              "rounded-xl border bg-white p-4 shadow-card",
              row.id === highlightId ? "border-brand-blue bg-tone-info-bg" : "border-line",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <EmployeeAvatar row={row} />
                <div className="min-w-0">
                  <Link
                    href={`/punonjesit/${row.id}`}
                    className="block truncate text-[15px] font-semibold text-ink-900 hover:text-brand-blue"
                  >
                    {row.firstName} {row.lastName}
                  </Link>
                  <p className="truncate text-xs tabular-nums text-ink-400">{row.personalId}</p>
                </div>
              </div>
              <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t border-fill pt-3 text-sm">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">Pozita</dt>
                <dd className="text-[13px] text-ink-700">{row.jobTitle ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">Departamenti</dt>
                <dd className="text-[13px] text-ink-700">{row.departmentName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">Statusi</dt>
                <dd className="mt-1">
                  <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">Lloji</dt>
                <dd className="mt-1">
                  <EmployeeTypeBadge employmentType={row.employmentType} />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">Paga bruto</dt>
                <dd className="text-[13px] font-semibold tabular-nums text-ink-900">
                  {row.salaryPending ? (
                    <span className="rounded-full bg-tone-warning-bg px-2 py-0.5 text-[11px] font-bold text-tone-warning-fg">
                      Paga mungon
                    </span>
                  ) : (
                    <MaskedAmount value={formatEur(row.baseSalaryMonthly)} />
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-400">
                  Data e punësimit
                </dt>
                <dd className="text-[13px] tabular-nums text-ink-700">{formatSqDate(row.hireDate)}</dd>
              </div>
            </dl>
          </div>
        ))}
        <p className="px-1 text-[12.5px] text-ink-500">
          Shfaqen <span className="font-semibold text-ink-900">{rows.length}</span> punonjës
        </p>
      </div>
    </>
  );
}
