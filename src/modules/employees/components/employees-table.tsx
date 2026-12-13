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
import { EmployeeStatusBadge } from "@/modules/employees/components/employee-status-badge";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import { TerminateEmployeeDialog } from "@/modules/employees/components/terminate-employee-dialog";

const TH =
  "sticky top-[89px] z-[5] h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const TD = "h-[34px] whitespace-nowrap px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";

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
}) {
  const { rows, onEdit, highlightId, onAdd, filtered = false, footerNote } = props;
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
      <div className="px-6 py-16 text-center">
        <p className="text-[13.5px] font-semibold text-ink-900">
          {filtered ? "Asnjë punonjës nuk përputhet me filtrat." : "Ende asnjë punonjës."}
        </p>
        <p className="mt-1.5 text-[13px] text-ink-500">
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

  const footer = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[12px] text-ink-500 md:px-6">
      <span>
        {rows.length === 1 ? "1 punonjës" : `${rows.length} punonjës`}
      </span>
      {footerNote ? <span className="text-ink-400">·</span> : null}
      {footerNote ? <span>{footerNote}</span> : null}
    </div>
  );

  return (
    <>
      <div className="hidden md:block">
        <div className="overflow-x-auto md:overflow-visible">
          <table className="w-full min-w-[860px] border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={TH}>Emri</th>
                <th className={TH}>Pozita</th>
                <th className={TH}>Departamenti</th>
                <th className={TH}>Lloji</th>
                <th className={cn(TH, "text-right")}>Paga bruto</th>
                <th className={TH}>Punësuar</th>
                <th className={TH}>Statusi</th>
                <th className={cn(TH, "w-10")}>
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
                    "group cursor-pointer transition-colors hover:bg-fill-faint [&>td]:border-b [&>td]:border-line-soft",
                    row.id === highlightId &&
                      "bg-tone-info-bg shadow-[inset_3px_0_0_theme(colors.brand.blue.DEFAULT)] hover:bg-tone-info-bg",
                  )}
                >
                  <td className={TD}>
                    <Link
                      href={`/punonjesit/${row.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-ink-900 hover:text-brand-blue hover:underline"
                    >
                      {row.firstName} {row.lastName}
                    </Link>
                    <span className="ml-2 text-[11.5px] tabular-nums text-ink-400">{row.personalId}</span>
                  </td>
                  <td className={cn(TD, "max-w-[220px] truncate text-ink-700")}>{row.jobTitle ?? "—"}</td>
                  <td className={cn(TD, "text-ink-500")}>{row.departmentName ?? "—"}</td>
                  <td className={cn(TD, "text-ink-500")}>
                    {row.employmentType === "CONTRACTOR" ? "Kontraktor" : "Punonjës"}
                  </td>
                  <td className={cn(TD, "text-right tabular-nums text-ink-900")}>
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
                  <td className={cn(TD, "tabular-nums text-ink-500")}>{formatSqDate(row.hireDate)}</td>
                  <td className={TD}>
                    <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} />
                  </td>
                  <td className={cn(TD, "w-10 text-right")} onClick={(e) => e.stopPropagation()}>
                    <span className="inline-flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                      <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {footer}
      </div>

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
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-[12.5px] tabular-nums text-ink-900">
                {row.salaryPending ? (
                  <span className="text-tone-warning-fg">Paga mungon</span>
                ) : (
                  <MaskedAmount value={formatEur(row.baseSalaryMonthly)} />
                )}
              </span>
              <EmployeeStatusBadge status={row.status} employmentType={row.employmentType} />
            </div>
            <RowActions row={row} onEdit={onEdit} onRefresh={() => router.refresh()} />
          </li>
        ))}
        <li className="list-none">{footer}</li>
      </ul>
    </>
  );
}
