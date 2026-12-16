"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanCheck } from "@/components/layout/capability-provider";
import {
  moduleIsActive,
  type NavCounts,
  type SidebarModule,
} from "@/components/layout/nav-config";

const CLOSE_DELAY_MS = 140;

/** A sub-item is "here" when its path matches and every query param it names matches. */
function subItemIsHere(
  href: string,
  pathname: string,
  params: URLSearchParams,
): boolean {
  const url = new URL(href, "http://x");
  if (url.pathname !== pathname) return false;
  const wanted = [...url.searchParams.entries()];
  if (wanted.length === 0) {
    // The plain list is "here" only when no other sub-item's filter is applied.
    return (
      !params.get("status") &&
      !params.get("employmentType") &&
      !params.get("shiko") &&
      !params.get("documentCategory") &&
      !params.get("category") &&
      !params.get("kontrata")
    );
  }
  return wanted.every(([k, v]) => params.get(k) === v);
}

/**
 * One top-bar module. Mouse: hover opens the menu, a click on the label goes to
 * the module. Touch: the first tap opens the menu (there is no hover), the
 * second goes. Keyboard: ArrowDown opens and focuses the first entry, Escape
 * closes and returns focus.
 */
export function TopNavItem({ module, counts = {} }: { module: SidebarModule; counts?: NavCounts }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const active = moduleIsActive(pathname, module);
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string>("mouse");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLAnchorElement>(null);
  const menuId = useId();
  const canDo = useCanCheck();
  const children = (module.children ?? []).filter(
    (c) => (!c.capability || canDo(c.capability)) && (!c.countKey || (counts[c.countKey] ?? 0) > 0),
  );

  // Navigating anywhere closes the menu.
  useEffect(() => {
    setOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  const linkClass = cn(
    "relative flex h-11 items-center gap-1 px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40",
    active
      ? "font-semibold text-white"
      : "font-medium text-slate-300 hover:text-white",
    open && "bg-white/[0.06] text-white",
  );
  const underline = active ? (
    <span
      className="absolute inset-x-3 bottom-0 h-[2px] rounded-t-sm bg-sky-400"
      aria-hidden
    />
  ) : null;

  if (children.length === 0) {
    return (
      <Link
        href={module.href}
        aria-current={active ? "page" : undefined}
        className={linkClass}
      >
        {module.label}
        {underline}
      </Link>
    );
  }

  function cancelClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }
  function scheduleClose() {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }
  function focusFirst() {
    requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    });
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onPointerEnter={(e) => {
        lastPointer.current = e.pointerType;
        if (e.pointerType === "mouse") {
          cancelClose();
          setOpen(true);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") scheduleClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          triggerRef.current?.focus();
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          const items = [
            ...(rootRef.current?.querySelectorAll<HTMLElement>(
              "[role=menuitem]",
            ) ?? []),
          ];
          if (!open) {
            e.preventDefault();
            setOpen(true);
            focusFirst();
            return;
          }
          e.preventDefault();
          const i = items.indexOf(document.activeElement as HTMLElement);
          const next =
            e.key === "ArrowDown"
              ? (i + 1) % items.length
              : (i - 1 + items.length) % items.length;
          items[next]?.focus();
        }
      }}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <Link
        ref={triggerRef}
        href={module.href}
        aria-current={active ? "page" : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={linkClass}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
        }}
        onClick={(e) => {
          // Touch has no hover: the first tap shows the menu.
          if (lastPointer.current !== "mouse" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {module.label}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 opacity-60 transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
        {underline}
      </Link>

      <div
        id={menuId}
        role="menu"
        aria-label={module.label}
        hidden={!open}
        className="absolute left-0 top-full z-50 min-w-[260px] pt-1"
      >
        <div className="rounded-lg border border-line bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.06)]">
          {children.map((item, index) => {
            const here = subItemIsHere(item.href, pathname, searchParams);
            return (
              <div key={item.href}>
                {item.separatorBefore && index > 0 ? (
                  <div className="mx-1.5 my-1 h-px bg-line-soft" aria-hidden />
                ) : null}
                <Link
                  href={item.href}
                  role="menuitem"
                  aria-current={here ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-[5px] px-2.5 py-1.5 outline-none transition-colors",
                    "hover:bg-fill focus-visible:bg-fill",
                    here && "bg-fill",
                  )}
                >
                  {item.action ? (
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-brand-blue">
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      {item.label}
                    </span>
                  ) : (
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-ink-900">
                        {item.label}
                        {item.countKey ? (
                          <span className="ml-1.5 rounded-full bg-tone-warning-bg px-1.5 py-px align-[1px] text-[11px] font-semibold tabular-nums text-tone-warning-fg">
                            {counts[item.countKey]}
                          </span>
                        ) : null}
                      </span>
                      {item.description ? (
                        <span className="block text-[11.5px] text-ink-500">
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                  )}
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
