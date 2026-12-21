"use client";

import { UserAvatar } from "@/components/patterns/user-avatar";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Building2, Check, ChevronDown, Settings2, Users } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AlertsSheet } from "@/components/layout/alerts-sheet";
import {
  CommandPaletteProvider,
  CommandPaletteTrigger,
} from "@/components/layout/command-palette/command-palette";
import { SIDEBAR_MODULES, type NavCounts } from "@/components/layout/nav-config";
import { TopNavItem } from "@/components/layout/top-nav-menu";
import { PagaProLogo, PagaProMark } from "@/components/branding/logo";
import { logoutAction, switchActiveCompanyAction } from "@/modules/auth/actions/auth-actions";
import { cn } from "@/lib/utils";

export interface TopNavCompanyOption {
  id: string;
  label: string;
}

/** Center tabs = the 7 workforce modules; Konfigurimet lives under the company pill. */
const NAV_TABS = SIDEBAR_MODULES.filter((m) => m.href !== "/konfigurime");

export function AppTopNav({
  activeCompanyLabel,
  activeCompanyId,
  companies = [],
  userLabel,
  userEmail,
  userAvatarUrl = null,
  alertCount = 0,
  timeClockEnabled = false,
  navCounts,
}: {
  activeCompanyLabel: string | null;
  activeCompanyId?: string | null;
  /** Every company this user can reach. One or none → no switcher is rendered. */
  companies?: TopNavCompanyOption[];
  userLabel?: string | null;
  userEmail?: string | null;
  /** Versioned URL of the person's photo; null shows initials. */
  userAvatarUrl?: string | null;
  alertCount?: number;
  navCounts?: NavCounts;
  /** Companies without the badge clock see no Prezenca tab — nothing changes for them. */
  timeClockEnabled?: boolean;
}) {
  const navTabs = NAV_TABS.filter((m) => !m.requiresTimeClock || timeClockEnabled);
  const [switching, setSwitching] = useState(false);
  const tenantMissing = activeCompanyLabel == null;
  /** Customers running several legal entities under one brand; everyone else sees no change. */
  const canSwitch = companies.length > 1;

  async function onLogout() {
    await logoutAction();
    window.location.assign("/hyrje");
  }

  async function onSwitchCompany(companyId: string) {
    if (switching || companyId === activeCompanyId) return;
    setSwitching(true);
    const res = await switchActiveCompanyAction(companyId);
    if (!res.ok) {
      toast.error(res.error);
      setSwitching(false);
      return;
    }
    // Full navigation, not router.push: every page reads the company from the cookie the
    // action just rewrote, so the whole tree has to be re-fetched.
    window.location.assign(res.redirectTo);
  }

  return (
    <CommandPaletteProvider timeClockEnabled={timeClockEnabled}>
    <header className="sticky top-0 z-30 flex h-11 shrink-0 items-center gap-3 bg-brand-navy px-4 md:gap-5 md:px-6">
      <Link
        href="/paneli"
        className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        aria-label="PagaPRO — ballina"
      >
        <span className="inline-flex items-center gap-2">
          <PagaProMark size={22} surface="bareOnDark" />
          <PagaProLogo variant="onDark" ariaHidden />
        </span>
      </Link>

      <nav className="hidden min-w-0 flex-1 items-stretch md:flex" aria-label="Navigimi kryesor">
        {navTabs.map((module) => (
          <TopNavItem key={module.href} module={module} counts={navCounts} />
        ))}
      </nav>

      <div className="flex flex-1 items-center justify-end gap-2.5 md:flex-none">
        <CommandPaletteTrigger />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-7 items-center gap-2 rounded-btn bg-white/[0.07] px-2.5 transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              aria-label="Kompania aktive"
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
              <span
                className={cn(
                  "hidden max-w-[160px] truncate text-[12.5px] font-semibold sm:inline",
                  tenantMissing ? "text-amber-300" : "text-slate-100",
                )}
              >
                {tenantMissing ? "Pa kompani" : activeCompanyLabel}
              </span>
              <ChevronDown className="h-[14px] w-[14px] shrink-0 text-slate-500" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {canSwitch ? (
              <>
                <DropdownMenuLabel className="text-[11px] font-bold uppercase tracking-[0.04em] text-muted-foreground">
                  Ndrysho kompaninë
                </DropdownMenuLabel>
                {companies.map((c) => {
                  const current = c.id === activeCompanyId;
                  return (
                    <DropdownMenuItem
                      key={c.id}
                      disabled={switching}
                      className="cursor-pointer"
                      onSelect={(e) => {
                        e.preventDefault();
                        void onSwitchCompany(c.id);
                      }}
                    >
                      <Check
                        className={cn("mr-2 h-4 w-4 shrink-0", current ? "opacity-100" : "opacity-0")}
                        aria-hidden
                      />
                      <span className="truncate">{c.label}</span>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
              </>
            ) : (
              <>
                <DropdownMenuLabel className="truncate">
                  {tenantMissing ? "Nuk ka kompani aktive" : activeCompanyLabel}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/konfigurime">
                <Settings2 className="mr-2 h-4 w-4" aria-hidden />
                Konfigurimet
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/punonjesit">
                <Users className="mr-2 h-4 w-4" aria-hidden />
                Punonjësit
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <AlertsSheet initialCount={alertCount} variant="topnav" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              aria-label="Profili"
            >
              <UserAvatar url={userAvatarUrl} label={userLabel ?? userEmail} className="h-7 w-7 text-[11px]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
              <UserAvatar url={userAvatarUrl} label={userLabel ?? userEmail} className="h-8 w-8 text-[11.5px]" />
              <span className="min-w-0">
                <span className="block truncate">{userLabel?.trim() || userEmail || "Llogaria"}</span>
                {userLabel?.trim() && userEmail ? (
                  <span className="block truncate text-[11.5px] font-normal text-ink-500">{userEmail}</span>
                ) : null}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/profili">Profili im</Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="cursor-pointer text-destructive focus:text-destructive"
              onSelect={() => void onLogout()}
            >
              Dilni
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    </CommandPaletteProvider>
  );
}
