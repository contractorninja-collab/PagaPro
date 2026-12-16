import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { CONTRACT_WARNING_DAYS } from "@/modules/employees/helpers/employee-list-views";

/**
 * People still on the books whose contract ends within CONTRACT_WARNING_DAYS
 * or has already ended. The same rule as Punonjësit's "kontrata=skadon"
 * filter (contractEndState "soon" | "expired"), so the number in the
 * Dokumentet menu always equals the rows that link opens.
 */
export const countExpiringContracts = cache(async (companyId: string): Promise<number> => {
  return prisma.employee.count({
    where: { companyId, ...expiringContractsWhere(new Date()) },
  });
});

/**
 * The one rule every contract-expiry surface uses (Dokumentet menu, bell,
 * Paneli): still on the books, contract ends within CONTRACT_WARNING_DAYS or
 * has already ended.
 */
export function expiringContractsWhere(now: Date) {
  // Midnight UTC after the last warning day: a date on that day still counts.
  const before = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + CONTRACT_WARNING_DAYS + 1),
  );
  return {
    status: { not: "TERMINATED" as const },
    contractEndDate: { not: null, lt: before },
  };
}
