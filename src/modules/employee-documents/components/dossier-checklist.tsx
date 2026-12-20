"use client";

import { Check, Circle } from "lucide-react";
import type { EmployeeDocumentType } from "@prisma/client";
import { cn } from "@/lib/utils";
import type { DossierItem, DossierItemKey } from "../helpers/document-types";

export interface DossierChecklistData {
  items: DossierItem[];
  done: number;
  total: number;
}

/**
 * "Dosja 2/3" — what a complete file needs, with the one action that closes
 * each gap. Actions are passed in, so the card works wherever the profile's
 * dialogs live.
 */
export function DossierChecklist({
  data,
  onUpload,
  onAction,
  canUpload,
  actionLabels,
}: {
  data: DossierChecklistData;
  onUpload: (type: EmployeeDocumentType) => void;
  /** Contract and IBAN are not uploads; the profile decides where they go. */
  onAction: Partial<Record<DossierItemKey, (() => void) | undefined>>;
  canUpload: boolean;
  actionLabels?: Partial<Record<DossierItemKey, string>>;
}) {
  const complete = data.done === data.total;
  return (
    <section
      aria-label="Plotësia e dosjes"
      className="overflow-hidden rounded-xl border border-line bg-white"
    >
      <header className="flex items-center justify-between gap-3 border-b border-line-soft bg-fill-faint px-5 py-2.5">
        <div>
          <h4 className="text-[13px] font-semibold text-ink-900">
            Dosja {data.done}/{data.total}
          </h4>
          <p className="text-[11.5px] text-ink-500">
            {complete ? "Dosja është e plotë." : "Çka mungon që dosja të jetë e plotë."}
          </p>
        </div>
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-line" aria-hidden>
          <div
            className={cn("h-full rounded-full", complete ? "bg-tone-success-fg" : "bg-brand-blue")}
            style={{ width: `${data.total === 0 ? 100 : Math.round((data.done / data.total) * 100)}%` }}
          />
        </div>
      </header>
      <ul className="divide-y divide-fill">
        {data.items.map((item) => {
          const action = item.uploadType && canUpload
            ? () => onUpload(item.uploadType as EmployeeDocumentType)
            : onAction[item.key];
          return (
            <li key={item.key} className="flex min-h-11 items-center gap-3 px-5 py-2">
              {item.done ? (
                <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-tone-success-bg text-tone-success-fg">
                  <Check className="h-3 w-3" aria-hidden />
                </span>
              ) : (
                <Circle
                  className={cn("h-5 w-5 flex-none", item.required ? "text-tone-warning-fg" : "text-ink-300")}
                  aria-hidden
                />
              )}
              <div className="min-w-0 flex-1">
                <span className={cn("text-[13px]", item.done ? "text-ink-500" : "font-medium text-ink-900")}>
                  {item.label}
                </span>
                {!item.required ? <span className="ml-1.5 text-[11.5px] text-ink-400">opsionale</span> : null}
                {item.note && !item.done ? (
                  <span className="ml-1.5 text-[11.5px] font-medium text-tone-danger-fg">{item.note}</span>
                ) : null}
              </div>
              <span className="sr-only">{item.done ? "E plotësuar" : "Mungon"}</span>
              {!item.done && action ? (
                <button
                  type="button"
                  onClick={action}
                  className="flex-none text-[12.5px] font-medium text-brand-blue hover:underline"
                >
                  {actionLabels?.[item.key] ?? (item.uploadType ? "Ngarko" : "Plotëso")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
