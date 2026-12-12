import { redirect } from "next/navigation";

/**
 * The separate generate wizard became the "Dokument i ri" composer at the top of
 * /dokumentet. Old links (bookmarks, other modules) land there with the same
 * kind and employee preselected.
 */
export default async function DokumentetGenerateRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["category", "employeeId"] as const) {
    const v = sp[key];
    const value = Array.isArray(v) ? v[0] : v;
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  redirect(`/dokumentet${qs ? `?${qs}` : ""}#dokument-i-ri`);
}
