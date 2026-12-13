import { redirect } from "next/navigation";
import { findCurrentPayrollId } from "@/modules/payroll/services/payroll-period-service";
import { requireCompanyContextPage } from "@/server/company-context";

/** "Muaji aktual" in the Pagat menu: straight into the month being worked on. */
export default async function CurrentPayrollPage() {
  const { companyId } = await requireCompanyContextPage();
  const id = await findCurrentPayrollId(companyId);
  redirect(id ? `/pagat/${id}` : "/pagat");
}
