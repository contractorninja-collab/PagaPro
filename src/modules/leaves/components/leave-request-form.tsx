"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { LeaveSubtype, LeaveType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { FIELD_CONTROL } from "@/modules/leaves/components/leave-ui";
import {
  approveLeaveRequestAction,
  createLeaveRequestAction,
  previewLeaveRangeAction,
  type LeaveRangePreview,
} from "@/modules/leaves/actions/leave-actions";
import {
  LEAVE_TYPE_HELP_SQ,
  LEAVE_TYPE_LABELS_SQ,
  LEAVE_SUBTYPE_LABELS_SQ,
  medicalLeaveSubtypeLabel,
  subtypesForLeaveType,
} from "@/modules/leaves/helpers/leave-type-metadata";
import type { PushimetEmployeeOptionDto } from "@/modules/leaves/types/pushimet";

const LABEL = "text-[12.5px] font-semibold text-ink-700";

/**
 * Registering a leave, as one form used in two places: inline on the Kërkesat
 * tab, where HR records leave that was agreed in person, and in the header
 * dialog. The days, holidays and the balance after are computed by the server
 * while dates are picked, so nobody counts working days by hand.
 *
 * `approveOption` adds "Mirato tani": HR recording an agreed leave should not
 * have to find their own request in the queue and approve it a second time.
 * Approval produces the decision document on its own (see
 * leave-auto-document-service), so the label says so.
 */
export function LeaveRequestForm({
  employees,
  idPrefix,
  approveOption = false,
  allowHalfDay = false,
  onDone,
  onCancel,
}: {
  employees: PushimetEmployeeOptionDto[];
  /** Company opt-in: annual leave may be a half day (0.5 day, half the hours). */
  allowHalfDay?: boolean;
  /** Keeps ids unique when the form is on the page and in a dialog at once. */
  idPrefix: string;
  approveOption?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [approveNow, setApproveNow] = useState(true);
  const [form, setForm] = useState({
    employeeId: "",
    type: "PUSHIM_VJETOR" as LeaveType,
    subtype: "NONE" as LeaveSubtype,
    startDateIso: "",
    endDateIso: "",
    reason: "",
  });
  // "" = whole days. Only offered for annual leave when the company allows it.
  const [dayPart, setDayPart] = useState<"" | "MORNING" | "AFTERNOON">("");
  const halfDayOn = allowHalfDay && form.type === "PUSHIM_VJETOR" && dayPart !== "";
  const [preview, setPreview] = useState<LeaveRangePreview | null>(null);
  // The balance gate is the one block management may overrule in writing: when
  // the server says INSUFFICIENT_BALANCE the form opens the override panel
  // instead of dead-ending — days go into debt and refill as months accrue.
  const [overridePanel, setOverridePanel] = useState<{
    message: string;
  } | null>(null);
  const [overrideApprovedBy, setOverrideApprovedBy] = useState("");

  function resetOverride() {
    setOverridePanel(null);
    setOverrideApprovedBy("");
  }

  useEffect(() => {
    if (!form.employeeId || !form.startDateIso || !form.endDateIso) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      void previewLeaveRangeAction({
        employeeId: form.employeeId,
        type: form.type,
        startDateIso: form.startDateIso,
        endDateIso: halfDayOn ? form.startDateIso : form.endDateIso,
        dayPart: halfDayOn ? dayPart : null,
      }).then((res) => setPreview(res.ok && res.data ? res.data : null));
    }, 400);
    return () => clearTimeout(timer);
  }, [form.employeeId, form.type, form.startDateIso, form.endDateIso, halfDayOn, dayPart]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!form.employeeId || !form.startDateIso || !form.endDateIso) {
      toast.error("Plotësoni punonjësin dhe datat.");
      return;
    }
    if (overridePanel && overrideApprovedBy.trim().length < 3) {
      toast.error("Shkruani kush e aprovoi tejkalimin e bilancit.");
      return;
    }
    setSaving(true);
    try {
      const r = await createLeaveRequestAction({
        employeeId: form.employeeId,
        type: form.type,
        subtype: form.subtype,
        startDateIso: form.startDateIso,
        endDateIso: halfDayOn ? form.startDateIso : form.endDateIso,
        dayPart: halfDayOn ? dayPart : null,
        reason: form.reason.trim() || null,
        balanceOverrideApprovedBy: overridePanel ? overrideApprovedBy.trim() : null,
      });
      if (!r.ok) {
        if (r.code === "INSUFFICIENT_BALANCE") {
          setOverridePanel({ message: r.error });
          return;
        }
        toast.error(r.error);
        return;
      }
      const id = r.data?.id;
      if (!id) {
        toast.error("Ruajtja dështoi.");
        return;
      }

      if (approveOption && approveNow) {
        const a = await approveLeaveRequestAction(id);
        if (!a.ok) {
          // The request exists either way; say where it is rather than losing it.
          toast.error(
            `Kërkesa u regjistrua, por miratimi dështoi: ${a.error} Gjendet te «Presin vendimin tuaj».`,
          );
        } else if (a.data?.document.generated === false) {
          toast.warning(
            `Pushimi u miratua, por vendimi nuk u gjenerua: ${a.data.document.reason} Gjenerojeni nga «Të miratuara» pasi të plotësoni mungesat.`,
          );
        } else {
          toast.success("Pushimi u regjistrua dhe u miratua. Vendimi është te Dokumentet.");
        }
      } else {
        toast.success(
          overridePanel
            ? "Kërkesa u dërgua. Bilanci tejkalohet me aprovimin e regjistruar."
            : "Kërkesa u dërgua për miratim.",
        );
      }

      setForm((s) => ({
        ...s,
        employeeId: "",
        startDateIso: "",
        endDateIso: "",
        reason: "",
      }));
      setDayPart("");
      setPreview(null);
      resetOverride();
      onDone?.();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const id = (k: string) => `${idPrefix}-${k}`;
  const negative = preview?.remainingAfter != null && Number(preview.remainingAfter) < 0;

  return (
    <form className="space-y-3.5" onSubmit={(e) => void submit(e)}>
      <div className="space-y-1.5">
        <label htmlFor={id("emp")} className={LABEL}>
          Punonjësi
        </label>
        <select
          id={id("emp")}
          required
          value={form.employeeId}
          onChange={(e) => {
            resetOverride();
            setForm((s) => ({ ...s, employeeId: e.target.value }));
          }}
          className={FIELD_CONTROL}
        >
          <option value="">Zgjidh…</option>
          {employees.map((em) => (
            <option key={em.id} value={em.id}>
              {em.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={id("type")} className={LABEL}>
          Lloji
        </label>
        <select
          id={id("type")}
          value={form.type}
          onChange={(e) => {
            resetOverride();
            setForm((s) => ({
              ...s,
              type: e.target.value as LeaveType,
              subtype: "NONE",
            }));
          }}
          className={FIELD_CONTROL}
        >
          {(Object.keys(LEAVE_TYPE_LABELS_SQ) as LeaveType[]).map((k) => (
            <option key={k} value={k}>
              {LEAVE_TYPE_LABELS_SQ[k]}
            </option>
          ))}
        </select>
        {form.type === "PUSHIM_MJEKESOR" && LEAVE_TYPE_HELP_SQ.PUSHIM_MJEKESOR ? (
          <p className="text-[12px] leading-relaxed text-ink-500">
            {LEAVE_TYPE_HELP_SQ.PUSHIM_MJEKESOR}
          </p>
        ) : null}
      </div>

      {/* Annual leave has no sub-type (Art 39 days are personal leave, paternity
          and maternity phases are their own type), so it does not ask for one. */}
      {form.type !== "PUSHIM_VJETOR" ? (
        <div className="space-y-1.5">
          <label htmlFor={id("subtype")} className={LABEL}>
            {form.type === "PUSHIM_MJEKESOR" ? "Nën-lloji mjekësor" : "Nën-lloji"}
          </label>
          <select
            id={id("subtype")}
            value={form.subtype}
            onChange={(e) =>
              setForm((s) => ({
                ...s,
                subtype: e.target.value as LeaveSubtype,
              }))
            }
            className={FIELD_CONTROL}
          >
            {subtypesForLeaveType(form.type).map((k) => (
              <option key={k} value={k}>
                {form.type === "PUSHIM_MJEKESOR"
                  ? medicalLeaveSubtypeLabel(k)
                  : LEAVE_SUBTYPE_LABELS_SQ[k]}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {allowHalfDay && form.type === "PUSHIM_VJETOR" ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-700">
            <input
              type="checkbox"
              checked={dayPart !== ""}
              onChange={(e) => {
                resetOverride();
                setDayPart(e.target.checked ? "MORNING" : "");
              }}
              className="h-4 w-4 accent-brand-blue"
            />
            Gjysmë dite
          </label>
          {dayPart !== "" ? (
            <div role="radiogroup" aria-label="Cila gjysmë" className="inline-flex rounded-btn border border-line-strong p-0.5">
              {(
                [
                  ["MORNING", "Paradite"],
                  ["AFTERNOON", "Pasdite"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={dayPart === v}
                  onClick={() => setDayPart(v)}
                  className={`h-7 rounded-[6px] px-3 text-[12.5px] font-medium ${
                    dayPart === v ? "bg-brand-blue text-white" : "text-ink-700 hover:bg-fill"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {dayPart !== "" ? (
            <p className="w-full text-[12px] text-ink-500">
              Punon gjysmën tjetër të ditës. Zbritet 0.5 ditë nga bilanci dhe 4 orë hyjnë në pagë si pushim vjetor.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className={halfDayOn ? "grid grid-cols-1 gap-3" : "grid grid-cols-2 gap-3"}>
        <div className="space-y-1.5">
          <label htmlFor={id("start")} className={LABEL}>
            {halfDayOn ? "Data" : "Nga"}
          </label>
          <input
            id={id("start")}
            required
            type="date"
            value={form.startDateIso}
            onChange={(e) => {
              resetOverride();
              const v = e.target.value;
              // An empty or earlier end date follows the start, so a one-day
              // leave is one pick instead of two.
              setForm((s) => ({
                ...s,
                startDateIso: v,
                endDateIso: !s.endDateIso || s.endDateIso < v ? v : s.endDateIso,
              }));
            }}
            className={FIELD_CONTROL}
          />
        </div>
        <div className={halfDayOn ? "hidden" : "space-y-1.5"}>
          <label htmlFor={id("end")} className={LABEL}>
            Deri
          </label>
          <input
            id={id("end")}
            required
            type="date"
            min={form.startDateIso || undefined}
            value={form.endDateIso}
            onChange={(e) => {
              resetOverride();
              setForm((s) => ({ ...s, endDateIso: e.target.value }));
            }}
            className={FIELD_CONTROL}
          />
        </div>
      </div>

      {/* What the request means, before it is sent. A sentence in every state,
          so the form does not jump as dates are picked. */}
      <div className="rounded-[10px] bg-fill-faint px-3 py-2.5 text-[12.5px]" aria-live="polite">
        {preview == null ? (
          <p className="text-ink-500">
            Zgjidhni punonjësin dhe datat për të parë ditët dhe bilancin.
          </p>
        ) : preview.reversed ? (
          <p className="font-semibold text-tone-danger-fg">
            Data e mbarimit është para datës së fillimit.
          </p>
        ) : (
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
            <dt className="text-ink-500">Ditë pune</dt>
            <dd className="text-right font-bold text-ink-900">{preview.workingDays}</dd>
            {halfDayOn ? (
              <>
                <dt className="text-ink-500">Orë pushimi</dt>
                <dd className="text-right text-ink-700">{Number(preview.totalHours)}</dd>
              </>
            ) : null}
            {preview.holidayNames.length > 0 ? (
              <>
                <dt className="text-ink-500">Festa brenda</dt>
                <dd className="text-right text-ink-700">{preview.holidayNames.join(", ")}</dd>
              </>
            ) : null}
            {preview.remainingAfter != null ? (
              <>
                <dt className="text-ink-500">Bilanci pas</dt>
                <dd
                  className={`text-right font-bold ${negative ? "text-tone-danger-fg" : "text-ink-900"}`}
                >
                  {preview.remainingBefore} → {preview.remainingAfter}
                </dd>
              </>
            ) : null}
            <dt className="text-ink-500">Kolegë jashtë</dt>
            <dd className="text-right text-ink-700">{preview.colleaguesOff}</dd>
          </dl>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor={id("reason")} className={LABEL}>
          Shënim <span className="font-normal text-ink-400">(opsional)</span>
        </label>
        <textarea
          id={id("reason")}
          rows={2}
          value={form.reason}
          onChange={(e) => setForm((s) => ({ ...s, reason: e.target.value }))}
          className={`${FIELD_CONTROL} h-auto py-2`}
        />
      </div>

      {overridePanel ? (
        <div className="space-y-2.5 rounded-[10px] border border-tone-warning-dot/40 bg-tone-warning-bg p-3">
          <p className="text-[13px] font-semibold text-tone-warning-fg">Nuk ka ditë të mjaftueshme</p>
          <p className="text-[12px] leading-relaxed text-tone-warning-fg">{overridePanel.message}</p>
          <p className="text-[12px] leading-relaxed text-tone-warning-fg">
            Menaxhmenti mund ta aprovojë megjithatë: bilanci shkon në minus dhe rimbushet me
            akumulimin e muajve në vijim. Aprovimi regjistrohet në kërkesë dhe në historik.
          </p>
          <div className="space-y-1.5">
            <label htmlFor={id("override")} className="text-[12px] font-semibold text-tone-warning-fg">
              Kush e aprovoi tejkalimin? (emri, pozita)
            </label>
            <input
              id={id("override")}
              value={overrideApprovedBy}
              onChange={(e) => setOverrideApprovedBy(e.target.value)}
              placeholder="p.sh. Ilir Krasniqi, Drejtor"
              className={FIELD_CONTROL}
            />
          </div>
        </div>
      ) : null}

      {approveOption ? (
        <label className="flex items-start gap-2 text-[12.5px] text-ink-700">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-brand-blue"
            checked={approveNow}
            onChange={(e) => setApproveNow(e.target.checked)}
          />
          <span>
            Mirato tani dhe gjenero vendimin
            <span className="block text-[11.5px] text-ink-500">
              Pa këtë, kërkesa shkon te «Presin vendimin tuaj».
            </span>
          </span>
        </label>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Mbyll
          </Button>
        ) : null}
        <Button type="submit" disabled={saving} className={onCancel ? "" : "w-full"}>
          {saving
            ? "Duke ruajtur…"
            : overridePanel
              ? "Regjistro me tejkalim bilanci"
              : approveOption && approveNow
                ? "Regjistro dhe mirato"
                : "Dërgo për miratim"}
        </Button>
      </div>
    </form>
  );
}
