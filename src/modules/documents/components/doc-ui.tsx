import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { StatusPill } from "@/components/patterns/status-pill";

/**
 * Dense (variant D) primitives, local to the Dokumentet module — boxes,
 * chips, buttons, controls and table cells.
 */

export const docCard = "rounded-lg border border-line bg-white";

export const docHeroCard = "rounded-lg border border-line bg-white";

export const docBtnPrimary = buttonVariants({ size: "default" });

export const docBtnPrimaryDense = buttonVariants({ size: "default" });

export const docBtnSecondary = buttonVariants({ variant: "secondary", size: "default" });

export const docBtnSecondaryDense = buttonVariants({ variant: "secondary", size: "default" });

export const docSelect =
  "h-8 rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-700 transition-colors hover:bg-fill-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

export const docInput =
  "h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 placeholder:text-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

export const docTableHead =
  "h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4";

export const docTableCell =
  "h-[34px] border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4";

export type DocChipTone =
  | "success"
  | "warning"
  | "destructive"
  | "info"
  | "neutral"
  | "locked";

/** Full-radius semantic status chip — delegates to THE StatusPill. */
export function DocChip({
  tone = "neutral",
  children,
  withDot = true,
  className,
}: {
  tone?: DocChipTone;
  children: ReactNode;
  withDot?: boolean;
  className?: string;
}) {
  return (
    <StatusPill tone={tone} withDot={withDot} className={className}>
      {children}
    </StatusPill>
  );
}
