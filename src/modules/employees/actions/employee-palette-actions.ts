"use server";

import { prisma } from "@/lib/prisma";
import { companyContextErrorMessage, getCompanyContext } from "@/server/company-context";
import { EMPLOYMENT_STATUS_LABELS } from "@/modules/employees/components/employees-labels";
import type { PaletteEmployee } from "@/components/layout/command-palette/palette-items";

/** Enough for any SMB roster; the palette filters on the client. */
const PALETTE_EMPLOYEE_LIMIT = 2000;

/**
 * The roster the Ctrl+K palette searches: names, positions and departments
 * only — no salaries, personal numbers or contact details. Every member can
 * already open the employee list, so this adds no access, only a shortcut.
 *
 * Filtering happens on the client with `matchesQuery`, which folds ë/ç the way
 * the rest of the app does; Postgres `contains` would not find "Reçica" from
 * "recica".
 */
export async function listPaletteEmployeesAction(): Promise<
  { ok: true; data: PaletteEmployee[] } | { ok: false; error: string }
> {
  const ctx = await getCompanyContext();
  if (!ctx.ok) return { ok: false, error: companyContextErrorMessage(ctx.reason) };
  const { companyId } = ctx.context;

  const rows = await prisma.employee.findMany({
    where: { companyId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      status: true,
      employmentType: true,
      jobTitle: true,
      jobTitleProfile: { select: { title: true } },
      department: { select: { name: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: PALETTE_EMPLOYEE_LIMIT,
  });

  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      name: `${r.firstName} ${r.lastName}`.trim(),
      jobTitle: r.jobTitleProfile?.title ?? r.jobTitle ?? null,
      departmentName: r.department?.name ?? null,
      statusLabel: r.status === "ACTIVE" ? null : EMPLOYMENT_STATUS_LABELS[r.status],
      isActive: r.status === "ACTIVE",
      isContractor: r.employmentType === "CONTRACTOR",
    })),
  };
}
