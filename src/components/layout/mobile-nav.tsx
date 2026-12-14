"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import { moduleIsActive, SIDEBAR_MODULES, type SidebarModule } from "@/components/layout/nav-config";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

/**
 * The four modules used most from a phone. Everything else lives behind
 * "Më shumë", so the bar never scrolls and every slot is a full-width target.
 */
const PRIMARY_HREFS = ["/paneli", "/punonjesit", "/pagat", "/pushimet"] as const;

const SLOT =
  "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10.5px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

/** Phone bottom bar: four fixed modules and a "Më shumë" sheet for the rest. */
export function MobileNav({ timeClockEnabled = false }: { timeClockEnabled?: boolean }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const modules = SIDEBAR_MODULES.filter((m) => !m.requiresTimeClock || timeClockEnabled);
  const primary = PRIMARY_HREFS.map((href) => modules.find((m) => m.href === href)).filter(
    (m): m is SidebarModule => Boolean(m),
  );
  const more = modules.filter((m) => !PRIMARY_HREFS.includes(m.href as (typeof PRIMARY_HREFS)[number]));
  // Inside a "more" module the fifth slot names it, so the bar still says where you are.
  const activeMore = more.find((m) => moduleIsActive(pathname, m)) ?? null;
  const MoreIcon = activeMore?.icon ?? LayoutGrid;

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "max(0.25rem, env(safe-area-inset-bottom))" }}
        aria-label="Navigimi kryesor mobil"
      >
        <div className="flex items-stretch gap-0.5 px-1.5 pt-1">
          {primary.map((item) => {
            const active = moduleIsActive(pathname, item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(SLOT, active ? "text-brand-blue" : "text-ink-500 active:text-ink-900")}
              >
                <Icon className="h-[22px] w-[22px] shrink-0" aria-hidden />
                <span className="w-full truncate text-center">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(SLOT, activeMore ? "text-brand-blue" : "text-ink-500 active:text-ink-900")}
          >
            <MoreIcon className="h-[22px] w-[22px] shrink-0" aria-hidden />
            <span className="w-full truncate text-center">{activeMore?.label ?? "Më shumë"}</span>
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="md:hidden"
          aria-describedby={undefined}
          // Focus the sheet itself, not the close button — a ring on X at open reads as a bug on touch.
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
          <SheetTitle className="px-5 pb-1 pt-3 text-[15px]">Më shumë</SheetTitle>
          <div className="grid grid-cols-3 gap-2 px-4 pb-5 pt-2">
            {more.map((item) => {
              const active = moduleIsActive(pathname, item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3.5 text-center text-[12.5px] font-medium",
                    active
                      ? "border-brand-blue/40 bg-tone-info-bg text-brand-blue"
                      : "border-line bg-white text-ink-700 active:bg-fill",
                  )}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
