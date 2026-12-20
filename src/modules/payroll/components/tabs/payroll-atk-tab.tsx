"use client";

import { useEffect, useRef } from "react";
import { Download, Info, Lock } from "lucide-react";
import type { PayrollPeriodStatus } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import type { PayrollDetailDto } from "@/modules/payroll/services/payroll-period-service";
import { CARD, CARD_TITLE } from "@/modules/payroll/components/payroll-card";
import { formatSqDateTime } from "@/modules/employees/components/employees-labels";
import {
  isAtkStatusEligible,
  isPayrollFrozen,
} from "@/modules/payroll/atk/atk-export-eligibility";

/**
 * One job: the official ATK workbook. The financial exports that used to share
 * this tab now live with the other documents.
 *
 * The active export is shown once. It used to appear both as a standalone
 * download button and as the first row of the history table — the same file and
 * the same URL, which read as two different artifacts.
 */
export function PayrollAtkTab(props: {
  /** Arrived from the "Deklaro" task: the next click softly blinks. */
  highlight?: boolean;
  status: PayrollPeriodStatus;
  exports: PayrollDetailDto["atkExports"];
  canGenerate: boolean;
  pending: boolean;
  onGenerate: () => void;
  onArchive: (exportId: string) => void;
}) {
  // The generate button already arrives pre-gated via canGenerate; archiving an
  // export is the same payroll.prepare and had no prop of its own.
  const canPreparePayroll = useCan("payroll.prepare");
  // The ATK workbook carries every employee's gross/tax/pension.
  const canSeeMoneyDocs = useCan("salaries.full");
  const active = props.exports.find((x) => !x.isArchived);
  const previous = props.exports.filter((x) => x.id !== active?.id);
  const statusEligible = isAtkStatusEligible(props.status);
  const frozen = isPayrollFrozen(props.status);
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.highlight) target.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [props.highlight]);
  const blink = props.highlight ? "animate-soft-blink rounded-btn" : undefined;

  return (
    <div className="space-y-4">
      <section className={CARD}>
        <h3 className={CARD_TITLE}>Eksporti ATK (Excel — shablloni zyrtar)</h3>
        <div className="space-y-3 px-5 py-4 text-[13px] leading-relaxed text-ink-500">
          <p>
            Workbook-u gjenerohet nga shablloni zyrtar{" "}
            <strong className="font-semibold text-ink-900">Mostra Pagave ATK.xlsx</strong>. Kontraktorët
            përjashtohen automatikisht.
          </p>

          {/* The gating rule sits next to the control it governs, not as a grey
              aside further down the card. */}
          {!statusEligible ? (
            <p className="flex items-start gap-2 rounded-lg border border-line-strong bg-tone-info-bg px-3 py-2 text-xs text-brand-blue">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Gjenerimi bëhet vetëm pasi payroll-i të jetë <strong>i miratuar</strong>.
            </p>
          ) : frozen && active ? (
            <p className="flex items-start gap-2 rounded-lg border border-line bg-fill-faint px-3 py-2 text-xs text-ink-600">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Shumat janë të ngrira — eksporti gjenerohet një herë. Përdorni shkarkimin më poshtë.
            </p>
          ) : null}

          {active ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-tone-info-bg px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-[13px] font-semibold text-ink-900">{active.filename}</p>
                  <Badge variant="success">Aktiv</Badge>
                </div>
                <p className="mt-0.5 text-xs text-ink-500 [font-variant-numeric:tabular-nums]">
                  {formatSqDateTime(active.generatedAt)}
                  {active.generatedByLabel ? ` · ${active.generatedByLabel}` : ""} ·{" "}
                  <span className="font-mono">{active.snapshotHashPrefix}</span>
                </p>
              </div>
              <div ref={target} className="flex shrink-0 gap-1.5">
                <Button asChild size="sm" className={blink}>
                  <a href={active.downloadUrl} target="_blank" rel="noreferrer">
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    Shkarko
                  </a>
                </Button>
                {props.status === "APPROVED" && canPreparePayroll ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => props.onArchive(active.id)}
                  >
                    Arkivo
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-line px-4 py-6 text-center text-[13px] text-ink-500">
              Ende nuk ka eksport aktiv për këtë payroll.
            </p>
          )}

          {props.canGenerate && canSeeMoneyDocs ? (
            <Button
              type="button"
              size="sm"
              disabled={props.pending}
              onClick={props.onGenerate}
              className={!active ? blink : undefined}
            >
              {props.pending ? "Duke punuar…" : active ? "Rigjenero eksportin" : "Gjenero eksportin ATK"}
            </Button>
          ) : null}
          {props.canGenerate && active && canSeeMoneyDocs ? (
            <p className="text-xs text-ink-400">Rigjenerimi arkivon automatikisht eksportin aktual.</p>
          ) : null}
        </div>
        {props.highlight ? (
          <p className="border-t border-line px-5 py-3 text-[12px] text-ink-500">
            {active
              ? "Shkarkoni dokumentin dhe dorëzojeni në EDI të ATK-së. Pastaj kthehuni te Paneli dhe shtypni «Kryer»."
              : !statusEligible
                ? "Dokumenti ATK del pasi paga të miratohet. Përfundoni pagën, pastaj gjenerojeni dhe shkarkojeni këtu."
                : "Gjeneroni dokumentin ATK, shkarkojeni dhe dorëzojeni në EDI. Pastaj kthehuni te Paneli dhe shtypni «Kryer»."}
          </p>
        ) : null}
      </section>

      {previous.length > 0 ? (
        <section className={CARD}>
          <h3 className={CARD_TITLE}>Eksportet e mëparshme</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line-soft bg-fill-faint text-left text-[11px] font-bold uppercase tracking-[0.04em] text-ink-400">
                  <th className="px-5 py-3 font-bold">Koha</th>
                  <th className="px-3 py-3 font-bold">Nga</th>
                  <th className="px-3 py-3 font-bold">Hash (prefiks)</th>
                  <th className="px-3 py-3 font-bold">Statusi</th>
                  <th className="px-5 py-3 text-right font-bold">Veprime</th>
                </tr>
              </thead>
              <tbody>
                {previous.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint"
                  >
                    <td className="whitespace-nowrap px-5 py-2.5 text-[13px] text-ink-500 [font-variant-numeric:tabular-nums]">
                      {formatSqDateTime(row.generatedAt)}
                    </td>
                    <td className="px-3 py-2.5 text-[13px] text-ink-700">{row.generatedByLabel ?? "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-ink-700">{row.snapshotHashPrefix}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="secondary">{row.isArchived ? "I arkivuar" : "Jo aktiv"}</Badge>
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <Button asChild size="sm" variant="secondary">
                        <a href={row.downloadUrl} target="_blank" rel="noreferrer">
                          Shkarko
                        </a>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
