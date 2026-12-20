import type { EmployeeDocumentCategory, EmployeeDocumentType } from "@prisma/client";

/** Pure: labels, folders and the dossier checklist. No IO. */

export const DOCUMENT_TYPE_LABELS: Record<EmployeeDocumentType, string> = {
  ID_CARD: "Letërnjoftim",
  PASSPORT: "Pasaportë",
  RESIDENCE_PERMIT: "Leje qëndrimi",
  WORK_PERMIT: "Leje pune",
  DIPLOMA: "Diplomë",
  CERTIFICATE: "Certifikatë",
  MEDICAL_CERTIFICATE: "Vërtetim mjekësor",
  SIGNED_CONTRACT: "Kontratë e nënshkruar",
  OTHER: "Tjetër",
};

/** The folder a type belongs in. OTHER keeps whatever folder the user picks. */
export const DOCUMENT_TYPE_CATEGORY: Record<EmployeeDocumentType, EmployeeDocumentCategory | null> = {
  ID_CARD: "IDENTIFIKIM",
  PASSPORT: "IDENTIFIKIM",
  RESIDENCE_PERMIT: "IDENTIFIKIM",
  WORK_PERMIT: "IDENTIFIKIM",
  DIPLOMA: "KUALIFIKIME",
  CERTIFICATE: "KUALIFIKIME",
  MEDICAL_CERTIFICATE: "MJEKESORE",
  SIGNED_CONTRACT: "KONTRATA_TE_NENSHKRUARA",
  OTHER: null,
};

/** Order of the chips in the upload dialog — the common ones first. */
export const DOCUMENT_TYPE_ORDER: readonly EmployeeDocumentType[] = [
  "ID_CARD",
  "PASSPORT",
  "DIPLOMA",
  "CERTIFICATE",
  "MEDICAL_CERTIFICATE",
  "SIGNED_CONTRACT",
  "RESIDENCE_PERMIT",
  "WORK_PERMIT",
  "OTHER",
];

/** Types that carry an expiry date worth asking for. */
export const DOCUMENT_TYPES_WITH_EXPIRY = new Set<EmployeeDocumentType>([
  "ID_CARD",
  "PASSPORT",
  "RESIDENCE_PERMIT",
  "WORK_PERMIT",
  "MEDICAL_CERTIFICATE",
]);

/** Either proves identity for the dossier. */
export const IDENTITY_DOCUMENT_TYPES: readonly EmployeeDocumentType[] = ["ID_CARD", "PASSPORT"];

export function isDocumentType(value: string | null | undefined): value is EmployeeDocumentType {
  return value != null && value in DOCUMENT_TYPE_LABELS;
}

export type DossierItemKey = "contract" | "identity" | "iban" | "medical" | "diploma";

export interface DossierItem {
  key: DossierItemKey;
  label: string;
  done: boolean;
  required: boolean;
  /** Why it is not done, when there is more to say than "missing". */
  note?: string;
  /** The document type to upload for it, when an upload closes it. */
  uploadType?: EmployeeDocumentType;
}

export interface DossierDoc {
  documentType: EmployeeDocumentType | null;
  isArchived: boolean;
  /** YYYY-MM-DD or ISO. */
  expiresAtIso: string | null;
}

export interface DossierInput {
  isEmployee: boolean;
  hasGeneratedContract: boolean;
  hasIban: boolean;
  requireMedicalCertificate: boolean;
  documents: DossierDoc[];
  today: Date;
}

function activeOfType(docs: DossierDoc[], types: readonly EmployeeDocumentType[]) {
  return docs.filter((d) => !d.isArchived && d.documentType != null && types.includes(d.documentType));
}

function expired(d: DossierDoc, today: Date): boolean {
  if (!d.expiresAtIso) return false;
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return new Date(`${d.expiresAtIso.slice(0, 10)}T00:00:00.000Z`).getTime() < day;
}

/**
 * What a complete dossier needs, as the user set it out:
 * - a generated employment contract (employees only — "done once exported");
 * - letërnjoftim or passport, not expired;
 * - an IBAN;
 * - a medical certificate, only when the company requires one;
 * - a diploma, never required — shown so it can be added when available.
 */
export function dossierChecklist(input: DossierInput): {
  items: DossierItem[];
  done: number;
  total: number;
} {
  const items: DossierItem[] = [];

  if (input.isEmployee) {
    items.push({
      key: "contract",
      label: "Kontrata e punës",
      done: input.hasGeneratedContract,
      required: true,
    });
  }

  const ids = activeOfType(input.documents, IDENTITY_DOCUMENT_TYPES);
  const validIds = ids.filter((d) => !expired(d, input.today));
  items.push({
    key: "identity",
    label: "Letërnjoftim ose pasaportë",
    done: validIds.length > 0,
    required: true,
    note: ids.length > 0 && validIds.length === 0 ? "Ka skaduar" : undefined,
    uploadType: "ID_CARD",
  });

  items.push({ key: "iban", label: "Xhirollogaria (IBAN)", done: input.hasIban, required: true });

  if (input.isEmployee) {
    const medical = activeOfType(input.documents, ["MEDICAL_CERTIFICATE"]);
    const validMedical = medical.filter((d) => !expired(d, input.today));
    items.push({
      key: "medical",
      label: "Vërtetim mjekësor",
      done: validMedical.length > 0,
      required: input.requireMedicalCertificate,
      note: medical.length > 0 && validMedical.length === 0 ? "Ka skaduar" : undefined,
      uploadType: "MEDICAL_CERTIFICATE",
    });
  }

  items.push({
    key: "diploma",
    label: "Diplomë ose certifikatë",
    done: activeOfType(input.documents, ["DIPLOMA", "CERTIFICATE"]).length > 0,
    required: false,
    uploadType: "DIPLOMA",
  });

  const required = items.filter((i) => i.required);
  return { items, done: required.filter((i) => i.done).length, total: required.length };
}
