"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

/**
 * Phone filters for a GET filter form. The page keeps one <form id={formId}>;
 * below `sm` its selects are hidden behind a "Filtro" button that opens a
 * bottom sheet holding a second copy of them (`form={formId}`), applied with
 * one button instead of submitting on every change.
 *
 * While the sheet is open the inline copies must be `disabled`, so each field
 * is submitted once.
 */

/** Phone sheet select: full width, 44px tall, 16px so iOS does not zoom on focus. */
export const PHONE_SELECT =
  "h-11 w-full rounded-btn border border-line-strong bg-white px-3 text-[16px] text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:opacity-60";

export function PhoneFilterButton({
  activeCount,
  onClick,
  className,
}: {
  activeCount: number;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-btn border px-3 text-[14px] font-medium sm:hidden",
        activeCount > 0
          ? "border-brand-blue/40 bg-tone-info-bg text-brand-blue"
          : "border-line-strong bg-white text-ink-700",
        className,
      )}
    >
      <SlidersHorizontal className="h-4 w-4" aria-hidden />
      Filtro
      {activeCount > 0 ? (
        <span className="rounded-full bg-brand-blue px-1.5 text-[11.5px] font-semibold leading-[18px] text-white">
          {activeCount}
        </span>
      ) : null}
    </button>
  );
}

/** One labelled field in the sheet. */
export function PhoneFilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-700">
        {label}
      </label>
      {children}
    </div>
  );
}

export function PhoneFilterSheet({
  open,
  onOpenChange,
  formId,
  resetHref,
  title = "Filtrat",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formId: string;
  /** Where "Pastro" goes: the page with no filters. */
  resetHref: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="sm:hidden"
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
        <SheetTitle className="px-5 pb-1 pt-3 text-[15px]">{title}</SheetTitle>
        <div className="space-y-3 overflow-y-auto px-5 pb-3 pt-2">{children}</div>
        <div className="flex gap-2 border-t border-line px-5 py-3">
          <Link
            href={resetHref}
            onClick={() => onOpenChange(false)}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-btn border border-line-strong text-[15px] font-medium text-ink-700"
          >
            Pastro
          </Link>
          <button
            type="submit"
            form={formId}
            className="inline-flex h-11 flex-[2] items-center justify-center rounded-btn bg-brand-blue text-[15px] font-semibold text-white"
          >
            Apliko filtrat
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
