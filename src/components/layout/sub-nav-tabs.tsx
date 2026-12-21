"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";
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
 *
 * On a phone the row scrolls sideways; the active tab is scrolled into view so
 * a tab past the right edge ("Pagë", "Vërejtje") still shows where you are.
 */
export function SubNavTabs({ tabs, label }: { tabs: SubNavTab[]; label: string }) {
  const navRef = useRef<HTMLElement>(null);
  const activeKey = tabs.find((t) => t.active)?.key;

  useLayoutEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const overflowRight = active.offsetLeft + active.offsetWidth > nav.scrollLeft + nav.clientWidth;
    const overflowLeft = active.offsetLeft < nav.scrollLeft;
    // Only the row moves — scrollIntoView would also scroll the page.
    if (overflowRight || overflowLeft) nav.scrollLeft = Math.max(0, active.offsetLeft - 16);
  }, [activeKey]);

  return (
    <nav
      ref={navRef}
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
