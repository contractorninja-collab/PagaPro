"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A page's main action on phones: a round button floating above the bottom
 * bar, under the thumb. Hidden from `sm` up, where the header shows the action
 * as a normal button.
 */
export function PhoneFab({
  icon: Icon,
  label,
  onClick,
  disabled,
  className,
}: {
  icon: LucideIcon;
  /** Read out by screen readers; not drawn. */
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <>
      {/* Room under the content, so the last row can scroll clear of the button. */}
      <div className="h-16 sm:hidden" aria-hidden />
      <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-brand-blue text-white shadow-[0_6px_16px_rgba(37,99,235,0.35)] transition-transform active:scale-95 disabled:opacity-60 sm:hidden",
        "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]",
        className,
      )}
    >
        <Icon className="h-6 w-6" aria-hidden />
      </button>
    </>
  );
}
