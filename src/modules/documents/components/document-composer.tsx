"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { DocumentCategory } from "@prisma/client";
import { AlertTriangle, CheckCircle2, Download, FileText, Loader2, Printer, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  generateHrDocumentsBatchAction,
  renderDocumentLivePreviewAction,
} from "@/modules/documents/actions/documents-actions";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";
import {
  docBtnPrimary,
  docBtnSecondaryDense,
  docCard,
  docInput,
  docSelect,
} from "@/modules/documents/components/doc-ui";
import { openBulkPrintPreview } from "@/modules/documents/components/open-bulk-print-preview";
import type {
  ComposerSubjectOption,
  DocumentComposerOptions,
} from "@/modules/documents/services/document-composer-options";

const KINDS: DocumentCategory[] = ["CONTRACT", "LEAVE", "TERMINATION", "WARNING", "OTHER"];
/** Contract subtypes whose template prints an end date. */
const DATED_CONTRACTS = new Set(["AFAT_I_CAKTUAR", "PRAKTIKANT"]);
/** The preview is laid out at this width (an A4 sheet plus its frame) and scaled to fit. */
const PAGE_WIDTH = 860;
const PREVIEW_DEBOUNCE_MS = 350;

const isoToday = () => new Date().toISOString().slice(0, 10);
function isoInOneYear(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

/** Where the case behind a leave, termination or warning document is opened. */
function NoCasesHint({ category }: { category: DocumentCategory }) {
  if (category === "LEAVE") {
    return (
      <>
        Asnjë punonjës nuk ka kërkesë pushimi.{" "}
        <Link href="/pushimet" className="font-semibold text-brand-blue hover:underline">
          Regjistro një pushim
        </Link>{" "}
        dhe vendimi del këtu.
      </>
    );
  }
  if (category === "TERMINATION") {
    return (
      <>
        Asnjë largim i hapur.{" "}
        <Link href="/largimet" className="font-semibold text-brand-blue hover:underline">
          Fillo një largim
        </Link>{" "}
        dhe vendimi del këtu.
      </>
    );
  }
  if (category === "WARNING") {
    return <>Asnjë vërejtje e lëshuar. Përdorni «Lësho vërejtje» lart, pastaj printojeni këtu.</>;
  }
  return <>Nuk ka punonjës aktivë.</>;
}

/**
 * The page is rendered at a fixed sheet width inside the frame and scaled down
 * to the column, so it reads as the printed document at any screen size. The
 * frame runs no scripts; same-origin only so its height can be measured.
 */
function PreviewFrame({ html }: { html: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const [height, setHeight] = useState(1200);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(1, entry.contentRect.width / PAGE_WIDTH));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={boxRef} className="w-full overflow-hidden" style={{ height: Math.ceil(height * scale) }}>
      <iframe
        title="Parapamja e dokumentit"
        srcDoc={html}
        sandbox="allow-same-origin"
        onLoad={(e) => {
          const doc = e.currentTarget.contentDocument;
          if (doc) setHeight(doc.documentElement.scrollHeight);
        }}
        style={{
          width: PAGE_WIDTH,
          height,
          border: 0,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      />
    </div>
  );
}

export function DocumentComposer(props: {
  options: DocumentComposerOptions;
  initialCategory?: string;
  initialEmployeeId?: string;
  /** Closes the on-demand panel; absent where the composer is always shown. */
  onClose?: () => void;
}) {
  const router = useRouter();
  const { options } = props;
  const [pending, startTransition] = useTransition();

  const [category, setCategory] = useState<DocumentCategory>(
    KINDS.includes(props.initialCategory as DocumentCategory)
      ? (props.initialCategory as DocumentCategory)
      : "CONTRACT",
  );
  const [chosenTemplateId, setChosenTemplateId] = useState("");
  const [multi, setMulti] = useState(false);
  const [subjectId, setSubjectId] = useState(
    props.initialEmployeeId && (category === "CONTRACT" || category === "OTHER") ? props.initialEmployeeId : "",
  );
  const [multiIds, setMultiIds] = useState<Set<string>>(new Set());
  const [documentDate, setDocumentDate] = useState(isoToday);
  const [contractStart, setContractStart] = useState(isoToday);
  const [contractEnd, setContractEnd] = useState(isoInOneYear);

  /** Values typed for fields the data left empty, by placeholder key. */
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  /** Every field reported missing since the subject or template last changed, so its input stays while it is typed into. */
  const [askedFields, setAskedFields] = useState<Record<string, string>>({});

  const [preview, setPreview] = useState<{ html: string; missing: { key: string; label: string }[] } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const requestRef = useRef(0);

  const [result, setResult] = useState<{ artifactIds: string[]; failed: { subjectLabel: string; error: string }[] } | null>(
    null,
  );

  const templates = useMemo(
    () => options.templates.filter((t) => t.documentCategory === category),
    [options.templates, category],
  );
  const template = templates.find((t) => t.templateId === chosenTemplateId) ?? templates[0] ?? null;

  const subjects: ComposerSubjectOption[] =
    category === "LEAVE"
      ? options.leaves
      : category === "TERMINATION"
        ? options.terminations
        : category === "WARNING"
          ? options.warnings
          : options.employees;
  const selectable = subjects.filter((s) => !s.disabled);
  const employeeDriven = category === "CONTRACT" || category === "OTHER";

  const subjectIds = multi ? [...multiIds] : subjectId ? [subjectId] : [];
  const focusId = subjectIds[0] ?? "";
  const isContract = category === "CONTRACT";
  const hasEndDate = isContract && DATED_CONTRACTS.has(template?.templateSubtype ?? "");
  const filledOverrides = useMemo(
    () => Object.fromEntries(Object.entries(overrides).filter(([, v]) => v.trim() !== "")),
    [overrides],
  );
  const overridesKey = JSON.stringify(filledOverrides);

  function resetCase() {
    setOverrides({});
    setAskedFields({});
    setPreview(null);
    setPreviewError(null);
    setResult(null);
  }

  function chooseCategory(next: DocumentCategory) {
    if (next === category) return;
    setCategory(next);
    setChosenTemplateId("");
    setSubjectId("");
    setMultiIds(new Set());
    resetCase();
  }

  // Live preview: re-render whenever what goes into the document changes.
  useEffect(() => {
    if (!template || !focusId) {
      requestRef.current += 1;
      setPreview(null);
      setPreviewLoading(false);
      return;
    }
    const request = ++requestRef.current;
    setPreviewLoading(true);
    const timer = window.setTimeout(async () => {
      const res = await renderDocumentLivePreviewAction({
        templateVersionId: template.versionId,
        subjectKind: category,
        subjectId: focusId,
        employeeId: employeeDriven ? focusId : undefined,
        documentDateIso: documentDate,
        contractStartDateIso: isContract ? contractStart : undefined,
        contractEndDateIso: hasEndDate ? contractEnd : isContract ? null : undefined,
        manualOverrides: JSON.parse(overridesKey) as Record<string, string>,
      });
      if (request !== requestRef.current) return;
      setPreviewLoading(false);
      if (!res.ok || !res.data) {
        setPreviewError(res.ok ? "Parapamja dështoi." : res.error);
        return;
      }
      const data = res.data;
      setPreviewError(null);
      setPreview(data);
      if (data.missing.length > 0) {
        setAskedFields((prev) => {
          const next = { ...prev };
          for (const m of data.missing) next[m.key] = m.label;
          return next;
        });
      }
    }, PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    template,
    focusId,
    category,
    employeeDriven,
    documentDate,
    isContract,
    contractStart,
    hasEndDate,
    contractEnd,
    overridesKey,
  ]);

  const missingKeys = new Set((preview?.missing ?? []).map((m) => m.key));
  const askedEntries = Object.entries(askedFields);

  let blockedReason: string | null = null;
  if (!template) blockedReason = "Nuk ka shabllon për këtë lloj.";
  else if (subjectIds.length === 0) blockedReason = employeeDriven ? "Zgjidhni punonjësin." : "Zgjidhni rastin.";
  else if (!multi && previewLoading) blockedReason = "Duke kontrolluar të dhënat…";
  else if (!multi && preview && preview.missing.length > 0)
    blockedReason =
      preview.missing.length === 1 ? "Plotësoni fushën që mungon." : `Plotësoni ${preview.missing.length} fushat që mungojnë.`;
  else if (!multi && previewError) blockedReason = previewError;

  function generate() {
    if (!template || subjectIds.length === 0) return;
    startTransition(async () => {
      const res = await generateHrDocumentsBatchAction({
        documentTemplateId: template.templateId,
        templateVersionId: template.versionId,
        subjectKind: category,
        subjectIds,
        documentDateIso: documentDate,
        contractStartDateIso: isContract ? contractStart : undefined,
        contractEndDateIso: hasEndDate ? contractEnd : isContract ? null : undefined,
        manualOverrides: Object.keys(filledOverrides).length > 0 ? filledOverrides : undefined,
      });
      if (!res.ok || !res.data) {
        toast.error(res.ok ? "Gjenerimi dështoi." : res.error);
        return;
      }
      const data = res.data;
      if (data.failed.length === 0 && data.artifactId) {
        toast.success("Dokumenti u gjenerua dhe u ruajt në regjistër.");
        setResult(null);
        // The register below opens the new document's preview.
        router.replace(`/dokumentet?shiko=${data.artifactId}`, { scroll: false });
      } else {
        if (data.generated > 0) toast.success(`U gjeneruan ${data.generated} dokumente.`);
        setResult({ artifactIds: data.artifactIds, failed: data.failed });
      }
      router.refresh();
    });
  }

  async function downloadZip(ids: string[]) {
    const res = await fetch("/api/dokumentet/contracts/bulk-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ artifactIds: ids }),
    });
    if (!res.ok) {
      toast.error("ZIP nuk u krijua.");
      return;
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "dokumentet.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const label = "grid gap-1 text-[12px] font-medium text-ink-500";

  return (
    <section
      id="dokument-i-ri"
      aria-labelledby="dokument-i-ri-title"
      className={cn(docCard, "scroll-mt-14 overflow-hidden")}
    >
      <div className="flex h-10 items-center justify-between gap-2 border-b border-line px-4">
        <h2 id="dokument-i-ri-title" className="text-[13px] font-semibold text-ink-900">
          Dokument i ri
        </h2>
        {props.onClose ? (
          <button
            type="button"
            onClick={props.onClose}
            className="inline-flex h-6 w-6 items-center justify-center rounded-btn text-ink-500 transition-colors hover:bg-fill-hover hover:text-ink-900"
            aria-label="Mbyll"
            title="Mbyll"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Left — what the document is and who it is for */}
      <div className="space-y-4 border-b border-line-soft p-4 lg:border-b-0 lg:border-r">
        <div
          role="radiogroup"
          aria-label="Lloji i dokumentit"
          className="inline-flex max-w-full flex-wrap rounded-btn bg-fill p-0.5"
        >
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === category}
              onClick={() => chooseCategory(k)}
              className={cn(
                "h-6 rounded-[5px] px-2.5 text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30",
                k === category
                  ? "bg-white font-medium text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
                  : "text-ink-500 hover:text-ink-900",
              )}
            >
              {DOCUMENT_CATEGORY_LABELS[k]}
            </button>
          ))}
        </div>

        {templates.length === 0 ? (
          <p className="rounded-btn border border-line bg-fill-faint px-3 py-2 text-[13px] text-ink-700">
            Nuk ka shabllon të gatshëm për «{DOCUMENT_CATEGORY_LABELS[category]}».{" "}
            <Link href="/dokumentet/templates" className="font-semibold text-brand-blue hover:underline">
              Ngarko ose mapo një shabllon
            </Link>
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={label}>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="composer-subject">{employeeDriven ? "Punonjësi" : "Rasti"}</label>
                {employeeDriven && selectable.length > 1 ? (
                  <button
                    type="button"
                    className="text-[12px] font-medium text-brand-blue hover:underline"
                    onClick={() => {
                      setMulti((v) => !v);
                      setMultiIds(new Set(subjectId ? [subjectId] : []));
                      setResult(null);
                    }}
                  >
                    {multi ? "Vetëm një" : "Disa njëherësh"}
                  </button>
                ) : null}
              </div>
              {multi ? null : (
                <select
                  id="composer-subject"
                  className={cn(docSelect, "w-full font-normal")}
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    resetCase();
                  }}
                >
                  <option value="">{employeeDriven ? "Zgjidhni punonjësin" : "Zgjidhni rastin"}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.disabled}>
                      {s.disabled && s.disabledHint ? `${s.label} — ${s.disabledHint}` : s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <label className={label}>
              Shablloni
              <select
                className={cn(docSelect, "w-full font-normal")}
                value={template?.templateId ?? ""}
                onChange={(e) => {
                  setChosenTemplateId(e.target.value);
                  resetCase();
                }}
              >
                {templates.map((t) => (
                  <option key={t.templateId} value={t.templateId}>
                    {t.templateName} · v{t.versionNumber}
                  </option>
                ))}
              </select>
            </label>

            {multi ? (
              <fieldset className="sm:col-span-2">
                <legend className="sr-only">Punonjësit</legend>
                <div className="mb-1.5 flex items-center justify-between text-[12px] text-ink-500">
                  <span>{multiIds.size} të zgjedhur · parapamja tregon të parin</span>
                  <button
                    type="button"
                    className="font-semibold text-brand-blue hover:underline"
                    onClick={() =>
                      setMultiIds((prev) =>
                        prev.size === selectable.length ? new Set() : new Set(selectable.map((s) => s.id)),
                      )
                    }
                  >
                    {multiIds.size === selectable.length ? "Hiq të gjithë" : "Zgjidh të gjithë"}
                  </button>
                </div>
                <ul className="m-0 max-h-56 list-none divide-y divide-line-soft overflow-auto rounded-btn border border-line-strong p-0">
                  {selectable.map((s) => (
                    <li key={s.id}>
                      <label className="flex h-8 cursor-pointer items-center gap-2.5 px-2.5 text-[13px] text-ink-900 hover:bg-fill-faint">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-brand-blue"
                          checked={multiIds.has(s.id)}
                          onChange={() =>
                            setMultiIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(s.id)) next.delete(s.id);
                              else next.add(s.id);
                              return next;
                            })
                          }
                        />
                        {s.label}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : null}

            {selectable.length === 0 ? (
              <p className="text-[12.5px] text-ink-500 sm:col-span-2">
                <NoCasesHint category={category} />
              </p>
            ) : null}

            {isContract && !multi ? (
              <p className="text-[12px] text-ink-500 sm:col-span-2">
                Aneks kontrate?{" "}
                {subjectId ? (
                  <Link href={`/punonjesit/${subjectId}`} className="font-semibold text-brand-blue hover:underline">
                    Krijohet te profili i punonjësit, skeda Kontratat
                  </Link>
                ) : (
                  "Krijohet te profili i punonjësit, skeda Kontratat."
                )}
              </p>
            ) : null}

            <label className={label}>
              Data e dokumentit
              <input
                type="date"
                className={cn(docInput, "tabular-nums")}
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
              />
            </label>
            {isContract ? (
              <label className={label}>
                Fillimi i kontratës
                <input
                  type="date"
                  className={cn(docInput, "tabular-nums")}
                  value={contractStart}
                  onChange={(e) => setContractStart(e.target.value)}
                />
              </label>
            ) : null}
            {hasEndDate ? (
              <label className={label}>
                Mbarimi i kontratës
                <input
                  type="date"
                  className={cn(docInput, "tabular-nums")}
                  value={contractEnd}
                  onChange={(e) => setContractEnd(e.target.value)}
                />
              </label>
            ) : null}
          </div>
        )}

        {/* Missing data is filled here, beside the document it blocks. */}
        {askedEntries.length > 0 && !multi ? (
          <div
            className={cn(
              "space-y-2.5 rounded-btn border px-3 py-2.5",
              missingKeys.size > 0 ? "border-tone-danger-border bg-tone-danger-bg" : "border-tone-success-dot/30 bg-tone-success-bg",
            )}
          >
            <p
              className={cn(
                "flex items-center gap-2 text-[13px] font-semibold",
                missingKeys.size > 0 ? "text-tone-danger-fg" : "text-tone-success-fg",
              )}
            >
              {missingKeys.size > 0 ? (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
              )}
              {missingKeys.size > 0
                ? missingKeys.size === 1
                  ? "1 fushë mungon në këtë dokument"
                  : `${missingKeys.size} fusha mungojnë në këtë dokument`
                : "Të gjitha fushat janë plotësuar"}
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {askedEntries.map(([key, fieldLabel]) => (
                <label key={key} className={label}>
                  {fieldLabel}
                  <input
                    className={cn(docInput, missingKeys.has(key) && "border-tone-danger-fg/40")}
                    value={overrides[key] ?? ""}
                    onChange={(e) => setOverrides((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            <p className="text-[12px] text-ink-500">
              Vlen vetëm për këtë dokument. Që të mos e shkruani sërish, plotësojeni te{" "}
              <Link href="/konfigurime" className="font-semibold text-brand-blue hover:underline">
                Konfigurimet
              </Link>{" "}
              ose te profili i punonjësit.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={docBtnPrimary}
            disabled={pending || blockedReason !== null}
            onClick={generate}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {multi && subjectIds.length > 1 ? `Gjenero ${subjectIds.length} dokumente` : "Gjenero dokumentin"}
          </button>
          <span className="text-[12.5px] text-ink-500" aria-live="polite">
            {blockedReason ?? "Ruhet në regjistër dhe te profili i punonjësit."}
          </span>
        </div>

        {result ? (
          <div className="space-y-2 rounded-btn border border-line px-3 py-2.5">
            <p className="text-[13px] font-semibold text-ink-900">
              {result.artifactIds.length} të gjeneruara · {result.failed.length} me gabim
            </p>
            {result.artifactIds.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={docBtnSecondaryDense}
                  onClick={async () => {
                    const r = await openBulkPrintPreview(result.artifactIds);
                    if (!r.ok) toast.error(r.error);
                  }}
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  Parapamje dhe printim
                </button>
                {result.artifactIds.length > 1 ? (
                  <button type="button" className={docBtnSecondaryDense} onClick={() => void downloadZip(result.artifactIds)}>
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    Shkarko ZIP
                  </button>
                ) : null}
              </div>
            ) : null}
            {result.failed.length > 0 ? (
              <ul className="m-0 list-disc space-y-1 pl-5 text-[12.5px] text-tone-danger-fg">
                {result.failed.map((f) => (
                  <li key={`${f.subjectLabel}-${f.error}`}>
                    {f.subjectLabel}: {f.error}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Right — the document as it will print */}
      <div className="flex min-w-0 flex-col gap-2 bg-fill-faint p-4">
        <div className="flex items-center justify-between text-[12px] text-ink-500">
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-ink-500">Parapamja</span>
          {previewLoading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Duke rifreskuar
            </span>
          ) : null}
        </div>
        {preview ? (
          // Scrolls inside a fixed window so a long contract does not stretch the form column.
          <div
            className={cn(
              "max-h-[min(640px,70vh)] overflow-y-auto rounded-btn border border-line bg-white transition-opacity [scrollbar-gutter:stable]",
              previewLoading && "opacity-60",
            )}
          >
            <PreviewFrame html={preview.html} />
          </div>
        ) : (
          <div className="flex min-h-[220px] flex-1 flex-col items-center justify-center gap-2 rounded-btn border border-dashed border-line-strong bg-white px-6 text-center">
            <FileText className="h-6 w-6 text-ink-300" aria-hidden />
            <p className="text-[13px] text-ink-500">
              {previewError ??
                (template
                  ? employeeDriven
                    ? "Zgjidhni punonjësin dhe dokumenti shfaqet këtu, me të dhënat e tij."
                    : "Zgjidhni rastin dhe dokumenti shfaqet këtu."
                  : "Dokumenti shfaqet këtu sapo të ketë një shabllon.")}
            </p>
          </div>
        )}
      </div>
      </div>
    </section>
  );
}
