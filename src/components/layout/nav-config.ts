import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/server/permissions";
import {
  LayoutDashboard,
  Settings2,
  Users,
  Landmark,
  FileText,
  CalendarDays,
  Clock,
  BarChart3,
} from "lucide-react";

/** One entry in a module's dropdown. Only real destinations: no empty pages. */
export interface NavSubItem {
  href: string;
  label: string;
  description?: string;
  /** A "+ Shto…" style shortcut, drawn after a separator in the brand colour. */
  action?: true;
  /** Starts a new group (separator above). */
  separatorBefore?: true;
  /** Shown only to users who hold it (e.g. a "create" shortcut). */
  capability?: Capability;
  /** A live count from the layout; the entry is hidden while it is 0. */
  countKey?: keyof NavCounts;
}

/** Numbers the layout computes once per request for menu entries. */
export interface NavCounts {
  expiringContracts?: number;
}

/** Albanian navigation labels — workforce modules */
export interface SidebarModule {
  href: string;
  label: string;
  icon: LucideIcon;
  /**
   * Set when the module only exists for companies with an entitlement flag.
   * Shells filter on it; the page itself re-checks server-side — hiding a nav
   * item is presentation, not a gate.
   */
  requiresTimeClock?: true;
  /** Dropdown entries (hover or click on the top bar). */
  children?: NavSubItem[];
  /** Other path prefixes that belong to this module (Largimet → Punonjësit). */
  alsoActiveFor?: string[];
}

export const SIDEBAR_MODULES: SidebarModule[] = [
  { href: "/paneli", label: "Paneli", icon: LayoutDashboard },
  { href: "/konfigurime", label: "Konfigurimet", icon: Settings2 },
  {
    href: "/punonjesit",
    label: "Punonjësit",
    icon: Users,
    alsoActiveFor: ["/largimet"],
    children: [
      {
        href: "/punonjesit",
        label: "Të gjithë punonjësit",
        description: "Lista, profili, kontratat",
      },
      {
        href: "/punonjesit?employmentType=CONTRACTOR",
        label: "Kontraktorët",
        description: "Bashkëpunëtorë me faturë",
      },
      {
        href: "/punonjesit?status=TERMINATED",
        label: "Ish-punonjësit",
        description: "Të larguarit",
      },
      {
        href: "/largimet",
        label: "Largimet",
        description: "Rastet e hapura dhe të mbyllura",
        separatorBefore: true,
      },
      {
        href: "/punonjesit?shto=1",
        label: "Shto punonjës",
        action: true,
        separatorBefore: true,
      },
    ],
  },
  {
    href: "/prezenca",
    label: "Prezenca",
    icon: Clock,
    requiresTimeClock: true,
  },
  {
    href: "/pagat",
    label: "Pagat",
    icon: Landmark,
    children: [
      {
        href: "/pagat/aktual",
        label: "Muaji aktual",
        description: "Hap pagën e muajit në punë",
      },
      {
        href: "/pagat",
        label: "Të gjitha periudhat",
        description: "Historiku i muajve",
      },
      {
        href: "/pagat/kontraktor",
        label: "Kontraktorët",
        description: "Pagesat me orë, pa TAP e pension",
      },
      {
        href: "/pagat/atk",
        label: "Deklarimet ATK",
        description: "Afatet dhe skedarët për çdo muaj",
      },
    ],
  },
  {
    href: "/dokumentet",
    label: "Dokumentet",
    icon: FileText,
    children: [
      // The register's own tabs already filter by kind, so the menu starts
      // tasks instead: each entry opens the composer with the kind chosen.
      {
        href: "/dokumentet?category=CONTRACT#dokument-i-ri",
        capability: "documents.write",
        label: "Kontratë pune",
        description: "Kontratë e re ose aneks",
      },
      {
        href: "/dokumentet?category=WARNING#dokument-i-ri",
        capability: "documents.write",
        label: "Vërejtje",
        description: "Vërejtje disiplinore për një punonjës",
      },
      {
        href: "/dokumentet?category=LEAVE#dokument-i-ri",
        capability: "documents.write",
        label: "Vendim pushimi",
        description: "Për një kërkesë të miratuar",
      },
      {
        href: "/dokumentet?category=TERMINATION#dokument-i-ri",
        capability: "documents.write",
        label: "Ndërprerje",
        description: "Vendim për largim nga puna",
      },
      // Only while there is something to act on — an always-0 entry is noise.
      {
        href: "/punonjesit?kontrata=skadon",
        label: "Kontrata që skadojnë",
        description: "Brenda 60 ditëve ose të skaduara",
        countKey: "expiringContracts",
        separatorBefore: true,
      },
      // Payslips are produced by Pagat, not the composer: a destination.
      {
        href: "/dokumentet?documentCategory=PAYROLL",
        label: "Fletëpagesat",
        description: "Fletëpagesat sipas punonjësit",
        separatorBefore: true,
      },
      {
        href: "/dokumentet",
        label: "Regjistri i dokumenteve",
        description: "Të gjitha dokumentet e krijuara",
      },
    ],
  },
  {
    href: "/pushimet",
    label: "Pushimet",
    icon: CalendarDays,
    children: [
      {
        href: "/pushimet?shiko=kerkesat",
        label: "Kërkesat",
        description: "Në pritje dhe historiku",
      },
      {
        href: "/pushimet?shiko=kalendari",
        label: "Kalendari",
        description: "Kush mungon, kur",
      },
      {
        href: "/pushimet?shiko=bilancet",
        label: "Bilancet",
        description: "Ditët e mbetura për secilin",
      },
      {
        href: "/pushimet?shiko=rregullat",
        label: "Rregullat",
        description: "Ditët vjetore, bartja, festat",
      },
    ],
  },
  { href: "/raportet", label: "Raportet", icon: BarChart3 },
];

export function moduleIsActive(
  pathname: string,
  module: Pick<SidebarModule, "href" | "alsoActiveFor">,
) {
  return [module.href, ...(module.alsoActiveFor ?? [])].some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}
