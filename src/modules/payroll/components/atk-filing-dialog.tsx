"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  clearAtkFilingAction,
  recordAtkFilingAction,
} from "@/modules/payroll/atk/actions/atk-filing-actions";

const FIELD =
  "h-8 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";
const LABEL = "mb-1 block text-[12px] font-medium text-ink-700";

export interface AtkFilingDialogProps {
  payrollId: string;
  /** "Nëntor 2026" */
  monthLabel: string;
  /** Today in Kosovo, YYYY-MM-DD — computed on the server so the default never drifts. */
  today: string;
  /** First allowed date: the first day of the payroll month. */
  minDate: string;
  declaredOn: string | null;
  declaredReference: string | null;
  /** "10 jan 2027 · Arta K." — formatted on the server. */
  declaredSummary: string | null;
  paidOn: string | null;
  paidSummary: string | null;
  /** Trigger text; defaults to "Shëno" / "Ndrysho". */
  triggerLabel?: ReactNode;
  triggerClassName?: string;
}

/**
 * Records what PagaPRO cannot see: the date the month was declared in EDI and
 * the date the tax and pension were paid. Each half saves on its own, so the
 * declaration can be recorded the day it is filed and the payment later.
 */
export function AtkFilingDialog(props: AtkFilingDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [declaredOn, setDeclaredOn] = useState(props.declaredOn ?? props.today);
  const [reference, setReference] = useState(props.declaredReference ?? "");
  const [paidOn, setPaidOn] = useState(props.paidOn ?? props.today);
  const [errors, setErrors] = useState<{ declared?: string; paid?: string }>(
    {},
  );
  const anything = Boolean(props.declaredOn || props.paidOn);

  function run(kind: "declared" | "paid", action: "record" | "clear") {
    setErrors((e) => ({ ...e, [kind]: undefined }));
    startTransition(async () => {
      const res =
        action === "record"
          ? await recordAtkFilingAction({
              payrollId: props.payrollId,
              kind,
              date: kind === "declared" ? declaredOn : paidOn,
              reference: kind === "declared" ? reference : null,
            })
          : await clearAtkFilingAction({ payrollId: props.payrollId, kind });
      if (!res.ok) {
        setErrors((e) => ({
          ...e,
          [kind]: res.fieldErrors?.date ?? res.error,
        }));
        return;
      }
      toast.success(
        action === "clear"
          ? "Shënimi u hoq."
          : kind === "declared"
            ? `Deklarata për ${props.monthLabel} u shënua.`
            : `Pagesa për ${props.monthLabel} u shënua.`,
      );
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {props.triggerLabel ? (
          <button
            type="button"
            className={props.triggerClassName}
            aria-label={`Shëno deklarimin ATK — ${props.monthLabel}`}
          >
            {props.triggerLabel}
          </button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`${anything ? "Ndrysho" : "Shëno"} deklarimin ATK — ${props.monthLabel}`}
          >
            {anything ? "Ndrysho" : "Shëno"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-[440px]">
        <DialogHeader>
          <DialogTitle>ATK · {props.monthLabel}</DialogTitle>
          <DialogDescription>
            PagaPRO nuk e sheh EDI-në e ATK-së. Shënoni këtu kur u dorëzua
            deklarata dhe kur u pagua, që muaji të mbyllet në pasqyrë.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2 border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-ink-900">
              Deklarata në EDI
            </h3>
            {props.declaredSummary ? (
              <span className="truncate text-[12px] text-ink-500">
                {props.declaredSummary}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr]">
            <div>
              <label
                htmlFor={`atk-declared-${props.payrollId}`}
                className={LABEL}
              >
                Dorëzuar më
              </label>
              <input
                id={`atk-declared-${props.payrollId}`}
                type="date"
                className={FIELD}
                value={declaredOn}
                min={props.minDate}
                max={props.today}
                onChange={(e) => setDeclaredOn(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`atk-ref-${props.payrollId}`} className={LABEL}>
                Referenca (opsionale)
              </label>
              <input
                id={`atk-ref-${props.payrollId}`}
                className={FIELD}
                value={reference}
                maxLength={120}
                placeholder="Nr. i konfirmimit nga EDI"
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
          </div>
          {errors.declared ? (
            <p className="text-[12px] text-tone-danger-fg" role="alert">
              {errors.declared}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            {props.declaredOn ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => run("declared", "clear")}
              >
                Hiq shënimin
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={pending || !declaredOn}
              onClick={() => run("declared", "record")}
            >
              {props.declaredOn ? "Ruaj ndryshimin" : "Shëno si të deklaruar"}
            </Button>
          </div>
        </section>

        <section className="space-y-2 border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-ink-900">
              Pagesa e tatimit dhe pensionit
            </h3>
            {props.paidSummary ? (
              <span className="truncate text-[12px] text-ink-500">
                {props.paidSummary}
              </span>
            ) : null}
          </div>
          <div className="sm:w-[150px]">
            <label htmlFor={`atk-paid-${props.payrollId}`} className={LABEL}>
              Paguar më
            </label>
            <input
              id={`atk-paid-${props.payrollId}`}
              type="date"
              className={FIELD}
              value={paidOn}
              min={props.minDate}
              max={props.today}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </div>
          {errors.paid ? (
            <p className="text-[12px] text-tone-danger-fg" role="alert">
              {errors.paid}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            {props.paidOn ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => run("paid", "clear")}
              >
                Hiq shënimin
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={pending || !paidOn}
              onClick={() => run("paid", "record")}
            >
              {props.paidOn ? "Ruaj ndryshimin" : "Shëno si të paguar"}
            </Button>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
