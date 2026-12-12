import { formatSqDate } from "@/modules/employees/components/employees-labels";
import { LEAVE_TYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import type { DocumentCategory } from "@prisma/client";
import {
  listDocumentTemplatesWithVersions,
  listEmployeesForDocumentFilters,
  listLeaveRequestsForGeneration,
  listTerminationsForGeneration,
  listWarningsForGeneration,
} from "./document-queries";

const LEAVE_STATUS_LABELS_SQ: Record<string, string> = {
  DRAFT: "Draft",
  PENDING: "Në pritje",
  APPROVED: "Miratuar",
  REJECTED: "Refuzuar",
  CANCELLED: "Anuluar",
};

const TERMINATION_STATUS_LABELS_SQ: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Në shqyrtim",
  APPROVED: "Miratuar",
  COMPLETED: "Përfunduar",
  CANCELLED: "Anuluar",
};

const WARNING_STATUS_LABELS_SQ: Record<string, string> = {
  DRAFT: "Draft",
  ISSUED: "E lëshuar",
  VOID: "E anuluar",
};

function sqDate(d: Date): string {
  return formatSqDate(d.toISOString());
}

export interface ComposerTemplateOption {
  templateId: string;
  templateName: string;
  documentCategory: DocumentCategory;
  templateSubtype: string | null;
  versionId: string;
  versionNumber: number;
}

export interface ComposerSubjectOption {
  id: string;
  label: string;
  /** Listed but not selectable — an employee with no case of this kind yet. */
  disabled?: boolean;
  disabledHint?: string;
}

export interface DocumentComposerOptions {
  templates: ComposerTemplateOption[];
  employees: ComposerSubjectOption[];
  leaves: ComposerSubjectOption[];
  terminations: ComposerSubjectOption[];
  warnings: ComposerSubjectOption[];
}

/**
 * Everything the "Dokument i ri" composer offers, for one company: the published,
 * mapped template versions and the subjects each document kind is issued for.
 *
 * A leave, termination or warning document describes a case, so those lists hold
 * cases labelled by person. Employees without a case stay in the list, disabled,
 * with the module where one is opened — so nobody wonders where their staff went.
 */
/**
 * The annex template is filled from an annex record (its change list, number and
 * effective date), which the annex flow on the employee profile creates. Offered
 * here it could only fail, so the composer leaves it to that flow — matched by the
 * name `registerAnnexArtifact` resolves it by.
 */
const ANNEX_TEMPLATE_NAME = "Aneks i kontratës";

export async function loadDocumentComposerOptions(companyId: string): Promise<DocumentComposerOptions> {
  const [templates, employees, leaves, terminations, warnings] = await Promise.all([
    listDocumentTemplatesWithVersions(companyId),
    listEmployeesForDocumentFilters(companyId),
    listLeaveRequestsForGeneration(companyId),
    listTerminationsForGeneration(companyId),
    listWarningsForGeneration(companyId),
  ]);

  const name = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();
  const withoutCase = (has: (employeeId: string) => boolean, hint: string) =>
    employees
      .filter((e) => !has(e.id))
      .map((e) => ({ id: `none-${e.id}`, label: name(e), disabled: true, disabledHint: hint }));

  return {
    templates: templates.flatMap((t) => {
      if (t.documentCategory === "CONTRACT" && t.name === ANNEX_TEMPLATE_NAME) return [];
      const published = t.versions.find((v) => v.isPublished && v.isMapped);
      if (!published) return [];
      return [
        {
          templateId: t.id,
          templateName: t.name,
          documentCategory: t.documentCategory,
          templateSubtype: t.templateSubtype,
          versionId: published.id,
          versionNumber: published.versionNumber,
        },
      ];
    }),
    employees: employees.map((e) => ({ id: e.id, label: name(e) })),
    leaves: [
      ...leaves.map((r) => ({
        id: r.id,
        label: `${name(r.employee)} · ${LEAVE_TYPE_LABELS_SQ[r.type] ?? r.type} ${sqDate(r.startDate)}–${sqDate(
          r.endDate,
        )} (${LEAVE_STATUS_LABELS_SQ[r.status] ?? r.status})`,
      })),
      ...withoutCase((id) => leaves.some((r) => r.employeeId === id), "pa kërkesë pushimi"),
    ],
    terminations: [
      ...terminations.map((r) => ({
        id: r.id,
        label: `${name(r.employee)} · dita e fundit ${sqDate(r.lastWorkingDay)} (${
          TERMINATION_STATUS_LABELS_SQ[r.status] ?? r.status
        })`,
      })),
      ...withoutCase((id) => terminations.some((r) => r.employeeId === id), "pa largim të hapur"),
    ],
    warnings: [
      ...warnings.map((r) => ({
        id: r.id,
        label: `${name(r.employee)} · ${r.summary.slice(0, 56)} · ${sqDate(r.issuedAt)} (${
          WARNING_STATUS_LABELS_SQ[r.status] ?? r.status
        })`,
      })),
      ...withoutCase((id) => warnings.some((r) => r.employeeId === id), "pa vërejtje"),
    ],
  };
}
