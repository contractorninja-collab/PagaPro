import type { ReactNode } from "react";
import type { LeaveType } from "@prisma/client";
import { StatusPill } from "@/components/patterns/status-pill";

/**
 * Shared presentational pieces for the Pushimet module.
 * Presentation only — no data logic lives here.
 */

/** Form control (select/input) for the register form and dialogs. */
export const FIELD_CONTROL =
  "h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 outline-none transition-colors placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue/30";

export type SemanticTone = "info" | "success" | "warning" | "destructive" | "neutral";

/** Full-radius semantic pill with status dot — delegates to THE StatusPill. */
export function TonePill({
  tone,
  children,
  size = "md",
}: {
  tone: SemanticTone;
  children: ReactNode;
  size?: "sm" | "md";
}) {
  return (
    <StatusPill tone={tone} size={size}>
      {children}
    </StatusPill>
  );
}

/**
 * A decision-support warning attached to one leave request — negative balance,
 * a request larger than what is left, payroll impact. The queue, the table and
 * the mobile list all print the same set, so approving from any of them is
 * never blind.
 */
export type LeaveConflictFlag = { key: string; label: string; tone: SemanticTone };

/** Calendar / legend color coding per leave TYPE (5b spec). */
export const LEAVE_TYPE_TONES: Record<
  LeaveType,
  { text: string; bg: string; border: string; dot: string }
> = {
  PUSHIM_VJETOR: {
    text: "text-brand-blue",
    bg: "bg-[#eff6ff]",
    border: "border-[#bfdbfe]",
    dot: "bg-brand-blue",
  },
  PUSHIM_MJEKESOR: {
    text: "text-[#dc2626]",
    bg: "bg-[#fef2f2]",
    border: "border-[#fecaca]",
    dot: "bg-[#dc2626]",
  },
  PUSHIM_PERSONAL: {
    text: "text-[#7c3aed]",
    bg: "bg-[#f5f3ff]",
    border: "border-[#ddd6fe]",
    dot: "bg-[#7c3aed]",
  },
  PUSHIM_LEHONIE: {
    text: "text-[#0d9488]",
    bg: "bg-[#f0fdfa]",
    border: "border-[#99f6e4]",
    dot: "bg-[#0d9488]",
  },
  PUSHIM_PA_PAGESE: {
    text: "text-ink-500",
    bg: "bg-fill",
    border: "border-line",
    dot: "bg-ink-500",
  },
  TJETER: {
    text: "text-ink-600",
    bg: "bg-fill",
    border: "border-line",
    dot: "bg-ink-400",
  },
};
