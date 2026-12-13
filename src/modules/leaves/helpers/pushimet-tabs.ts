/**
 * The Pushimet page's tabs, carried in `?shiko=`. Kërkesat is the default and
 * is left out of the URL; an unknown value falls back to it rather than to an
 * empty page.
 */
export const PUSHIMET_TABS = [
  { id: "kerkesat", label: "Kërkesat" },
  { id: "kalendari", label: "Kalendari" },
  { id: "bilancet", label: "Bilancet" },
  { id: "rregullat", label: "Rregullat" },
] as const;

export type PushimetTab = (typeof PUSHIMET_TABS)[number]["id"];

export function parsePushimetTab(raw: string | null | undefined): PushimetTab {
  return PUSHIMET_TABS.some((t) => t.id === raw) ? (raw as PushimetTab) : "kerkesat";
}
