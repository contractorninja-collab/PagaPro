import type { DocumentSubjectKind, PrismaClient } from "@prisma/client";
import { applyCompanyLogoToDocx } from "@/modules/company-branding/docx-logo-branding";
import { loadCompanyLogo } from "@/modules/company-branding/company-logo";
import { composePlaceholderRegistry } from "../engine";
import { generateDocxFromTemplate } from "../engine/generate-docx";
import type { DocumentStorage } from "../engine/storage/types";
import { buildPrintPageHtml } from "../print/build-print-page";
import { renderDocxToPrintHtml } from "../print/docx-to-print-html";
import type { PlaceholderValidationError } from "../types/template-mapping";
import { parseMappingJson, validateResolvedValues } from "../validators/document-template-validator";
import { buildMergedPlaceholderContext } from "./build-placeholder-context";
import { loadTemplateSource } from "./bundled-template-source";
import { loadDocumentTemplateVersionById } from "./document-generation-service";

export interface LiveDocumentPreviewParams {
  companyId: string;
  templateVersionId: string;
  subjectKind: DocumentSubjectKind;
  subjectId: string;
  employeeId?: string | null;
  documentDate: Date;
  contractStartDate?: Date;
  contractEndDate?: Date | null;
  manualOverrides: Record<string, string>;
  /**
   * Applied to the resolved values before they are rendered, so a viewer who may
   * not see this employee's salary gets a preview without it. Receives the
   * employee the context resolved to (null for subjects without one).
   */
  redact: (values: Record<string, string>, employeeId: string | null) => Promise<Record<string, string>>;
}

export type LiveDocumentPreviewResult =
  | {
      ok: true;
      /** A complete, script-free HTML page: the document as it will print. */
      html: string;
      /** Required fields still empty after the overrides — what blocks generation. */
      missing: PlaceholderValidationError[];
    }
  | { ok: false; code: "TEMPLATE_NOT_FOUND" | "SUBJECT_MISMATCH" | "CONTEXT_FAILED" | "RENDER_FAILED"; message?: string };

/**
 * Renders a document exactly as `finalizeDocumentGeneration` would — same merged
 * context, same overrides, same DOCX engine and company branding — but in memory:
 * nothing is stored, no artifact row is written and nothing reaches the audit log.
 *
 * Required fields that are still empty are drawn into the page as `[Label]`, so
 * the person sees in the document itself where it is incomplete. Those markers
 * exist only in the preview; generation still refuses until they are filled.
 */
export async function renderLiveDocumentPreview(
  db: PrismaClient,
  storage: DocumentStorage,
  params: LiveDocumentPreviewParams,
): Promise<LiveDocumentPreviewResult> {
  const version = await loadDocumentTemplateVersionById(db, {
    companyId: params.companyId,
    templateVersionId: params.templateVersionId,
  });
  if (!version) return { ok: false, code: "TEMPLATE_NOT_FOUND" };

  const category = version.template.documentCategory;
  if (category !== params.subjectKind) return { ok: false, code: "SUBJECT_MISMATCH" };

  let merged: Record<string, string>;
  let resolvedEmployeeId: string | null;
  try {
    const ctx = await buildMergedPlaceholderContext(db, {
      companyId: params.companyId,
      subjectKind: params.subjectKind,
      subjectId: params.subjectId,
      employeeId: params.employeeId,
      documentDate: params.documentDate,
      contractStartDate: params.contractStartDate,
      contractEndDate: params.contractEndDate,
    });
    merged = ctx.merged;
    resolvedEmployeeId = ctx.resolvedEmployeeId;
  } catch (e) {
    return { ok: false, code: "CONTEXT_FAILED", message: e instanceof Error ? e.message : undefined };
  }

  const values = await params.redact({ ...merged, ...params.manualOverrides }, resolvedEmployeeId);
  const missing = validateResolvedValues(parseMappingJson(version.mappingJson), values, {
    category,
    terminationWorkflowKey: version.template.terminationWorkflowKey,
  });

  const shown = { ...values };
  for (const m of missing) {
    if (!shown[m.key]?.trim()) shown[m.key] = `[${m.label}]`;
  }

  try {
    const source = await loadTemplateSource(storage, version);
    const detected = Array.isArray(version.detectedPlaceholders)
      ? version.detectedPlaceholders.filter((x): x is string => typeof x === "string")
      : null;
    const { buffer } = generateDocxFromTemplate({
      templateDocxBuffer: source,
      detectionMode: version.detectionMode,
      mappingJson: version.mappingJson,
      detectedPlaceholders: detected && detected.length > 0 ? detected : null,
      underlineFieldOrder: version.underlineFieldOrder,
      values: shown,
      placeholderRegistry: composePlaceholderRegistry([category]),
    });
    const logo = await loadCompanyLogo(db, storage, params.companyId);
    const branded = applyCompanyLogoToDocx(buffer, logo, {
      companyName: shown.company_name,
      documentReferencePrefix: shown.document_reference_prefix,
    });
    const html = buildPrintPageHtml([{ title: version.template.name, render: renderDocxToPrintHtml(branded) }], {
      autoPrint: false,
      toolbar: false,
    });
    return { ok: true, html, missing };
  } catch (e) {
    return { ok: false, code: "RENDER_FAILED", message: e instanceof Error ? e.message : undefined };
  }
}
