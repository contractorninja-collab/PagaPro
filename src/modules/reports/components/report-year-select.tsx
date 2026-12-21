"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * The page's only control. Every section shares this year, so the three charts
 * always describe the same period — the old page had a six-field filter form
 * that produced a file rather than an answer.
 */
export function ReportYearSelect({
  year,
  years,
  section,
}: {
  year: number;
  years: number[];
  /** The open tab, kept when the year changes. */
  section?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex items-center">
      <select
        value={String(year)}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(() => router.push(`/raportet?year=${next}${section ? `&seksioni=${section}` : ""}`));
        }}
        aria-label="Zgjidh vitin e raportimit"
        className="h-10 cursor-pointer rounded-btn border border-line-strong bg-white px-2 text-[13px] sm:h-7 sm:text-[12.5px] tabular-nums text-ink-700 outline-none transition-colors hover:bg-fill-faint focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:opacity-60"
      >
        {years.map((y) => (
          <option key={y} value={String(y)}>
            Viti: {y}
          </option>
        ))}
      </select>
    </label>
  );
}
