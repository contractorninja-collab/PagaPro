"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { TerminationType } from "@prisma/client";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  createTerminationAction,
  updateTerminationAction,
} from "@/modules/terminations/actions/termination-actions";
import { TERMINATION_TYPE_LABELS } from "@/modules/terminations/types";
import { formatSqDate } from "@/modules/employees/components/employees-labels";

const FIELD_LABEL = "text-[12px] font-medium text-ink-700";
const FIELD =
  "h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 outline-none transition-colors focus-visible:border-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:bg-fill-faint";
const TEXTAREA =
  "min-h-[64px] w-full rounded-btn border border-line-strong bg-white px-2.5 py-2 text-[13px] text-ink-900 outline-none transition-colors focus-visible:border-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:bg-fill-faint";

const REASON_REQUIRED: ReadonlySet<TerminationType> = new Set(["PA_PARALAJMERIM", "NGA_PUNEDHENESI"]);

export interface TerminationEmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  personalId: string;
  jobTitle: string | null;
  hireDate: string;
}

export interface TerminationFormValues {
  type: TerminationType;
  terminationDate: string;
  lastWorkingDay: string;
  noticeDate: string;
  noticeDays: string;
  reason: string;
  details: string;
  finalPayrollRequired: boolean;
}

function toIsoNoon(day: string): string {
  return new Date(`${day}T12:00:00.000Z`).toISOString();
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The fields shared by "Fillo një largim" and "Ndrysho". */
function TerminationFields(props: {
  idPrefix: string;
  values: TerminationFormValues;
  onChange: (patch: Partial<TerminationFormValues>) => void;
  disabled: boolean;
}) {
  const { values: v, onChange, idPrefix, disabled } = props;
  const reasonRequired = REASON_REQUIRED.has(v.type);
  return (
    <>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-type`} className={FIELD_LABEL}>
          Lloji i largimit
        </label>
        <select
          id={`${idPrefix}-type`}
          className={FIELD}
          value={v.type}
          onChange={(e) => onChange({ type: e.target.value as TerminationType })}
          disabled={disabled}
        >
          {(Object.keys(TERMINATION_TYPE_LABELS) as TerminationType[]).map((k) => (
            <option key={k} value={k}>
              {TERMINATION_TYPE_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-last`} className={FIELD_LABEL}>
            Dita e fundit e punës
          </label>
          <input
            id={`${idPrefix}-last`}
            type="date"
            className={FIELD}
            value={v.lastWorkingDay}
            onChange={(e) => onChange({ lastWorkingDay: e.target.value })}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-date`} className={FIELD_LABEL}>
            Data e ndërprerjes
          </label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            className={FIELD}
            value={v.terminationDate}
            onChange={(e) => onChange({ terminationDate: e.target.value })}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-notice`} className={FIELD_LABEL}>
            Data e njoftimit
          </label>
          <input
            id={`${idPrefix}-notice`}
            type="date"
            className={FIELD}
            value={v.noticeDate}
            onChange={(e) => onChange({ noticeDate: e.target.value })}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-notice-days`} className={FIELD_LABEL}>
            Afati i njoftimit (ditë)
          </label>
          <input
            id={`${idPrefix}-notice-days`}
            type="number"
            min={0}
            inputMode="numeric"
            className={FIELD}
            value={v.noticeDays}
            onChange={(e) => onChange({ noticeDays: e.target.value })}
            disabled={disabled}
          />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-reason`} className={FIELD_LABEL}>
          Arsyeja{reasonRequired ? " *" : ""}
        </label>
        <textarea
          id={`${idPrefix}-reason`}
          className={TEXTAREA}
          value={v.reason}
          onChange={(e) => onChange({ reason: e.target.value })}
          disabled={disabled}
          placeholder={
            reasonRequired
              ? "E detyrueshme: shkruhet në vendim si bazë e ndërprerjes."
              : "Opsionale"
          }
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-details`} className={FIELD_LABEL}>
          Detaje{v.type === "MANUAL" ? " *" : ""}
        </label>
        <textarea
          id={`${idPrefix}-details`}
          className={TEXTAREA}
          value={v.details}
          onChange={(e) => onChange({ details: e.target.value })}
          disabled={disabled}
        />
      </div>
      <label className="flex items-start gap-2 text-[13px] text-ink-700">
        <input
          type="checkbox"
          className="mt-0.5 h-3.5 w-3.5 accent-brand-blue"
          checked={v.finalPayrollRequired}
          onChange={(e) => onChange({ finalPayrollRequired: e.target.checked })}
          disabled={disabled}
        />
        <span>
          Llogarit pagën e fundit
          <span className="block text-[12px] text-ink-400">
            Përgatitet automatikisht në pagat e muajit të ditës së fundit kur miratohet largimi.
          </span>
        </span>
      </label>
    </>
  );
}

function payload(v: TerminationFormValues) {
  return {
    type: v.type,
    terminationDate: toIsoNoon(v.terminationDate),
    lastWorkingDay: toIsoNoon(v.lastWorkingDay),
    noticeDate: v.noticeDate ? toIsoNoon(v.noticeDate) : null,
    noticeDays: v.noticeDays.trim() === "" ? null : Number(v.noticeDays),
    reason: v.reason.trim() || null,
    details: v.details.trim() || null,
    finalPayrollRequired: v.finalPayrollRequired,
  };
}

function missingRequired(v: TerminationFormValues): string | null {
  if (!v.lastWorkingDay || !v.terminationDate) return "Plotësoni datat.";
  if (REASON_REQUIRED.has(v.type) && !v.reason.trim()) return "Arsyeja është e detyrueshme për këtë lloj largimi.";
  if (v.type === "MANUAL" && !v.details.trim()) return "Detajet janë të detyrueshme për largim manual.";
  return null;
}

export function NewTerminationButton(props: {
  employees: TerminationEmployeeOption[];
  disabled?: boolean;
  size?: "default" | "lg";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [employeeId, setEmployeeId] = useState("");
  const [values, setValues] = useState<TerminationFormValues>(() => ({
    type: "LARGIM_VULLNETAR",
    terminationDate: today(),
    lastWorkingDay: today(),
    noticeDate: "",
    noticeDays: "",
    reason: "",
    details: "",
    finalPayrollRequired: true,
  }));
  const employee = props.employees.find((e) => e.id === employeeId) ?? null;

  function patch(p: Partial<TerminationFormValues>) {
    setValues((prev) => {
      const next = { ...prev, ...p };
      // The termination date follows the last day until someone sets it apart.
      if (p.lastWorkingDay && prev.terminationDate === prev.lastWorkingDay) {
        next.terminationDate = p.lastWorkingDay;
      }
      return next;
    });
  }

  function submit() {
    const missing = missingRequired(values);
    if (missing) {
      toast.error(missing);
      return;
    }
    startTransition(async () => {
      const res = await createTerminationAction({ employeeId, ...payload(values) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Largimi u hap. Vazhdo me hapat më poshtë.");
      setOpen(false);
      setEmployeeId("");
      const id = res.data?.id;
      router.push(id ? `/largimet?rasti=${id}` : "/largimet");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={buttonVariants({ size: props.size ?? "default" })}
          disabled={props.disabled}
        >
          <Plus aria-hidden />
          Fillo një largim
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Fillo një largim</DialogTitle>
          <DialogDescription>
            Hapet si draft. Miratimi, vendimi dhe paga e fundit bëhen hap pas hapi te rasti.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="space-y-1">
            <label htmlFor="new-term-employee" className={FIELD_LABEL}>
              Punonjësi *
            </label>
            <select
              id="new-term-employee"
              className={FIELD}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              disabled={pending}
            >
              <option value="">Zgjidhni punonjësin…</option>
              {props.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.firstName} {e.lastName}
                  {e.jobTitle ? ` · ${e.jobTitle}` : ""}
                </option>
              ))}
            </select>
            {employee ? (
              <p className="text-[12px] text-ink-400">
                Punësuar më {formatSqDate(employee.hireDate)} · {employee.personalId}
              </p>
            ) : null}
          </div>
          <TerminationFields idPrefix="new-term" values={values} onChange={patch} disabled={pending} />
        </div>
        <DialogFooter>
          <button
            type="button"
            className={buttonVariants({ variant: "secondary" })}
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Anulo
          </button>
          <button
            type="button"
            className={buttonVariants()}
            onClick={submit}
            disabled={pending || !employeeId}
          >
            {pending ? "Duke hapur…" : "Hap rastin"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditTerminationButton(props: {
  termination: {
    id: string;
    type: TerminationType;
    terminationDate: string;
    lastWorkingDay: string;
    noticeDate: string | null;
    noticeDays: number | null;
    reason: string | null;
    details: string | null;
    finalPayrollRequired: boolean;
  };
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const t = props.termination;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const initial = (): TerminationFormValues => ({
    type: t.type,
    terminationDate: t.terminationDate.slice(0, 10),
    lastWorkingDay: t.lastWorkingDay.slice(0, 10),
    noticeDate: t.noticeDate?.slice(0, 10) ?? "",
    noticeDays: t.noticeDays == null ? "" : String(t.noticeDays),
    reason: t.reason ?? "",
    details: t.details ?? "",
    finalPayrollRequired: t.finalPayrollRequired,
  });
  const [values, setValues] = useState<TerminationFormValues>(initial);

  function save() {
    const missing = missingRequired(values);
    if (missing) {
      toast.error(missing);
      return;
    }
    startTransition(async () => {
      const res = await updateTerminationAction({ id: t.id, ...payload(values) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Ndryshimet u ruajtën.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setValues(initial());
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), props.className)}
          disabled={props.disabled}
        >
          {props.label ?? "Ndrysho"}
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Arsyeja dhe datat</DialogTitle>
          <DialogDescription>
            Nëse vendimi është gjeneruar, rigjeneroje pas ndryshimit që të marrë të dhënat e reja.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <TerminationFields
            idPrefix={`edit-term-${t.id}`}
            values={values}
            onChange={(p) => setValues((prev) => ({ ...prev, ...p }))}
            disabled={pending}
          />
        </div>
        <DialogFooter>
          <button
            type="button"
            className={buttonVariants({ variant: "secondary" })}
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Anulo
          </button>
          <button type="button" className={buttonVariants()} onClick={save} disabled={pending}>
            {pending ? "Duke ruajtur…" : "Ruaj"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
