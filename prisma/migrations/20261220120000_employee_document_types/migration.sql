-- CreateEnum
CREATE TYPE "EmployeeDocumentType" AS ENUM ('ID_CARD', 'PASSPORT', 'RESIDENCE_PERMIT', 'WORK_PERMIT', 'DIPLOMA', 'CERTIFICATE', 'MEDICAL_CERTIFICATE', 'SIGNED_CONTRACT', 'OTHER');

-- AlterTable
ALTER TABLE "company_configurations" ADD COLUMN     "requireMedicalCertificate" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "employee_documents" ADD COLUMN     "documentType" "EmployeeDocumentType";

-- CreateIndex
CREATE INDEX "employee_documents_companyId_documentType_idx" ON "employee_documents"("companyId", "documentType");

