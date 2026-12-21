import type { Metadata } from "next";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { SubNavTabs } from "@/components/layout/sub-nav-tabs";
import { RaportetChartsClient } from "@/modules/reports/components/raportet-charts-client";
import { ReportYearSelect } from "@/modules/reports/components/report-year-select";
import {
  leavePressure,
  payrollCostSeries,
  reportingYears,
  workforceShape,
} from "@/modules/reports/services/report-analytics-service";
import { permissionSubjectOf, requireCompanyContextPage } from "@/server/company-context";
import { can } from "@/server/permissions";

export const metadata: Metadata = {
  title: "Raportet",
};

function first(sp: Record<string, string | string[] | undefined>, key: string): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return typeof v === "string" ? v : "";
}

export default async function RaportetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;

  const sp = await searchParams;
  const raw = Number(first(sp, "year"));
  const defaultYear = new Date().getUTCFullYear();
  // `Number("")` is 0 and 0 is finite — an absent year must not become year 0.
  const requested =
    Number.isInteger(raw) && raw >= 1970 && raw <= 2100 ? raw : defaultYear;

  let years: number[];
  let cost;
  let workforce;
  let leave;

  try {
    years = await reportingYears(companyId, defaultYear);
    const year = years.includes(requested) ? requested : (years[0] ?? defaultYear);

    // The cost series is a company-wide aggregate — FULL visibility only.
    const canSeeCost = can(permissionSubjectOf(context), "salaries.full");
    [cost, workforce, leave] = await Promise.all([
      canSeeCost ? payrollCostSeries(companyId, year) : Promise.resolve([]),
      workforceShape(companyId, year),
      leavePressure(companyId, year),
    ]);

    // One question per tab; the cost tab exists only for full salary visibility.
    const sections: { key: "kostoja" | "fuqia" | "pushimet"; label: string }[] = [
      ...(canSeeCost ? [{ key: "kostoja" as const, label: "Kostoja e pagave" }] : []),
      { key: "fuqia", label: "Fuqia punëtore" },
      { key: "pushimet", label: "Pushimet" },
    ];
    const requestedSection = first(sp, "seksioni");
    const section = sections.find((s) => s.key === requestedSection)?.key ?? sections[0]?.key ?? "fuqia";

    return (
      <>
        <AppSubBar
          title="Raportet"
          flush
          // Phones: the tabs already name the three sections, so the sentence
          // only pushes the charts down; the year sits beside the title instead.
          description={
            <span className="max-sm:hidden">
              Kostoja e pagave, fuqia punëtore dhe pushimet për vitin {year}.
            </span>
          }
          actions={<ReportYearSelect year={year} years={years} section={section} />}
          phoneActions={<ReportYearSelect year={year} years={years} section={section} />}
          tabs={
            <SubNavTabs
              label="Seksionet e raporteve"
              tabs={sections.map((s) => ({
                key: s.key,
                label: s.label,
                href: `/raportet?year=${year}&seksioni=${s.key}`,
                active: s.key === section,
              }))}
            />
          }
        />
        <RaportetChartsClient
          year={year}
          section={section}
          cost={cost}
          workforce={workforce}
          leave={leave}
          showCost={canSeeCost}
        />
      </>
    );
  } catch (err) {
    console.error("[pagapro] RaportetPage: query failed", err);
    return (
      <>
        <AppSubBar title="Raportet" />
        <div className="rounded-lg border border-tone-danger-border bg-tone-danger-bg px-4 py-3">
          <p className="text-[13px] font-semibold text-tone-danger-fg">
            Të dhënat e raporteve nuk mund të lexohen për momentin.
          </p>
          <p className="mt-0.5 text-[12.5px] text-tone-danger-fg">
            Rifreskoni faqen. Nëse problemi vazhdon, njoftoni mbështetjen.
          </p>
        </div>
      </>
    );
  }
}
