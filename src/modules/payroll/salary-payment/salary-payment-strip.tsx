"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { clearSalariesPaidAction, recordSalariesPaidAction } from "./salary-payment-actions";
import type { SalaryPaymentStatusDto } from "./salary-payment-service";

export interface SalaryPaymentStripProps {
  payrollId: string;
  monthLabel: string;
  status: SalaryPaymentStatusDto;
  /** Company switch "Njoftime me WhatsApp për punonjësit". */
  whatsappEnabled: boolean;
  /** Today in Kosovo and the first day of the payroll month, YYYY-MM-DD. */
  today: string;
  minDate: string;
  canEdit: boolean;
}

function dmy(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The step after the payroll is approved and the money has gone out: record
 * the date salaries reached employees. With the WhatsApp switch on, that is
 * also the moment employees are told.
 */
export function SalaryPaymentStrip(props: SalaryPaymentStripProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(props.status.paidOn ?? props.today);
  const [dateError, setDateError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const paidOn = props.status.paidOn;
  const wa = props.status.whatsapp;

  function save() {
    setDateError(null);
    startTransition(async () => {
      const r = await recordSalariesPaidAction({ payrollId: props.payrollId, date });
      if (!r.ok) {
        setDateError(r.fieldErrors?.date ?? null);
        toast.error(r.error);
        return;
      }
      const w = r.whatsapp;
      const notSent = w ? w.skipped.noConsent + w.skipped.noPhone + w.skipped.badPhone : 0;
      toast.success(
        w && !w.disabled && (w.queued > 0 || notSent > 0)
          ? `Pagat u shënuan të paguara. ${plural(w.queued, "punonjës merr", "punonjës marrin")} njoftim në WhatsApp${
              notSent > 0 ? `; ${notSent} pa pëlqim ose pa numër celulari.` : "."
            }`
          : "Pagat u shënuan të paguara.",
      );
      setOpen(false);
      router.refresh();
    });
  }

  function clear() {
    startTransition(async () => {
      const r = await clearSalariesPaidAction(props.payrollId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Shënimi i pagesës u hoq.");
      router.refresh();
    });
  }

  const waLine = wa
    ? [
        wa.sent > 0 ? plural(wa.sent, "dërguar", "dërguar") : null,
        wa.pending > 0 ? `${wa.pending} në pritje` : null,
        wa.failed > 0 ? `${wa.failed} dështuan` : null,
        wa.skipped > 0 ? `${wa.skipped} pa pëlqim ose numër` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <section className="-mx-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2 md:-mx-6 md:px-6">
      {paidOn ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-tone-success-fg" aria-hidden />
      ) : (
        <Wallet className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
      )}
      <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed">
        <span className="font-semibold text-ink-900">
          {paidOn ? `Pagat u paguan më ${dmy(paidOn)}` : "Pagat te punonjësit"}
        </span>{" "}
        <span className="text-ink-500">
          {paidOn
            ? waLine
              ? `· WhatsApp: ${waLine}`
              : ""
            : props.whatsappEnabled
              ? "· Kur t'i shënoni të paguara, punonjësit me pëlqim marrin njoftim në WhatsApp."
              : "· Shënoni datën kur pagat arritën te punonjësit."}
        </span>
      </div>
      {props.canEdit ? (
        <div className="flex items-center gap-1.5">
          {paidOn ? (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)} disabled={pending}>
                Ndrysho datën
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={clear} disabled={pending}>
                Hiq
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" onClick={() => setOpen(true)} disabled={pending}>
              Pagat u paguan
            </Button>
          )}
        </div>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Pagat u paguan · {props.monthLabel}</DialogTitle>
            <DialogDescription>
              Data kur pagat neto arritën te punonjësit. Shumat nuk ndryshojnë.
              {props.whatsappEnabled
                ? " Punonjësit me pëlqim marrin një njoftim në WhatsApp, pa shumën e pagës."
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div>
            <label htmlFor="salary-paid-date" className="mb-1 block text-[12px] font-medium text-ink-700">
              Data e pagesës
            </label>
            <input
              id="salary-paid-date"
              type="date"
              value={date}
              min={props.minDate}
              max={props.today}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 sm:h-8"
              aria-invalid={dateError ? true : undefined}
            />
            {dateError ? <p className="mt-1 text-[12px] text-tone-danger-fg">{dateError}</p> : null}
            {paidOn && props.whatsappEnabled ? (
              <p className="mt-2 text-[12px] text-ink-500">
                Kush e ka marrë njoftimin nuk e merr përsëri.
              </p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Anulo
            </Button>
            <Button type="button" onClick={save} disabled={pending || !date}>
              {pending ? "Duke ruajtur…" : "Ruaj"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
