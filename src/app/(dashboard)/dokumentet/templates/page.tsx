import type { Metadata } from "next";
import { TemplatesLibraryClient } from "@/modules/documents/components/templates-library-client";
import { listDocumentTemplatesWithVersions } from "@/modules/documents/services/document-queries";
import { redirect } from "next/navigation";
import { permissionSubjectOf, requireCompanyContextPage } from "@/server/company-context";
import { can } from "@/server/permissions";

export const metadata: Metadata = {
  title: "Shabllonet — Dokumentet",
};

function placeholderCountFromJson(value: unknown): number {
  if (value == null) return 0;
  if (Array.isArray(value)) return value.length;
  return 0;
}

export default async function DokumentetTemplatesPage() {
  const context = await requireCompanyContextPage();
  // Shabllonet are set up by the PagaPRO team (platform admins), not clients.
  if (!can(permissionSubjectOf(context), "templates.manage")) redirect("/dokumentet");
  const { companyId } = context;

  let templates;
  try {
    templates = await listDocumentTemplatesWithVersions(companyId);
  } catch (err) {
    console.error("[pagapro] DokumentetTemplatesPage failed", err);
    return (
      <div className="mx-auto max-w-xl py-12">
        <p className="text-sm text-destructive">Nuk mund të lexohen shabllonet.</p>
      </div>
    );
  }

  const rows = templates.map((t) => ({
    id: t.id,
    name: t.name,
    documentCategory: t.documentCategory,
    isActive: t.isActive,
    terminationWorkflowKey: t.terminationWorkflowKey ?? null,
    versions: t.versions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      isPublished: v.isPublished,
      isMapped: v.isMapped,
      detectionMode: v.detectionMode,
      uploadedAt: v.uploadedAt.toISOString(),
      originalFilename: v.originalFilename,
      placeholderCount: placeholderCountFromJson(v.detectedPlaceholders),
      blankCount: placeholderCountFromJson(v.detectedBlankFields),
    })),
  }));

  return <TemplatesLibraryClient templates={rows} />;
}
