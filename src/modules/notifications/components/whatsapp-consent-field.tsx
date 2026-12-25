"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { toWhatsAppNumber } from "@/modules/notifications/whatsapp/phone";
import { setWhatsAppConsentAction } from "@/modules/notifications/actions/whatsapp-consent-actions";

function dmy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

/**
 * "Njoftime WhatsApp" on the profile: whether this person has agreed to
 * receive messages, and whether their number can receive them at all.
 */
export function WhatsAppConsentField(props: {
  employeeId: string;
  phone: string | null;
  consentAt: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const number = toWhatsAppNumber(props.phone);

  function toggle(consent: boolean) {
    startTransition(async () => {
      const r = await setWhatsAppConsentAction({ employeeId: props.employeeId, consent });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(consent ? "Pëlqimi për WhatsApp u shënua." : "Pëlqimi për WhatsApp u hoq.");
      router.refresh();
    });
  }

  const numberNote = number.ok
    ? null
    : number.reason === "missing"
      ? "Shtoni numrin e celularit që të mund të marrë njoftime."
      : number.reason === "landline"
        ? "Numri është fiks: nuk merr WhatsApp."
        : "Numri nuk duket i saktë për WhatsApp.";

  return (
    <div className="grid grid-cols-[148px_minmax(0,1fr)] gap-3 border-b border-line-soft py-1.5 text-[13px] sm:col-span-2">
      <dt className="text-ink-500">Njoftime WhatsApp</dt>
      <dd className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-ink-900">
        <span>
          {props.consentAt ? `Ka dhënë pëlqim më ${dmy(props.consentAt)}` : "Pa pëlqim"}
          {props.consentAt && number.ok ? (
            <span className="text-ink-500"> · {number.e164}</span>
          ) : null}
        </span>
        {props.canEdit ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => toggle(!props.consentAt)}
            className="text-[12.5px] font-medium text-brand-blue hover:underline disabled:opacity-50"
          >
            {props.consentAt ? "Hiq pëlqimin" : "Shëno pëlqimin"}
          </button>
        ) : null}
        {numberNote ? <span className="w-full text-[12px] text-tone-warning-fg">{numberNote}</span> : null}
      </dd>
    </div>
  );
}
