"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { DocumentCategory } from "@prisma/client";
import { AlertTriangle, ArrowUpRight, Download, Eye, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  DOCUMENT_CATEGORY_LABELS,
  formatArtifactKind,
} from "@/modules/documents/components/document-labels";
import { buttonVariants } from "@/components/ui/button";
import { DocChip, type DocChipTone, docBtnPrimaryDense } from "@/modules/documents/components/doc-ui";
import { openBulkPrintPreview } from "@/modules/documents/components/open-bulk-print-preview";
import { DocumentPreviewSheet } from "@/modules/documents/components/document-preview-sheet";
import type { DocumentRegisterCounts } from "@/modules/documents/services/document-queries";

export interface ArtifactRow {
  rowType: "artifact";
  id: string;
  title: string;
  displayFilename: string;
  documentCategory: DocumentCategory;
  kind: string;
  generationStatus: string;
  createdAt: string;
  /** Pre-formatted on the server — avoids client locale hydration mismatches. */
  createdAtLabel: string;
  isArchived: boolean;
  employeeLabel: string | null;
  templateName: string;
  authorLabel: string | null;
  hasPdf: boolean;
}

/**
 * An issued disciplinary warning. It lives in its own table and its document
 * renders on demand — no artifact exists, so it gets its own row shape with
 * print/download actions instead of the artifact preview sheet.
 */
export interface WarningRow {
  rowType: "warning";
  id: string;
  employeeId: string;
  title: string;
  summary: string;
  createdAt: string;
  createdAtLabel: string;
  employeeLabel: string | null;
}

export type RegisterRow = ArtifactRow | WarningRow;

export interface DocumentsDashboardClientProps {
  rows: RegisterRow[];
  counts: DocumentRegisterCounts;
  page: { page: number; pageCount: number; total: number; pageSize: number };
  filtersActive: boolean;
  /** Platform admins only: the template-health banner links to Shabllonet. */
  canManageTemplates: boolean;
  templateSummary: {
    total: number;
    ready: number;
    needsMapping: number;
    missingPublished: number;
  };
  /** Filter toolbar (a GET form) — still works without JavaScript. */
  filtersSlot?: ReactNode;
  /** The "Dokument i ri" composer is on this page, so an empty register points to it. */
  canCompose?: boolean;
}

/** Caps enforced by the bulk endpoints; the UI says so before the click. */
const PRINT_CAP = 100;
const BUNDLE_CAP = 200;

const CATEGORY_CHIP_TONES: Record<DocumentCategory, DocChipTone> = {
  CONTRACT: "info",
  LEAVE: "success",
  TERMINATION: "destructive",
  WARNING: "warning",
  PAYROLL: "neutral",
  OTHER: "neutral",
};

function CategoryChip({ category }: { category: DocumentCategory }) {
  return (
    <DocChip tone={CATEGORY_CHIP_TONES[category]} className="text-[12px]">
      {DOCUMENT_CATEGORY_LABELS[category]}
    </DocChip>
  );
}

function KindChip({ kind }: { kind: string }) {
  return (
    <DocChip tone={kind === "PREVIEW" ? "warning" : "success"} className="text-[12px]">
      {formatArtifactKind(kind)}
    </DocChip>
  );
}

/** Format identity at a glance — PDF vs DOCX, colored the way each is recognized elsewhere. */
function FileFormatIcon({ hasPdf }: { hasPdf: boolean }) {
  return (
    <FileText
      className={cn("h-3.5 w-3.5 shrink-0", hasPdf ? "text-tone-danger-fg" : "text-brand-blue")}
      aria-hidden
    />
  );
}

const TH =
  "sticky top-0 z-[5] h-8 whitespace-nowrap border-b border-line bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:top-[89px] md:first:pl-6 md:last:pr-6";
const TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6";
const ICON_BTN = buttonVariants({ variant: "ghost", size: "sm" });
const BAR_BTN = buttonVariants({ variant: "secondary", size: "sm" });
const BAR_BTN_PRIMARY = buttonVariants({ size: "sm" });
const CHECKBOX = "h-3.5 w-3.5 accent-brand-blue";

export function DocumentsDashboardClient(props: DocumentsDashboardClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mobileSelectMode, setMobileSelectMode] = useState(false);
  // `?shiko=<id>` opens the preview sheet on arrival — the generate wizard lands
  // here with it set, so a fresh document opens straight into its PDF.
  const [previewId, setPreviewId] = useState<string | null>(() => searchParams.get("shiko"));
  // The composer above stays mounted when it generates a document; it sets
  // `?shiko=` and the new document opens here without a page change.
  const shikoParam = searchParams.get("shiko");
  useEffect(() => {
    if (shikoParam) setPreviewId(shikoParam);
  }, [shikoParam]);

  function closePreview() {
    setPreviewId(null);
    if (searchParams.get("shiko")) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("shiko");
      const qs = params.toString();
      router.replace(qs ? `/dokumentet?${qs}` : "/dokumentet", { scroll: false });
    }
  }

  // Selection and the preview sheet are artifact affordances — warnings render
  // on demand and are excluded from bulk artifact endpoints by construction.
  const artifacts = useMemo(
    () => props.rows.filter((r): r is ArtifactRow => r.rowType === "artifact"),
    [props.rows],
  );
  const ids = useMemo(() => artifacts.map((a) => a.id), [artifacts]);
  const allOnPageSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  const previewArtifact = artifacts.find((a) => a.id === previewId) ?? null;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) for (const id of ids) next.delete(id);
      else for (const id of ids) next.add(id);
      return next;
    });
  };

  const selectedIds = [...selected];
  const count = selectedIds.length;

  const pageHref = (page: number) => {
    if (typeof window === "undefined") return `?page=${page}`;
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(page));
    return `?${params.toString()}`;
  };

  const templateNeedsAttention =
    props.templateSummary.needsMapping > 0 ||
    props.templateSummary.missingPublished > 0 ||
    props.counts.failed > 0;

  return (
    <div className="-mx-4 md:-mx-6">
      {/* Template health — only shown when something actually needs attention. */}
      {templateNeedsAttention && props.canManageTemplates ? (
        <Link
          href="/dokumentet/templates"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-tone-warning-border bg-tone-warning-bg px-4 py-1.5 text-[12.5px] transition-colors hover:brightness-[0.98] md:px-6"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
          <span className="font-medium text-ink-900">Shabllonet kërkojnë vëmendje:</span>
          <span className="text-ink-700">
            {[
              props.templateSummary.needsMapping > 0
                ? `${props.templateSummary.needsMapping} pa mapim`
                : null,
              props.templateSummary.missingPublished > 0
                ? `${props.templateSummary.missingPublished} pa publikim`
                : null,
              props.counts.failed > 0 ? `${props.counts.failed} gjenerime të dështuara` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 font-medium text-tone-warning-fg">
            Shabllonet
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </span>
        </Link>
      ) : null}

      {props.filtersSlot}

      {/* Bulk bar — only present when there is a selection to act on. */}
      {count > 0 ? (
        <div className="sticky top-11 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-tone-info-bg px-4 py-1.5 md:top-[89px] md:px-6">
          <span className="text-[12.5px] font-semibold text-tone-info-fg">{count} të zgjedhura</span>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="text-[12.5px] font-medium text-tone-info-fg underline-offset-2 hover:underline"
          >
            Pastro zgjedhjen
          </button>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {/* Plain GET — the HTML print sheet, one page per document. */}
            <a
              className={cn(BAR_BTN, count > PRINT_CAP && "pointer-events-none opacity-50")}
              href={`/api/dokumentet/print?ids=${encodeURIComponent(selectedIds.join(","))}`}
              target="_blank"
              rel="noreferrer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
              Parapamje &amp; printo
            </a>

            {/* Merged PDF, falling back to the print sheet when the deployment
                has no DOCX→PDF converter. */}
            <button
              type="button"
              className={cn(BAR_BTN, count > BUNDLE_CAP && "pointer-events-none opacity-50")}
              onClick={async () => {
                const res = await openBulkPrintPreview(selectedIds);
                if (!res.ok) toast.error(res.error);
              }}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden />
              PDF të bashkuar
            </button>

            {/* The ZIP endpoint is POST-only, so this is a real form submit —
                which also gives a native download rather than a blob dance. */}
            <form method="post" action="/api/dokumentet/contracts/bulk-pdf" className="contents">
              <input type="hidden" name="artifactIds" value={selectedIds.join(",")} />
              <button type="submit" className={BAR_BTN_PRIMARY} disabled={count > BUNDLE_CAP}>
                <Download className="h-3.5 w-3.5" aria-hidden />
                Shkarko ZIP
              </button>
            </form>
          </div>

          {count > PRINT_CAP ? (
            <p className="w-full text-[12px] text-tone-info-fg">
              Printimi mbulon deri në {PRINT_CAP} dokumente dhe shkarkimi deri në {BUNDLE_CAP}.
              Ngushtoni zgjedhjen për të vazhduar.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Register — mobile list */}
      <div className="bg-white md:hidden">
        {artifacts.length > 0 ? (
          <div className="flex items-center justify-end border-b border-line-soft px-4 py-1.5">
            <button
              type="button"
              className={cn(BAR_BTN, mobileSelectMode && "border-brand-blue text-brand-blue")}
              onClick={() => {
                setMobileSelectMode((v) => !v);
                if (mobileSelectMode) setSelected(new Set());
              }}
            >
              {mobileSelectMode ? "Anulo zgjedhjen" : "Zgjidh"}
            </button>
          </div>
        ) : null}

        {props.rows.length === 0 ? (
          <div className="px-4 py-10">
            <EmptyRegister filtersActive={props.filtersActive} canCompose={props.canCompose} />
          </div>
        ) : (
          <ul className="m-0 list-none divide-y divide-line-soft p-0">
            {props.rows.map((row) => {
              if (row.rowType === "warning") {
                return <WarningItemMobile key={`w-${row.id}`} row={row} />;
              }
              const a = row;
              const isSelected = selected.has(a.id);
              return (
                <li
                  key={a.id}
                  role={mobileSelectMode ? "button" : undefined}
                  tabIndex={mobileSelectMode ? 0 : undefined}
                  onClick={mobileSelectMode ? () => toggle(a.id) : undefined}
                  onKeyDown={
                    mobileSelectMode
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggle(a.id);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "relative px-4 py-2.5 active:bg-fill-faint",
                    mobileSelectMode && "cursor-pointer",
                    isSelected && "bg-tone-info-bg",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {mobileSelectMode ? (
                      <input
                        type="checkbox"
                        className={cn(CHECKBOX, "mt-0.5 shrink-0")}
                        checked={isSelected}
                        onChange={() => toggle(a.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Zgjidh ${a.title}`}
                      />
                    ) : (
                      <span className="mt-0.5">
                        <FileFormatIcon hasPdf={a.hasPdf} />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      {mobileSelectMode ? (
                        <p className="truncate text-[13px] font-medium text-ink-900">{a.title}</p>
                      ) : (
                        // The link covers the whole row; the icon buttons sit above it.
                        <Link
                          href={`/dokumentet/${a.id}`}
                          className="block truncate text-[14px] font-medium text-ink-900 after:absolute after:inset-0"
                        >
                          {a.title}
                        </Link>
                      )}
                      <p className="truncate text-[12px] text-ink-500">
                        {[a.employeeLabel, a.createdAtLabel].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <CategoryChip category={a.documentCategory} />
                        <KindChip kind={a.kind} />
                        {a.generationStatus === "FAILED" ? (
                          <DocChip tone="destructive" className="text-[12px]">
                            Dështoi
                          </DocChip>
                        ) : null}
                        {a.isArchived ? (
                          <DocChip tone="locked" className="text-[12px]">
                            Arkiv
                          </DocChip>
                        ) : null}
                      </div>
                    </div>
                    {mobileSelectMode ? null : (
                      <div className="flex shrink-0 items-center">
                        <ArtifactActions row={a} onPreview={() => setPreviewId(a.id)} phone />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Register — desktop table */}
      <div className="hidden bg-white md:block">
        <table className="w-full border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              <th className={cn(TH, "w-10")}>
                <input
                  type="checkbox"
                  className={CHECKBOX}
                  checked={allOnPageSelected}
                  onChange={toggleAllOnPage}
                  aria-label="Zgjidh të gjitha në këtë faqe"
                  disabled={ids.length === 0}
                />
              </th>
              <th className={TH}>Dokumenti</th>
              <th className={TH}>Lloji</th>
              <th className={TH}>Statusi</th>
              <th className={TH}>Punonjësi</th>
              <th className={TH}>Gjeneruar</th>
              <th className={cn(TH, "hidden xl:table-cell")}>Nga</th>
              <th className={cn(TH, "w-[72px]")}>
                <span className="sr-only">Veprime</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {props.rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="border-b border-line-soft px-6 py-12">
                  <EmptyRegister filtersActive={props.filtersActive} canCompose={props.canCompose} />
                </td>
              </tr>
            ) : (
              props.rows.map((row) => {
                if (row.rowType === "warning") {
                  return <WarningRowDesktop key={`w-${row.id}`} row={row} />;
                }
                const a = row;
                const templateDiffersFromTitle = a.templateName.trim() !== a.title.trim();
                const isSelected = selected.has(a.id);
                return (
                  <tr
                    key={a.id}
                    className={cn(
                      "group transition-colors",
                      isSelected ? "bg-tone-info-bg" : "hover:bg-fill-faint",
                    )}
                  >
                    <td className={TD}>
                      <input
                        type="checkbox"
                        className={CHECKBOX}
                        checked={isSelected}
                        onChange={() => toggle(a.id)}
                        aria-label={`Zgjidh ${a.title}`}
                      />
                    </td>
                    <td className={cn(TD, "max-w-0 w-[40%]")}>
                      <div className="flex min-w-0 items-center gap-2">
                        <FileFormatIcon hasPdf={a.hasPdf} />
                        <Link
                          href={`/dokumentet/${a.id}`}
                          className="shrink-0 font-medium text-ink-900 hover:text-brand-blue"
                          title={templateDiffersFromTitle ? `Shablloni: ${a.templateName}` : undefined}
                        >
                          {a.title}
                        </Link>
                        <span className="min-w-0 truncate text-[12px] text-ink-400">
                          {a.displayFilename}
                        </span>
                      </div>
                    </td>
                    <td className={TD}>
                      <CategoryChip category={a.documentCategory} />
                    </td>
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        {a.generationStatus === "FAILED" ? (
                          <DocChip tone="destructive" className="text-[12px]">
                            Dështoi
                          </DocChip>
                        ) : (
                          <KindChip kind={a.kind} />
                        )}
                        {a.isArchived ? (
                          <DocChip tone="locked" className="text-[12px]">
                            Arkiv
                          </DocChip>
                        ) : null}
                      </div>
                    </td>
                    <td className={cn(TD, "text-ink-700")}>{a.employeeLabel ?? "—"}</td>
                    <td className={cn(TD, "tabular-nums text-ink-500")}>{a.createdAtLabel}</td>
                    <td className={cn(TD, "hidden max-w-[180px] truncate text-ink-500 xl:table-cell")}>
                      {a.authorLabel ?? "—"}
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <ArtifactActions row={a} onPreview={() => setPreviewId(a.id)} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {props.page.pageCount > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-2 md:px-6">
          <p className="text-[12px] tabular-nums text-ink-500">
            Faqja {props.page.page} nga {props.page.pageCount} · {props.page.total} dokumente
          </p>
          <div className="flex items-center gap-1.5">
            <Link
              href={pageHref(Math.max(1, props.page.page - 1))}
              aria-disabled={props.page.page <= 1}
              className={cn(BAR_BTN, props.page.page <= 1 && "pointer-events-none opacity-50")}
            >
              E mëparshmja
            </Link>
            <Link
              href={pageHref(Math.min(props.page.pageCount, props.page.page + 1))}
              aria-disabled={props.page.page >= props.page.pageCount}
              className={cn(
                BAR_BTN,
                props.page.page >= props.page.pageCount && "pointer-events-none opacity-50",
              )}
            >
              Tjetra
            </Link>
          </div>
        </div>
      ) : null}

      <div className="h-6" aria-hidden />

      <DocumentPreviewSheet artifact={previewArtifact} onOpenChange={(o) => !o && closePreview()} />
    </div>
  );
}

/** Icon buttons: 40px touch targets on phones, compact in the desktop table. */
const ROW_ICON = (phone?: boolean) =>
  phone ? cn(ICON_BTN, "relative z-[1] h-10 w-10 px-0 [&_svg]:h-[18px] [&_svg]:w-[18px]") : cn(ICON_BTN, "w-6 px-0");

function ArtifactActions({
  row,
  onPreview,
  phone,
}: {
  row: ArtifactRow;
  onPreview: () => void;
  phone?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-0.5">
      <button
        type="button"
        className={ROW_ICON(phone)}
        onClick={(e) => {
          e.stopPropagation();
          onPreview();
        }}
        aria-label={`Shiko ${row.title}`}
        title="Shiko"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden />
      </button>
      <a
        className={ROW_ICON(phone)}
        href={`/api/dokumentet/artifacts/${row.id}/${row.hasPdf ? "pdf" : "docx"}`}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Shkarko ${row.hasPdf ? "PDF" : "DOCX"}`}
        title="Shkarko"
      >
        <Download className="h-3.5 w-3.5" aria-hidden />
      </a>
    </div>
  );
}

/** Print preview doubles as "Shiko" — the warning's document renders on demand. */
function warningPrintHref(row: WarningRow): string {
  return `/api/dokumentet/print?warningIds=${encodeURIComponent(row.id)}`;
}
function warningDocxHref(row: WarningRow): string {
  return `/api/punonjesit/${row.employeeId}/verejtje/${row.id}/document`;
}

function WarningActions({ row, phone }: { row: WarningRow; phone?: boolean }) {
  return (
    <div className="inline-flex items-center gap-0.5">
      <a
        className={ROW_ICON(phone)}
        href={warningPrintHref(row)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Shiko ${row.title}`}
        title="Shiko"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden />
      </a>
      <a
        className={ROW_ICON(phone)}
        href={warningDocxHref(row)}
        aria-label="Shkarko DOCX"
        title="Shkarko"
      >
        <Download className="h-3.5 w-3.5" aria-hidden />
      </a>
    </div>
  );
}

function WarningRowDesktop({ row }: { row: WarningRow }) {
  return (
    <tr className="transition-colors hover:bg-fill-faint">
      {/* No checkbox: bulk print/ZIP act on stored artifacts only. */}
      <td className={TD} />
      <td className={cn(TD, "max-w-0 w-[40%]")}>
        <div className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
          <Link
            href={`/punonjesit/${row.employeeId}`}
            className="shrink-0 font-medium text-ink-900 hover:text-brand-blue"
          >
            {row.title}
          </Link>
          <span className="min-w-0 truncate text-[12px] text-ink-400">{row.summary}</span>
        </div>
      </td>
      <td className={TD}>
        <CategoryChip category="WARNING" />
      </td>
      <td className={cn(TD, "text-[12px] text-ink-400")}>Lëshuar</td>
      <td className={cn(TD, "text-ink-700")}>{row.employeeLabel ?? "—"}</td>
      <td className={cn(TD, "tabular-nums text-ink-500")}>{row.createdAtLabel}</td>
      <td className={cn(TD, "hidden text-ink-500 xl:table-cell")}>—</td>
      <td className={cn(TD, "text-right")}>
        <WarningActions row={row} />
      </td>
    </tr>
  );
}

function WarningItemMobile({ row }: { row: WarningRow }) {
  return (
    <li className="relative px-4 py-2.5 active:bg-fill-faint">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
        <div className="min-w-0 flex-1">
          <Link
            href={`/punonjesit/${row.employeeId}`}
            className="block truncate text-[14px] font-medium text-ink-900 after:absolute after:inset-0"
          >
            {row.title}
          </Link>
          <p className="truncate text-[12px] text-ink-500">
            {[row.employeeLabel, row.createdAtLabel].filter(Boolean).join(" · ")}
          </p>
          <p className="truncate text-[12px] text-ink-400">{row.summary}</p>
        </div>
        <WarningActions row={row} phone />
      </div>
    </li>
  );
}

/**
 * An empty register means one of two very different things, and the old copy
 * said "for the active filters" even to a company that had never generated
 * anything.
 */
function EmptyRegister({
  filtersActive,
  canCompose,
}: {
  filtersActive: boolean;
  canCompose?: boolean;
}) {
  return (
    <div className="text-center">
      <FileText className="mx-auto h-5 w-5 text-ink-300" aria-hidden />
      <p className="mt-2 text-[13px] font-semibold text-ink-900">
        {filtersActive ? "Nuk ka dokumente për filtrat aktualë." : "Ende asnjë dokument."}
      </p>
      <p className="mx-auto mt-1 max-w-md text-[12.5px] text-ink-500">
        {filtersActive
          ? "Ndryshoni kriteret ose pastroni filtrat."
          : canCompose
            ? "Çdo dokument që lëshoni me «Krijo dokument» ruhet këtu."
            : "Dokumentet e lëshuara nga kompania shfaqen këtu."}
      </p>
      {filtersActive || !canCompose ? null : (
        <a href="#dokument-i-ri" className={cn(docBtnPrimaryDense, "mt-3")}>
          Lësho dokumentin e parë
        </a>
      )}
    </div>
  );
}
