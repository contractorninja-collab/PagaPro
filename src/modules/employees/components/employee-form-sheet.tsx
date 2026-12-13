"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { FormField, FormStack } from "@/components/patterns/form-stack";
import { useCan } from "@/components/layout/capability-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createEmployeeAction,
  previewNetHourlyRateAction,
  updateEmployeeAction,
  type EmployeeActionResult,
} from "@/modules/employees/actions/employee-actions";
import { createDepartmentAction } from "@/modules/departments/actions/department-actions";
import type { DepartmentOptionDto, EmployeeDetailDto, JobTitleOptionDto } from "@/modules/employees/types";
import {
  GENDER_OPTIONS,
  WORK_ARRANGEMENT_LABELS,
  isoDateInput,
} from "@/modules/employees/components/employees-labels";
import { KOSOVO_BANKS, isKnownKosovoBank } from "@/modules/employees/constants/kosovo-banks";
import { bankAccountNumberError } from "@/modules/employees/validations/employee-schemas";
import { JobTitleField } from "@/modules/employees/components/job-title-field";

/** One field per row, label on the left — the variant D side-panel form. */
const fieldGrid = "grid grid-cols-1 gap-2";
const SELECT_CLS =
  "flex h-8 w-full rounded-btn border border-line-strong bg-white px-2 text-[13px] text-ink-900 transition-colors focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25 disabled:opacity-60";
const SECTION_TITLE = "m-0 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400";

/**
 * Fields folded under "Më shumë detaje". A save that fails on one of them opens
 * the fold, so an error is never hidden behind a closed section.
 */
const FOLDED_FIELD_KEYS = new Set([
  "dateOfBirth",
  "gender",
  "phone",
  "email",
  "addressLine",
  "addressCity",
  "probationMonths",
  "status",
  "workArrangement",
  "workplace",
  "qualification",
  "priorWorkExperienceYears",
  "badgeCode",
  "bankName",
  "bankAccountIban",
  "residencePermitExpiryDate",
  "emergencyContactName",
  "emergencyContactPhone",
  "emergencyContactRelationship",
  "internalNotes",
]);

export type EmployeeFormMode = "create" | "edit";

/** Parts of the edit form a profile section can open straight onto. */
export type EmployeeFormFocus = "employment" | "pay" | "bank" | "documents";

export interface EmployeeFormValues {
  firstName: string;
  lastName: string;
  personalId: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  email: string;
  addressLine: string;
  addressCity: string;
  addressCountry: string;
  departmentId: string;
  jobTitleId: string;
  jobTitle: string;
  probationMonths: string;
  hireDate: string;
  /** Create only — a contractor's agreement end; blank = no fixed end. */
  contractEndDate: string;
  status: "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "SUSPENDED";
  employmentType: "EMPLOYEE" | "CONTRACTOR";
  workArrangement: "ON_SITE" | "REMOTE" | "HYBRID";
  baseSalaryMonthly: string;
  salaryBasis: "MONTHLY" | "HOURLY";
  salaryConfidential: boolean;
  hourlyRate: string;
  weeklyHours: string;
  bankName: string;
  bankAccountIban: string;
  applyTrust: boolean;
  applyTax: boolean;
  employerPrimacy: "PRIMARY" | "SECONDARY";
  isForeignNational: boolean;
  residencePermitExpiryDate: string;
  workplace: string;
  qualification: string;
  priorWorkExperienceYears: string;
  badgeCode: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  internalNotes: string;
  documentsMissing: boolean;
}

function defaults(): EmployeeFormValues {
  return {
    firstName: "",
    lastName: "",
    personalId: "",
    dateOfBirth: "",
    gender: "",
    phone: "",
    email: "",
    addressLine: "",
    addressCity: "",
    addressCountry: "XK",
    departmentId: "",
    jobTitleId: "",
    jobTitle: "",
    probationMonths: "",
    hireDate: new Date().toISOString().slice(0, 10),
    contractEndDate: "",
    status: "ACTIVE",
    employmentType: "EMPLOYEE",
    workArrangement: "ON_SITE",
    baseSalaryMonthly: "",
    salaryBasis: "MONTHLY",
    salaryConfidential: false,
    hourlyRate: "",
    weeklyHours: "40",
    bankName: "",
    bankAccountIban: "",
    applyTrust: true,
    applyTax: true,
    employerPrimacy: "PRIMARY",
    isForeignNational: false,
    residencePermitExpiryDate: "",
    workplace: "",
    qualification: "",
    priorWorkExperienceYears: "0",
    badgeCode: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelationship: "",
    internalNotes: "",
    documentsMissing: false,
  };
}

export function fromDetail(e: EmployeeDetailDto): EmployeeFormValues {
  const ec = e.emergencyContact;
  return {
    firstName: e.firstName,
    lastName: e.lastName,
    personalId: e.personalId,
    dateOfBirth: isoDateInput(e.dateOfBirth),
    gender: e.gender ?? "",
    phone: e.phone ?? "",
    email: e.email ?? "",
    addressLine: e.addressLine ?? "",
    addressCity: e.addressCity ?? "",
    addressCountry: e.addressCountry ?? "XK",
    departmentId: e.departmentId ?? "",
    jobTitleId: e.jobTitleId ?? "",
    jobTitle: e.jobTitle ?? "",
    probationMonths: e.probationMonths == null ? "" : String(e.probationMonths),
    hireDate: isoDateInput(e.hireDate),
    contractEndDate: "",
    status:
      e.status === "TERMINATED"
        ? "ACTIVE"
        : (e.status as "ACTIVE" | "INACTIVE" | "ON_LEAVE" | "SUSPENDED"),
    employmentType: e.employmentType,
    workArrangement: e.workArrangement,
    baseSalaryMonthly: e.baseSalaryMonthly ?? "",
    salaryBasis: e.compensationBasis === "HOURLY_GROSS" ? "HOURLY" : "MONTHLY",
    salaryConfidential: e.salaryConfidential,
    hourlyRate: e.hourlyRate ?? "",
    weeklyHours: e.weeklyHours,
    bankName: e.bankName ?? "",
    bankAccountIban: e.bankAccountIban ?? "",
    applyTrust: e.applyTrust,
    applyTax: e.applyTax,
    employerPrimacy: e.employerPrimacy,
    isForeignNational: e.isForeignNational,
    residencePermitExpiryDate: isoDateInput(e.residencePermitExpiryDate),
    workplace: e.workplace ?? "",
    qualification: e.qualification ?? "",
    priorWorkExperienceYears: String(e.priorWorkExperienceYears ?? 0),
    badgeCode: e.badgeCode ?? "",
    emergencyContactName: ec?.fullName ?? "",
    emergencyContactPhone: ec?.phone ?? "",
    emergencyContactRelationship: ec?.relationship ?? "",
    internalNotes: e.internalNotes ?? "",
    documentsMissing: e.documentsMissing,
  };
}

function flattenErrors(raw?: Record<string, string[]>): Record<string, string> {
  if (!raw) return {};
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const m = v[0];
    if (m) o[k] = m;
  }
  return o;
}

export function payloadFromValues(v: EmployeeFormValues): Record<string, unknown> {
  return {
    firstName: v.firstName,
    lastName: v.lastName,
    personalId: v.personalId,
    dateOfBirth: v.dateOfBirth || null,
    gender: v.gender || null,
    phone: v.phone || null,
    email: v.email || null,
    addressLine: v.addressLine || null,
    addressCity: v.addressCity || null,
    addressCountry: v.addressCountry || null,
    departmentId: v.departmentId || null,
    jobTitleId: v.jobTitleId,
    jobTitle: v.jobTitle,
    probationMonths: v.probationMonths === "" ? null : Number(v.probationMonths),
    hireDate: v.hireDate,
    // Read on create only; the update path leaves contract terms to the annex flow.
    contractEndDate: v.employmentType === "CONTRACTOR" && v.contractEndDate ? v.contractEndDate : null,
    status: v.status,
    employmentType: v.employmentType,
    workArrangement: v.workArrangement,
    // Për pagë orare, mujorja e ruajtur është vetëm referencë për listat/kontratat:
    // tarifa × orët standarde mujore (javore × 52 ÷ 12). Motori s'e përdor kurrë.
    // Vlen njësoj për kontraktorët me tarifë orare.
    baseSalaryMonthly:
      v.salaryBasis === "HOURLY"
        ? Math.round(
            (v.hourlyRate === "" ? 0 : Number(v.hourlyRate.replace(",", "."))) *
              ((v.weeklyHours === "" ? 40 : Number(v.weeklyHours.replace(",", "."))) * 52 / 12) *
              100,
          ) / 100
        : v.baseSalaryMonthly === ""
          ? 0
          : Number(v.baseSalaryMonthly.replace(",", ".")),
    // Kontraktorët zgjedhin vetë bazën: mujore fikse ose orë — paguhen të plota, pa ndalesa.
    salaryBasis: v.salaryBasis,
    salaryConfidential: v.salaryConfidential,
    hourlyRate: v.hourlyRate === "" ? null : Number(v.hourlyRate.replace(",", ".")),
    weeklyHours: v.weeklyHours === "" ? 40 : Number(v.weeklyHours.replace(",", ".")),
    bankName: v.bankName || null,
    bankAccountIban: v.bankAccountIban || null,
    applyTrust: v.applyTrust,
    applyTax: v.applyTax,
    employerPrimacy: v.employerPrimacy,
    isForeignNational: v.isForeignNational,
    residencePermitExpiryDate: v.residencePermitExpiryDate || null,
    workplace: v.workplace,
    qualification: v.qualification,
    priorWorkExperienceYears: v.priorWorkExperienceYears === "" ? 0 : Number(v.priorWorkExperienceYears),
    badgeCode: v.badgeCode,
    emergencyContactName: v.emergencyContactName,
    emergencyContactPhone: v.emergencyContactPhone,
    emergencyContactRelationship: v.emergencyContactRelationship,
    internalNotes: v.internalNotes || null,
    documentsMissing: v.documentsMissing,
  };
}

export function EmployeeFormSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: EmployeeFormMode;
  employeeId?: string;
  initialDetail?: EmployeeDetailDto | null;
  departments: DepartmentOptionDto[];
  jobTitles: JobTitleOptionDto[];
  /** Called after a save that stays on the page; receives the employee's id. */
  onSuccess?: (employeeId?: string) => void;
  /** Badge time-clock entitlement — hides the badge field for clients without it. */
  timeClockEnabled?: boolean;
  /** Edit only: scroll to this part of the form on open (a profile section's "Ndrysho"). */
  focus?: EmployeeFormFocus | null;
}) {
  const {
    open,
    onOpenChange,
    mode,
    employeeId,
    initialDetail,
    departments,
    jobTitles,
    onSuccess,
    timeClockEnabled = false,
    focus = null,
  } = props;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState<EmployeeFormValues>(defaults);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const canSeeAmounts = useCan("salaries.view");
  const canSetConfidential = useCan("salaries.full");
  const canIssueDocuments = useCan("documents.write");
  const [moreOpen, setMoreOpen] = useState(false);
  const [openContract, setOpenContract] = useState(true);
  const [createdJobTitles, setCreatedJobTitles] = useState<JobTitleOptionDto[]>([]);
  // "≈ neto/orë" nën kutinë e pagës orare — llogaritet nga motori real në server.
  const [netHourlyHint, setNetHourlyHint] = useState<{
    netHourly: string;
    netMonthly: string;
    monthlyHours: string;
  } | null>(null);

  const hourlyEmployee =
    canSeeAmounts && values.employmentType === "EMPLOYEE" && values.salaryBasis === "HOURLY";
  useEffect(() => {
    if (!hourlyEmployee) {
      setNetHourlyHint(null);
      return;
    }
    const rate = Number(values.hourlyRate.replace(",", "."));
    if (!Number.isFinite(rate) || rate <= 0) {
      setNetHourlyHint(null);
      return;
    }
    const timer = setTimeout(() => {
      void previewNetHourlyRateAction({
        hourlyRate: rate,
        weeklyHours: values.weeklyHours === "" ? 40 : Number(values.weeklyHours.replace(",", ".")),
        applyTrust: values.applyTrust,
        applyTax: values.applyTax,
        employerPrimacy: values.employerPrimacy,
      }).then((res) => {
        setNetHourlyHint(res.ok && res.data ? res.data : null);
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [
    hourlyEmployee,
    values.hourlyRate,
    values.weeklyHours,
    values.applyTrust,
    values.applyTax,
    values.employerPrimacy,
  ]);
  const [departmentOptions, setDepartmentOptions] = useState<DepartmentOptionDto[]>(departments);
  const [deptDialogOpen, setDeptDialogOpen] = useState(false);
  const [newDepartmentName, setNewDepartmentName] = useState("");
  const [deptCreatePending, setDeptCreatePending] = useState(false);

  useEffect(() => {
    setDepartmentOptions(departments);
  }, [departments]);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    // Editing shows everything, as it always did; a new hire starts short.
    setMoreOpen(mode === "edit");
    setOpenContract(true);
    if (mode === "edit" && initialDetail) {
      setValues(fromDetail(initialDetail));
    } else {
      setValues(defaults());
    }
  }, [open, mode, initialDetail]);

  useEffect(() => {
    if (!open || !focus) return;
    const timer = window.setTimeout(() => {
      const id = focus === "documents" ? "documents-missing-flag" : `employee-form-${focus}`;
      document
        .getElementById(id)
        ?.scrollIntoView({ behavior: "smooth", block: focus === "documents" ? "center" : "start" });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, focus]);

  const contractorLocks = values.employmentType === "CONTRACTOR";

  useEffect(() => {
    if (!contractorLocks) return;
    setValues((prev) => ({ ...prev, applyTrust: false, applyTax: false }));
  }, [contractorLocks]);

  const clearKey = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const n = { ...prev };
      delete n[key];
      return n;
    });
  };

  /** A new employee's contract is the next thing HR does — offer it right here. */
  const offerContract = mode === "create" && canIssueDocuments && values.employmentType === "EMPLOYEE";

  const handleResult = (result: EmployeeActionResult<{ id: string } | undefined>) => {
    if (!result.ok) {
      const flat = flattenErrors(result.fieldErrors);
      setFieldErrors(flat);
      // `moreOpen` follows the fold through onToggle, so this always opens it,
      // even after the person closed it by hand.
      if (Object.keys(flat).some((k) => FOLDED_FIELD_KEYS.has(k))) setMoreOpen(true);
      const first = Object.values(flat)[0];
      toast.error(first ?? result.error);
      return false;
    }
    const savedId = result.data?.id ?? employeeId;
    toast.success(
      mode === "edit"
        ? "Ndryshimet u ruajtën."
        : values.employmentType === "CONTRACTOR"
          ? "Kontraktori u krijua."
          : "Punonjësi u krijua.",
    );
    onOpenChange(false);
    if (offerContract && openContract && savedId) {
      // The Dokumentet composer, with this employee and a contract preselected.
      router.push(`/dokumentet?category=CONTRACT&employeeId=${encodeURIComponent(savedId)}#dokument-i-ri`);
      return true;
    }
    onSuccess?.(savedId);
    return true;
  };

  const submit = async () => {
    setPending(true);
    setFieldErrors({});
    try {
      const payload = payloadFromValues(values);
      if (mode === "create") {
        const res = await createEmployeeAction(payload);
        handleResult(res);
      } else if (employeeId) {
        const res = await updateEmployeeAction({ employeeId, payload });
        handleResult(res);
      } else {
        toast.error("Mungon ID e punonjësit — mbyllni formularin dhe hapeni përsëri nga lista ose profili.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[EmployeeFormSheet] submit failed:", err);
      toast.error(
        msg.length > 0
          ? `Ruajtja dështoi: ${msg}`
          : "Ruajtja dështoi për një gabim rrjeti ose serveri. Provoni përsëri.",
      );
    } finally {
      setPending(false);
    }
  };

  const departmentSelectOptions = useMemo(
    () =>
      departmentOptions.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      )),
    [departmentOptions],
  );

  /**
   * The company's positions, plus any created in this form, plus — when editing —
   * the employee's own position if it has since been archived, so opening the
   * form does not silently drop it.
   */
  const jobTitleOptions = useMemo(() => {
    const options = [...jobTitles];
    for (const created of createdJobTitles) {
      if (!options.some((o) => o.id === created.id)) options.push(created);
    }
    if (
      mode === "edit" &&
      initialDetail?.jobTitleId &&
      !options.some((jobTitle) => jobTitle.id === initialDetail.jobTitleId)
    ) {
      options.push({
        id: initialDetail.jobTitleId,
        title: initialDetail.jobTitle ?? "Pozitë e arkivuar",
        department: initialDetail.departmentName,
        level: null,
        description: initialDetail.jobDescription ?? "",
        responsibilities: initialDetail.jobResponsibilities,
        requirements: initialDetail.jobRequirements,
        status: initialDetail.jobTitleStatus ?? "ARCHIVED",
      });
    }
    return options;
  }, [createdJobTitles, initialDetail, jobTitles, mode]);

  const handleQuickCreateDepartment = async () => {
    const name = newDepartmentName.trim();
    if (!name) {
      toast.error("Shkruani emrin e departamentit.");
      return;
    }
    setDeptCreatePending(true);
    try {
      const res = await createDepartmentAction({ name });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setDepartmentOptions((prev) => {
        const next = [...prev, { id: res.id, name: res.name }].sort((a, b) =>
          a.name.localeCompare(b.name, "sq"),
        );
        return next;
      });
      setValues((s) => ({ ...s, departmentId: res.id }));
      clearKey("departmentId");
      setNewDepartmentName("");
      setDeptDialogOpen(false);
      toast.success(`Departamenti «${res.name}» u krijua dhe u zgjodh.`);
      router.refresh();
    } finally {
      setDeptCreatePending(false);
    }
  };

  const errClass = (key: string) =>
    cn(fieldErrors[key] && "border-destructive ring-1 ring-destructive/35");

  // Told as they type rather than only on submit — a wrong account number is
  // cheap to fix in the moment and expensive to find later in a payment file.
  const bankAccountLiveError = bankAccountNumberError(values.bankAccountIban);


  return (
    <>
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full max-w-full overflow-y-auto sm:max-w-[600px]">
        <SheetHeader className="border-line px-5 py-3.5">
          <SheetTitle className="font-display text-[17px] font-extrabold tracking-[-0.01em] text-brand-navy">
            {mode === "create"
              ? values.employmentType === "CONTRACTOR"
                ? "Shto kontraktor"
                : "Shto punonjës"
              : `Ndrysho: ${values.firstName} ${values.lastName}`.trim()}
          </SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-5 px-5 pb-0 pt-4">
          {/* What it takes to hire someone. Everything else has a sensible
              default or can wait for the profile, so it sits folded below. */}
          <section className="space-y-2.5" aria-label="Të dhënat kryesore">
            <div className={fieldGrid}>
              <FormField inline label="Emri" required error={fieldErrors.firstName}>
                <Input
                  className={errClass("firstName")}
                  aria-invalid={Boolean(fieldErrors.firstName) || undefined}
                  value={values.firstName}
                  onChange={(e) => {
                    clearKey("firstName");
                    setValues((s) => ({ ...s, firstName: e.target.value }));
                  }}
                  disabled={pending}
                />
              </FormField>
              <FormField inline label="Mbiemri" required error={fieldErrors.lastName}>
                <Input
                  className={errClass("lastName")}
                  aria-invalid={Boolean(fieldErrors.lastName) || undefined}
                  value={values.lastName}
                  onChange={(e) => {
                    clearKey("lastName");
                    setValues((s) => ({ ...s, lastName: e.target.value }));
                  }}
                  disabled={pending}
                />
              </FormField>
              <FormField inline label="Numri personal" required error={fieldErrors.personalId}>
                <Input
                  className={cn("max-w-[200px] tabular-nums", errClass("personalId"))}
                  aria-invalid={Boolean(fieldErrors.personalId) || undefined}
                  value={values.personalId}
                  onChange={(e) => {
                    clearKey("personalId");
                    setValues((s) => ({ ...s, personalId: e.target.value }));
                  }}
                  disabled={pending}
                />
              </FormField>
              <FormField inline label="Lloji i punonjësit" error={fieldErrors.employmentType}>
                <select
                  className={cn(
                    SELECT_CLS,
                    errClass("employmentType"),
                  )}
                  value={values.employmentType}
                  onChange={(e) => {
                    clearKey("employmentType");
                    setValues((s) => ({
                      ...s,
                      employmentType: e.target.value as EmployeeFormValues["employmentType"],
                    }));
                  }}
                  disabled={pending}
                >
                  <option value="EMPLOYEE">Punonjës</option>
                  <option value="CONTRACTOR">Kontraktor</option>
                </select>
              </FormField>
              <FormField inline label="Pozita" required error={fieldErrors.jobTitleId}>
                <JobTitleField
                  options={jobTitleOptions}
                  value={values.jobTitleId}
                  invalid={Boolean(fieldErrors.jobTitleId)}
                  departmentName={departmentOptions.find((d) => d.id === values.departmentId)?.name ?? null}
                  disabled={pending}
                  onChange={(id, title) => {
                    clearKey("jobTitleId");
                    setValues((s) => ({ ...s, jobTitleId: id, jobTitle: title || s.jobTitle }));
                  }}
                  onCreated={(created) => setCreatedJobTitles((prev) => [...prev, created])}
                />
              </FormField>
              <FormField inline label="Departamenti" error={fieldErrors.departmentId}>
                <select
                  className={cn(
                    SELECT_CLS,
                    errClass("departmentId"),
                  )}
                  value={values.departmentId}
                  onChange={(e) => {
                    clearKey("departmentId");
                    setValues((s) => ({ ...s, departmentId: e.target.value }));
                  }}
                  disabled={pending}
                >
                  <option value="">Pa departamenti</option>
                  {departmentSelectOptions}
                </select>
                <div className="mt-2 flex flex-col gap-1">
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto justify-start px-0 text-xs"
                    disabled={pending || deptCreatePending}
                    onClick={() => setDeptDialogOpen(true)}
                  >
                    + Shto departament
                  </Button>
                  {departmentOptions.length === 0 ? (
                    <p className="text-[11.5px] leading-snug text-ink-400">
                      Nuk ka departamente — krijoni një këtu ose te{" "}
                      <Link href="/konfigurime?tab=departamentet" className="text-primary underline-offset-4 hover:underline">
                        Konfigurimet
                      </Link>
                      .
                    </p>
                  ) : null}
                </div>
              </FormField>
              <FormField inline label="Data e punësimit" required error={fieldErrors.hireDate}>
                <Input
                  type="date"
                  className={cn("max-w-[200px]", errClass("hireDate"))}
                  value={values.hireDate}
                  onChange={(e) => {
                    clearKey("hireDate");
                    setValues((s) => ({ ...s, hireDate: e.target.value }));
                  }}
                  disabled={pending}
                />
              </FormField>
              {mode === "create" && values.employmentType === "CONTRACTOR" ? (
                <FormField
                  inline
                  label="Kontrata deri"
                  error={fieldErrors.contractEndDate}
                  hint="Bosh = pa afat. Paralajmërim 60 ditë para skadimit te lista e kontraktorëve."
                >
                  <Input
                    type="date"
                    className={cn("max-w-[200px]", errClass("contractEndDate"))}
                    value={values.contractEndDate}
                    min={values.hireDate || undefined}
                    onChange={(e) => {
                      clearKey("contractEndDate");
                      setValues((s) => ({ ...s, contractEndDate: e.target.value }));
                    }}
                    disabled={pending}
                  />
                </FormField>
              ) : null}
              {/* Compensation is FULL/STANDARD territory. A blind viewer's form
                  sends placeholder values and the server merge discards them —
                  these fields are hidden for honesty, not as the gate. */}
              <div id="employee-form-pay" className="scroll-mt-4" aria-hidden />
              {canSeeAmounts ? (
              <>
              {values.employmentType === "CONTRACTOR" ? (
                <FormField
                    inline
                  label={
                    values.salaryBasis === "HOURLY"
                      ? "Tarifa (€/orë)"
                      : "Pagesa mujore (€)"
                  }
                  required
                  error={
                    values.salaryBasis === "HOURLY"
                      ? fieldErrors.hourlyRate
                      : fieldErrors.baseSalaryMonthly
                  }
                  hint="Kontraktorët nuk deklarohen në ATK: pa tatim, pa Trust. Shuma e vendosur paguhet e plotë."
                >
                  <div className="mb-1.5 inline-flex h-7 items-stretch overflow-hidden rounded-btn border border-line-strong">
                    {(
                      [
                        { key: "MONTHLY" as const, label: "Mujore" },
                        { key: "HOURLY" as const, label: "Orë" },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          clearKey("baseSalaryMonthly");
                          clearKey("hourlyRate");
                          setValues((s) => ({ ...s, salaryBasis: opt.key }));
                        }}
                        className={cn(
                          "px-3 text-[12.5px] font-medium transition-colors [&+&]:border-l [&+&]:border-line-strong",
                          values.salaryBasis === opt.key
                            ? "bg-tone-info-bg font-semibold text-brand-blue"
                            : "bg-white text-ink-500 hover:text-ink-900",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {values.salaryBasis === "HOURLY" ? (
                    <>
                      <Input
                        className={cn("max-w-[200px] tabular-nums", errClass("hourlyRate"))}
                        inputMode="decimal"
                        placeholder="p.sh. 4.50"
                        value={values.hourlyRate}
                        onChange={(e) => {
                          clearKey("hourlyRate");
                          setValues((s) => ({ ...s, hourlyRate: e.target.value }));
                        }}
                        disabled={pending}
                      />
                      <p className="mt-1 text-[11.5px] leading-snug text-ink-400">
                        Paguhet orë × tarifë (+ premium) te payroll-i i kontraktorëve.
                      </p>
                    </>
                  ) : (
                    <>
                      <Input
                        className={cn("max-w-[200px] tabular-nums", errClass("baseSalaryMonthly"))}
                        inputMode="decimal"
                        placeholder="p.sh. 350"
                        value={values.baseSalaryMonthly}
                        onChange={(e) => {
                          clearKey("baseSalaryMonthly");
                          setValues((s) => ({ ...s, baseSalaryMonthly: e.target.value }));
                        }}
                        disabled={pending}
                      />
                      <p className="mt-1 text-[11.5px] leading-snug text-ink-400">
                        Shumë fikse çdo muaj — orët e punuara nuk e ndryshojnë pagesën.
                      </p>
                    </>
                  )}
                </FormField>
              ) : (
                <FormField
                    inline
                  label={values.salaryBasis === "HOURLY" ? "Paga bruto (€/orë)" : "Paga bruto (€)"}
                  required
                  error={
                    values.salaryBasis === "HOURLY"
                      ? fieldErrors.hourlyRate
                      : fieldErrors.baseSalaryMonthly
                  }
                >
                  <div className="mb-1.5 inline-flex h-7 items-stretch overflow-hidden rounded-btn border border-line-strong">
                    {(
                      [
                        { key: "MONTHLY" as const, label: "Mujore" },
                        { key: "HOURLY" as const, label: "Orë" },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          clearKey("baseSalaryMonthly");
                          clearKey("hourlyRate");
                          setValues((s) => ({ ...s, salaryBasis: opt.key }));
                        }}
                        className={cn(
                          "px-3 text-[12.5px] font-medium transition-colors [&+&]:border-l [&+&]:border-line-strong",
                          values.salaryBasis === opt.key
                            ? "bg-tone-info-bg font-semibold text-brand-blue"
                            : "bg-white text-ink-500 hover:text-ink-900",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {values.salaryBasis === "HOURLY" ? (
                    <>
                      <Input
                        className={cn("max-w-[200px] tabular-nums", errClass("hourlyRate"))}
                        inputMode="decimal"
                        placeholder="p.sh. 4.50"
                        value={values.hourlyRate}
                        onChange={(e) => {
                          clearKey("hourlyRate");
                          setValues((s) => ({ ...s, hourlyRate: e.target.value }));
                        }}
                        disabled={pending}
                      />
                      <p className="mt-1 text-[11.5px] leading-snug text-ink-400">
                        {netHourlyHint
                          ? `≈ ${netHourlyHint.netHourly} € neto/orë (≈ ${netHourlyHint.netMonthly} € neto/muaj me ${netHourlyHint.monthlyHours} orë)`
                          : "Paga mujore del nga orët e punuara × tarifa në payroll."}
                      </p>
                    </>
                  ) : (
                    <Input
                      className={cn("max-w-[200px] tabular-nums", errClass("baseSalaryMonthly"))}
                      inputMode="decimal"
                      value={values.baseSalaryMonthly}
                      onChange={(e) => {
                        clearKey("baseSalaryMonthly");
                        setValues((s) => ({ ...s, baseSalaryMonthly: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  )}
                </FormField>
              )}
              {canSetConfidential && values.employmentType === "EMPLOYEE" ? (
                <FormField inline label="Pagë konfidenciale">
                  <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px] text-ink-700">
                    <input
                      type="checkbox"
                      checked={values.salaryConfidential}
                      onChange={(e) =>
                        setValues((s) => ({ ...s, salaryConfidential: e.target.checked }))
                      }
                      disabled={pending}
                      className="h-4 w-4 rounded border-line"
                    />
                    Personel i lartë — paga e dukshme vetëm me qasje të plotë
                  </label>
                </FormField>
              ) : null}
              </>
              ) : null}
              <FormField inline label="Orët javore" required error={fieldErrors.weeklyHours}>
                <Input
                  className={cn("max-w-[100px] tabular-nums", errClass("weeklyHours"))}
                  inputMode="decimal"
                  value={values.weeklyHours}
                  onChange={(e) => {
                    clearKey("weeklyHours");
                    setValues((s) => ({ ...s, weeklyHours: e.target.value }));
                  }}
                  disabled={pending}
                />
              </FormField>
            </div>
          </section>

          <details
            className="group rounded-lg border border-line"
            open={moreOpen}
            onToggle={(e) => setMoreOpen(e.currentTarget.open)}
          >
            <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="flex flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-ink-900">
                  {mode === "create" ? "Më shumë detaje" : "Të dhëna të tjera"}
                </span>
                {mode === "create" ? (
                  <span className="text-[12px] text-ink-500">
                    Adresa, kontakti, banka, tatimi. Mund të plotësohen edhe më vonë te profili.
                  </span>
                ) : null}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-400 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="flex flex-col gap-6 border-t border-line px-4 pb-4 pt-4">
              <section className="space-y-2.5">
                <h3 className={SECTION_TITLE}>Të dhënat personale</h3>
                <div className={fieldGrid}>
                  <FormField inline label="Data e lindjes" error={fieldErrors.dateOfBirth}>
                    <Input
                      type="date"
                      className={cn("max-w-[200px]", errClass("dateOfBirth"))}
                      value={values.dateOfBirth}
                      onChange={(e) => {
                        clearKey("dateOfBirth");
                        setValues((s) => ({ ...s, dateOfBirth: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Gjinia" error={fieldErrors.gender}>
                    <select
                      className={cn(
                        SELECT_CLS,
                        errClass("gender"),
                      )}
                      value={values.gender}
                      onChange={(e) => {
                        clearKey("gender");
                        setValues((s) => ({ ...s, gender: e.target.value }));
                      }}
                      disabled={pending}
                    >
                      <option value="">—</option>
                      {GENDER_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField inline label="Telefoni" error={fieldErrors.phone}>
                    <Input
                      className={errClass("phone")}
                      value={values.phone}
                      onChange={(e) => {
                        clearKey("phone");
                        setValues((s) => ({ ...s, phone: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Email" error={fieldErrors.email}>
                    <Input
                      type="email"
                      className={errClass("email")}
                      value={values.email}
                      onChange={(e) => {
                        clearKey("email");
                        setValues((s) => ({ ...s, email: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Adresa" error={fieldErrors.addressLine}>
                    <Input
                      className={errClass("addressLine")}
                      value={values.addressLine}
                      onChange={(e) => {
                        clearKey("addressLine");
                        setValues((s) => ({ ...s, addressLine: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Qyteti" error={fieldErrors.addressCity}>
                    <Input
                      className={errClass("addressCity")}
                      value={values.addressCity}
                      onChange={(e) => {
                        clearKey("addressCity");
                        setValues((s) => ({ ...s, addressCity: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                </div>
              </section>

              <section id="employee-form-employment" className="scroll-mt-4 space-y-2.5">
                <h3 className={SECTION_TITLE}>Punësimi</h3>
                <div className={fieldGrid}>
                  <FormField inline label="Muaj pune praktike" error={fieldErrors.probationMonths}>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className={cn("tabular-nums", errClass("probationMonths"))}
                      value={values.probationMonths}
                      onChange={(e) => {
                        clearKey("probationMonths");
                        setValues((s) => ({ ...s, probationMonths: e.target.value }));
                      }}
                      disabled={pending}
                      placeholder="p.sh. 3"
                    />
                  </FormField>
                  <FormField inline label="Statusi" error={fieldErrors.status}>
                    {initialDetail?.status === "TERMINATED" ? (
                      <>
                        {/* The service pins a terminated status regardless of what the
                            form sends; showing an editable select would be a lie. */}
                        <div className="flex h-8 w-full items-center rounded-btn border border-line bg-fill-faint px-2 text-[13px] text-ink-500">
                          I larguar
                        </div>
                        <p className="mt-1 text-[11.5px] text-ink-400">
                          Statusi ndryshohet vetëm me &quot;Rikthe në punë&quot; te profili.
                        </p>
                      </>
                    ) : (
                      <select
                        className={cn(
                          SELECT_CLS,
                          errClass("status"),
                        )}
                        value={values.status}
                        onChange={(e) => {
                          clearKey("status");
                          setValues((s) => ({
                            ...s,
                            status: e.target.value as EmployeeFormValues["status"],
                          }));
                        }}
                        disabled={pending}
                      >
                        <option value="ACTIVE">Aktiv</option>
                        <option value="INACTIVE">Jo aktiv</option>
                        <option value="ON_LEAVE">Në pushim</option>
                        <option value="SUSPENDED">Pezulluar</option>
                      </select>
                    )}
                  </FormField>
                  <FormField inline label="Lloji i punës" error={fieldErrors.workArrangement}>
                    <select
                      className={cn(
                        SELECT_CLS,
                        errClass("workArrangement"),
                      )}
                      value={values.workArrangement}
                      onChange={(e) => {
                        clearKey("workArrangement");
                        setValues((s) => ({
                          ...s,
                          workArrangement: e.target.value as EmployeeFormValues["workArrangement"],
                        }));
                      }}
                      disabled={pending}
                    >
                      {Object.entries(WORK_ARRANGEMENT_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField inline label="Vendi i punës" error={fieldErrors.workplace}>
                    <Input
                      className={errClass("workplace")}
                      value={values.workplace}
                      placeholder="Bosh = selia e kompanisë"
                      onChange={(e) => {
                        clearKey("workplace");
                        setValues((s) => ({ ...s, workplace: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Kualifikimi" error={fieldErrors.qualification}>
                    <Input
                      className={errClass("qualification")}
                      value={values.qualification}
                      placeholder="p.sh. Bachelor Ekonomik"
                      onChange={(e) => {
                        clearKey("qualification");
                        setValues((s) => ({ ...s, qualification: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField
                    inline
                    label="Përvoja para kësaj kompanie (vite)"
                    hint="Neni 37.2: +1 ditë pushimi vjetor për çdo 5 vjet përvojë totale pune. Vërtetohet me vërtetim përvoje ose Trust."
                    error={fieldErrors.priorWorkExperienceYears}
                  >
                    <Input
                      className={cn("tabular-nums", errClass("priorWorkExperienceYears"))}
                      inputMode="numeric"
                      value={values.priorWorkExperienceYears}
                      onChange={(e) => {
                        clearKey("priorWorkExperienceYears");
                        setValues((s) => ({ ...s, priorWorkExperienceYears: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  {timeClockEnabled ? (
                    <FormField inline label="Kodi i kartelës" error={fieldErrors.badgeCode}>
                      <Input
                        className={errClass("badgeCode")}
                        value={values.badgeCode}
                        placeholder="Skanoni kartelën ose shkruani numrin"
                        onChange={(e) => {
                          clearKey("badgeCode");
                          setValues((s) => ({ ...s, badgeCode: e.target.value }));
                        }}
                        disabled={pending}
                      />
                    </FormField>
                  ) : null}
                </div>
              </section>

              <section id="employee-form-bank" className="scroll-mt-4 space-y-2.5">
                <h3 className={SECTION_TITLE}>Banka dhe tatimi</h3>
                <div className={fieldGrid}>
                  <FormField inline label="Banka" error={fieldErrors.bankName}>
                    <select
                      className={cn(
                        SELECT_CLS,
                        errClass("bankName"),
                      )}
                      value={values.bankName}
                      onChange={(e) => {
                        clearKey("bankName");
                        setValues((s) => ({ ...s, bankName: e.target.value }));
                      }}
                      disabled={pending}
                    >
                      <option value="">—</option>
                      {/*
                        Whatever this employee already had, when it predates the list
                        — free text produced "RBKO", "PCB" and "Raiffeisen Bank" for
                        two banks. Kept selectable so opening the form does not
                        quietly rewrite it; picking a real bank replaces it.
                      */}
                      {values.bankName && !isKnownKosovoBank(values.bankName) ? (
                        <option value={values.bankName}>{values.bankName} (e vjetër)</option>
                      ) : null}
                      {KOSOVO_BANKS.map((b) => (
                        <option key={b.code} value={b.code} title={b.officialName}>
                          {b.code}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField
                    inline
                    label="Numri i llogarisë"
                    hint="16 shifra."
                    error={fieldErrors.bankAccountIban ?? bankAccountLiveError}
                  >
                    <Input
                      className={cn(
                        "font-mono text-xs",
                        errClass("bankAccountIban"),
                        bankAccountLiveError ? "border-destructive" : "",
                      )}
                      value={values.bankAccountIban}
                      placeholder="p.sh. 1234567890123456"
                      inputMode="numeric"
                      aria-invalid={Boolean(fieldErrors.bankAccountIban ?? bankAccountLiveError)}
                      onChange={(e) => {
                        clearKey("bankAccountIban");
                        setValues((s) => ({ ...s, bankAccountIban: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <div className="flex flex-col gap-3 rounded-btn border border-line bg-fill-faint p-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <Label>Shtetas i huaj</Label>
                        <p className="text-[11.5px] leading-snug text-ink-400">
                          Me leje qëndrimi të përkohshëm — i përjashtuar nga Trusti; tatimi aplikohet
                          (Ligji 04/L-101).
                        </p>
                      </div>
                      <Switch
                        checked={values.isForeignNational}
                        disabled={pending}
                        onCheckedChange={(v) =>
                          // One-shot: enabling the flag switches Trust off, but HR may
                          // re-enable it afterwards (voluntary contributions are legal).
                          setValues((s) => ({
                            ...s,
                            isForeignNational: v,
                            applyTrust: v ? false : s.applyTrust,
                          }))
                        }
                      />
                    </div>
                    {values.isForeignNational ? (
                      <div className="flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <Label htmlFor="residence-permit-expiry">Skadimi i lejes së qëndrimit</Label>
                          <p className="text-[11.5px] leading-snug text-ink-400">
                            Paneli ju njofton para skadimit.
                          </p>
                        </div>
                        <Input
                          id="residence-permit-expiry"
                          type="date"
                          className="w-44"
                          value={values.residencePermitExpiryDate}
                          onChange={(e) =>
                            setValues((s) => ({ ...s, residencePermitExpiryDate: e.target.value }))
                          }
                          disabled={pending}
                        />
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <Label>Apliko Trustin</Label>
                        <p className="text-[11.5px] leading-snug text-ink-400">
                          Kontraktorët: gjithmonë jo. Shtetasit e huaj: jo, përveç kontributit vullnetar.
                        </p>
                      </div>
                      <Switch
                        checked={values.applyTrust}
                        disabled={pending || contractorLocks}
                        onCheckedChange={(v) => setValues((s) => ({ ...s, applyTrust: v }))}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <Label>Apliko tatimin</Label>
                        <p className="text-[11.5px] leading-snug text-ink-400">Kontraktorët: gjithmonë jo.</p>
                      </div>
                      <Switch
                        checked={values.applyTax}
                        disabled={pending || contractorLocks}
                        onCheckedChange={(v) => setValues((s) => ({ ...s, applyTax: v }))}
                      />
                    </div>
                    <div
                      className={cn(
                        "flex items-center justify-between gap-4",
                        // Primacy only ever picks a PIT rate, and a contractor never
                        // reaches the tax step — leaving it live would invite a choice
                        // that changes nothing.
                        contractorLocks && "opacity-55",
                      )}
                    >
                      <div className="space-y-1">
                        <Label htmlFor="employer-primacy">Punësim</Label>
                        <p className="text-[11.5px] leading-snug text-ink-400">
                          {contractorLocks
                            ? "Nuk aplikohet për kontraktorët — pa tatim, pa normë primare a sekondare."
                            : "Sekondar = tatim me normë fikse te ky punëdhënës (Ligji mbi TAP). Vetë punonjësi mban përgjegjësinë ta deklarojë saktë."}
                        </p>
                      </div>
                      <select
                        id="employer-primacy"
                        className="flex h-8 w-40 shrink-0 rounded-btn border border-line-strong bg-white px-2 text-[13px] transition-colors focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25 disabled:cursor-not-allowed disabled:opacity-70"
                        value={values.employerPrimacy}
                        disabled={pending || contractorLocks}
                        onChange={(e) =>
                          setValues((s) => ({
                            ...s,
                            employerPrimacy: e.target.value as EmployeeFormValues["employerPrimacy"],
                          }))
                        }
                      >
                        <option value="PRIMARY">Primar</option>
                        <option value="SECONDARY">Sekondar</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className={SECTION_TITLE}>Kontakti emergjent</h3>
                <div className={fieldGrid}>
                  <FormField inline label="Emri" error={fieldErrors.emergencyContactName}>
                    <Input
                      className={errClass("emergencyContactName")}
                      value={values.emergencyContactName}
                      onChange={(e) => {
                        clearKey("emergencyContactName");
                        setValues((s) => ({ ...s, emergencyContactName: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField inline label="Telefoni" error={fieldErrors.emergencyContactPhone}>
                    <Input
                      className={errClass("emergencyContactPhone")}
                      value={values.emergencyContactPhone}
                      onChange={(e) => {
                        clearKey("emergencyContactPhone");
                        setValues((s) => ({ ...s, emergencyContactPhone: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <FormField
                    inline
                    label="Raporti familjar"
                    error={fieldErrors.emergencyContactRelationship}
                  >
                    <Input
                      className={errClass("emergencyContactRelationship")}
                      value={values.emergencyContactRelationship}
                      onChange={(e) => {
                        clearKey("emergencyContactRelationship");
                        setValues((s) => ({ ...s, emergencyContactRelationship: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className={SECTION_TITLE}>Shtesë</h3>
                <FormStack className="max-w-none gap-4">
                  <FormField inline label="Shënime të brendshme" error={fieldErrors.internalNotes}>
                    <textarea
                      className={cn(
                        "min-h-[72px] w-full rounded-btn border border-line-strong bg-white px-2 py-1.5 text-[13px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25",
                        errClass("internalNotes"),
                      )}
                      value={values.internalNotes}
                      onChange={(e) => {
                        clearKey("internalNotes");
                        setValues((s) => ({ ...s, internalNotes: e.target.value }));
                      }}
                      disabled={pending}
                    />
                  </FormField>
                  <div id="documents-missing-flag" className="flex items-center justify-between gap-3 rounded-btn border border-line bg-fill-faint px-3 py-2">
                    <div className="space-y-0.5">
                      <Label className="text-[13px] text-ink-900">Dokumente mungojnë</Label>
                      <p className="text-[11.5px] text-ink-500">Për gjurmueshmëri HR — jo payroll.</p>
                    </div>
                    <Switch
                      checked={values.documentsMissing}
                      disabled={pending}
                      onCheckedChange={(v) => setValues((s) => ({ ...s, documentsMissing: v }))}
                    />
                  </div>
                </FormStack>
              </section>
            </div>
          </details>

          {offerContract ? (
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-700">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-brand-blue"
                checked={openContract}
                onChange={(e) => setOpenContract(e.target.checked)}
                disabled={pending}
              />
              Pas ruajtjes, lësho kontratën e punës
            </label>
          ) : null}

          <div className="sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-line bg-white px-5 py-2.5">
            <span className="hidden text-[11.5px] text-ink-400 sm:inline">
              Fushat me <span className="text-tone-danger-fg">*</span> janë të detyrueshme
            </span>
            <div className="ml-auto flex gap-1.5">
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
                Anulo
              </Button>
              <Button type="button" disabled={pending} onClick={() => void submit()}>
                {pending
                  ? "Duke ruajtur…"
                  : mode === "edit"
                    ? "Ruaj ndryshimet"
                    : values.employmentType === "CONTRACTOR"
                      ? "Ruaj kontraktorin"
                      : offerContract && openContract
                        ? "Ruaj dhe hap kontratën"
                        : "Ruaj punonjësin"}
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>

    <Dialog open={deptDialogOpen} onOpenChange={setDeptDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Shto departament</DialogTitle>
          <DialogDescription>
            Departamenti do të jetë i disponueshëm për të gjithë punonjësit e kompanisë.
          </DialogDescription>
        </DialogHeader>
        <FormField label="Emri i departamentit">
          <Input
            value={newDepartmentName}
            onChange={(e) => setNewDepartmentName(e.target.value)}
            placeholder="p.sh. Financa"
            disabled={deptCreatePending}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleQuickCreateDepartment();
              }
            }}
          />
        </FormField>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={deptCreatePending} onClick={() => setDeptDialogOpen(false)}>
            Anulo
          </Button>
          <Button type="button" disabled={deptCreatePending} onClick={() => void handleQuickCreateDepartment()}>
            {deptCreatePending ? "Duke ruajtur…" : "Krijo departament"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
