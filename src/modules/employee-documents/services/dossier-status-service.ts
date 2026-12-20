import type { EmployeeDocumentType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { DossierInput } from "../helpers/document-types";

/** Only the types the checklist looks at — the rest never change the score. */
const CHECKLIST_TYPES: EmployeeDocumentType[] = [
  "ID_CARD",
  "PASSPORT",
  "MEDICAL_CERTIFICATE",
  "DIPLOMA",
  "CERTIFICATE",
];

/** A final generated contract is what "has a contract" means for now. */
export const FINAL_CONTRACT_ARTIFACT: Prisma.DocumentGenerationArtifactWhereInput = {
  documentCategory: "CONTRACT",
  kind: "ARCHIVED_FINAL",
  isArchived: false,
  generationStatus: "SUCCEEDED",
};

/** Both IBAN records are kept in step on save; an employee with neither has no account. */
export const NO_IBAN_WHERE: Prisma.EmployeeWhereInput = {
  OR: [{ bankAccountIban: null }, { bankAccountIban: "" }],
  bankAccounts: { none: { iban: { not: "" } } },
};

export async function companyRequiresMedicalCertificate(companyId: string): Promise<boolean> {
  const cfg = await prisma.companyConfiguration.findUnique({
    where: { companyId },
    select: { requireMedicalCertificate: true },
  });
  return cfg?.requireMedicalCertificate ?? false;
}

/**
 * The facts behind one employee's "Dosja" checklist. Reads document types and
 * dates only — never titles or files — so it is safe to compute for viewers
 * who cannot open medical documents: they learn a certificate is on file, not
 * what it says.
 */
export async function loadEmployeeDossierInput(
  companyId: string,
  employeeId: string,
): Promise<Omit<DossierInput, "today"> | null> {
  const [employee, requireMedicalCertificate] = await Promise.all([
    prisma.employee.findFirst({
      where: { id: employeeId, companyId },
      select: {
        employmentType: true,
        bankAccountIban: true,
        bankAccounts: { select: { iban: true } },
        employeeDocuments: {
          where: { documentType: { in: CHECKLIST_TYPES }, isArchived: false },
          select: { documentType: true, isArchived: true, expiresAt: true },
        },
        _count: { select: { documentGenerationArtifacts: { where: FINAL_CONTRACT_ARTIFACT } } },
      },
    }),
    companyRequiresMedicalCertificate(companyId),
  ]);
  if (!employee) return null;

  const hasIban =
    (employee.bankAccountIban?.trim() ?? "") !== "" ||
    employee.bankAccounts.some((b) => (b.iban?.trim() ?? "") !== "");

  return {
    isEmployee: employee.employmentType === "EMPLOYEE",
    hasGeneratedContract: employee._count.documentGenerationArtifacts > 0,
    hasIban,
    requireMedicalCertificate,
    documents: employee.employeeDocuments.map((d) => ({
      documentType: d.documentType,
      isArchived: d.isArchived,
      expiresAtIso: d.expiresAt?.toISOString() ?? null,
    })),
  };
}

/** Where-clause: no valid (unexpired, active) document of these types. */
export function lacksValidDocument(
  types: readonly EmployeeDocumentType[],
  today: Date,
): Prisma.EmployeeWhereInput {
  const dayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  return {
    employeeDocuments: {
      none: {
        isArchived: false,
        documentType: { in: [...types] },
        OR: [{ expiresAt: null }, { expiresAt: { gte: dayStart } }],
      },
    },
  };
}
