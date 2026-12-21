import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PayrollDetailClient } from "@/modules/payroll/components/payroll-detail-client";
import { getPayrollDetailDto } from "@/modules/payroll/services/payroll-period-service";
import { getCompanyContext, requireCompanyContextPage } from "@/server/company-context";
import { isAtkStatusEligible } from "@/modules/payroll/atk/atk-export-eligibility";
import { kosovoTodayIso } from "@/modules/payroll/atk/atk-overview";
import { getSalaryPaymentStatus } from "@/modules/payroll/salary-payment/salary-payment-service";
import { companyWhatsAppEnabled } from "@/modules/notifications/services/employee-whatsapp-queue";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  try {
    const { id } = await params;
    const result = await getCompanyContext();
    if (!result.ok) return { title: "Pagat" };
    // Metadata needs only the month label — fetch with nothing visible.
    const data = await getPayrollDetailDto(result.context.companyId, id, { salaryAccess: "NONE" });
    return {
      title: data ? `${data.payroll.monthLabel} · Pagat` : "Pagat",
    };
  } catch {
    return { title: "Pagat" };
  }
}

export default async function PayrollDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; deklaro?: string }>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;

  const { id } = await params;
  const query = await searchParams;
  let data;
  try {
    data = await getPayrollDetailDto(companyId, id, { salaryAccess: context.salaryAccess });
  } catch (err) {
    console.error("[pagapro] PayrollDetailPage: getPayrollDetailDto failed", err);
    return (
      <div className="mx-auto max-w-xl py-12">
        <p className="text-sm font-medium text-destructive">
          Nuk mund të ngarkohet ky payroll. Ekzekutoni migrimet{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">npx prisma migrate deploy</code> dhe rifreskoni, ose
          kontrolloni log-et e serverit.
        </p>
      </div>
    );
  }
  if (!data) notFound();

  // Approved months get the "Pagat u paguan" step. Read apart from the payroll
  // DTO so a failure here cannot take the payroll page down with it.
  let salaryPayment;
  if (isAtkStatusEligible(data.payroll.status)) {
    try {
      const [status, whatsappEnabled] = await Promise.all([
        getSalaryPaymentStatus(companyId, id),
        companyWhatsAppEnabled(companyId),
      ]);
      salaryPayment = {
        payrollId: id,
        monthLabel: data.payroll.monthLabel,
        status,
        whatsappEnabled,
        today: kosovoTodayIso(new Date()),
        minDate: `${data.payroll.year}-${String(data.payroll.month).padStart(2, "0")}-01`,
      };
    } catch (err) {
      console.error("[pagapro] PayrollDetailPage: salary payment status failed", err);
    }
  }

  // From the Paneli "Deklaro" task: open on the ATK tab with the download highlighted.
  const declare = query.deklaro === "1";
  return (
    <PayrollDetailClient
      data={data}
      salaryPayment={salaryPayment}
      initialTab={query.tab === "atk" || declare ? "atk" : undefined}
      highlightAtkDownload={declare}
    />
  );
}
