"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, FileText, Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import { type Capability } from "@/server/permissions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const DASHBOARD_ACTIONS = [
  {
    href: "/punonjesit",
    label: "Shto punonjës",
    capability: "employees.write" as Capability,
    icon: UserPlus,
  },
  {
    href: "/dokumentet?category=CONTRACT#dokument-i-ri",
    label: "Gjenero kontratë",
    capability: "documents.write" as Capability,
    icon: FileText,
  },
  {
    href: "/dokumentet/templates",
    label: "Ngarko template",
    // Only the PagaPRO team (platform admins) manages Shabllonet.
    capability: "templates.manage" as Capability,
    icon: FileText,
  },
  {
    // Not the "#leave-requests" anchor: that id only exists when the queue
    // happens to hold a pending request, so the menu item led nowhere on a
    // quiet day. Pushimet lists them in every state.
    href: "/pushimet?status=PENDING&month=0",
    label: "Aprovo pushime",
    capability: "leave.write" as Capability,
    icon: CalendarDays,
  },
] as const;

function ActionsMenu(props: { trigger: ReactNode; align?: "start" | "end"; side?: "top" | "bottom" }) {
  const held = {
    "employees.write": useCan("employees.write"),
    "documents.write": useCan("documents.write"),
    "leave.write": useCan("leave.write"),
    "templates.manage": useCan("templates.manage"),
  } as Partial<Record<Capability, boolean>>;
  const actions = DASHBOARD_ACTIONS.filter((a) => held[a.capability]);
  if (actions.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{props.trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={props.align ?? "end"} side={props.side} className="w-52">
        {actions.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href} className="flex items-center gap-2">
              <Icon className="h-3.5 w-3.5 text-ink-400" aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DashboardQuickActions() {
  return (
    <>
      <div className="hidden md:block">
        <ActionsMenu
          trigger={
            <Button>
              Veprime të shpejta
              <ChevronDown aria-hidden />
            </Button>
          }
        />
      </div>

      {/* Phones: the same menu behind a round + above the bottom nav. It used
          to be a bar pinned to bottom-0, where the nav covered it. */}
      <ActionsMenu
        align="end"
        side="top"
        trigger={
          <button
            type="button"
            aria-label="Veprime të shpejta"
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-brand-blue text-white shadow-[0_6px_16px_rgba(37,99,235,0.35)] transition-transform active:scale-95 md:hidden"
          >
            <Plus className="h-6 w-6" aria-hidden />
          </button>
        }
      />
    </>
  );
}
