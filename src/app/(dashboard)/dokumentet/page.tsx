import type { Metadata } from "next";
import Link from "next/link";
import type { DocumentCategory } from "@prisma/client";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { Button } from "@/components/ui/button";
import { SubNavTabs } from "@/components/layout/sub-nav-tabs";
import {
  DocumentComposerPanel,
  OpenComposerButton,
  OpenComposerFab,
} from "@/modules/documents/components/composer-disclosure";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";
import { DocumentsDashboardClient } from "@/modules/documents/components/documents-dashboard-client";
import { DocumentsListFilters } from "@/modules/documents/components/documents-list-filters";
import { PayslipsRegister } from "@/modules/documents/components/payslips-register";
import { WarningIssueTrigger } from "@/modules/documents/components/warning-issue-trigger";
import { loadDocumentComposerOptions } from "@/modules/documents/services/document-composer-options";
import {
  getDocumentRegisterCounts,
  listArtifactAuthorsForFilter,
  listDocumentRegisterPage,
  listDocumentTemplatesWithVersions,
  listEmployeesForDocumentFilters,
  listEmployeesForRegisterFilter,
  countArtifactsInCategory,
  listPayslipEmployees,
  listPayslipsPage,
} from "@/modules/documents/services/document-queries";
import { formatSqDateTime } from "@/modules/employees/components/employees-labels";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import { WarningIssuePanel } from "@/modules/warnings/components/warning-issue-panel";
import {
  permissionSubjectOf,
  requireCompanyContextPage,
} from "@/server/company-context";
import { can } from "@/server/permissions";

export const metadata: Metadata = {
  title: "Dokumentet",
};

const CATEGORIES = new Set<DocumentCategory>([
  "CONTRACT",
  "LEAVE",
  "TERMINATION",
  "WARNING",
  "PAYROLL",
  "OTHER",
]);

function first(
  sp: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const v = sp[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

export default async function DokumentetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await requireCompanyContextPage();
  const { companyId } = context;
  // A server component cannot use the client hook, so it asks the same matrix.
  const subject = permissionSubjectOf(context);
  // Shabllonet are set up by the PagaPRO team; clients never see them.
  const canManageTemplates = can(subject, "templates.manage");
  const canWriteDocuments = can(subject, "documents.write");
  // Same pair the payslip download route asks for: a slip prints the salary
  // and the decrypted bank account.
  const canSeePayslips =
    can(subject, "payroll.prepare") && can(subject, "salaries.full");

  const sp = await searchParams;
  const q = first(sp, "q");
  const employeeId = first(sp, "employeeId");
  const catRaw = first(sp, "documentCategory");
  const documentCategory = CATEGORIES.has(catRaw as DocumentCategory)
    ? (catRaw as DocumentCategory)
    : undefined;
  const month = first(sp, "month");
  const archivedRaw = first(sp, "archived");
  const archived =
    archivedRaw === "yes" || archivedRaw === "no" ? archivedRaw : "all";
  const authorId = first(sp, "authorId");
  const pageNumber = Number(first(sp, "page")) || 1;
  const showPayslips = documentCategory === "PAYROLL";
  const yearRaw = first(sp, "year");
  const payslipYear = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : undefined;
  // Deep links from other modules (an employee's profile, the dashboard) open
  // the composer with the kind and the person already chosen.
  const composeCategory = first(sp, "category");
  const composeEmployeeId = first(sp, "employeeId");

  const filters = {
    q: q || undefined,
    employeeId: employeeId || undefined,
    documentCategory,
    month: month || undefined,
    archived,
    createdByUserId: authorId || undefined,
  } as const;

  let registerPage;
  let counts;
  let templates;
  let employees;
  let authors;
  let composerOptions;
  let payslips;
  let payslipFilterOptions;
  let otherCount;
  let registerEmployees;

  try {
    [
      registerPage,
      counts,
      templates,
      employees,
      authors,
      composerOptions,
      payslips,
      payslipFilterOptions,
      otherCount,
      registerEmployees,
    ] = await Promise.all([
      showPayslips
        ? Promise.resolve({
            rows: [],
            total: 0,
            page: 1,
            pageSize: 1,
            pageCount: 1,
          })
        : listDocumentRegisterPage(companyId, filters, pageNumber),
      getDocumentRegisterCounts(companyId),
      listDocumentTemplatesWithVersions(companyId),
      listEmployeesForDocumentFilters(companyId),
      listArtifactAuthorsForFilter(companyId),
      canWriteDocuments
        ? loadDocumentComposerOptions(companyId)
        : Promise.resolve(null),
      showPayslips && canSeePayslips
        ? listPayslipsPage(
            companyId,
            { employeeId: employeeId || undefined, year: payslipYear },
            pageNumber,
          )
        : Promise.resolve(null),
      showPayslips && canSeePayslips
        ? listPayslipEmployees(companyId)
        : Promise.resolve(null),
      countArtifactsInCategory(companyId, "OTHER"),
      listEmployeesForRegisterFilter(companyId),
    ]);
  } catch (err) {
    console.error("[pagapro] DokumentetPage load failed", err);
    return (
      <>
        <AppSubBar title="Dokumentet" />
        <div className="rounded-lg border border-tone-danger-border bg-tone-danger-bg px-4 py-3">
          <p className="text-[13px] font-semibold text-tone-danger-fg">
            Dokumentet nuk mund të lexohen për momentin.
          </p>
          <p className="mt-0.5 text-[12.5px] text-tone-danger-fg">
            Rifreskoni faqen. Nëse problemi vazhdon, njoftoni mbështetjen.
          </p>
        </div>
      </>
    );
  }

  const MEASURE_TITLES: Record<string, string> = {
    ME_SHKRIM: "Vërejtje me shkrim",
    VERBALE: "Vërejtje me gojë",
  };

  const registerRows = registerPage.rows.map((row) => {
    if (row.rowType === "warning") {
      const w = row.warning;
      return {
        rowType: "warning" as const,
        id: w.id,
        employeeId: w.employeeId,
        title: MEASURE_TITLES[w.measure ?? ""] ?? "Vërejtje disiplinore",
        summary: w.summary,
        createdAt: w.issuedAt.toISOString(),
        createdAtLabel: formatSqDateTime(w.issuedAt.toISOString()),
        employeeLabel: w.employeeLabel,
      };
    }
    const a = row.artifact;
    return {
      rowType: "artifact" as const,
      id: a.id,
      title: a.title,
      displayFilename: a.displayFilename,
      documentCategory: a.documentCategory,
      kind: a.kind,
      generationStatus: a.generationStatus,
      createdAt: a.createdAt.toISOString(),
      createdAtLabel: formatSqDateTime(a.createdAt.toISOString()),
      isArchived: a.isArchived,
      employeeLabel: a.employee
        ? `${a.employee.firstName} ${a.employee.lastName}`.trim()
        : null,
      templateName: a.templateVersion.template.name,
      authorLabel: a.createdBy
        ? a.createdBy.displayName?.trim() || a.createdBy.email || null
        : null,
      hasPdf: Boolean(a.generatedPdfStorageKey),
    };
  });

  const templateSummary = {
    total: templates.length,
    ready: templates.filter((t) =>
      t.versions.some((v) => v.isPublished && v.isMapped),
    ).length,
    needsMapping: templates.filter((t) => t.versions.some((v) => !v.isMapped))
      .length,
    missingPublished: templates.filter(
      (t) => !t.versions.some((v) => v.isPublished),
    ).length,
  };

  const authorOptions = authors.filter(
    (a): a is NonNullable<typeof a> & { id: string } => Boolean(a?.id),
  );

  const filtersActive = Boolean(
    q || employeeId || catRaw || month || archivedRaw || authorId,
  );

  /** Category tabs keep the other filters; the active tab is a link back to all. */
  const tabHref = (category: DocumentCategory | "") => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      const v = Array.isArray(value) ? value[0] : value;
      if (!v || key === "documentCategory" || key === "page" || key === "shiko")
        continue;
      if (key === "category") continue;
      params.set(key, v);
    }
    if (category) params.set("documentCategory", category);
    const qs = params.toString();
    return qs ? `/dokumentet?${qs}` : "/dokumentet";
  };
  const categoryTabs = [
    {
      key: "all",
      label: "Të gjitha",
      href: tabHref(""),
      active: !documentCategory,
    },
    ...[...CATEGORIES]
      // "Tjetër" only earns a tab when something is filed under it.
      .filter(
        (c) => c !== "OTHER" || otherCount > 0 || documentCategory === "OTHER",
      )
      .map((c) => ({
        key: c,
        label: DOCUMENT_CATEGORY_LABELS[c],
        href: tabHref(c),
        active: documentCategory === c,
      })),
  ];

  return (
    <>
      <AppSubBar
        title="Dokumentet"
        description={
          canManageTemplates
            ? `${counts.total} dokumente në regjistër · ${templateSummary.ready} shabllone gati`
            : `${counts.total} dokumente në regjistër`
        }
        flush
        tabs={<SubNavTabs label="Llojet e dokumenteve" tabs={categoryTabs} />}
        actions={
          <>
            {canManageTemplates ? (
              <Button variant="secondary" asChild>
                <Link href="/dokumentet/templates">Shabllonet</Link>
              </Button>
            ) : null}
            <WarningIssueTrigger>
              <WarningIssuePanel
                employees={employees.map((e) => ({
                  id: e.id,
                  label: `${e.lastName} ${e.firstName}`.trim(),
                }))}
              />
            </WarningIssueTrigger>
            {composerOptions ? (
              <OpenComposerButton key="open-composer" />
            ) : null}
          </>
        }
        phoneActions={
          <WarningIssueTrigger
            variant="phone-menu"
            templatesHref={canManageTemplates ? "/dokumentet/templates" : undefined}
          >
            <WarningIssuePanel
              employees={employees.map((e) => ({
                id: e.id,
                label: `${e.lastName} ${e.firstName}`.trim(),
              }))}
            />
          </WarningIssueTrigger>
        }
      />
      {composerOptions ? (
        <DocumentComposerPanel
          // A new kind from the menu, while already on this page, is a fresh composer.
          key={`${composeCategory}:${composeEmployeeId}`}
          options={composerOptions}
          initialCategory={composeCategory || undefined}
          initialEmployeeId={composeEmployeeId || undefined}
          defaultOpen={Boolean(composeCategory)}
        />
      ) : null}
      {showPayslips ? (
        <PayslipsRegister
          allowed={canSeePayslips}
          rows={(payslips?.rows ?? []).map((r) => ({
            id: r.id,
            employeeId: r.employeeId,
            employeeLabel: r.employeeLabel,
            periodLabel: payrollMonthLabel(r.year, r.month),
            filename: r.filename,
            generatedAtLabel: formatSqDateTime(r.generatedAt.toISOString()),
          }))}
          employees={payslipFilterOptions?.employees ?? []}
          years={payslipFilterOptions?.years ?? []}
          defaults={{
            employeeId,
            year: payslipYear ? String(payslipYear) : "",
          }}
          page={{
            page: payslips?.page ?? 1,
            pageCount: payslips?.pageCount ?? 1,
            total: payslips?.total ?? 0,
          }}
        />
      ) : (
        <DocumentsDashboardClient
          canCompose={Boolean(composerOptions)}
          rows={registerRows}
          counts={counts}
          page={{
            page: registerPage.page,
            pageCount: registerPage.pageCount,
            total: registerPage.total,
            pageSize: registerPage.pageSize,
          }}
          filtersActive={filtersActive}
          templateSummary={templateSummary}
          canManageTemplates={canManageTemplates}
          filtersSlot={
            <DocumentsListFilters
              key="document-filters"
              total={registerPage.total}
              summary={`${counts.final} finale · ${counts.preview} parapamje · ${counts.archived} në arkiv`}
              defaults={{
                q,
                employeeId,
                documentCategory: catRaw,
                month,
                archived: archivedRaw || "all",
                authorId,
              }}
              employees={registerEmployees}
              authors={authorOptions}
            />
          }
        />
      )}
      {/* Payslips are made in Pagat; their tab has no "new document" action. */}
      {composerOptions && !showPayslips ? <OpenComposerFab /> : null}
    </>
  );
}
