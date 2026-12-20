"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { KonfigurimeTabId } from "@/components/konfigurime/konfigurime-tabs";
import { readinessScore, type ReadinessCheck } from "@/modules/konfigurime/setup/company-readiness";

/**
 * "Kompania gati N/M" — one line when everything is in place, the open items
 * (each a jump to its section) when something is missing or went stale.
 */
export function CompanyReadinessBar(props: {
  checks: ReadinessCheck[];
  onGoToTab: (tab: KonfigurimeTabId) => void;
  /** The finished wizard's summary, kept one click away. */
  onShowSetupSummary?: () => void;
}) {
  const score = readinessScore(props.checks);
  const [open, setOpen] = useState(!score.ready);
  const gaps = props.checks.filter((c) => !c.ok && !c.optional);

  return (
    <section
      className={cn(
        "rounded-lg border bg-white",
        score.ready ? "border-line" : "border-tone-warning-border",
      )}
      aria-label="Gatishmëria e kompanisë"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px]"
      >
        {score.ready ? (
          <CheckCircle2 className="h-4 w-4 flex-none text-tone-success-fg" aria-hidden />
        ) : (
          <AlertCircle className="h-4 w-4 flex-none text-tone-warning-fg" aria-hidden />
        )}
        <span className="font-medium text-ink-900">
          Kompania gati {score.done}/{score.total}
        </span>
        <span className="min-w-0 flex-1 truncate text-ink-500">
          {score.ready
            ? "Gjithçka që duhet për pagat dhe dokumentet është në rregull."
            : gaps.length === 1
              ? `1 gjë për t'u rregulluar: ${gaps[0]!.label}`
              : `${gaps.length} gjëra për t'u rregulluar`}
        </span>
        <ChevronDown className={cn("h-4 w-4 flex-none text-ink-400 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <ul className="divide-y divide-line-soft border-t border-line-soft">
          {props.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 px-4 py-2">
              {c.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-tone-success-fg" aria-label="Në rregull" />
              ) : c.optional ? (
                <Circle className="mt-0.5 h-4 w-4 flex-none text-ink-300" aria-label="Opsionale" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-tone-warning-fg" aria-label="Mungon" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-ink-900">
                  {c.label}
                  {c.optional ? <span className="ml-1 text-[12px] text-ink-400">(opsionale)</span> : null}
                </p>
                {!c.ok && c.hint ? <p className="text-[12px] leading-snug text-ink-500">{c.hint}</p> : null}
              </div>
              {!c.ok ? (
                <button
                  type="button"
                  onClick={() => props.onGoToTab(c.tab)}
                  className="flex-none text-[12px] font-medium text-brand-blue hover:underline"
                >
                  {c.optional ? "Shto" : "Rregullo"}
                </button>
              ) : null}
            </li>
          ))}
          {props.onShowSetupSummary ? (
            <li className="px-4 py-2">
              <button
                type="button"
                onClick={props.onShowSetupSummary}
                className="text-[12px] font-medium text-brand-blue hover:underline"
              >
                Shiko përmbledhjen e konfigurimit fillestar
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}
