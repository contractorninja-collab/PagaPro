import type { DocumentCategory, DocumentTemplateVersion, TemplateDetectionMode } from "@prisma/client";
import { composePlaceholderRegistry, isCanonicalPlaceholderKey } from "../engine/placeholders/registry";
import { ISSUE_REQUIRED_KEYS, templateRequiredKeys } from "./issue-required-fields";
import type {
  PlaceholderValidationError,
  TemplateMappingJson,
} from "../types/template-mapping";

export function assertDocxFilename(filename: string): void {
  if (!filename.toLowerCase().endsWith(".docx")) {
    throw new Error("Skedari duhet të jetë .docx");
  }
}

export function parseMappingJson(value: unknown): TemplateMappingJson | null {
  if (value == null || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  const blankFields = Array.isArray(obj.blankFields)
    ? obj.blankFields
        .filter((x): x is Record<string, unknown> => x != null && typeof x === "object")
        .map((x) => ({
          index: Number(x.index),
          placeholderKey: String(x.placeholderKey ?? ""),
          label: x.label != null ? String(x.label) : undefined,
          required: x.required === true,
          fallback: x.fallback != null ? String(x.fallback) : undefined,
        }))
        .filter((x) => x.index > 0 && x.placeholderKey.length > 0)
    : [];
  const placeholders = Array.isArray(obj.placeholders)
    ? obj.placeholders
        .filter((x): x is Record<string, unknown> => x != null && typeof x === "object")
        .map((x) => ({
          key: String(x.key ?? ""),
          required: x.required === true,
          fallback: x.fallback != null ? String(x.fallback) : undefined,
        }))
        .filter((x) => x.key.length > 0)
    : [];
  return { blankFields, placeholders };
}

export function assertTemplateReadyForGeneration(version: {
  isMapped: boolean;
  detectionMode: TemplateDetectionMode | null;
  mappingJson: unknown;
  isPublished?: boolean;
}): void {
  const mode = version.detectionMode;
  if (mode === "BLANK_FIELDS" || mode === "MIXED") {
    if (!version.isMapped) {
      throw new Error("Shablloni ka fusha bosh — plotësoni mapimin para gjenerimit.");
    }
    const mapping = parseMappingJson(version.mappingJson);
    if (!mapping || mapping.blankFields.length === 0) {
      throw new Error("Mapimi i fushave bosh mungon ose është i pavlefshëm.");
    }
  }
}

export function validateMappingJson(
  mapping: TemplateMappingJson,
  detectedBlankCount: number,
  detectedPlaceholders: string[],
): string[] {
  const errors: string[] = [];
  const mappedIndexes = new Set(mapping.blankFields.map((b) => b.index));
  for (let i = 1; i <= detectedBlankCount; i += 1) {
    if (!mappedIndexes.has(i)) {
      errors.push(`Fusha ${i} nuk është mapuar.`);
    }
  }
  for (const b of mapping.blankFields) {
    if (!b.placeholderKey.trim()) {
      errors.push(`Fusha ${b.index}: zgjidhni një çelës placeholder.`);
    }
  }
  return errors;
}

/**
 * What still has to be filled before a document may be issued.
 *
 * A field is required when the template's mapping marks it, when the placeholder
 * registry requires it by default (the same flag the renderer enforces), or when
 * it is one of ISSUE_REQUIRED_KEYS. A mapping's `fallback` satisfies it. One entry
 * per key, labelled in Albanian, so a form can ask for each field once.
 *
 * `category` picks the registry (leave/termination/warning keys only exist in
 * theirs); without it the contract registry is used. `terminationWorkflowKey`
 * adds what that termination template requires (an employer's decision must
 * state its reason).
 */
export function validateResolvedValues(
  mapping: TemplateMappingJson | null,
  values: Record<string, string>,
  options: { category?: DocumentCategory; terminationWorkflowKey?: string | null } = {},
): PlaceholderValidationError[] {
  if (!mapping) return [];
  const registry = composePlaceholderRegistry([options.category ?? "CONTRACT"]);
  const templateKeys = new Set(templateRequiredKeys(options.terminationWorkflowKey));
  const errors: PlaceholderValidationError[] = [];
  const seen = new Set<string>();

  const check = (key: string, mappedRequired: boolean, fallback: string | undefined, mappedLabel?: string) => {
    if (!key || seen.has(key)) return;
    const def = registry[key];
    const required =
      mappedRequired || def?.requiredByDefault === true || ISSUE_REQUIRED_KEYS.has(key) || templateKeys.has(key);
    if (!required) return;
    const raw = values[key]?.trim() || fallback?.trim() || "";
    if (raw) return;
    seen.add(key);
    // A blank field's stored label is often the paragraph it sits in, copied at
    // detection; a known key reads better by its registry name.
    const label = def?.labelSq || mappedLabel?.trim() || key;
    errors.push({ key, label, message: `${label} mungon.` });
  };

  for (const blank of mapping.blankFields) {
    check(blank.placeholderKey, blank.required !== false, blank.fallback, blank.label);
  }
  for (const ph of mapping.placeholders) {
    check(ph.key, ph.required === true, ph.fallback);
  }

  return errors;
}

export function autoMappedForPlaceholderOnly(params: {
  detectionMode: TemplateDetectionMode;
  placeholders: string[];
}): boolean {
  if (params.detectionMode !== "PLACEHOLDER") return false;
  return params.placeholders.every((k) => isCanonicalPlaceholderKey(k));
}

export function buildDefaultPlaceholderMapping(placeholders: string[]): TemplateMappingJson {
  return {
    blankFields: [],
    placeholders: placeholders.map((key) => ({
      key,
      required: isCanonicalPlaceholderKey(key),
      fallback: "",
    })),
  };
}

export function versionBlankCount(version: DocumentTemplateVersion): number {
  const blanks = version.detectedBlankFields;
  if (Array.isArray(blanks)) return blanks.length;
  return 0;
}
