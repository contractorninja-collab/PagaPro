import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { formatEur } from "@/modules/employees/components/employees-labels";
import { MaskedAmount } from "@/modules/employees/components/salary-visibility";
import type { DashboardSummaryCards, WorkforceMovementPointDto } from "../types/dashboard-types";
import type { DashboardCostMetrics } from "../services/dashboard-metrics-service";

/**
 * The four figures a payroll owner checks first — each shown with the comparison
 * that makes it mean something.
 *
 * The previous version printed six bare counts and repeated the pending-leave and
 * expiring-contract numbers that the action queue already lists, so the same work
 * appeared twice on one screen. Those two live in the queue now; this row answers
 * "how are we doing", not "what must I click".
 */

type Tone = "neutral" | "up" | "down";

function Delta({ text, tone }: { text: string; tone: Tone }) {
  return (
    <p
      className={cn(
        "mt-0.5 truncate text-[11.5px]",
        tone === "up" ? "text-tone-warning-fg" : tone === "down" ? "text-tone-success-fg" : "text-ink-500",
      )}
    >
      {text}
    </p>
  );
}

function Tile({
  label,
  value,
  delta,
  href,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  delta?: { text: string; tone: Tone };
  href?: string;
  hint?: string;
}) {
  const body = (
    <>
      <p className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-ink-500">
        <span className="truncate">{label}</span>
        {href ? (
          <ArrowRight
            className="h-3 w-3 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-blue"
            aria-hidden
          />
        ) : null}
      </p>
      <p className="mt-0.5 font-display text-[18px] font-bold leading-tight text-ink-900 tabular-nums">
        {value}
      </p>
      {delta ? <Delta text={delta.text} tone={delta.tone} /> : null}
      {hint ? <p className="mt-0.5 truncate text-[11.5px] text-ink-500">{hint}</p> : null}
    </>
  );

  const base =
    "flex min-w-0 flex-col border-b border-r border-line-soft px-4 py-2.5 md:px-6 lg:border-b-0 lg:last:border-r-0";

  if (!href) return <div className={base}>{body}</div>;

  return (
    <Link
      href={href}
      className={cn(
        base,
        "group transition-colors hover:bg-fill-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-blue/30",
      )}
    >
      {body}
    </Link>
  );
}

export function DashboardKpiCards({
  summary,
  metrics,
  movement,
  month,
  layout = "rail",
}: {
  summary: DashboardSummaryCards;
  /** Null when the viewer may not see cost aggregates. */
  metrics: DashboardCostMetrics | null;
  movement: WorkforceMovementPointDto[];
  month: number;
  /** Kept for callers; the figures are always one full-bleed strip now. */
  layout?: "rail" | "wide";
}) {
  const mom = metrics?.momEmployerCostPct ?? null;
  const employerCost = metrics?.current?.employerCost ?? null;
  // `movement` is the twelve months of the filtered year, zero-filled and in order.
  const thisMonthMovement = movement[month - 1] ?? null;

  return (
    <section
      aria-label="Treguesit kryesorë"
      data-layout={layout}
      className="-mx-4 grid grid-cols-2 border-b border-line bg-white md:-mx-6 lg:grid-cols-4"
    >
      <Tile
        label="Kosto e punëdhënësit"
        value={
          employerCost != null ? (
            <MaskedAmount value={formatEur(employerCost)} />
          ) : (
            <span className="text-ink-300">—</span>
          )
        }
        delta={
          mom != null
            ? {
                text:
                  mom === 0
                    ? "Pa ndryshim kundrejt muajit të kaluar"
                    : `${mom > 0 ? "+" : ""}${mom.toFixed(1)}% kundrejt muajit të kaluar`,
                tone: mom > 0 ? "up" : mom < 0 ? "down" : "neutral",
              }
            : { text: "Pa muaj krahasues ende", tone: "neutral" }
        }
      />

      <Tile
        label="Punonjës aktivë"
        value={summary.activeEmployees}
        delta={
          thisMonthMovement && (thisMonthMovement.joiners > 0 || thisMonthMovement.leavers > 0)
            ? {
                text: `+${thisMonthMovement.joiners} të rinj · −${thisMonthMovement.leavers} largime këtë muaj`,
                tone: thisMonthMovement.net < 0 ? "up" : "neutral",
              }
            : { text: "Pa lëvizje këtë muaj", tone: "neutral" }
        }
        href="/punonjesit?status=ACTIVE"
      />

      <Tile
        label="Kosto mesatare / punonjës"
        value={
          metrics?.averageEmployerCostPerEmployee != null ? (
            <MaskedAmount value={formatEur(metrics.averageEmployerCostPerEmployee)} />
          ) : (
            <span className="text-ink-300">—</span>
          )
        }
        hint={
          metrics?.current != null
            ? `${metrics.current.employees} punonjës në pagë`
            : "Pa pagë për këtë muaj"
        }
      />

      <Tile
        label="Kosto vjetore deri tani"
        value={
          metrics != null && metrics.ytd.months > 0 ? (
            <MaskedAmount value={formatEur(metrics.ytd.employerCost)} />
          ) : (
            <span className="text-ink-300">—</span>
          )
        }
        hint={
          metrics != null && metrics.ytd.months > 0
            ? `${metrics.ytd.months} muaj të finalizuar`
            : "Asnjë muaj i finalizuar"
        }
        href="/raportet"
      />
    </section>
  );
}

export function DashboardKpiCardsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-[68px] w-full rounded-lg" />
      ))}
    </div>
  );
}
