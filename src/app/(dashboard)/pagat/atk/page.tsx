import type { Metadata } from "next";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { AtkOverviewView } from "@/modules/payroll/components/atk-overview-view";
import { getAtkOverview } from "@/modules/payroll/atk/services/atk-overview-service";
import { kosovoTodayIso } from "@/modules/payroll/atk/atk-overview";
import {
  permissionSubjectOf,
  requireCompanyContextPage,
} from "@/server/company-context";
import { can } from "@/server/permissions";

export const metadata: Metadata = {
  title: "Deklarimet ATK",
};

export default async function AtkOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;
  const subject = permissionSubjectOf(context);
  const canRecord = can(subject, "payroll.prepare");
  const canDownload = canRecord && can(subject, "salaries.full");

  const sp = await searchParams;
  const raw = Array.isArray(sp.viti) ? sp.viti[0] : sp.viti;
  const now = new Date();
  const year = raw && /^\d{4}$/.test(raw) ? Number(raw) : now.getUTCFullYear();

  try {
    const overview = await getAtkOverview(companyId, year, context, now);
    return (
      <>
        <AppSubBar
          eyebrow="Pagat"
          title="Deklarimet ATK"
          description="Çdo muaj i vitit përballë deklaratës mujore: çfarë detyrohet, deri kur, dhe a është deklaruar e paguar."
          flush
        />
        <AtkOverviewView
          overview={overview}
          canDownload={canDownload}
          canRecord={canRecord}
          today={kosovoTodayIso(now)}
        />
      </>
    );
  } catch (err) {
    console.error("[pagapro] AtkOverviewPage load failed", err);
    return (
      <>
        <AppSubBar title="Deklarimet ATK" />
        <div className="rounded-lg border border-tone-danger-border bg-tone-danger-bg px-4 py-3">
          <p className="text-[13px] font-semibold text-tone-danger-fg">
            Deklarimet nuk mund të lexohen për momentin.
          </p>
          <p className="mt-0.5 text-[12.5px] text-tone-danger-fg">
            Rifreskoni faqen. Nëse problemi vazhdon, njoftoni mbështetjen.
          </p>
        </div>
      </>
    );
  }
}
