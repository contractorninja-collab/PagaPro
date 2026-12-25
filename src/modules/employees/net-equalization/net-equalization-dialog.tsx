"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  applyNetEqualizationAction,
  createNetEqualizationAnnexAction,
  previewNetEqualizationAction,
} from "./net-equalization-actions";
import type { NetEqualizationPreview } from "./net-equalization-service";

const eur = (v: string) =>
  `${Number(v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function firstOfNextMonth(): string {
  const d = new Date();
  const n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return n.toISOString().slice(0, 10);
}

const FIELD =
  "h-10 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 sm:h-8";

/**
 * "Barazo neton me rezidentët": shows what a resident on the same gross takes
 * home, the gross that gives this employee the same net without Trust, and
 * walks through annex → signature → new gross. Lowering a contractual salary
 * without the employee's signature is not offered.
 */
export function NetEqualizationDialog(props: {
  employeeId: string;
  employeeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<NetEqualizationPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [effectiveDate, setEffectiveDate] = useState(firstOfNextMonth);
  const [annex, setAnnex] = useState<{ id: string; number: number } | null>(null);
  const [signed, setSigned] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!props.open) return;
    setPreview(null);
    setError(null);
    setAnnex(null);
    setSigned(false);
    previewNetEqualizationAction({ employeeId: props.employeeId }).then((r) => {
      if (r.ok) setPreview(r.data);
      else setError(r.error);
    });
  }, [props.open, props.employeeId]);

  function createAnnex() {
    startTransition(async () => {
      const r = await createNetEqualizationAnnexAction({ employeeId: props.employeeId, effectiveDate });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setAnnex({ id: r.data.annexId, number: r.data.annexNumber });
      toast.success(`Aneksi nr. ${r.data.annexNumber} u krijua. E gjeni te Kontratat për ta printuar.`);
      router.refresh();
    });
  }

  function apply() {
    if (!preview) return;
    startTransition(async () => {
      const r = await applyNetEqualizationAction({
        employeeId: props.employeeId,
        expectedCurrentGross: preview.currentGross,
        effectiveDate,
        annexId: annex?.id ?? null,
        signed: signed === true ? true : undefined,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Paga bruto u ndryshua në ${eur(r.data.newGross)}.`);
      props.onOpenChange(false);
      router.refresh();
    });
  }

  const rows: Array<[string, string, string]> | null = preview
    ? [
        ["Paga bruto", eur(preview.currentGross), eur(preview.equalizedGross)],
        ["Trusti (punonjësi)", "0,00 €", "0,00 €"],
        ["Neto", eur(preview.currentNet), eur(preview.equalizedNet)],
      ]
    : null;

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Barazo neton me rezidentët</DialogTitle>
          <DialogDescription>
            {props.employeeName} nuk paguan Trust, prandaj me të njëjtën bruto merr më shumë neto se një
            rezident. Barazimi gjen bruton që i jep të njëjtën neto si rezidenti.
          </DialogDescription>
        </DialogHeader>

        {error ? <p className="text-[13px] text-tone-danger-fg">{error}</p> : null}
        {!preview && !error ? <p className="text-[13px] text-ink-500">Duke llogaritur…</p> : null}

        {preview && rows ? (
          <div className="space-y-3">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="text-left text-[11.5px] text-ink-500">
                  <th className="py-1 font-medium" />
                  <th className="py-1 text-right font-medium">Tani</th>
                  <th className="py-1 text-right font-medium">Pas barazimit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map(([label, now, after]) => (
                  <tr key={label}>
                    <td className="py-1.5 text-ink-700">{label}</td>
                    <td className="py-1.5 text-right text-ink-900">{now}</td>
                    <td className="py-1.5 text-right font-semibold text-ink-900">{after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[12.5px] text-ink-600">
              Një rezident me bruto {eur(preview.currentGross)} merr neto {eur(preview.residentNet)}.
              {preview.nothingToChange ? null : ` Kostoja e kompanisë ulet ${eur(preview.monthlySaving)} në muaj.`}
            </p>

            {preview.cappedAtMinimum ? (
              <p className="rounded-[8px] border border-line bg-fill-faint px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">
                Paga minimale ligjore është {eur(preview.minimumGross)} bruto. Barazimi i plotë do të kërkonte
                bruto më të ulët, prandaj{" "}
                {preview.nothingToChange
                  ? "paga nuk mund të ulet. Neto mbetet " + eur(preview.currentNet) + "."
                  : `bruto ndalet te minimalja dhe neto bëhet ${eur(preview.equalizedNet)}, jo ${eur(preview.residentNet)}.`}
              </p>
            ) : null}

            {preview.nothingToChange ? null : (
              <>
                <div className="flex gap-2 rounded-[8px] border border-tone-warning-border bg-tone-warning-bg px-3 py-2 text-[12.5px] leading-relaxed text-ink-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
                  <span>
                    Ulja e pagës bruto ndryshon kontratën: kërkon aneks të nënshkruar nga punonjësi. Pa
                    nënshkrimin e saj/tij paga mbetet {eur(preview.currentGross)}. Para përdorimit të parë,
                    konsultohuni me juristin.
                  </span>
                </div>

                <div>
                  <label htmlFor="net-eq-date" className="mb-1 block text-[12px] font-medium text-ink-700">
                    Hyn në fuqi më
                  </label>
                  <input
                    id="net-eq-date"
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className={FIELD}
                    disabled={annex !== null}
                  />
                </div>

                <ol className="space-y-2 text-[13px]">
                  <li className="flex items-center justify-between gap-3">
                    <span className="text-ink-800">
                      <span className="font-semibold">1.</span>{" "}
                      {annex ? `Aneksi nr. ${annex.number} u krijua — printojeni te Kontratat.` : "Krijo aneksin për nënshkrim"}
                    </span>
                    {annex ? null : (
                      <Button type="button" size="sm" onClick={createAnnex} disabled={pending || !effectiveDate}>
                        Krijo aneksin
                      </Button>
                    )}
                  </li>
                  <li className="space-y-2">
                    <label className="flex items-start gap-2 text-ink-800">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4"
                        checked={signed}
                        onChange={(e) => setSigned(e.target.checked)}
                      />
                      <span>
                        <span className="font-semibold">2.</span> Punonjësi e ka nënshkruar aneksin
                      </span>
                    </label>
                    <div className="flex justify-end">
                      <Button type="button" onClick={apply} disabled={pending || !signed}>
                        Apliko bruton {eur(preview.equalizedGross)}
                      </Button>
                    </div>
                  </li>
                </ol>
              </>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
