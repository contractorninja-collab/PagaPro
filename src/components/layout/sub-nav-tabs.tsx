import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SubNavTab {
  key: string;
  label: ReactNode;
  href: string;
  active: boolean;
  count?: number | string | null;
  /** Count drawn in amber when there is something to act on. */
  warn?: boolean;
  title?: string;
}

/**
 * A module's sub-pages as link tabs on the sub-bar's bottom edge: the same
 * destinations the top-bar dropdown lists, so the page always shows where you
 * are and where else you can go.
 */
export function SubNavTabs({ tabs, label }: { tabs: SubNavTab[]; label: string }) {
  return (
    <nav
      aria-label={label}
      className="-mb-px flex gap-5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          title={t.title}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-b-2 pb-2 pt-1 text-[13px] transition-colors",
            t.active
              ? "border-brand-blue font-semibold text-ink-900"
              : "border-transparent font-medium text-ink-500 hover:text-ink-900",
          )}
        >
          {t.label}
          {t.count != null ? (
            <span
              className={cn(
                "rounded-[4px] px-1.5 text-[11px] font-semibold tabular-nums leading-[18px]",
                t.warn ? "bg-tone-warning-bg text-tone-warning-fg" : "bg-fill text-ink-500",
              )}
            >
              {t.count}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
