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
  const now = new Date();
  // Midnight UTC after the last warning day: a date on that day still counts.
  const before = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + CONTRACT_WARNING_DAYS + 1),
  );
  return prisma.employee.count({
    where: {
      companyId,
      status: { not: "TERMINATED" },
      contractEndDate: { not: null, lt: before },
    },
  });
});
