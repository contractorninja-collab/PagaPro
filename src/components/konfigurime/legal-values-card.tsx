"use client";

import { Landmark } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/konfigurime/settings-card";
import {
  kosovoLegalValuesOn,
  nextKosovoLegalChange,
  ratePercent,
} from "@/modules/payroll/calculation/legislation/kosovo-legal-values";
import { formatEur } from "@/modules/employees/components/employees-labels";
import { formatSqDate } from "@/modules/employees/components/employees-labels";

/**
 * Read-only: the statutory values PagaPRO keeps for every company. Rendered
 * only after mount (the configurator waits), so "today" is the browser's.
 */
export function LegalValuesCard() {
  const now = new Date();
  const legal = kosovoLegalValuesOn(now);
  const next = nextKosovoLegalChange(now);
  const bands = legal.pitBands;
  let lower = 0;
  const bandText = bands
    .map((b) => {
      const upper = Number(b.cumulativeUpperInclusive);
      const rate = `${ratePercent(b.rate)}%`;
      const text = upper > 1e9 ? `${rate} mbi ${lower} €` : `${rate} ${lower ? `${lower}–` : "deri "}${upper} €`;
      lower = upper;
      return text;
    })
    .join(" · ");

  const rows: Array<{ label: string; value: string; source: string }> = [
    {
      label: "Paga minimale",
      value: `${formatEur(legal.minimumMonthlyGross)} bruto në muaj`,
      source: legal.minimumWageSource,
    },
    {
      label: "Trusti (pensioni)",
      value: `${ratePercent(legal.pensionEmployeeRate)}% punonjësi + ${ratePercent(legal.pensionEmployerRate)}% punëdhënësi`,
      source: legal.pensionSource,
    },
    { label: "Tatimi në paga (mujor)", value: bandText, source: legal.pitSource },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <span className="inline-flex items-center gap-1.5">
            <Landmark className="h-4 w-4 text-brand-blue" aria-hidden />
            Vlerat ligjore
          </span>
        </CardTitle>
        <CardDescription>
          I mban PagaPRO sipas ligjit dhe i përditëson kur ndryshon. Çdo pagë llogaritet me vlerat e muajit të vet;
          pagat e mbyllura i ruajnë vlerat me të cilat u llogaritën.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="-mx-4 -my-3 divide-y divide-line-soft">
          {rows.map((r) => (
            <div key={r.label} className="grid gap-0.5 px-4 py-2.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-3">
              <dt className="text-[13px] font-medium text-ink-700">{r.label}</dt>
              <dd>
                <p className="text-[13px] text-ink-900 tabular-nums">{r.value}</p>
                <p className="text-[12px] leading-snug text-ink-500">{r.source}</p>
              </dd>
            </div>
          ))}
          {next ? (
            <div className="px-4 py-2.5 text-[12px] text-ink-700">
              Ndryshimi i radhës: paga minimale {formatEur(next.minimumMonthlyGross)} nga {formatSqDate(next.effectiveFrom)}.
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}
