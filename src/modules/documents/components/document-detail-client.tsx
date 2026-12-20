"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { DocumentCategory } from "@prisma/client";
import { AlertTriangle, Download, Printer, Search } from "lucide-react";
import { AppSubBar, SubBarStatus } from "@/components/layout/app-sub-bar";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/layout/capability-provider";
import { cn } from "@/lib/utils";
import {
  archiveArtifactAction,
  logDocumentDownloadAction,
  regenerateDocumentAction,
} from "@/modules/documents/actions/documents-actions";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";

export interface DocumentDetailClientProps {
  artifact: {
    id: string;
    title: string;
    displayFilename: string;
    documentCategory: DocumentCategory;
    kind: string;
    createdAt: string;
    /** Pre-formatted on the server — avoids client locale hydration mismatches. */
    createdAtLabel: string;
    isArchived: boolean;
    mergedPayload: Record<string, string>;
    detectedKeys: string[];
    hasPdf: boolean;
    hasDocx: boolean;
    generationError: string | null;
    templateName: string;
    templateVersion: number;
    employeeLabel: string | null;
    payrollLabel: string | null;
  };
}

export function DocumentDetailClient({ artifact }: DocumentDetailClientProps) {
  const router = useRouter();
  const canWriteDocuments = useCan("documents.write");
  const [pending, startTransition] = useTransition();

  const missingOrEmpty = useMemo(() => {
    const missing: string[] = [];
    for (const key of artifact.detectedKeys) {
      const v = artifact.mergedPayload[key];
      if (v === undefined || v === null || String(v).trim() === "") {
        missing.push(key);
      }
    }
    return missing;
  }, [artifact.detectedKeys, artifact.mergedPayload]);

  /**
   * Opens the artifact file in a new tab, popup-safe: the tab is opened
   * synchronously (inside the user gesture), then pointed at the file.
   *
   * For PDF the endpoint is probed first — this server may run DOCX-only (no
   * converter), and blindly opening the URL used to dump a raw JSON error at
   * the user. On a missing PDF the SAME tab is rerouted to the DOCX instead,
   * with a toast explaining the substitution. A successful probe also warms
   * the lazily-converted PDF, so the subsequent navigation streams the cached copy.
   */
  async function openArtifactFile(kind: "pdf" | "docx", inline: boolean) {
    const url = (k: "pdf" | "docx") =>
      `/api/dokumentet/artifacts/${artifact.id}/${k}?inline=${inline ? 1 : 0}`;

    // No "noopener" here: it would make window.open return null and we need the
    // handle to point the tab at the file. Same-origin URLs only, so this is safe.
    const tab = window.open("about:blank", "_blank");

    if (kind === "docx") {
      if (tab) tab.location.href = url("docx");
      return;
    }

    const probe = await fetch(url("pdf"), { method: "GET" }).catch(() => null);
    if (probe?.ok) {
      if (tab) tab.location.href = url("pdf");
      return;
    }
    if (artifact.hasDocx) {
      toast.info("PDF s'është i disponueshëm në këtë server — u hap dokumenti DOCX.", {
        duration: 6000,
      });
      if (tab) tab.location.href = url("docx");
      return;
    }
    tab?.close();
    toast.error("PDF nuk është i disponueshëm dhe dokumenti nuk ka DOCX.");
  }

  async function download(kind: "pdf" | "docx") {
    startTransition(async () => {
      const log = await logDocumentDownloadAction({ artifactId: artifact.id });
      if (!log.ok) {
        toast.error(log.error);
        return;
      }
      await openArtifactFile(kind, false);
    });
  }

  function toggleArchive(archived: boolean) {
    startTransition(async () => {
      const res = await archiveArtifactAction({ artifactId: artifact.id, archived });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(archived ? "Dokumenti u arkivua." : "Dokumenti u riaktivizua nga arkivi.");
        router.refresh();
      }
    });
  }

  function regenerate() {
    startTransition(async () => {
      const res = await regenerateDocumentAction({ priorArtifactId: artifact.id });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("U krijua dokument i ri.");
        router.push(`/dokumentet/${res.data!.artifactId}`);
        router.refresh();
      }
    });
  }

  const [fieldQuery, setFieldQuery] = useState("");
  const [showFields, setShowFields] = useState(false);
  const payloadEntries = useMemo(() => {
    const needle = fieldQuery.trim().toLowerCase();
    const entries = Object.entries(artifact.mergedPayload).sort(([a], [b]) => a.localeCompare(b));
    if (!needle) return entries;
    return entries.filter(
      ([k, v]) => k.toLowerCase().includes(needle) || v.toLowerCase().includes(needle),
    );
  }, [artifact.mergedPayload, fieldQuery]);

  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Shablloni",
      value: (
        <>
          {artifact.templateName} <span className="text-ink-400">v{artifact.templateVersion}</span>
        </>
      ),
    },
    { label: "Gjeneruar", value: <span className="tabular-nums">{artifact.createdAtLabel}</span> },
    ...(artifact.employeeLabel ? [{ label: "Punonjësi", value: artifact.employeeLabel }] : []),
    ...(artifact.payrollLabel
      ? [{ label: "Pasqyra", value: <span className="tabular-nums">{artifact.payrollLabel}</span> }]
      : []),
    { label: "Skedari", value: <span className="text-ink-500">{artifact.displayFilename}</span> },
  ];

  return (
    <>
      <AppSubBar
        dense
        flush
        backHref="/dokumentet"
        backLabel="Dokumentet"
        title={artifact.title}
        status={
          <>
            <SubBarStatus tone="neutral">
              {DOCUMENT_CATEGORY_LABELS[artifact.documentCategory]}
            </SubBarStatus>
            <SubBarStatus tone={artifact.kind === "PREVIEW" ? "warning" : "success"}>
              {artifact.kind === "PREVIEW" ? "Parapamje" : "Final"}
            </SubBarStatus>
            {artifact.isArchived ? <SubBarStatus tone="locked">Arkiv</SubBarStatus> : null}
          </>
        }
        actions={
          <>
            {/* Browser print view — the only preview that works when no PDF converter is configured. */}
            {artifact.hasDocx ? (
              <Button type="button" variant="secondary" asChild>
                <a href={`/api/dokumentet/print?ids=${artifact.id}`} target="_blank" rel="noreferrer">
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  Parapamje & printo
                </a>
              </Button>
            ) : null}
            {artifact.hasDocx ? (
              <Button
                type="button"
                variant="secondary"
                // Phones download from the bar at the bottom of the page.
                className="hidden md:inline-flex"
                disabled={pending}
                onClick={() => void download("docx")}
              >
                Shkarko DOCX
              </Button>
            ) : null}
            {canWriteDocuments ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pending || artifact.isArchived}
                onClick={() => regenerate()}
              >
                Riprovo gjenerimin
              </Button>
            ) : null}
            {canWriteDocuments ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => toggleArchive(!artifact.isArchived)}
              >
                {artifact.isArchived ? "Hiq nga arkivi" : "Arkivo"}
              </Button>
            ) : null}
            {/* PDF is served lazily from the stored DOCX when not yet converted. */}
            {artifact.hasPdf || artifact.hasDocx ? (
              <Button
                type="button"
                className="hidden md:inline-flex"
                disabled={pending}
                onClick={() => void download("pdf")}
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                Shkarko PDF
              </Button>
            ) : (
              <p className="max-w-xs text-[12px] text-tone-warning-fg">
                PDF nuk është disponueshëm
                {artifact.generationError ? ` (${artifact.generationError})` : "."}
              </p>
            )}
          </>
        }
        tabs={
          <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 pb-3 text-[12.5px]">
            {facts.map((f) => (
              <div key={f.label} className="flex min-w-0 items-baseline gap-1.5">
                <dt className="text-ink-400">{f.label}</dt>
                <dd className="m-0 min-w-0 truncate font-medium text-ink-900">{f.value}</dd>
              </div>
            ))}
          </dl>
        }
      />

      <div className="-mx-4 pb-24 md:-mx-6 md:pb-8">
        {missingOrEmpty.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-tone-warning-border bg-tone-warning-bg px-4 py-1.5 text-[12.5px] md:px-6">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
            <span className="font-medium text-ink-900">
              {missingOrEmpty.length === 1
                ? "1 placeholder doli bosh në dokument:"
                : `${missingOrEmpty.length} placeholderë dolën bosh në dokument:`}
            </span>
            {missingOrEmpty.map((k) => (
              <code
                key={k}
                className="rounded-[4px] border border-tone-warning-border bg-white px-1 font-mono text-[11px] text-tone-warning-fg"
              >
                {k}
              </code>
            ))}
          </div>
        ) : null}

        <section aria-labelledby="snapshot-title" className="bg-white">
          <div className="z-10 flex flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2 md:sticky md:top-11 md:px-6">
            <h2 id="snapshot-title" className="text-[13px] font-semibold text-ink-900">
              Të dhënat e dokumentit
              <span className="ml-1.5 font-normal tabular-nums text-ink-400">
                {Object.keys(artifact.mergedPayload).length}
              </span>
            </h2>
            <span className="hidden text-[12px] text-ink-400 sm:inline">
              Vlerat e ngrira në momentin e gjenerimit
            </span>
            {/* Phones: the field list is reference material, folded until asked for. */}
            <button
              type="button"
              className="ml-auto h-9 rounded-btn px-2 text-[13px] font-medium text-brand-blue md:hidden"
              aria-expanded={showFields}
              aria-controls="snapshot-fields"
              onClick={() => setShowFields((v) => !v)}
            >
              {showFields ? "Fshih" : "Shfaq"}
            </button>
            <div className={cn("relative ml-auto w-full sm:w-[220px]", !showFields && "hidden md:block")}>
              <Search
                className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
                aria-hidden
              />
              <input
                type="search"
                value={fieldQuery}
                onChange={(e) => setFieldQuery(e.target.value)}
                placeholder="Filtro fushat…"
                aria-label="Filtro fushat"
                className="h-7 w-full rounded-btn border border-line-strong bg-white pl-7 pr-2 text-[12.5px] text-ink-900 placeholder:text-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30"
              />
            </div>
          </div>
          <div id="snapshot-fields" className={cn(!showFields && "hidden md:block")}>
          {payloadEntries.length === 0 ? (
            <p className="border-b border-line-soft px-4 py-8 text-center text-[13px] text-ink-500 md:px-6">
              Asnjë fushë nuk përputhet.
            </p>
          ) : (
            <dl className="m-0 grid lg:grid-cols-2">
              {payloadEntries.map(([k, v]) => {
                const empty = v.trim() === "";
                return (
                  <div
                    key={k}
                    className="grid min-h-[32px] grid-cols-[minmax(0,200px)_minmax(0,1fr)] items-baseline gap-3 border-b border-line-soft px-4 py-1.5 md:px-6 lg:odd:border-r"
                  >
                    <dt
                      className={cn(
                        "truncate font-mono text-[11.5px]",
                        missingOrEmpty.includes(k) ? "text-tone-warning-fg" : "text-ink-500",
                      )}
                      title={k}
                    >
                      {k}
                    </dt>
                    <dd
                      className={cn(
                        "m-0 break-words text-[13px]",
                        empty ? "text-ink-300" : "text-ink-900",
                      )}
                    >
                      {empty ? "—" : v}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
          </div>
        </section>

        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] flex gap-2 border-t border-line bg-white px-4 py-2.5 md:hidden">
          {artifact.hasPdf || artifact.hasDocx ? (
            <Button className="flex-1" disabled={pending} onClick={() => void download("pdf")}>
              Shkarko PDF
            </Button>
          ) : null}
          {artifact.hasDocx ? (
            <Button
              className="flex-1"
              variant="secondary"
              disabled={pending}
              onClick={() => void download("docx")}
            >
              Shkarko DOCX
            </Button>
          ) : null}
        </div>
      </div>
    </>
  );
}
