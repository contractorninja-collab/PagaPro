"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCan } from "@/components/layout/capability-provider";
import { TonePill } from "@/modules/leaves/components/leave-ui";

const CARD = "overflow-hidden rounded-[8px] border border-line bg-white";
const CONTROL =
  "h-7 rounded-btn border border-line-strong bg-white px-2 text-[12.5px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";
import { formatSqDate } from "@/modules/employees/components/employees-labels";
import {
  postMonthlyLeaveAccrualAction,
  saveLeaveRulesAction,
} from "@/modules/leaves/actions/leave-admin-actions";
import type { LeaveRulesSummary } from "@/modules/leaves/services/leave-rules-service";

const MONTHS_SQ = [
  "janar",
  "shkurt",
  "mars",
  "prill",
  "maj",
  "qershor",
  "korrik",
  "gusht",
  "shtator",
  "tetor",
  "nëntor",
  "dhjetor",
];

const ACCRUAL_LABELS: Record<LeaveRulesSummary["accrualMode"], string> = {
  MONTHLY: "Çdo muaj, 1/12 e vitit",
  UPFRONT: "Të gjitha më 1 janar",
  STATUTORY_FIRST_YEAR: "Sipas ligjit në vitin e parë, pastaj të gjitha më 1 janar",
};

// Not toLocaleString: browser and server disagree on the decimal separator.
const fmt = (n: number) => String(Number(n.toFixed(2))).replace(".", ",");

function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex h-9 flex-wrap items-center justify-between gap-2 border-b border-line-soft px-4">
        <h2 id={id} className="text-[13px] font-semibold text-ink-900">
          {title}
        </h2>
        {aside}
      </div>
      <div className="divide-y divide-line-soft px-4">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5">
      <div className="min-w-0 flex-[1_1_220px]">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-900">
            {label}
          </label>
        ) : (
          <p className="text-[13px] font-medium text-ink-900">{label}</p>
        )}
        {hint ? <p className="mt-0.5 text-[12px] leading-snug text-ink-500">{hint}</p> : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Value({ children }: { children: ReactNode }) {
  return <span className="text-[13px] font-semibold tabular-nums text-ink-900">{children}</span>;
}

/**
 * The rules the leave engine runs on, in one place.
 *
 * Before, a manager reading a balance had no way to see why it was 21 and not
 * 20, or when carried days expire, without opening Konfigurimet and knowing
 * which of its nine tabs held it. Here every rule is stated in words. The
 * switches this tab owns save in one go; the numbers that come from the company
 * configuration (workweek, company default, sick-leave days) are shown with a
 * link to where they are edited, rather than edited in two places.
 */
export function LeaveRulesPanel({
  rules,
  lastAccrual,
}: {
  rules: LeaveRulesSummary;
  lastAccrual: { year: number; month: number } | null;
}) {
  const router = useRouter();
  const canEdit = useCan("company.settings");
  const canPostAccrual = useCan("leave.write");

  const initial = {
    tenureEnabled: rules.tenureEnabled,
    carryOverExpiryMonth: rules.carryOverExpiryMonth,
    carryOverExpiryDay: rules.carryOverExpiryDay,
    allowNegativeBalance: rules.allowNegativeBalance,
    allowHalfDay: rules.allowHalfDay,
    warnInsufficientBalance: rules.warnInsufficientBalance,
    warnCarryOverExpiry: rules.warnCarryOverExpiry,
    enforceSplitLeaveRule: rules.enforceSplitLeaveRule,
  };
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);

  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (k) => initial[k] !== form[k],
  );
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((s) => ({ ...s, [k]: v }));

  async function save() {
    if (saving) return;
    setSaving(true);
    setDayError(null);
    try {
      const r = await saveLeaveRulesAction(form);
      if (!r.ok) {
        if (r.fieldErrors?.carryOverExpiryDay) setDayError(r.fieldErrors.carryOverExpiryDay);
        toast.error(r.error);
        return;
      }
      toast.success(
        r.data.recomputed
          ? "Rregullat u ruajtën. Bilancet e këtij viti u rillogaritën."
          : "Rregullat u ruajtën.",
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function postPreviousMonth() {
    if (posting) return;
    const now = new Date();
    const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    setPosting(true);
    try {
      const r = await postMonthlyLeaveAccrualAction({
        periodYear: prev.getUTCFullYear(),
        periodMonth: prev.getUTCMonth() + 1,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        `Akumulimi për ${MONTHS_SQ[prev.getUTCMonth()]} ${prev.getUTCFullYear()} u postua: ${r.data?.created ?? 0} punonjës.`,
      );
      router.refresh();
    } finally {
      setPosting(false);
    }
  }

  const legal = (
    <TonePill tone="neutral" size="sm">
      Parazgjedhje ligjore
    </TonePill>
  );
  const configLink = (label = "Ndrysho te Konfigurimet") => (
    <Link
      href="/konfigurime?tab=pushimet"
      className="text-[12.5px] font-semibold text-brand-blue hover:underline"
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <p className="max-w-[720px] text-[12.5px] text-ink-500">
        Rregullat e ligjit vijnë të vendosura që ditën e parë. Ndryshoni vetëm atë që kompania juaj
        e bën ndryshe.
        {canEdit ? null : " Ju mund t'i lexoni; vetëm administratorët mund t'i ndryshojnë."}
      </p>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section id="rr-annual" title="Pushimi vjetor" aside={legal}>
          <Row
            label="Ditë në vit"
            hint={
              <>
                Java e punës ka {fmt(rules.workingDaysPerWeek)} ditë, pra{" "}
                {fmt(rules.workingDaysPerWeek * 4)} ditë; minimumi ligjor është{" "}
                {fmt(rules.policyMinimumDays)}
                {rules.companyAnnualDefault != null
                  ? `; kompania jep ${fmt(rules.companyAnnualDefault)}`
                  : ""}
                . Merret më e larta. {configLink()}
              </>
            }
          >
            <Value>{fmt(rules.annualBaseDays)} ditë pune</Value>
          </Row>
          <Row
            label="Ditë shtesë për përvojë"
            htmlFor="rr-tenure"
            hint={`+${fmt(rules.tenureDaysPerBlock)} ditë për çdo ${rules.tenureEveryYears} vjet përvojë pune, edhe te punëdhënës të tjerë.`}
          >
            <Switch
              id="rr-tenure"
              checked={form.tenureEnabled}
              disabled={!canEdit}
              onCheckedChange={(v) => set("tenureEnabled", v)}
            />
          </Row>
          <Row
            label="Si fitohen"
            hint={
              rules.accrualMode === "MONTHLY"
                ? `${fmt(Math.round(rules.monthlyAccrualDays * 100) / 100)} ditë në muaj, të postuara vetë çdo natë.`
                : undefined
            }
          >
            <Value>{ACCRUAL_LABELS[rules.accrualMode]}</Value>
          </Row>
          <Row
            label="Ditët e bartura skadojnë më"
            htmlFor="rr-carry-day"
            hint={
              dayError ? (
                <span className="font-semibold text-tone-danger-fg">{dayError}</span>
              ) : (
                "Ditët e papërdorura kalojnë në vitin pasues dhe skadojnë në këtë datë."
              )
            }
          >
            <select
              id="rr-carry-day"
              aria-label="Dita"
              value={form.carryOverExpiryDay}
              disabled={!canEdit}
              onChange={(e) => set("carryOverExpiryDay", Number(e.target.value))}
              className={`${CONTROL} w-[64px]`}
              aria-invalid={dayError ? true : undefined}
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Muaji"
              value={form.carryOverExpiryMonth}
              disabled={!canEdit}
              onChange={(e) => set("carryOverExpiryMonth", Number(e.target.value))}
              className={`${CONTROL} w-[112px]`}
            >
              {MONTHS_SQ.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </Row>
        </Section>

        <Section id="rr-approval" title="Kontrollet gjatë miratimit">
          <Row
            label="Lejo pushim përtej bilancit"
            htmlFor="rr-negative"
            hint="Kur është fikur, kërkesa që e kalon bilancin ndalet dhe kërkon emrin e kujt e aprovoi tejkalimin."
          >
            <Switch
              id="rr-negative"
              checked={form.allowNegativeBalance}
              disabled={!canEdit}
              onCheckedChange={(v) => set("allowNegativeBalance", v)}
            />
          </Row>
          <Row
            label="Lejo pushim vjetor gjysmë dite"
            htmlFor="rr-half-day"
            hint="Punonjësi punon gjysmën e ditës; nga bilanci zbritet 0.5 ditë dhe në pagë hyjnë gjysma e orëve (4 nga 8) si pushim vjetor. Vetëm me kërkesë të punonjësit; nuk llogaritet te pjesa prej 10 ditësh pa ndërprerje."
          >
            <Switch
              id="rr-half-day"
              checked={form.allowHalfDay}
              disabled={!canEdit}
              onCheckedChange={(v) => set("allowHalfDay", v)}
            />
          </Row>
          <Row
            label="Paralajmëro për bilanc të ulët"
            htmlFor="rr-warn-low"
            hint="Shfaq vërejtje te kërkesa dhe te Bilancet kur ditët nuk mjaftojnë."
          >
            <Switch
              id="rr-warn-low"
              checked={form.warnInsufficientBalance}
              disabled={!canEdit}
              onCheckedChange={(v) => set("warnInsufficientBalance", v)}
            />
          </Row>
          <Row
            label="Paralajmëro para se të skadojnë ditët e bartura"
            htmlFor="rr-warn-carry"
            hint="Punonjësit me ditë që skadojnë së shpejti dalin te Bilancet."
          >
            <Switch
              id="rr-warn-carry"
              checked={form.warnCarryOverExpiry}
              disabled={!canEdit}
              onCheckedChange={(v) => set("warnCarryOverExpiry", v)}
            />
          </Row>
          <Row
            label={`Kërko një pjesë prej ${rules.splitLeaveMinWorkingDays} ditësh pa ndërprerje`}
            htmlFor="rr-split"
            hint="Kur pushimi ndahet në pjesë, njëra duhet të jetë të paktën kaq e gjatë. Fikur: vetëm paralajmëron."
          >
            <Switch
              id="rr-split"
              checked={form.enforceSplitLeaveRule}
              disabled={!canEdit}
              onCheckedChange={(v) => set("enforceSplitLeaveRule", v)}
            />
          </Row>
        </Section>

        <Section id="rr-sick" title="Pushimi mjekësor" aside={legal}>
          <Row
            label="Ditë në vit me pagë nga punëdhënësi"
            hint={<>Me raport mjekësor. {configLink()}</>}
          >
            <Value>{fmt(rules.medicalDays)} ditë pune</Value>
          </Row>
        </Section>

        <section
          id="akumulimi"
          aria-labelledby="rr-accrual"
          className={CARD}
        >
          <div className="flex h-9 items-center border-b border-line-soft px-4">
            <h2 id="rr-accrual" className="text-[13px] font-semibold text-ink-900">
              Akumulimi mujor
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
            <div className="min-w-0 flex-[1_1_240px]">
              <p className="text-[13px] font-medium text-ink-900">
                {lastAccrual
                  ? `Postuar së fundi për ${MONTHS_SQ[lastAccrual.month - 1]} ${lastAccrual.year}`
                  : "Nuk është postuar ende"}
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-500">
                Postohet vetë çdo natë për muajt e mbyllur. Përdoreni butonin vetëm nëse muaji i
                kaluar mungon. Nuk dyfishon asgjë.
              </p>
            </div>
            {canPostAccrual ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={posting}
                onClick={() => void postPreviousMonth()}
              >
                {posting ? "Duke postuar…" : "Posto muajin e kaluar"}
              </Button>
            ) : null}
          </div>
        </section>

        <Section
          id="rr-holidays"
          title="Festat zyrtare"
          aside={
            <Link
              href="/konfigurime?tab=festat"
              className="text-[12.5px] font-semibold text-brand-blue hover:underline"
            >
              Të gjitha festat
            </Link>
          }
        >
          {rules.upcomingHolidays.length === 0 ? (
            <p className="py-3 text-[12.5px] text-ink-500">
              Nuk ka festa të regjistruara përpara.{" "}
              <Link
                href="/konfigurime?tab=festat"
                className="font-semibold text-brand-blue hover:underline"
              >
                Shtoni festat
              </Link>
            </p>
          ) : (
            <ul>
              {rules.upcomingHolidays.map((h) => (
                <li
                  key={h.iso}
                  className="flex h-[34px] items-center gap-4 border-b border-line-soft text-[13px] last:border-0"
                >
                  <span className="w-[92px] shrink-0 font-semibold tabular-nums text-ink-900">
                    {formatSqDate(`${h.iso}T00:00:00.000Z`)}
                  </span>
                  <span className="min-w-0 text-ink-700">{h.name}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="py-3 text-[12px] text-ink-500">
            Datat e Bajrameve konfirmohen kur i shpall Qeveria.
          </p>
        </Section>
      </div>

      {canEdit ? (
        <div className="sticky bottom-4 z-10 flex justify-end">
          <div
            className={`flex items-center gap-3 rounded-[8px] border border-line bg-white px-3 py-2 shadow-[0_8px_24px_rgba(16,24,40,0.12)] transition-opacity ${dirty ? "opacity-100" : "pointer-events-none opacity-0"}`}
            aria-hidden={!dirty}
          >
            <span className="text-[13px] text-ink-700">Keni ndryshime të paruajtura</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setForm(initial)}
              tabIndex={dirty ? 0 : -1}
            >
              Anulo
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void save()}
              tabIndex={dirty ? 0 : -1}
            >
              {saving ? "Duke ruajtur…" : "Ruaj rregullat"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
