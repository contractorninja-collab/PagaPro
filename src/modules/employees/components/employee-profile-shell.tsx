"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DocumentCategory, EmployeeDocumentType, EmploymentStatus } from "@prisma/client";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Download, FileText, FolderOpen, MoreVertical, Pencil, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { AppSubBar, SubBarStatus } from "@/components/layout/app-sub-bar";
import { EmptySection } from "@/components/patterns/empty-section";
import { StatusPill } from "@/components/patterns/status-pill";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCan } from "@/components/layout/capability-provider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NetEqualizationDialog } from "@/modules/employees/net-equalization/net-equalization-dialog";
import { WhatsAppConsentField } from "@/modules/notifications/components/whatsapp-consent-field";
import { cn } from "@/lib/utils";
import {
  getEmployeeDetailAction,
  rehireEmployeeAction,
  updateEmployeeAction,
} from "@/modules/employees/actions/employee-actions";
import type { DepartmentOptionDto, EmployeeDetailDto, JobTitleOptionDto, SalaryChangeDto } from "@/modules/employees/types";
import {
  EmployeeFormSheet,
  fromDetail,
  payloadFromValues,
  type EmployeeFormFocus,
  type EmployeeFormValues,
} from "@/modules/employees/components/employee-form-sheet";
import {
  MaskedAmount,
  SalaryVisibilityProvider,
  SalaryVisibilityToggle,
} from "@/modules/employees/components/salary-visibility";
import { AnnexPanel } from "@/modules/annex/components/annex-panel";
import { WarningsPanel } from "@/modules/warnings/components/warnings-panel";
import { EmployeePresencePanel } from "@/modules/timeclock/components/employee-presence-panel";
import {
  EMPLOYMENT_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  formatEur,
  formatSqDate,
  formatSqDateTime,
  GENDER_LABELS,
  GENDER_OPTIONS,
  WORK_ARRANGEMENT_LABELS,
} from "@/modules/employees/components/employees-labels";
import { DOCUMENT_CATEGORY_LABELS } from "@/modules/documents/components/document-labels";
import { LeaveStatusBadge } from "@/modules/leaves/components/leave-status-badge";
import { LEAVE_TYPE_LABELS_SQ, LEAVE_SUBTYPE_LABELS_SQ } from "@/modules/leaves/helpers/leave-type-metadata";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import {
  balanceLineSegments,
  sortBalancesForDisplay,
  type EmployeeLeaveBundle,
} from "@/modules/leaves/helpers/employee-leave-view";
import { EmployeeDocumentUploadDialog } from "@/modules/employee-documents/components/employee-document-upload-dialog";
import { DocumentQuickView, type QuickViewTarget } from "@/modules/employee-documents/components/document-quick-view";
import { EmployeeDocumentsFolders } from "@/modules/employee-documents/components/employee-documents-folders";
import {
  DossierChecklist,
  type DossierChecklistData,
} from "@/modules/employee-documents/components/dossier-checklist";
import type { EmployeeDossierBundle } from "@/modules/employee-documents/types/employee-document-types";

export interface EmployeeGeneratedDocSummary {
  id: string;
  title: string;
  documentCategory: DocumentCategory;
  kind: string;
  createdAtIso: string;
  createdAtLabel: string;
  isArchived: boolean;
  templateName: string;
  templateVersionNumber: number;
  hasPdf: boolean;
}

export interface EmployeePayrollPdfSummary {
  id: string;
  filename: string;
  generatedAtIso: string;
  periodLabel: string;
}

/**
 * A generated employment contract.
 *
 * This used to describe a row of the `contracts` table — which nothing in the
 * app has ever written, so the register was empty for every employee in every
 * company while their contract sat one tab over under Dokumentet. It now
 * describes the generated document itself, which is what the empty state
 * always promised would be listed here.
 */
export interface EmployeeContractSummary {
  id: string;
  title: string;
  /** PREVIEW or ARCHIVED_FINAL. */
  kind: string;
  /** Albanian label for the contract subtype (afat i caktuar / i pacaktuar…). */
  subtypeLabel: string | null;
  createdAtIso: string;
  hasPdf: boolean;
}

export interface EmployeeProfileDocumentsBundle {
  employeeId?: string;
  generatedDocuments: EmployeeGeneratedDocSummary[];
  payrollPdfs: EmployeePayrollPdfSummary[];
  contracts: EmployeeContractSummary[];
}

/* ---------------------------------- 1b design primitives (local) ---------------------------------- */

const TH =
  "h-8 whitespace-nowrap px-4 text-left align-middle text-[11.5px] font-medium text-ink-500";
const TD = "h-[34px] px-4 py-1.5 align-middle text-[13px] text-ink-700";

/** A small count beside a tab label. */
function TabCount({ n, warn = false }: { n: number; warn?: boolean }) {
  return (
    <span
      className={cn(
        "ml-1.5 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-[4px] px-1 text-[11px] font-semibold tabular-nums",
        warn ? "bg-tone-warning-bg text-tone-warning-fg" : "bg-fill text-ink-500",
      )}
    >
      {n}
    </span>
  );
}

/** A white panel with a hairline border — the tabs' content blocks. */
function SectionCard({
  title,
  description,
  action,
  flush = false,
  className,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** Pa padding të brendshëm — për tabela që shtrihen deri në skaj. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-lg border border-line bg-white",
        className,
      )}
    >
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            <h3 className="m-0 text-[13px] font-semibold text-ink-900">{title}</h3>
            {description ? <p className="m-0 mt-0.5 text-[12px] text-ink-500">{description}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div className={flush ? undefined : "px-4 py-3"}>{children}</div>
    </section>
  );
}

function RehireControl({
  employeeId,
  onDone,
}: {
  employeeId: string;
  onDone: () => void | Promise<void>;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!date) {
      toast.error("Zgjidhni datën e rikthimit.");
      return;
    }
    setBusy(true);
    const r = await rehireEmployeeAction({ employeeId, rehireDate: date });
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Punonjësi u rikthye në punë.");
    await onDone();
  }

  return (
    // One h-9 row — the stacked label made this control taller than its
    // neighbours and broke the sub-bar's baseline. The date names itself via
    // aria-label/title instead.
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="date"
        value={date}
        aria-label="Data e rikthimit"
        title="Data e rikthimit"
        onChange={(e) => setDate(e.target.value)}
        className="h-7 rounded-btn border border-line-strong bg-white px-2 text-[12.5px] text-ink-700 transition-colors focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25"
      />
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void submit()}>
        Rikthe në punë
      </Button>
    </div>
  );
}

/* ------------------------------------------ Tab bodies ------------------------------------------ */

function SalaryHistoryCard({ rows }: { rows: SalaryChangeDto[] }) {
  return (
    <SectionCard
      title="Historiku i pagave"
      description="Ndryshimet e pagës bazë me datë efektive (rritje / rregullime)."
      flush={rows.length > 0}
    >
      {rows.length === 0 ? (
        <EmptySection icon={TrendingUp} title="Asnjë ndryshim page" hint="Rritjet dhe rregullimet e pagës bazë do të shfaqen këtu me datën efektive." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr className="border-b border-line-soft bg-fill-faint">
                <th className={TH}>Data efektive</th>
                <th className={cn(TH, "text-right")}>Nga</th>
                <th className={cn(TH, "text-right")}>Në</th>
                <th className={TH}>Arsyeja</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint">
                  <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{formatSqDate(r.effectiveFromIso)}</td>
                  <td className={cn(TD, "text-right tabular-nums text-ink-500")}>
                    {r.previousBaseSalary ? (
                      <MaskedAmount value={formatEur(r.previousBaseSalary)} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={cn(TD, "text-right font-semibold tabular-nums text-ink-900")}>
                    <MaskedAmount value={formatEur(r.newBaseSalary)} />
                  </td>
                  <td className={cn(TD, "text-ink-500")}>{r.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

/* ------------------------------- Përmbledhje: flat sections ------------------------------- */

/** One label/value line of a profile section. */
function Field({
  label,
  value,
  className,
  wide = false,
}: {
  label: string;
  value: ReactNode;
  className?: string;
  /** Spans both columns — long text such as a job description. */
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[148px_minmax(0,1fr)] gap-3 border-b border-line-soft py-1.5 text-[13px]",
        wide && "sm:col-span-2",
      )}
    >
      <dt className="text-ink-500">{label}</dt>
      <dd className={cn("m-0 min-w-0 break-words text-ink-900", className)}>{value}</dd>
    </div>
  );
}

function ProfileSection({
  title,
  onEdit,
  editing = false,
  children,
}: {
  title: string;
  /** Shown as "Ndrysho" when the viewer may edit and the section is not already open. */
  onEdit?: () => void;
  editing?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "px-4 py-3.5 md:px-5",
        editing && "bg-fill-faint shadow-[inset_2px_0_0_theme(colors.brand.blue)]",
      )}
    >
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="m-0 text-[13px] font-semibold text-ink-900">{title}</h3>
        {onEdit && !editing ? (
          <button
            type="button"
            onClick={onEdit}
            className="rounded-btn px-1.5 py-0.5 text-[12.5px] font-medium text-brand-blue transition-colors hover:bg-fill-faint"
          >
            Ndrysho
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const FIELD_GRID = "m-0 grid gap-x-8 sm:grid-cols-2";

/** The sections HR edits in place; the rest open the full form at that section. */
type InlineSection = "personal" | "emergency" | "extra";

const INLINE_FIELDS: Record<InlineSection, readonly string[]> = {
  personal: ["firstName", "lastName", "personalId", "dateOfBirth", "gender", "phone", "email", "addressLine", "addressCity"],
  emergency: ["emergencyContactName", "emergencyContactPhone", "emergencyContactRelationship"],
  extra: ["internalNotes", "documentsMissing"],
};

/** Names for fields outside the open section that can still block a save. */
const OTHER_FIELD_LABELS: Record<string, string> = {
  jobTitleId: "Pozita",
  departmentId: "Departamenti",
  hireDate: "Data e punësimit",
  baseSalaryMonthly: "Paga",
  hourlyRate: "Tarifa orare",
  weeklyHours: "Orët javore",
  bankName: "Banka",
  bankAccountIban: "Numri i llogarisë",
  residencePermitExpiryDate: "Leja e qëndrimit",
  probationMonths: "Puna praktike",
  badgeCode: "Kodi i kartelës",
};

const EDIT_INPUT =
  "h-7 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 transition-colors focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25 disabled:opacity-60";

function EditField({
  label,
  htmlFor,
  error,
  wide = false,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid grid-cols-[148px_minmax(0,1fr)] items-start gap-3 py-1", wide && "sm:col-span-2")}>
      <label htmlFor={htmlFor} className="pt-1 text-[13px] text-ink-500">
        {label}
      </label>
      <div className="min-w-0">
        {children}
        {error ? <p className="mt-0.5 text-[11.5px] text-tone-danger-fg">{error}</p> : null}
      </div>
    </div>
  );
}

/**
 * Edits one section in place. It saves through the same action as the full
 * form, with the employee's other fields unchanged, so validation, the
 * salary-visibility rules and the audit trail are exactly those of the form.
 */
function InlineSectionEditor({
  employee,
  section,
  onCancel,
  onSaved,
  onOpenForm,
}: {
  employee: EmployeeDetailDto;
  section: InlineSection;
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
  onOpenForm: () => void;
}) {
  const [values, setValues] = useState<EmployeeFormValues>(() => fromDetail(employee));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const idp = `inline-${section}`;
  const blockedBy = Object.keys(errors)
    .filter((k) => !INLINE_FIELDS[section].includes(k))
    .map((k) => OTHER_FIELD_LABELS[k] ?? errors[k]);

  const text = (key: keyof EmployeeFormValues) => ({
    id: `${idp}-${key}`,
    value: String(values[key] ?? ""),
    disabled: busy,
    className: cn(EDIT_INPUT, errors[key] && "border-tone-danger-fg"),
    onChange: (e: { target: { value: string } }) => setValues((s) => ({ ...s, [key]: e.target.value })),
  });

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const res = await updateEmployeeAction({ employeeId: employee.id, payload: payloadFromValues(values) });
      if (!res.ok) {
        const flat: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.fieldErrors ?? {})) if (v[0]) flat[k] = v[0];
        setErrors(flat);
        const outside = Object.keys(flat).filter((k) => !INLINE_FIELDS[section].includes(k));
        if (outside.length === 0) toast.error(Object.values(flat)[0] ?? res.error);
        return;
      }
      toast.success("Ndryshimet u ruajtën.");
      await onSaved();
    } catch {
      toast.error("Ruajtja dështoi për një gabim rrjeti ose serveri. Provoni përsëri.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <div className={FIELD_GRID}>
        {section === "personal" ? (
          <>
            <EditField label="Emri" htmlFor={`${idp}-firstName`} error={errors.firstName}>
              <input {...text("firstName")} autoFocus required />
            </EditField>
            <EditField label="Mbiemri" htmlFor={`${idp}-lastName`} error={errors.lastName}>
              <input {...text("lastName")} required />
            </EditField>
            <EditField label="Numri personal" htmlFor={`${idp}-personalId`} error={errors.personalId}>
              <input {...text("personalId")} required inputMode="numeric" className={cn(text("personalId").className, "tabular-nums")} />
            </EditField>
            <EditField label="Data e lindjes" htmlFor={`${idp}-dateOfBirth`} error={errors.dateOfBirth}>
              <input {...text("dateOfBirth")} type="date" />
            </EditField>
            <EditField label="Gjinia" htmlFor={`${idp}-gender`} error={errors.gender}>
              <select {...text("gender")}>
                <option value="">—</option>
                {GENDER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </EditField>
            <EditField label="Telefoni" htmlFor={`${idp}-phone`} error={errors.phone}>
              <input {...text("phone")} type="tel" />
            </EditField>
            <EditField label="Email" htmlFor={`${idp}-email`} error={errors.email}>
              <input {...text("email")} type="email" />
            </EditField>
            <EditField label="Qyteti" htmlFor={`${idp}-addressCity`} error={errors.addressCity}>
              <input {...text("addressCity")} />
            </EditField>
            <EditField label="Adresa" htmlFor={`${idp}-addressLine`} error={errors.addressLine} wide>
              <input {...text("addressLine")} />
            </EditField>
          </>
        ) : section === "emergency" ? (
          <>
            <EditField label="Emri" htmlFor={`${idp}-emergencyContactName`} error={errors.emergencyContactName}>
              <input {...text("emergencyContactName")} autoFocus />
            </EditField>
            <EditField label="Telefoni" htmlFor={`${idp}-emergencyContactPhone`} error={errors.emergencyContactPhone}>
              <input {...text("emergencyContactPhone")} type="tel" />
            </EditField>
            <EditField
              label="Raporti familjar"
              htmlFor={`${idp}-emergencyContactRelationship`}
              error={errors.emergencyContactRelationship}
            >
              <input {...text("emergencyContactRelationship")} />
            </EditField>
          </>
        ) : (
          <>
            <EditField label="Shënime të brendshme" htmlFor={`${idp}-internalNotes`} error={errors.internalNotes} wide>
              <textarea
                {...text("internalNotes")}
                autoFocus
                rows={3}
                className={cn(text("internalNotes").className, "h-auto min-h-[64px] py-1.5")}
              />
            </EditField>
            <EditField label="Dokumente mungojnë" htmlFor={`${idp}-documentsMissing`} wide>
              <label className="inline-flex items-center gap-2 pt-1 text-[13px] text-ink-700">
                <input
                  id={`${idp}-documentsMissing`}
                  type="checkbox"
                  checked={values.documentsMissing}
                  disabled={busy}
                  onChange={(e) => setValues((s) => ({ ...s, documentsMissing: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-brand-blue"
                />
                Dosja e punonjësit është e paplotë
              </label>
            </EditField>
          </>
        )}
      </div>
      {blockedBy.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-btn border border-tone-warning-border bg-tone-warning-bg px-2.5 py-1.5 text-[12.5px] text-tone-warning-fg">
          <span>
            Profili nuk ruhet pa plotësuar: <strong className="font-semibold">{blockedBy.join(", ")}</strong>.
          </span>
          <button type="button" onClick={onOpenForm} className="font-semibold underline underline-offset-2">
            Hap formularin e plotë
          </button>
        </div>
      ) : null}
      <div className="mt-2.5 flex items-center gap-1.5">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Duke ruajtur…" : "Ruaj"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Anulo
        </Button>
      </div>
    </form>
  );
}

function PayValue({ e }: { e: EmployeeDetailDto }) {
  if (e.salaryPending) {
    return <span className="font-medium text-tone-warning-fg">Në pritje nga Financa</span>;
  }
  if (e.employmentType === "CONTRACTOR" || e.compensationBasis === "HOURLY_GROSS") {
    return <MaskedAmount value={e.hourlyRate ? `${formatEur(e.hourlyRate)}/orë` : "—"} />;
  }
  return <MaskedAmount value={formatEur(e.baseSalaryMonthly)} />;
}

function payLabel(e: EmployeeDetailDto): string {
  if (e.employmentType === "CONTRACTOR") return "Tarifa";
  return e.compensationBasis === "HOURLY_GROSS" ? "Paga bruto orare" : "Paga bruto";
}

/** Residence permits are flagged two months out — enough time to renew. */
function permitExpiresSoon(e: EmployeeDetailDto): boolean {
  return Boolean(
    e.isForeignNational &&
      e.residencePermitExpiryDate &&
      new Date(e.residencePermitExpiryDate).getTime() - Date.now() < 60 * 24 * 60 * 60 * 1000,
  );
}

function SummaryTab({
  e,
  timeClockEnabled,
  mayEdit,
  onOpenForm,
  onSaved,
  rail,
}: {
  e: EmployeeDetailDto;
  timeClockEnabled: boolean;
  mayEdit: boolean;
  onOpenForm: (focus: EmployeeFormFocus | null) => void;
  onSaved: () => Promise<void>;
  rail: ReactNode;
}) {
  const ec = e.emergencyContact;
  const [editing, setEditing] = useState<InlineSection | null>(null);
  const [equalizeOpen, setEqualizeOpen] = useState(false);
  const canSeeFull = useCan("salaries.full");
  const canEqualize =
    mayEdit &&
    canSeeFull &&
    !e.applyTrust &&
    e.status !== "TERMINATED" &&
    e.employmentType === "EMPLOYEE" &&
    e.compensationBasis === "GROSS_MONTHLY";
  const edit = (section: InlineSection) => (mayEdit ? () => setEditing(section) : undefined);
  const saved = async () => {
    setEditing(null);
    await onSaved();
  };
  const editor = (section: InlineSection) => (
    <InlineSectionEditor
      employee={e}
      section={section}
      onCancel={() => setEditing(null)}
      onSaved={saved}
      onOpenForm={() => {
        setEditing(null);
        onOpenForm(null);
      }}
    />
  );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
        <ProfileSection title="Personale" onEdit={edit("personal")} editing={editing === "personal"}>
          {editing === "personal" ? (
            editor("personal")
          ) : (
            <dl className={FIELD_GRID}>
              <Field label="Emri" value={`${e.firstName} ${e.lastName}`} />
              <Field label="Numri personal" value={e.personalId} className="tabular-nums" />
              <Field label="Data e lindjes" value={formatSqDate(e.dateOfBirth)} className="tabular-nums" />
              <Field label="Gjinia" value={e.gender ? GENDER_LABELS[e.gender] : "—"} />
              <Field label="Telefoni" value={e.phone || "—"} className="tabular-nums" />
              <Field label="Email" value={e.email || "—"} />
              {e.status === "TERMINATED" ? null : (
                <WhatsAppConsentField
                  employeeId={e.id}
                  phone={e.phone}
                  consentAt={e.whatsappConsentAt}
                  canEdit={mayEdit}
                />
              )}
              <Field
                label="Adresa"
                value={[e.addressLine, e.addressCity].filter(Boolean).join(", ") || "—"}
                wide
              />
            </dl>
          )}
        </ProfileSection>

        <ProfileSection title="Punësimi" onEdit={mayEdit ? () => onOpenForm(null) : undefined}>
          <dl className={FIELD_GRID}>
            <Field label="Pozita" value={e.jobTitle || "—"} />
            <Field label="Departamenti" value={e.departmentName || "—"} />
            <Field label="Lloji" value={EMPLOYMENT_TYPE_LABELS[e.employmentType]} />
            <Field label="Mënyra e punës" value={WORK_ARRANGEMENT_LABELS[e.workArrangement]} />
            <Field label="Data e punësimit" value={formatSqDate(e.hireDate)} className="tabular-nums" />
            <Field
              label="Kontrata deri"
              value={e.contractEndDate ? formatSqDate(e.contractEndDate) : "Pa afat"}
              className={cn("tabular-nums", !e.contractEndDate && "text-ink-500")}
            />
            <Field
              label="Puna praktike"
              value={e.probationMonths && e.probationMonths > 0 ? `${e.probationMonths} muaj` : "—"}
            />
            <Field label="Vendi i punës" value={e.workplace ?? "Selia e kompanisë"} />
            <Field label="Kualifikimi" value={e.qualification || "—"} />
            {/* The Neni 37 bonus itself is computed by the engine from total
                experience (prior + this employment) — no arithmetic here. */}
            <Field
              label="Përvoja më parë"
              value={e.priorWorkExperienceYears > 0 ? `${e.priorWorkExperienceYears} vjet` : "—"}
            />
            {timeClockEnabled ? <Field label="Kodi i kartelës" value={e.badgeCode || "—"} /> : null}
            {e.status === "TERMINATED" ? (
              <>
                <Field label="Data e largimit" value={formatSqDate(e.terminationDate)} className="tabular-nums" />
                <Field label="Arsyeja e largimit" value={e.terminationReason || "—"} />
              </>
            ) : null}
            {e.jobDescription ? (
              <Field
                label="Përshkrimi i punës"
                value={e.jobDescription}
                className="whitespace-pre-wrap leading-relaxed text-ink-700"
                wide
              />
            ) : null}
          </dl>
        </ProfileSection>

        <ProfileSection title="Paga, banka dhe tatimi" onEdit={mayEdit ? () => onOpenForm("pay") : undefined}>
          <dl className={FIELD_GRID}>
            <Field label={payLabel(e)} value={<PayValue e={e} />} className="font-semibold tabular-nums" />
            <Field label="Orët javore" value={e.weeklyHours} className="tabular-nums" />
            {e.compensationBasis === "HOURLY_GROSS" && e.employmentType !== "CONTRACTOR" ? (
              <Field
                label="Referencë mujore"
                value={<MaskedAmount value={`≈ ${formatEur(e.baseSalaryMonthly)}`} />}
                className="tabular-nums text-ink-600"
              />
            ) : null}
            <Field label="Banka" value={e.bankName || "—"} />
            <Field label="Llogaria" value={e.bankAccountIban || "—"} className="font-mono text-[12px]" />
            <Field
              label="Trusti"
              value={
                <>
                  {e.applyTrust ? "Aplikohet" : "Nuk aplikohet"}
                  {canEqualize ? (
                    <button
                      type="button"
                      onClick={() => setEqualizeOpen(true)}
                      className="ml-2 text-[12.5px] font-medium text-brand-blue hover:underline"
                    >
                      Barazo neton me rezidentët
                    </button>
                  ) : null}
                </>
              }
            />
            <Field label="Tatimi" value={e.applyTax ? "Aplikohet" : "Nuk aplikohet"} />
            <Field label="Punëdhënës" value={e.employerPrimacy === "SECONDARY" ? "Sekondar" : "Primar"} />
            <Field label="Shtetas i huaj" value={e.isForeignNational ? "Po" : "Jo"} />
            {e.isForeignNational ? (
              <Field
                label="Leja skadon"
                value={e.residencePermitExpiryDate ? formatSqDate(e.residencePermitExpiryDate) : "—"}
                className={cn("tabular-nums", permitExpiresSoon(e) && "font-semibold text-tone-warning-fg")}
              />
            ) : null}
          </dl>
        </ProfileSection>

        {canEqualize ? (
          <NetEqualizationDialog
            employeeId={e.id}
            employeeName={`${e.firstName} ${e.lastName}`}
            open={equalizeOpen}
            onOpenChange={setEqualizeOpen}
          />
        ) : null}

        <ProfileSection title="Kontakti emergjent" onEdit={edit("emergency")} editing={editing === "emergency"}>
          {editing === "emergency" ? (
            editor("emergency")
          ) : (
            <dl className={FIELD_GRID}>
              <Field label="Emri" value={ec?.fullName || "—"} />
              <Field label="Telefoni" value={ec?.phone || "—"} className="tabular-nums" />
              <Field label="Raporti" value={ec?.relationship || "—"} />
            </dl>
          )}
        </ProfileSection>

        <ProfileSection title="Shtesë" onEdit={edit("extra")} editing={editing === "extra"}>
          {editing === "extra" ? (
            editor("extra")
          ) : (
            <dl className={FIELD_GRID}>
              <Field
                label="Shënime të brendshme"
                value={e.internalNotes || "—"}
                className="whitespace-pre-wrap"
                wide
              />
              <Field
                label="Dosja"
                value={e.documentsMissing ? "E paplotë — mungojnë dokumente" : "E plotë"}
                className={e.documentsMissing ? "text-tone-warning-fg" : undefined}
                wide
              />
            </dl>
          )}
        </ProfileSection>
      </div>

      {rail}
    </div>
  );
}

/* ------------------------------------------ Right rail ------------------------------------------ */

function RailBlock({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="m-0 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function RailLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="text-[12px] font-medium text-brand-blue hover:underline">
      {children}
    </button>
  );
}

interface AttentionItem {
  key: string;
  text: string;
  action?: { label: string; onClick: () => void };
}

function ProfileRail({
  attention,
  leave,
  documents,
  activity,
  goTo,
}: {
  attention: AttentionItem[];
  leave?: EmployeeLeaveBundle;
  documents: EmployeeGeneratedDocSummary[];
  activity: EmployeeTimelineEntry[];
  goTo: (tab: string) => void;
}) {
  const annual = leave?.balances.find((b) => b.leaveType === "PUSHIM_VJETOR");
  const pendingRequests = leave?.requests.filter((r) => r.status === "PENDING").length ?? 0;

  return (
    <aside className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
      <RailBlock title="Kërkon vëmendje">
        {attention.length === 0 ? (
          <p className="m-0 text-[12.5px] text-ink-500">Asgjë për momentin.</p>
        ) : (
          <ul className="m-0 list-none space-y-2 p-0">
            {attention.map((a) => (
              <li key={a.key} className="flex gap-2 text-[12.5px] leading-snug text-ink-700">
                <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-tone-warning-dot" aria-hidden />
                <span className="min-w-0">
                  {a.text}
                  {a.action ? (
                    <>
                      {" "}
                      <RailLink onClick={a.action.onClick}>{a.action.label}</RailLink>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </RailBlock>

      <RailBlock
        title={`Pushimi ${leave?.year ?? ""}`.trim()}
        action={<RailLink onClick={() => goTo("leave")}>Shiko</RailLink>}
      >
        {annual ? (
          <>
            <p className="m-0 font-display text-[20px] font-bold leading-tight tabular-nums text-ink-900">
              {fmtDays(annual.remaining)} <span className="text-[12.5px] font-medium text-ink-500">ditë mbetur</span>
            </p>
            <p className="m-0 mt-0.5 text-[12px] tabular-nums text-ink-500">{balanceLineSegments(annual).join(" · ")}</p>
          </>
        ) : (
          <p className="m-0 text-[12.5px] text-ink-500">Asnjë bilanc i llogaritur.</p>
        )}
        {pendingRequests > 0 ? (
          <p className="m-0 mt-1 text-[12px] text-tone-warning-fg">
            {pendingRequests === 1 ? "1 kërkesë në pritje" : `${pendingRequests} kërkesa në pritje`}
          </p>
        ) : null}
      </RailBlock>

      <RailBlock title="Dokumentet e fundit" action={<RailLink onClick={() => goTo("documents")}>Të gjitha</RailLink>}>
        {documents.length === 0 ? (
          <p className="m-0 text-[12.5px] text-ink-500">Asnjë dokument i gjeneruar.</p>
        ) : (
          <ul className="m-0 list-none space-y-1.5 p-0">
            {documents.map((d) => (
              <li key={d.id} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="min-w-0 truncate text-ink-800" title={d.title}>
                  {d.title}
                </span>
                <span className="shrink-0 tabular-nums text-ink-400">{d.createdAtLabel.split(",")[0]}</span>
              </li>
            ))}
          </ul>
        )}
      </RailBlock>

      <RailBlock title="Aktiviteti" action={<RailLink onClick={() => goTo("timeline")}>Të gjitha</RailLink>}>
        {activity.length === 0 ? (
          <p className="m-0 text-[12.5px] text-ink-500">Asnjë ngjarje ende.</p>
        ) : (
          <ol className="m-0 list-none space-y-2 p-0">
            {activity.map((a) => (
              <li key={a.id} className="text-[12.5px] leading-snug">
                <span className="text-ink-800">{a.title}</span>
                <span className="block text-[11.5px] tabular-nums text-ink-400">
                  {a.occurredAtLabel}
                  {a.actorName ? ` · ${a.actorName}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </RailBlock>
    </aside>
  );
}

function ContractsTab({ rows }: { rows: EmployeeContractSummary[] }) {
  if (rows.length === 0) {
    return (
      <SectionCard title="Kontratat" description="Kontratat e gjeneruara për këtë punonjës.">
        <EmptySection
          icon={FileText}
          title="Asnjë kontratë e gjeneruar"
          hint="Gjeneroni një kontratë te Dokumentet dhe do të shfaqet këtu."
        />
      </SectionCard>
    );
  }

  return (
    <SectionCard title="Kontratat" description="Kronologjikisht, më e reja e para." flush>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-line-soft bg-fill-faint">
              <th className={TH}>Kontrata</th>
              <th className={TH}>Lloji</th>
              <th className={TH}>Gjeneruar</th>
              <th className={cn(TH, "text-right")}>Veprime</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint">
                <td className={TD}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={`/dokumentet/${c.id}`}
                      className="font-semibold text-ink-900 hover:text-brand-blue"
                    >
                      {c.title}
                    </Link>
                    {c.kind === "PREVIEW" ? (
                      <StatusPill tone="warning" size="sm">
                        Parapamje
                      </StatusPill>
                    ) : null}
                  </div>
                </td>
                <td className={cn(TD, "text-ink-600")}>{c.subtypeLabel ?? "—"}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{formatSqDate(c.createdAtIso)}</td>
                <td className={cn(TD, "text-right")}>
                  <a
                    href={`/api/dokumentet/artifacts/${c.id}/${c.hasPdf ? "pdf" : "docx"}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-btn border border-line bg-white px-3 text-[12.5px] font-semibold text-ink-700 transition-colors hover:bg-fill-hover"
                    aria-label={`Shkarko ${c.title}`}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    Shkarko
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}

function DocumentsCenterTab(bundle: EmployeeProfileDocumentsBundle) {
  // Generating a document is documents.write, not employees.write — an
  // ACCOUNTANT holds both, but the two are separate capabilities and this tab
  // must ask for the one it actually uses.
  const canWriteDocuments = useCan("documents.write");
  /**
   * Payslip PDFs print the employee's bank account, so their download route is
   * gated on payroll.prepare. Hide the links from anyone who does not hold it
   * rather than leaving rows that answer 403 when clicked.
   */
  const canPreparePayrollDocs = useCan("payroll.prepare");
  const canSeeFullSalaries = useCan("salaries.full");
  const canSeePayrollPdfs = canPreparePayrollDocs && canSeeFullSalaries;
  const [quickView, setQuickView] = useState<QuickViewTarget | null>(null);
  const byCategory = useMemo(() => {
    const map = new Map<DocumentCategory, EmployeeGeneratedDocSummary[]>();
    for (const doc of bundle.generatedDocuments) {
      const list = map.get(doc.documentCategory) ?? [];
      list.push(doc);
      map.set(doc.documentCategory, list);
    }
    return map;
  }, [bundle.generatedDocuments]);

  const merged = useMemo(() => {
    type U =
      | { k: "artifact"; t: number; a: EmployeeGeneratedDocSummary }
      | { k: "payroll"; t: number; p: EmployeePayrollPdfSummary };
    const out: U[] = [];
    for (const a of bundle.generatedDocuments) {
      out.push({ k: "artifact", t: Date.parse(a.createdAtIso), a });
    }
    if (canSeePayrollPdfs) {
      for (const p of bundle.payrollPdfs) {
        out.push({ k: "payroll", t: Date.parse(p.generatedAtIso), p });
      }
    }
    out.sort((x, y) => y.t - x.t);
    return out;
  }, [bundle.generatedDocuments, bundle.payrollPdfs, canSeePayrollPdfs]);

  if (merged.length === 0) {
    return (
      <SectionCard
        title="Dokumentet"
        description="Dokumentet e gjeneruara nga moduli Dokumentet dhe PDF nga payroll-i."
        action={
          bundle.employeeId && canWriteDocuments ? (
            <Button size="sm" asChild>
              <Link href={`/dokumentet?category=CONTRACT&employeeId=${bundle.employeeId}#dokument-i-ri`}>
                Gjenero dokument
              </Link>
            </Button>
          ) : null
        }
      >
        <EmptySection icon={FolderOpen} title="Asnjë dokument i gjeneruar" hint="Dokumentet nga moduli Dokumentet dhe PDF-të e pagave do të shfaqen këtu." />
      </SectionCard>
    );
  }

  return (
    <div className="space-y-4">
      {bundle.employeeId && canWriteDocuments ? (
        <div className="flex justify-end">
          <Button size="sm" asChild>
            <Link href={`/dokumentet?category=CONTRACT&employeeId=${bundle.employeeId}#dokument-i-ri`}>
              Gjenero dokument për këtë punonjës
            </Link>
          </Button>
        </div>
      ) : null}
      {[...byCategory.entries()].map(([cat, docs]) => (
        <SectionCard key={cat} title={DOCUMENT_CATEGORY_LABELS[cat]} description={`${docs.length} dokument(e)`} flush>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead>
                <tr className="border-b border-line-soft bg-fill-faint">
                  <th className={TH}>Titulli</th>
                  <th className={TH}>Shablloni</th>
                  <th className={TH}>Data</th>
                  <th className={cn(TH, "text-right")}>Shkarko</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => (
                  <tr
                    key={doc.id}
                    className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint"
                  >
                    <td className={TD}>
                      <Link
                        href={`/dokumentet/${doc.id}`}
                        className="font-semibold text-ink-900 hover:text-brand-blue"
                      >
                        {doc.title}
                      </Link>
                      {doc.isArchived ? (
                        <span className="ml-2 text-[10px] font-semibold uppercase tracking-[0.05em] text-ink-400">
                          Arkiv
                        </span>
                      ) : null}
                    </td>
                    <td className={TD}>
                      {doc.templateName} v{doc.templateVersionNumber}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums text-ink-500")}>{doc.createdAtLabel}</td>
                    <td className={cn(TD, "space-x-2 text-right")}>
                      <Button variant="secondary" size="sm" asChild>
                        <a href={`/api/dokumentet/artifacts/${doc.id}/docx`}>DOCX</a>
                      </Button>
                      {doc.hasPdf ? (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setQuickView({
                                url: `/api/dokumentet/artifacts/${doc.id}/pdf?inline=1`,
                                downloadUrl: `/api/dokumentet/artifacts/${doc.id}/pdf`,
                                title: doc.title,
                                kind: "pdf",
                              })
                            }
                          >
                            Shiko
                          </Button>
                          <Button variant="secondary" size="sm" asChild>
                            <a href={`/api/dokumentet/artifacts/${doc.id}/pdf`}>PDF</a>
                          </Button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ))}

      <div className="space-y-3 md:hidden">
        {merged.map((item, idx) =>
          item.k === "artifact" ? (
            <Link
              key={`${item.a.id}-${idx}`}
              href={`/dokumentet/${item.a.id}`}
              className="block rounded-xl border border-line bg-white p-4 shadow-card"
            >
              <p className="text-[13.5px] font-semibold text-ink-900">{item.a.title}</p>
              <p className="mt-1 text-xs text-ink-500">
                {DOCUMENT_CATEGORY_LABELS[item.a.documentCategory]} ·{" "}
                {item.a.kind === "PREVIEW" ? "Parapamje" : "Final"}
                {item.a.isArchived ? " · Arkiv" : ""}
              </p>
              <p className="mt-1 text-xs text-ink-500">{item.a.templateName}</p>
              <p className="mt-2 text-[11px] tabular-nums text-ink-400">
                {formatSqDateTime(item.a.createdAtIso)}
              </p>
            </Link>
          ) : (
            <a
              key={`${item.p.id}-${idx}`}
              href={`/api/payroll-documents/${item.p.id}`}
              className="block rounded-xl border border-line bg-white p-4 shadow-card"
            >
              <p className="text-[13.5px] font-semibold text-ink-900">PDF pagë</p>
              <p className="mt-1 text-xs text-ink-500">{item.p.periodLabel}</p>
              <p className="mt-1 font-mono text-xs text-ink-700">{item.p.filename}</p>
              <p className="mt-2 text-[11px] tabular-nums text-ink-400">
                {formatSqDateTime(item.p.generatedAtIso)}
              </p>
            </a>
          ),
        )}
      </div>

      <SectionCard
        className="hidden md:block"
        title="Historia dokumenteve"
        description="Bashkim kronologjik: Dokumentet + fletëpagesat nga payroll-i."
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead>
              <tr className="border-b border-line-soft bg-fill-faint">
                <th className={TH}>Burimi</th>
                <th className={TH}>Përshkrimi</th>
                <th className={TH}>Data</th>
                <th className={cn(TH, "text-right")}>Veprim</th>
              </tr>
            </thead>
            <tbody>
              {merged.map((item, idx) =>
                item.k === "artifact" ? (
                  <tr
                    key={`${item.a.id}-${idx}`}
                    className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint"
                  >
                    <td className={TD}>Dokumentet</td>
                    <td className={TD}>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-ink-900">{item.a.title}</span>
                        <span className="text-xs text-ink-500">
                          {DOCUMENT_CATEGORY_LABELS[item.a.documentCategory]} · {item.a.templateName}
                        </span>
                      </div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-xs tabular-nums text-ink-500")}>
                      {formatSqDateTime(item.a.createdAtIso)}
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <Button variant="secondary" size="sm" asChild>
                        <Link href={`/dokumentet/${item.a.id}`}>Hap</Link>
                      </Button>
                    </td>
                  </tr>
                ) : (
                  <tr
                    key={`${item.p.id}-${idx}`}
                    className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint"
                  >
                    <td className={TD}>Payroll PDF</td>
                    <td className={TD}>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-ink-900">{item.p.periodLabel}</span>
                        <span className="font-mono text-xs text-ink-500">{item.p.filename}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-xs tabular-nums text-ink-500")}>
                      {formatSqDateTime(item.p.generatedAtIso)}
                    </td>
                    <td className={cn(TD, "space-x-2 text-right")}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setQuickView({
                            url: `/api/payroll-documents/${item.p.id}?inline=1`,
                            downloadUrl: `/api/payroll-documents/${item.p.id}`,
                            title: `PDF pagë · ${item.p.periodLabel}`,
                            kind: "pdf",
                          })
                        }
                      >
                        Shiko
                      </Button>
                      <Button variant="secondary" size="sm" asChild>
                        <a href={`/api/payroll-documents/${item.p.id}`}>Shkarko</a>
                      </Button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
      <DocumentQuickView target={quickView} onClose={() => setQuickView(null)} />
    </div>
  );
}

function LeaveTab({ bundle }: { bundle?: EmployeeLeaveBundle }) {
  const balances = bundle ? sortBalancesForDisplay(bundle.balances) : [];
  const requests = bundle?.requests ?? [];

  if (balances.length === 0 && requests.length === 0) {
    return (
      <SectionCard title="Pushimet" description="Kërkesat dhe bilanci i lejeve.">
        <p className="text-[13px] text-ink-500">
          Asnjë kërkesë pushimi dhe asnjë bilanc i llogaritur për këtë punonjës. Kërkesat krijohen te{" "}
          <Link href="/pushimet" className="font-medium text-brand-blue hover:underline">
            Pushimet
          </Link>
          .
        </p>
      </SectionCard>
    );
  }

  const typeLabel = (t: string) => (LEAVE_TYPE_LABELS_SQ as Record<string, string>)[t] ?? t;
  const subtypeLabel = (s: string) => (LEAVE_SUBTYPE_LABELS_SQ as Record<string, string>)[s] ?? null;

  return (
    <div className="space-y-5">
      {balances.length > 0 ? (
        <SectionCard
          title={`Bilanci ${bundle?.year ?? ""}`.trim()}
          description="Vetëm llojet me kuotë vjetore mbajnë bilanc."
        >
          <ul className="space-y-2">
            {balances.map((b) => (
              <li key={b.leaveType} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
                <span className="min-w-[132px] font-semibold text-ink-900">{typeLabel(b.leaveType)}</span>
                <span className="tabular-nums text-ink-600">{balanceLineSegments(b).join(" · ")}</span>
                {b.carryExpiresAtIso ? (
                  <span className="text-xs text-ink-400">bartja skadon {formatSqDate(b.carryExpiresAtIso)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <SectionCard title="Kërkesat" description="Kronologjikisht, më e fundit sipër." flush>
        {requests.length === 0 ? (
          <EmptySection icon={CalendarDays} title="Asnjë kërkesë pushimi" hint="Kërkesat e pushimit krijohen te moduli Pushimet dhe shfaqen këtu me statusin e tyre." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-line-soft bg-fill-faint">
                  <th className={TH}>Lloji</th>
                  <th className={TH}>Fillimi</th>
                  <th className={TH}>Mbarimi</th>
                  <th className={cn(TH, "text-right")}>Ditë</th>
                  <th className={TH}>Statusi</th>
                  <th className={cn(TH, "text-right")}>&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr
                    key={r.id}
                    className="border-b border-fill transition-colors last:border-0 hover:bg-fill-faint"
                  >
                    <td className={TD}>
                      <div className="flex flex-col">
                        <span className="font-medium text-ink-900">{typeLabel(r.type)}</span>
                        {r.subtype !== "NONE" && subtypeLabel(r.subtype) ? (
                          <span className="text-xs text-ink-500">{subtypeLabel(r.subtype)}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{formatSqDate(r.startIso)}</td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{formatSqDate(r.endIso)}</td>
                    <td className={cn(TD, "text-right tabular-nums text-ink-600")}>
                      {r.days === null ? "—" : fmtDays(r.days)}
                    </td>
                    <td className={TD}>
                      <LeaveStatusBadge status={r.status as Parameters<typeof LeaveStatusBadge>[0]["status"]} />
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <Link
                        href={`/pushimet/${r.id}`}
                        className="text-[12.5px] font-medium text-brand-blue hover:underline"
                      >
                        Shiko
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export interface EmployeeTimelineEntry {
  id: string;
  occurredAtIso: string;
  /** Pre-rendered on the server — toLocaleString in the client would drift with the viewer's locale. */
  occurredAtLabel: string;
  eventType: string;
  title: string;
  body: string | null;
  severity: "INFO" | "WARNING" | "CRITICAL" | null;
  actorName: string | null;
}

const TIMELINE_DOT: Record<"INFO" | "WARNING" | "CRITICAL", string> = {
  INFO: "bg-brand-blue",
  WARNING: "bg-tone-warning-dot",
  CRITICAL: "bg-tone-danger-fg",
};

function TimelineTab({ entries }: { entries?: EmployeeTimelineEntry[] }) {
  const rows = entries ?? [];
  if (rows.length === 0) {
    return (
      <SectionCard title="Timeline" description="Ngjarjet operative dhe auditimi.">
        <p className="text-[13px] text-ink-500">
          Asnjë ngjarje e regjistruar për këtë punonjës deri tani. Ngjarjet shtohen automatikisht nga
          kontratat, pushimet, pagat dhe ndryshimet e profilit.
        </p>
      </SectionCard>
    );
  }

  return (
    <SectionCard title="Timeline" description="Ngjarjet operative dhe auditimi — më e fundit sipër." flush>
      <ol className="divide-y divide-fill">
        {rows.map((e) => (
          <li key={e.id} className="flex gap-3 px-5 py-3">
            <span
              className={cn(
                "mt-[7px] h-2 w-2 shrink-0 rounded-full",
                e.severity ? TIMELINE_DOT[e.severity] : "bg-ink-300",
              )}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="text-[13px] font-semibold text-ink-900">{e.title}</span>
                <span className="text-xs tabular-nums text-ink-400">{e.occurredAtLabel}</span>
              </div>
              {e.body ? <p className="mt-0.5 text-[12.5px] leading-snug text-ink-500">{e.body}</p> : null}
              {e.actorName ? <p className="mt-0.5 text-xs text-ink-400">nga {e.actorName}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

const STATUS_TONE: Record<EmploymentStatus, "info" | "success" | "warning" | "destructive" | "neutral"> = {
  ACTIVE: "success",
  ON_LEAVE: "info",
  SUSPENDED: "warning",
  TERMINATED: "destructive",
  INACTIVE: "neutral",
};

export function EmployeeProfileShell(props: {
  employee: EmployeeDetailDto;
  departments: DepartmentOptionDto[];
  jobTitles: JobTitleOptionDto[];
  documentCenter?: EmployeeProfileDocumentsBundle;
  dossier?: EmployeeDossierBundle;
  todayIso?: string;
  leaveCenter?: EmployeeLeaveBundle;
  timelineEntries?: EmployeeTimelineEntry[];
  openEditDocuments?: boolean;
  timeClockEnabled?: boolean;
  /** Years with finalized payroll months — each gets a tax-certificate button. */
  taxStatementYears?: number[];
  /** "Dosja 2/3" — computed server-side from document types, contract and IBAN. */
  dossierChecklist?: DossierChecklistData;
  /** From `?ngarko=TYPE` (a "Sot për ty" task): open Dokumentet with the upload ready. */
  uploadRequestType?: EmployeeDocumentType | null;
}) {
  const {
    employee: initial,
    departments,
    jobTitles,
    documentCenter,
    dossier,
    todayIso,
    leaveCenter,
    timelineEntries,
    openEditDocuments = false,
    timeClockEnabled = false,
  } = props;
  const router = useRouter();
  const [employee, setEmployee] = useState(initial);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setEmployee(initial);
  }, [initial]);

  /**
   * Two separate reasons a profile may be uneditable, kept apart on purpose.
   * `canEdit` is about the employee — a terminated profile is closed to
   * everyone. `mayEdit` adds "and this member is allowed to". Folding them
   * together would print "Profili është i mbyllur (i larguar)" at a read-only
   * member looking at a perfectly active employee.
   */
  /**
   * Terminated profiles stay editable — corrections to personal data, bank
   * details and documents are normal after a departure. The service pins the
   * status, so an edit can never quietly reactivate someone; "Rikthe në punë"
   * remains the only path back.
   */
  const isTerminated = employee.status === "TERMINATED";
  const canWriteEmployees = useCan("employees.write");
  const canWriteDocumentsTab = useCan("documents.write");
  // Same gate as the payslip/certificate download routes — hide, don't 403.
  const canPrepareTab = useCan("payroll.prepare");
  const canSeeFullSalariesTab = useCan("salaries.full");
  const canSeePayrollPdfsTab = canPrepareTab && canSeeFullSalariesTab;
  const taxStatementYears = props.taxStatementYears ?? [];
  const mayEdit = canWriteEmployees;

  useEffect(() => {
    if (!openEditDocuments || !mayEdit) return;
    setSheetOpen(true);
  }, [openEditDocuments, mayEdit]);

  const [tab, setTab] = useState(props.uploadRequestType ? "documents" : "summary");
  const [uploadRequest, setUploadRequest] = useState<{ type: EmployeeDocumentType; nonce: number } | null>(
    props.uploadRequestType ? { type: props.uploadRequestType, nonce: 1 } : null,
  );
  const requestUpload = (type: EmployeeDocumentType) => {
    setTab("documents");
    setUploadRequest((prev) => ({ type, nonce: (prev?.nonce ?? 0) + 1 }));
  };
  const checklist = props.dossierChecklist;
  const [formFocus, setFormFocus] = useState<EmployeeFormFocus | null>(openEditDocuments ? "documents" : null);

  const openForm = (focus: EmployeeFormFocus | null) => {
    setFormFocus(focus);
    setSheetOpen(true);
  };

  const reload = async () => {
    const d = await getEmployeeDetailAction(employee.id);
    if (d) setEmployee(d);
    router.refresh();
  };

  const bundle: EmployeeProfileDocumentsBundle = documentCenter ?? {
    employeeId: employee.id,
    generatedDocuments: [],
    payrollPdfs: [],
    contracts: [],
  };
  bundle.employeeId ??= employee.id;

  /**
   * Approving leave never changes the stored status, so an active person who is
   * away today reads "Në pushim" here, as in the list. Dates are UTC midnights.
   */
  const todayDay = (todayIso ?? new Date().toISOString()).slice(0, 10);
  const onLeaveUntilIso = isTerminated
    ? null
    : (leaveCenter?.requests ?? [])
        .filter((r) => r.status === "APPROVED" && r.startIso.slice(0, 10) <= todayDay && r.endIso.slice(0, 10) >= todayDay)
        .map((r) => r.endIso)
        .sort()
        .at(-1) ?? null;
  const shownStatus: EmploymentStatus = onLeaveUntilIso ? "ON_LEAVE" : employee.status;
  const statusTone = STATUS_TONE[shownStatus] ?? "neutral";

  const metaLine = [
    employee.jobTitle,
    employee.departmentName,
    `Punësuar ${formatSqDate(employee.hireDate)}`,
    `Nr. personal ${employee.personalId}`,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");

  const annualLeave = leaveCenter?.balances.find((b) => b.leaveType === "PUSHIM_VJETOR");
  const latestContract = bundle.contracts[0];

  const attention: AttentionItem[] = [];
  if (employee.documentsMissing) {
    attention.push({
      key: "documents",
      text: "Dosja është e paplotë — mungojnë dokumente.",
      action: mayEdit ? { label: "Rregullo", onClick: () => openForm("documents") } : undefined,
    });
  }
  for (const item of checklist?.items ?? []) {
    if (item.done || !item.required || !item.uploadType || isTerminated) continue;
    const type = item.uploadType;
    attention.push({
      key: `dossier-${item.key}`,
      text: item.note ? `${item.label}: ${item.note.toLowerCase()}.` : `Mungon në dosje: ${item.label.toLowerCase()}.`,
      action: canWriteDocumentsTab ? { label: "Ngarko", onClick: () => requestUpload(type) } : undefined,
    });
  }
  if (permitExpiresSoon(employee)) {
    attention.push({
      key: "permit",
      text: `Leja e qëndrimit skadon më ${formatSqDate(employee.residencePermitExpiryDate)}.`,
      action: mayEdit ? { label: "Përditëso", onClick: () => openForm("bank") } : undefined,
    });
  }
  if (employee.salaryPending) {
    attention.push({ key: "salary", text: "Paga është në pritje nga Financa." });
  }
  if (!isTerminated && employee.employmentType === "EMPLOYEE" && bundle.contracts.length === 0) {
    attention.push({
      key: "contract",
      text: "Nuk ka kontratë të gjeneruar.",
      action: canWriteDocumentsTab
        ? {
            label: "Krijo kontratën",
            onClick: () =>
              router.push(`/dokumentet?category=CONTRACT&employeeId=${encodeURIComponent(employee.id)}#dokument-i-ri`),
          }
        : undefined,
    });
  }
  const pendingLeave = leaveCenter?.requests.filter((r) => r.status === "PENDING").length ?? 0;
  if (pendingLeave > 0) {
    attention.push({
      key: "leave",
      text: pendingLeave === 1 ? "1 kërkesë pushimi pret aprovim." : `${pendingLeave} kërkesa pushimi presin aprovim.`,
      action: { label: "Shiko", onClick: () => setTab("leave") },
    });
  }

  const facts: { label: string; value: ReactNode; tone?: "warning"; onClick?: () => void }[] = [
    { label: payLabel(employee), value: <PayValue e={employee} /> },
    { label: "Orët javore", value: employee.weeklyHours },
    {
      label: "Kontrata",
      value: latestContract ? latestContract.subtypeLabel ?? "E gjeneruar" : "Asnjë",
      tone: latestContract || employee.employmentType === "CONTRACTOR" ? undefined : "warning",
    },
    {
      label: `Pushim i mbetur`,
      value: annualLeave ? `${fmtDays(annualLeave.remaining)} ditë` : "—",
    },
    {
      label: "Dosja",
      value: employee.documentsMissing ? "E paplotë" : "E plotë",
      tone: employee.documentsMissing ? "warning" : undefined,
      onClick: employee.documentsMissing && mayEdit ? () => openForm("documents") : undefined,
    },
  ];

  const header = (
    <>
      <dl className="m-0 mt-3 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-soft pt-2.5">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-[11px] text-ink-500">{f.label}</dt>
            <dd
              className={cn(
                "m-0 font-display text-[15px] font-bold tabular-nums leading-tight",
                f.tone === "warning" ? "text-tone-warning-fg" : "text-ink-900",
              )}
            >
              {f.onClick ? (
                <button type="button" onClick={f.onClick} className="underline decoration-dotted underline-offset-2">
                  {f.value}
                </button>
              ) : (
                f.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      <TabsList className="mt-1.5 flex w-full border-b-0">
        <TabsTrigger value="summary">Përmbledhje</TabsTrigger>
        <TabsTrigger value="payroll">Pagat</TabsTrigger>
        <TabsTrigger value="contracts">
          Kontratat
          {bundle.contracts.length > 0 ? <TabCount n={bundle.contracts.length} /> : null}
        </TabsTrigger>
        <TabsTrigger value="documents">Dokumentet</TabsTrigger>
        <TabsTrigger value="leave">
          Pushimet
          {pendingLeave > 0 ? <TabCount n={pendingLeave} warn /> : null}
        </TabsTrigger>
        {timeClockEnabled ? <TabsTrigger value="prezenca">Prezenca</TabsTrigger> : null}
        <TabsTrigger value="warnings">Vërejtjet</TabsTrigger>
        <TabsTrigger value="timeline">Aktiviteti</TabsTrigger>
      </TabsList>
    </>
  );

  return (
    <SalaryVisibilityProvider>
      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <AppSubBar
          dense
          backHref="/punonjesit"
          backLabel="Punonjësit"
          title={`${employee.firstName} ${employee.lastName}`}
          status={
            <>
              <SubBarStatus tone={statusTone}>
                {onLeaveUntilIso
                  ? `${EMPLOYMENT_STATUS_LABELS.ON_LEAVE} deri më ${formatSqDate(onLeaveUntilIso)}`
                  : EMPLOYMENT_STATUS_LABELS[employee.status]}
              </SubBarStatus>
              {checklist && !isTerminated ? (
                <SubBarStatus tone={checklist.done === checklist.total ? "success" : "warning"}>
                  Dosja {checklist.done}/{checklist.total}
                </SubBarStatus>
              ) : null}
              {employee.employmentType === "CONTRACTOR" ? (
                <SubBarStatus tone="neutral">{EMPLOYMENT_TYPE_LABELS.CONTRACTOR}</SubBarStatus>
              ) : null}
            </>
          }
          description={
            isTerminated ? `${metaLine} — I larguar; statusi ndryshohet vetëm me rikthim në punë.` : metaLine
          }
          actions={
            <>
              <SalaryVisibilityToggle />
              {mayEdit && isTerminated ? <RehireControl employeeId={employee.id} onDone={reload} /> : null}
              {canWriteDocumentsTab ? (
                <Button asChild variant="secondary">
                  <Link href={`/dokumentet?employeeId=${encodeURIComponent(employee.id)}#dokument-i-ri`}>
                    <FileText aria-hidden />
                    Gjenero dokument
                  </Link>
                </Button>
              ) : null}
              {mayEdit ? (
                <Button type="button" onClick={() => openForm(null)}>
                  Ndrysho profilin
                </Button>
              ) : null}
            </>
          }
          phoneActions={
            <>
              <SalaryVisibilityToggle iconOnly />
              {mayEdit && isTerminated ? <RehireControl employeeId={employee.id} onDone={reload} /> : null}
              {canWriteDocumentsTab || mayEdit ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 w-10 p-0 [&_svg]:h-5 [&_svg]:w-5"
                      aria-label="Veprimet për punonjësin"
                    >
                      <MoreVertical aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {mayEdit ? (
                      <DropdownMenuItem className="h-10 cursor-pointer" onSelect={() => openForm(null)}>
                        <Pencil className="mr-2 h-4 w-4" aria-hidden />
                        Ndrysho profilin
                      </DropdownMenuItem>
                    ) : null}
                    {canWriteDocumentsTab ? (
                      <DropdownMenuItem asChild className="h-10 cursor-pointer">
                        <Link href={`/dokumentet?employeeId=${encodeURIComponent(employee.id)}#dokument-i-ri`}>
                          <FileText className="mr-2 h-4 w-4" aria-hidden />
                          Gjenero dokument
                        </Link>
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </>
          }
          tabs={header}
        />

        <div className="pb-24 md:pb-8">
          <TabsContent value="summary" className="mt-0">
            <SummaryTab
              e={employee}
              timeClockEnabled={timeClockEnabled}
              mayEdit={mayEdit}
              onOpenForm={openForm}
              onSaved={reload}
              rail={
                <ProfileRail
                  attention={attention}
                  leave={leaveCenter}
                  documents={bundle.generatedDocuments.filter((d) => !d.isArchived).slice(0, 4)}
                  activity={(timelineEntries ?? []).slice(0, 4)}
                  goTo={setTab}
                />
              }
            />
          </TabsContent>
          <TabsContent value="payroll" className="mt-0 space-y-5">
            <SalaryHistoryCard rows={employee.salaryHistory} />
            {canSeePayrollPdfsTab && taxStatementYears.length > 0 ? (
              <SectionCard
                title="Vërtetim tatimor vjetor"
                description="Tatimi dhe kontributet e mbajtura në burim, sipas periudhave të finalizuara."
              >
                <div className="flex flex-wrap gap-2 px-1 py-1">
                  {taxStatementYears.map((year) => (
                    <a
                      key={year}
                      href={`/api/punonjesit/${employee.id}/vertetim-tatimor?year=${year}`}
                      className="inline-flex h-7 items-center gap-1.5 rounded-btn border border-line-strong bg-white px-2.5 text-[12.5px] font-medium text-ink-700 transition-colors hover:bg-fill-faint"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden />
                      Vërtetimi {year}
                    </a>
                  ))}
                </div>
              </SectionCard>
            ) : null}
          </TabsContent>
          <TabsContent value="contracts" className="mt-0 space-y-5">
            <AnnexPanel employeeId={employee.id} canEdit={mayEdit} />
            <ContractsTab rows={bundle.contracts} />
          </TabsContent>
          <TabsContent value="documents" className="mt-0">
            <div className="space-y-5">
              {dossier ? (
                <SectionCard
                  title="Dosja e punonjësit"
                  description="Dokumentet e ngarkuara — identifikim, kontrata të nënshkruara, kualifikime."
                  action={
                    canWriteDocumentsTab ? (
                      <EmployeeDocumentUploadDialog
                        employeeId={dossier.employeeId}
                        canSeeSensitive={dossier.viewerSeesSensitive}
                        request={uploadRequest}
                      />
                    ) : null
                  }
                >
                  {checklist ? (
                    <div className="mb-4">
                      <DossierChecklist
                        data={checklist}
                        canUpload={canWriteDocumentsTab}
                        onUpload={requestUpload}
                        onAction={{
                          contract: canWriteDocumentsTab
                            ? () =>
                                router.push(
                                  `/dokumentet?category=CONTRACT&employeeId=${encodeURIComponent(employee.id)}#dokument-i-ri`,
                                )
                            : undefined,
                          iban: mayEdit ? () => openForm("bank") : undefined,
                        }}
                        actionLabels={{ contract: "Krijo kontratën", iban: "Shto IBAN" }}
                      />
                    </div>
                  ) : null}
                  <EmployeeDocumentsFolders
                    bundle={dossier}
                    todayIso={todayIso ?? new Date().toISOString()}
                  />
                </SectionCard>
              ) : null}
              <DocumentsCenterTab {...bundle} />
            </div>
          </TabsContent>
          <TabsContent value="leave" className="mt-0">
            <LeaveTab bundle={leaveCenter} />
          </TabsContent>
          {timeClockEnabled ? (
            <TabsContent value="prezenca" className="mt-0">
              <EmployeePresencePanel employeeId={employee.id} />
            </TabsContent>
          ) : null}
          <TabsContent value="warnings" className="mt-0">
            <WarningsPanel employeeId={employee.id} canEdit={mayEdit} />
          </TabsContent>
          <TabsContent value="timeline" className="mt-0">
            <TimelineTab entries={timelineEntries} />
          </TabsContent>
        </div>
      </Tabs>

        {mayEdit ? (
          <EmployeeFormSheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            mode="edit"
            employeeId={employee.id}
            initialDetail={employee}
            departments={departments}
            jobTitles={jobTitles}
            timeClockEnabled={timeClockEnabled}
            onSuccess={() => void reload()}
            focus={formFocus}
          />
        ) : null}
    </SalaryVisibilityProvider>
  );
}
