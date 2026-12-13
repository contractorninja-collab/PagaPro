import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * THE status mark: a coloured dot and plain text ("● Aktiv"), the quietest
 * status that still reads at a glance in a dense table. Every semantic chip in
 * the product renders through this —
 * TonePill (leaves), DocChip (documents), SubBarStatus (shell), the payroll
 * badge and the largimet chips all delegate here, so a status can never again
 * be two colors on two screens.
 *
 * Palette = the tone.* tokens in tailwind.config.ts. `locked` is the one
 * non-tonal state: solid navy, used for payroll LOCKED and archived-final
 * documents.
 */
export type StatusTone = "info" | "success" | "warning" | "destructive" | "neutral" | "locked";

const TONES: Record<StatusTone, { text: string; dot: string }> = {
  info: { text: "text-ink-700", dot: "bg-brand-blue" },
  success: { text: "text-ink-700", dot: "bg-tone-success-dot" },
  warning: { text: "text-ink-700", dot: "bg-tone-warning-dot" },
  destructive: { text: "text-tone-danger-fg", dot: "bg-tone-danger-fg" },
  neutral: { text: "text-ink-500", dot: "bg-ink-400" },
  locked: { text: "text-brand-navy", dot: "bg-brand-navy" },
};

export function StatusPill({
  tone,
  children,
  size = "md",
  withDot = true,
  icon,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  size?: "sm" | "md";
  /** Without a dot (and no icon) it renders as a small grey tag — counts, plain labels. */
  withDot?: boolean;
  /** Replaces the dot (the payroll Lock case). */
  icon?: ReactNode;
  className?: string;
}) {
  const t = TONES[tone];
  if (!withDot && !icon) {
    return (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-[4px] bg-fill px-1.5 font-semibold text-ink-500",
          size === "sm" ? "h-[18px] text-[11px]" : "h-5 text-[11.5px]",
          className,
        )}
      >
        {children}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap font-medium",
        size === "sm" ? "text-[12px]" : "text-[12.5px]",
        t.text,
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex shrink-0 [&_svg]:h-3 [&_svg]:w-3" aria-hidden>
          {icon}
        </span>
      ) : (
        <span className={cn("h-[7px] w-[7px] shrink-0 rounded-full", t.dot)} aria-hidden />
      )}
      {children}
    </span>
  );
}
