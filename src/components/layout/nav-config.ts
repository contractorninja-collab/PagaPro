import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Settings2,
  Users,
  Landmark,
  FileText,
  Palmtree,
  AlarmClock,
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
    icon: AlarmClock,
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
      {
        href: "/dokumentet",
        label: "Të gjitha dokumentet",
        description: "Regjistri i plotë",
      },
      {
        href: "/dokumentet?documentCategory=CONTRACT",
        label: "Kontrata",
        description: "Kontratat e punës dhe aneksat",
      },
      {
        href: "/dokumentet?documentCategory=LEAVE",
        label: "Pushime",
        description: "Vendimet për pushim",
      },
      {
        href: "/dokumentet?documentCategory=TERMINATION",
        label: "Ndërprerje",
        description: "Vendimet për largim",
      },
      {
        href: "/dokumentet?documentCategory=WARNING",
        label: "Vërejtje",
        description: "Vërejtjet disiplinore",
      },
      {
        href: "/dokumentet?documentCategory=PAYROLL",
        label: "Paga",
        description: "Fletëpagesat sipas punonjësit",
      },
      {
        href: "/dokumentet/templates",
        label: "Shabllonet",
        description: "Modelet e kompanisë",
        separatorBefore: true,
      },
      {
        href: "/dokumentet/generate",
        label: "Krijo dokument",
        action: true,
        separatorBefore: true,
      },
    ],
  },
  {
    href: "/pushimet",
    label: "Pushimet",
    icon: Palmtree,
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
