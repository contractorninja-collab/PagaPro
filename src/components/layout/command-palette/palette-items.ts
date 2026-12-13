import { foldSq, matchesQuery } from "@/lib/search";

/**
 * The command palette's data, kept free of React so it can be unit-tested:
 * which destinations and actions exist, and how a query narrows and orders them.
 */

export type PaletteGroup = "Veprime" | "Faqet" | "Konfigurimet" | "Punonjësit";

export interface PaletteCommand {
  id: string;
  group: Exclude<PaletteGroup, "Punonjësit">;
  label: string;
  /** Short grey text to the right — where it lands, or what it does. */
  hint?: string;
  href: string;
  /** Extra words the label does not contain but people type ("leje" → Pushimet). */
  keywords?: string;
  /**
   * A window event to dispatch instead of navigating when the user is already
   * on `href`'s page (opening the document composer in place).
   */
  sameRouteEvent?: string;
}

export interface PaletteEmployee {
  id: string;
  name: string;
  jobTitle: string | null;
  departmentName: string | null;
  /** Albanian status label, null when active (nothing worth showing). */
  statusLabel: string | null;
  isActive: boolean;
  isContractor: boolean;
}

export interface PaletteAbilities {
  employeesWrite: boolean;
  documentsWrite: boolean;
  leaveWrite: boolean;
  payrollPrepare: boolean;
  companySettings: boolean;
  timeClockEnabled: boolean;
}

/** Everything the palette can jump to, filtered by what this member may do. */
export function buildPaletteCommands(can: PaletteAbilities): PaletteCommand[] {
  const actions: PaletteCommand[] = [];
  if (can.employeesWrite) {
    actions.push({
      id: "act-employee",
      group: "Veprime",
      label: "Shto punonjës",
      hint: "Punonjësit",
      href: "/punonjesit?shto=1",
      keywords: "i ri regjistro punesim",
    });
  }
  if (can.documentsWrite) {
    actions.push({
      id: "act-document",
      group: "Veprime",
      label: "Krijo dokument",
      hint: "Kontratë, vendim, vërtetim",
      href: "/dokumentet#dokument-i-ri",
      keywords: "kontrate gjenero vendim vertetim aneks",
      sameRouteEvent: "pagapro:open-composer",
    });
  }
  if (can.payrollPrepare) {
    actions.push({
      id: "act-payroll",
      group: "Veprime",
      label: "Llogarit pagat e muajit",
      hint: "Pagat",
      href: "/pagat",
      keywords: "payroll krijo cikli",
    });
  }
  if (can.leaveWrite) {
    actions.push({
      id: "act-leave-approve",
      group: "Veprime",
      label: "Mirato kërkesat për pushim",
      hint: "Pushimet",
      href: "/pushimet?status=PENDING&month=0",
      keywords: "leje aprovo pritje",
    });
  }

  const pages: PaletteCommand[] = [
    { id: "pg-paneli", group: "Faqet", label: "Paneli", href: "/paneli", keywords: "ballina dashboard" },
    { id: "pg-employees", group: "Faqet", label: "Punonjësit", href: "/punonjesit", keywords: "lista stafi" },
    {
      id: "pg-contractors",
      group: "Faqet",
      label: "Kontraktorët",
      hint: "Punonjësit",
      href: "/punonjesit?employmentType=CONTRACTOR",
      keywords: "bashkepunetore fature",
    },
    {
      id: "pg-former",
      group: "Faqet",
      label: "Ish-punonjësit",
      hint: "Punonjësit",
      href: "/punonjesit?status=TERMINATED",
      keywords: "te larguar",
    },
    { id: "pg-terminations", group: "Faqet", label: "Largimet", hint: "Punonjësit", href: "/largimet", keywords: "nderprerje doreheqje" },
    ...(can.timeClockEnabled
      ? [{ id: "pg-presence", group: "Faqet" as const, label: "Prezenca", href: "/prezenca", keywords: "ora skanime kartela" }]
      : []),
    { id: "pg-payroll", group: "Faqet", label: "Pagat", href: "/pagat", keywords: "payroll rroga" },
    { id: "pg-documents", group: "Faqet", label: "Dokumentet", href: "/dokumentet", keywords: "kontratat" },
    { id: "pg-templates", group: "Faqet", label: "Shabllonet", hint: "Dokumentet", href: "/dokumentet/templates", keywords: "template modele" },
    { id: "pg-leave", group: "Faqet", label: "Pushimet", href: "/pushimet?shiko=kerkesat", keywords: "leje kerkesat" },
    { id: "pg-leave-cal", group: "Faqet", label: "Kalendari i pushimeve", hint: "Pushimet", href: "/pushimet?shiko=kalendari", keywords: "kush mungon" },
    { id: "pg-leave-bal", group: "Faqet", label: "Bilancet e pushimeve", hint: "Pushimet", href: "/pushimet?shiko=bilancet", keywords: "ditet e mbetura" },
    { id: "pg-reports", group: "Faqet", label: "Raportet", href: "/raportet", keywords: "analiza kosto statistika" },
  ];

  const settings: Array<[string, string, string?]> = [
    ["kompania", "Të dhënat e kompanisë", "nui adresa emri"],
    ["autorizuari", "Personi i autorizuar", "nenshkruesi perfaqesuesi"],
    ["dokumentet", "Logoja e kompanisë", "logo"],
    ["perdoruesit", "Përdoruesit", "qasja paga role"],
    ["departamentet", "Departamentet"],
    ["pozitat", "Pozitat", "titujt pershkrimi i punes"],
    ["pagat", "Parametrat e pagave", "paga minimale trusti oret"],
    ["pushimet", "Politika e pushimeve", "kuota akumulimi"],
    ["festat", "Festat zyrtare", "pushime publike"],
    ["njoftimet", "Njoftimet", "email kujtese"],
  ];
  const settingCommands: PaletteCommand[] = settings.map(([tab, label, keywords]) => ({
    id: `cfg-${tab}`,
    group: "Konfigurimet",
    label,
    hint: "Konfigurimet",
    href: `/konfigurime?tab=${tab}`,
    keywords: `konfigurime cilesimet ${keywords ?? ""}`,
  }));

  return [...actions, ...pages, ...settingCommands];
}

export const MAX_EMPLOYEE_RESULTS = 8;

/**
 * What to show for a query. With no query: actions and pages only — a list of
 * every employee is not a menu. With one: matching employees first (that is
 * what people open the palette for), then the commands that match.
 *
 * Employees are ordered: name starts with the query, then active before
 * former, then alphabetical — so "ar" puts Arben above someone in "Marketing".
 */
export function filterPalette(
  query: string,
  commands: PaletteCommand[],
  employees: PaletteEmployee[],
): { employees: PaletteEmployee[]; commands: PaletteCommand[] } {
  const q = foldSq(query);
  if (q === "") {
    return { employees: [], commands: commands.filter((c) => c.group !== "Konfigurimet") };
  }

  const matchedEmployees = employees
    .filter((e) => matchesQuery(q, e.name, e.jobTitle, e.departmentName))
    .map((e) => {
      const name = foldSq(e.name);
      const startsName = name.startsWith(q) || name.split(" ").some((w) => w.startsWith(q));
      return { e, rank: (startsName ? 0 : 2) + (e.isActive ? 0 : 1), name };
    })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, MAX_EMPLOYEE_RESULTS)
    .map((x) => x.e);

  const matchedCommands = commands.filter((c) => matchesQuery(q, c.label, c.hint, c.keywords));

  return { employees: matchedEmployees, commands: matchedCommands };
}
