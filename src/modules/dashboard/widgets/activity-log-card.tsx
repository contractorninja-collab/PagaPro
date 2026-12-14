"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatSqDateTime } from "@/modules/employees/components/employees-labels";
import type { TimelineEntryDto } from "../types/dashboard-types";

type ActivityFilter = "all" | "audit" | "activity" | "hr";

const FILTERS: Array<{ key: ActivityFilter; label: string }> = [
  { key: "all", label: "Të gjitha" },
  { key: "audit", label: "Audit" },
  { key: "activity", label: "Aktivitet" },
  { key: "hr", label: "HR" },
];

const SOURCE_CATEGORY: Record<TimelineEntryDto["source"], Exclude<ActivityFilter, "all">> = {
  domain: "activity",
  employee_timeline: "hr",
  audit: "audit",
  document_timeline: "activity",
};

const CATEGORY_LABELS: Record<Exclude<ActivityFilter, "all">, string> = {
  activity: "Aktivitet",
  hr: "HR",
  audit: "Audit",
};

const CATEGORY_STYLES: Record<Exclude<ActivityFilter, "all">, string> = {
  activity: "bg-tone-info-bg text-tone-info-fg",
  hr: "bg-tone-success-bg text-tone-success-fg",
  audit: "bg-fill text-ink-600",
};

/**
 * The service collapses and returns thirty entries; showing nine of them meant
 * two thirds of the payload was fetched and dropped on every load. Fourteen is
 * what fits the card beside the other bands without turning it into a log file.
 */
const VISIBLE_ENTRY_LIMIT = 14;
const PHONE_ENTRY_LIMIT = 5;

export function ActivityLogCard({ entries }: { entries: TimelineEntryDto[] }) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  // Phones show the latest few; the full list is one tap away.
  const [phoneExpanded, setPhoneExpanded] = useState(false);
  const matching = entries.filter(
    (entry) => filter === "all" || SOURCE_CATEGORY[entry.source] === filter,
  );
  const matchingCount = matching.length;
  const filteredEntries = matching.slice(0, VISIBLE_ENTRY_LIMIT);
  const hiddenCount = matchingCount - filteredEntries.length;

  return (
    <section
      id="activity-log"
      className="overflow-hidden rounded-lg border border-line bg-white"
      aria-labelledby="activity-log-title"
    >
      <header className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-line px-4 py-1.5">
        <h3 id="activity-log-title" className="text-[13px] font-semibold text-ink-900">
          Aktiviteti i fundit
        </h3>
        <div
          className="inline-flex h-7 max-w-full overflow-x-auto rounded-btn bg-fill p-0.5"
          role="group"
          aria-label="Filtro aktivitetin"
        >
          {FILTERS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={filter === option.key}
              onClick={() => setFilter(option.key)}
              className={cn(
                "whitespace-nowrap rounded-[5px] px-2.5 text-[12px] transition-colors",
                filter === option.key
                  ? "bg-white font-medium text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
                  : "text-ink-500 hover:text-ink-900",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      {filteredEntries.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-ink-500">
          Nuk ka ngjarje për këtë filtër.
        </p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {filteredEntries.map((entry, index) => {
            const category = SOURCE_CATEGORY[entry.source];
            return (
              <li
                key={entry.id}
                className={`${!phoneExpanded && index >= PHONE_ENTRY_LIMIT ? "max-sm:hidden " : ""}flex min-h-[34px] flex-wrap items-start gap-x-2.5 gap-y-0.5 px-4 py-1.5 transition-colors hover:bg-fill-faint sm:flex-nowrap sm:items-center`}
              >
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-[18px] w-[62px] shrink-0 items-center justify-center rounded px-1.5 text-[10.5px] font-medium sm:mt-0",
                    CATEGORY_STYLES[category],
                  )}
                >
                  {CATEGORY_LABELS[category]}
                </span>
                <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink-900 sm:truncate">
                  <span className="font-medium">{entry.title}</span>
                  {entry.subtitle ? (
                    <span className="text-ink-500"> — {entry.subtitle}</span>
                  ) : null}
                  {entry.actorLabel ? (
                    <span className="text-ink-400"> · nga {entry.actorLabel}</span>
                  ) : null}
                </p>
                <time
                  className="basis-full pl-[72px] text-[11.5px] tabular-nums text-ink-400 sm:basis-auto sm:shrink-0 sm:pl-0"
                  dateTime={entry.occurredAtIso}
                >
                  {formatSqDateTime(entry.occurredAtIso)}
                </time>
              </li>
            );
          })}
        </ul>
      )}

      {!phoneExpanded && filteredEntries.length > PHONE_ENTRY_LIMIT ? (
        <button
          type="button"
          onClick={() => setPhoneExpanded(true)}
          className="flex h-11 w-full items-center justify-center border-t border-line-soft text-[14px] font-medium text-brand-blue active:bg-fill-faint sm:hidden"
        >
          Shiko më shumë ({filteredEntries.length - PHONE_ENTRY_LIMIT})
        </button>
      ) : null}

      {hiddenCount > 0 ? (
        <p
          className={`${phoneExpanded ? "" : "max-sm:hidden "}border-t border-line-soft bg-fill-faint px-4 py-1.5 text-[12px] text-ink-500`}
        >
          Po shfaqen {filteredEntries.length} nga {matchingCount} veprimet e fundit.
        </p>
      ) : null}
    </section>
  );
}
