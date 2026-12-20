import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PayrollDetailClient } from "@/modules/payroll/components/payroll-detail-client";
import { getPayrollDetailDto } from "@/modules/payroll/services/payroll-period-service";
import { getCompanyContext, requireCompanyContextPage } from "@/server/company-context";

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

  // From the Paneli "Deklaro" task: open on the ATK tab with the download highlighted.
  const declare = query.deklaro === "1";
  return (
    <PayrollDetailClient
      data={data}
      initialTab={query.tab === "atk" || declare ? "atk" : undefined}
      highlightAtkDownload={declare}
    />
  );
}
