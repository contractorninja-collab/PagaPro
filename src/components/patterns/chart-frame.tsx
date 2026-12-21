"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The two pieces every chart in the app needs around it.
 *
 * They live here rather than inside one page so the accessibility contract —
 * a chart is an image with a label, and the finding is also written out in
 * words — holds wherever a chart is used, instead of being re-invented (or
 * forgotten) per module. Recharts renders an SVG a screen reader cannot read,
 * and a phone often can't read a dense 12-point axis either; the sentence below
 * the chart serves both.
 */

const BOX = "rounded-lg border border-line bg-white";

/** Placeholder with the same footprint as the chart, so nothing jumps on load. */
export function ChartSkeleton({ height, phoneHeight }: { height: number; phoneHeight?: number }) {
  return (
    <div
      className="flex h-[var(--sk-h-phone)] animate-pulse items-end gap-2 rounded-lg bg-fill-faint p-4 sm:h-[var(--sk-h)]"
      style={{ "--sk-h": `${height}px`, "--sk-h-phone": `${phoneHeight ?? height}px` } as CSSProperties}
      aria-hidden
    >
      {[45, 70, 35, 85, 55, 75, 40].map((h, i) => (
        <div key={i} className="flex-1 rounded-t bg-line" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

/**
 * A chart plus the sentence a screen reader (or a phone) gets instead.
 * `summary` is the finding, not a description of the axes.
 */
export function ChartFrame({
  summary,
  fallback,
  className,
  textOnPhones,
  children,
}: {
  summary: string;
  fallback: string;
  className?: string;
  /** Below sm show only the sentence: for charts whose text already says it all. */
  textOnPhones?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden px-4 pb-3 pt-4", textOnPhones && "max-sm:pt-3", BOX, className)}>
      <div role="img" aria-label={summary} className={cn("min-w-0", textOnPhones && "max-sm:hidden")}>
        {children}
      </div>
      <p
        className={cn(
          "mt-2 border-t border-line-soft pt-2 text-[12.5px] leading-relaxed text-ink-500",
          textOnPhones && "max-sm:mt-0 max-sm:border-t-0 max-sm:pt-0 max-sm:text-[14px] max-sm:text-ink-700",
        )}
      >
        {fallback}
      </p>
    </div>
  );
}
