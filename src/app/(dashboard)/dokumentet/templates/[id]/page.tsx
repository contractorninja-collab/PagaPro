import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { cn } from "@/lib/utils";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";
import {
  DocChip,
  docBtnSecondaryDense,
  docTableCell,
  docTableHead,
} from "@/modules/documents/components/doc-ui";
import { getDocumentTemplateDetail } from "@/modules/documents/services/document-queries";
import { permissionSubjectOf, requireCompanyContextPage } from "@/server/company-context";
import { can } from "@/server/permissions";

export default async function TemplateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireCompanyContextPage();
  if (!can(permissionSubjectOf(context), "templates.manage")) redirect("/dokumentet");
  const { companyId } = context;
  const canWriteDocuments = can(permissionSubjectOf(context), "documents.write");

  const { id } = await params;
  const template = await getDocumentTemplateDetail(companyId, id);
  if (!template) notFound();

  return (
    <>
      <AppSubBar
        dense
        flush
        backHref="/dokumentet/templates"
        backLabel="Shabllonet"
        title={template.name}
        description={`${DOCUMENT_CATEGORY_LABELS[template.documentCategory]}${
          template.templateSubtype ? ` · ${template.templateSubtype}` : ""
        }`}
      />
      <div className="-mx-4 md:-mx-6">
        <div className="bg-white">
          <div className="flex h-11 items-center border-b border-line px-4 md:px-6">
            <h2 className="text-[13px] font-semibold text-ink-900">
              Versionet
              <span className="ml-1.5 font-normal tabular-nums text-ink-400">{template.versions.length}</span>
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr>
                  <th className={cn(docTableHead, "md:pl-6")}>Versioni</th>
                  <th className={docTableHead}>Detektimi</th>
                  <th className={docTableHead}>Mapuar</th>
                  <th className={docTableHead}>Publikuar</th>
                  <th className={cn(docTableHead, "text-right md:last:pr-6")}>
                    <span className="sr-only">Veprime</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {template.versions.map((v) => {
                  const blankCount = Array.isArray(v.detectedBlankFields)
                    ? v.detectedBlankFields.length
                    : 0;
                  return (
                    <tr
                      key={v.id}
                      className="transition-colors hover:bg-fill-faint"
                    >
                      <td className={cn(docTableCell, "font-medium tabular-nums text-ink-900 md:first:pl-6")}>
                        v{v.versionNumber}
                      </td>
                      <td className={cn(docTableCell, "text-ink-700")}>
                        {v.detectionMode ?? "—"}
                        <span className="ml-2 text-[12px] text-ink-400">
                          {blankCount} bosh ·{" "}
                          {Array.isArray(v.detectedPlaceholders) ? v.detectedPlaceholders.length : 0}{" "}
                          tags
                        </span>
                      </td>
                      <td className={docTableCell}>
                        <DocChip tone={v.isMapped ? "success" : "neutral"} className="text-[12px]">
                          {v.isMapped ? "Po" : "Jo"}
                        </DocChip>
                      </td>
                      <td className={docTableCell}>
                        <DocChip tone={v.isPublished ? "success" : "neutral"} className="text-[12px]">
                          {v.isPublished ? "Po" : "Jo"}
                        </DocChip>
                      </td>
                      <td className={cn(docTableCell, "text-right md:last:pr-6")}>
                        {(blankCount > 0 || v.detectionMode === "MIXED") && canWriteDocuments ? (
                          <Link
                            href={`/dokumentet/templates/${template.id}/mapping?versionId=${v.id}`}
                            className={docBtnSecondaryDense}
                          >
                            Mapo fushat
                          </Link>
                        ) : (
                          <span className="text-[12px] text-ink-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
