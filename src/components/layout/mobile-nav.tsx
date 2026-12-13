"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { moduleIsActive, SIDEBAR_MODULES } from "@/components/layout/nav-config";

/**
 * Phone bottom bar: top-level modules only. Their sub-pages (Largimet under
 * Punonjësit, the Pushimet views) are tabs on each module's own page.
 */
export function MobileNav({ timeClockEnabled = false }: { timeClockEnabled?: boolean }) {
  const pathname = usePathname();
  const modules = SIDEBAR_MODULES.filter((m) => !m.requiresTimeClock || timeClockEnabled);

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-white md:hidden"
      style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      aria-label="Navigimi kryesor mobil"
    >
      <div className="flex gap-0.5 overflow-x-auto px-1.5 pt-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {modules.map((item) => {
          const active = moduleIsActive(pathname, item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-[4rem] shrink-0 flex-col items-center gap-0.5 rounded-md px-1.5 py-1.5 text-center text-[10.5px] font-medium leading-tight",
                active ? "text-brand-blue" : "text-ink-500 hover:text-ink-900",
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
              <span className="line-clamp-2 w-full">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
