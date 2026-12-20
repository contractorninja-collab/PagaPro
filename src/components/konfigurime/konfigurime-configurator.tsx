"use client";

import { ImagePlus, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  dirtySections,
  isSavableSection,
  mergeSectionConfiguration,
  type SavableSection,
} from "@/modules/konfigurime/helpers/settings-sections";
import { toast } from "sonner";
import { useCan } from "@/components/layout/capability-provider";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { FormField } from "@/components/patterns/form-stack";
import { HolidaySettingsPanel } from "@/components/konfigurime/holiday-settings-panel";
import { LeaveMonthlyAccrualPanel } from "@/components/konfigurime/leave-monthly-accrual-panel";
import { KonfigurimePageSkeleton } from "@/components/konfigurime/konfigurime-skeleton";
import { SetupWizardCard } from "@/components/konfigurime/setup/setup-wizard-card";
import { CompanyReadinessBar } from "@/components/konfigurime/setup/company-readiness-bar";
import { companyReadiness } from "@/modules/konfigurime/setup/company-readiness";
import { DepartmentsSettingsPanel } from "@/modules/departments/components/departments-settings-panel";
import { RestDaysPanel } from "@/components/konfigurime/rest-days-panel";
import { CompanyUsersPanel } from "@/components/konfigurime/company-users-panel";
import { JobTitlesSettingsPanel } from "@/modules/job-titles/components/job-titles-settings-panel";
import type { KonfigurimeTabId } from "@/components/konfigurime/konfigurime-tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/konfigurime/settings-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, randomClientId } from "@/lib/utils";
import { useKonfigurimeSave } from "@/modules/konfigurime/hooks/use-konfigurime-save";
import {
  mergeEmployeeOptions,
  applyServerChanges,
  representativesMatch,
} from "@/modules/konfigurime/helpers/merge-server-state";
import { setLeaveTenureBonusAction } from "@/modules/konfigurime/actions/leave-policy-actions";
import type { SaveKonfigurimeResult } from "@/modules/konfigurime/actions/save-konfigurime";
import type { KonfigurimePageDto, KonfigurimeRepresentativeDto } from "@/modules/konfigurime/services/konfigurime-service";

const fieldGrid = "grid max-w-[760px] grid-cols-1 gap-3";

/** Settings navigation: grouped like Stripe's, a flat tab list underneath. */
const NAV_GROUPS: Array<{ label: string; items: Array<{ id: KonfigurimeTabId; label: string }> }> = [
  {
    label: "Kompania",
    items: [
      { id: "kompania", label: "Të dhënat" },
      { id: "autorizuari", label: "Personi i autorizuar" },
      { id: "dokumentet", label: "Logoja & dosja" },
      { id: "perdoruesit", label: "Përdoruesit" },
    ],
  },
  {
    label: "Organizimi",
    items: [
      { id: "departamentet", label: "Departamentet" },
      { id: "pozitat", label: "Pozitat" },
    ],
  },
  {
    label: "Politikat",
    items: [
      { id: "pagat", label: "Pagat" },
      { id: "pushimet", label: "Pushimet" },
      { id: "festat", label: "Festat" },
    ],
  },
  { label: "Sistemi", items: [{ id: "njoftimet", label: "Njoftimet" }] },
];

const SECTION_LABEL: Record<SavableSection, string> = {
  kompania: "Të dhënat",
  autorizuari: "Personi i autorizuar",
  dokumentet: "Logoja & dosja",
  pagat: "Pagat",
  pushimet: "Pushimet",
  njoftimet: "Njoftimet",
};

const NAV_TRIGGER =
  "h-8 px-1 md:mb-0 md:h-7 md:w-full md:justify-start md:rounded-btn md:border-b-0 md:px-2.5 md:py-0 md:font-normal md:data-[state=active]:bg-fill md:data-[state=active]:font-medium";

/**
 * Lets the setup card drive the same save as the main button without
 * duplicating the payload builder.
 */
export interface KonfigurimeSubmitOverrides {
  /** Bypasses `reps` state — React batching makes set-then-submit unsafe. */
  representativeEmployeeIds?: string[];
  /**
   * Configuration values to save instead of current state. The setup card uses
   * this for fields it suggests a default for: seeding those into state from a
   * child effect does not survive, because child effects run *before* the
   * parent effect that resets state from `initial`.
   */
  configuration?: Partial<KonfigurimePageDto["configuration"]>;
  logoFile?: File | null;
  removeLogo?: boolean;
  /** Wizard steps advance their own mirror; only the last one refreshes. */
  skipRouterRefresh?: boolean;
  /** The card reports its own progress; a toast per step would be noise. */
  silentSuccess?: boolean;
  /**
   * Save only this section: its fields from the draft, everything else as
   * stored. Omitted (setup card): the whole form, as before.
   */
  section?: SavableSection;
}

type RepDraft = KonfigurimeRepresentativeDto & { rowKey: string };

function assignRepresentativeRowKeys(list: KonfigurimeRepresentativeDto[]): RepDraft[] {
  return list.map((r) => ({ ...r, rowKey: r.id ?? randomClientId() }));
}

function flattenKonfigurimeFieldErrors(raw?: Record<string, string[]>): Record<string, string> {
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const [k, messages] of Object.entries(raw)) {
    const msg = messages[0];
    if (msg) out[k] = msg;
  }
  return out;
}

function tabForKonfigurimePath(path: string): KonfigurimeTabId {
  if (path === "representatives" || path.startsWith("representatives.")) return "autorizuari";
  if (path === "company" || path.startsWith("company.")) return "kompania";
  if (path.startsWith("configuration.")) {
    const tail = path.slice("configuration.".length);
    if (
      tail.startsWith("minimumSalary") ||
      tail.startsWith("trustContribution") ||
      tail.startsWith("standardWeekly")
    ) {
      return "pagat";
    }
    if (
      tail.startsWith("contractReference") ||
      tail.startsWith("payrollPdf") ||
      tail.startsWith("generalDocument")
    ) {
      return "dokumentet";
    }
    if (
      tail.startsWith("annualLeave") ||
      tail.startsWith("personalLeave") ||
      tail.startsWith("medicalLeave")
    ) {
      return "pushimet";
    }
    if (tail.startsWith("notify")) return "njoftimet";
  }
  return "kompania";
}

function parseOptionalNumber(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function NotificationToggle({
  id,
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  title: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-[13px] font-medium leading-snug text-ink-900">
          {title}
        </Label>
        {description ? <p className="text-[12px] text-ink-500">{description}</p> : null}
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className="shrink-0"
      />
    </div>
  );
}

export function KonfigurimeConfigurator({
  initial,
  className,
  initialTab = "kompania",
}: {
  initial: KonfigurimePageDto;
  className?: string;
  initialTab?: KonfigurimeTabId;
}) {
  const router = useRouter();
  const { pending, submit } = useKonfigurimeSave();
  /**
   * `pending` means a save is in flight; `locked` adds "or this member may not
   * change company settings". Every control in this form already carried
   * disabled={locked}, so one derived name covers all of them rather than
   * twenty-six separate conditions.
   */
  const canWriteSettings = useCan("company.settings");
  const canWriteEmployees = useCan("employees.write");
  const locked = pending || !canWriteSettings;
  const [mounted, setMounted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<KonfigurimeTabId>(initialTab);
  const tabListRef = useRef<HTMLDivElement>(null);
  // On phones the section list is one horizontally scrolling row. Opening a
  // later section (?tab=festat, or a jump from the setup card) left the active
  // tab off-screen, so nothing looked selected. Scroll the row only — never the
  // page — and only when the row actually overflows (desktop is a sidebar).
  useEffect(() => {
    const list = tabListRef.current;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const active = list.querySelector<HTMLElement>('[data-state="active"]');
    if (!active) return;
    const left = active.offsetLeft - list.offsetLeft;
    const right = left + active.offsetWidth;
    if (left < list.scrollLeft || right > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = Math.max(0, left - 16);
    }
  }, [activeTab, mounted]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldErrorsByPrefix = useCallback((prefix: string) => {
    setFieldErrors((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const k of Object.keys(next)) {
        if (k === prefix || k.startsWith(`${prefix}.`)) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const clearFieldErrorKey = useCallback((key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const [company, setCompany] = useState(initial.company);
  const [cfg, setCfg] = useState(initial.configuration);
  const [reps, setReps] = useState<RepDraft[]>(() => assignRepresentativeRowKeys(initial.representatives));
  // The wizard creates employees without a refresh, so the signer dropdown
  // cannot read `initial.employees` — it would stay empty for a new company.
  const [employeeOptions, setEmployeeOptions] = useState(() => initial.employees);
  const [companyLogoFile, setCompanyLogoFile] = useState<File | null>(null);
  const [companyLogoPreview, setCompanyLogoPreview] = useState<string | null>(null);
  const [removeCompanyLogo, setRemoveCompanyLogo] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const lastServerRef = useRef(initial);
  useEffect(() => {
    const lastServer = lastServerRef.current;
    if (initial === lastServer) return; // mount: state was seeded from this already
    lastServerRef.current = initial;

    // A different company is never a merge — carrying one client's half-typed
    // address into another's form would be a data leak, not a convenience.
    // Switching companies reloads the page today; this does not depend on that.
    if (initial.companyId !== lastServer.companyId) {
      setCompany(initial.company);
      setCfg(initial.configuration);
      setReps(assignRepresentativeRowKeys(initial.representatives));
      setEmployeeOptions(initial.employees);
      setCompanyLogoFile(null);
      setCompanyLogoPreview(null);
      setRemoveCompanyLogo(false);
      setFieldErrors({});
      setFormError(null);
      return;
    }

    setCompany((cur) => applyServerChanges(cur, lastServer.company, initial.company));
    setCfg((cur) => applyServerChanges(cur, lastServer.configuration, initial.configuration));
    setReps((cur) =>
      representativesMatch(cur, lastServer.representatives)
        ? assignRepresentativeRowKeys(initial.representatives)
        : cur,
    );
    setEmployeeOptions((cur) => mergeEmployeeOptions(cur, initial.employees));
    // A staged logo, a pending removal and the current errors are all local
    // intent that no server round-trip should silently cancel; the save path
    // clears them itself once it succeeds.
  }, [initial]);

  useEffect(() => {
    if (!companyLogoFile) return;
    const url = URL.createObjectURL(companyLogoFile);
    setCompanyLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [companyLogoFile]);

  const fixPayloadRepresentativeKeys = () =>
    reps.map((r) => ({
      employeeId: r.employeeId ?? "",
      signatureStorageKey: r.signatureStorageKey ?? null,
      stampStorageKey: r.stampStorageKey ?? null,
    }));

  /** Assets already on file for this person, so an id-only override keeps them. */
  const pickRepresentativeAssets = (employeeId: string) => {
    const existing = reps.find((r) => r.employeeId === employeeId);
    return {
      signatureStorageKey: existing?.signatureStorageKey ?? null,
      stampStorageKey: existing?.stampStorageKey ?? null,
    };
  };

  const submitKonfigurime = async (
    overrides?: KonfigurimeSubmitOverrides,
  ): Promise<SaveKonfigurimeResult> => {
    setFormError(null);
    setFieldErrors({});

    // The setup card selects a representative and saves in one go. React
    // batches state updates, so `reps` would still be stale here — the caller
    // passes the id explicitly rather than hoping the re-render landed first.
    const representatives =
      overrides?.representativeEmployeeIds !== undefined
        ? overrides.representativeEmployeeIds.map((employeeId) => ({
            employeeId,
            // Keep whatever this person already had — rebuilding the row from
            // the id alone would blank their signature and stamp keys.
            ...pickRepresentativeAssets(employeeId),
          }))
        : fixPayloadRepresentativeKeys();

    const logoFile = overrides?.logoFile !== undefined ? overrides.logoFile : companyLogoFile;
    const removeLogo = overrides?.removeLogo !== undefined ? overrides.removeLogo : removeCompanyLogo;

    // Same reason as the representatives override, plus one of its own: the
    // setup card suggests defaults for fields the client never types into, and
    // seeding those into `cfg` from the card's own effect does not survive —
    // child effects run before the parent effect below that resets from `initial`.
    const section = overrides?.section;
    const cfgDraft = overrides?.configuration ? { ...cfg, ...overrides.configuration } : cfg;
    const cfgOut = section ? mergeSectionConfiguration(section, initial.configuration, cfgDraft) : cfgDraft;
    const companyOut = section && section !== "kompania" ? initial.company : company;
    // Other sections send the signers as stored; a company with none yet sends
    // none, which the server accepts for every section but this one.
    const representativesOut =
      section && section !== "autorizuari"
        ? initial.representatives
            .filter((r) => r.employeeId)
            .map((r) => ({
              employeeId: r.employeeId ?? "",
              signatureStorageKey: r.signatureStorageKey ?? null,
              stampStorageKey: r.stampStorageKey ?? null,
            }))
        : representatives;
    const logoOut = section && section !== "dokumentet" ? null : logoFile;
    const removeLogoOut = section && section !== "dokumentet" ? false : removeLogo;

    const payload = {
      companyLogoStorageKey: removeLogoOut ? null : initial.companyLogoStorageKey,
      company: {
        legalName: companyOut.legalName,
        fiscalNumber: companyOut.fiscalNumber,
        addressLine: companyOut.addressLine,
        email: companyOut.email,
        phone: companyOut.phone,
        website: companyOut.website,
      },
      representatives: representativesOut,
      configuration: {
        minimumSalaryCurrent: parseOptionalNumber(cfgOut.minimumSalaryCurrent),
        minimumSalaryFromJuly1: parseOptionalNumber(cfgOut.minimumSalaryFromJuly1),
        trustContributionPercent: parseOptionalNumber(cfgOut.trustContributionPercent),
        standardWeeklyHours: parseOptionalNumber(cfgOut.standardWeeklyHours),
        contractReferencePrefix: cfgOut.contractReferencePrefix,
        payrollPdfPrefix: cfgOut.payrollPdfPrefix,
        generalDocumentPrefix: cfgOut.generalDocumentPrefix,
        annualLeaveDaysDefault: parseOptionalNumber(cfgOut.annualLeaveDaysDefault),
        personalLeaveDaysDefault: parseOptionalNumber(cfgOut.personalLeaveDaysDefault),
        medicalLeaveDaysDefault: parseOptionalNumber(cfgOut.medicalLeaveDaysDefault),
        workingDaysPerWeek: parseOptionalNumber(cfgOut.workingDaysPerWeek),
        annualLeaveAccrualMode: cfgOut.annualLeaveAccrualMode,
        annualLeaveRoundingMode: cfgOut.annualLeaveRoundingMode,
        allowNegativeAnnualLeaveBalance: cfgOut.allowNegativeAnnualLeaveBalance,
        medicalLeavePolicyNote: cfgOut.medicalLeavePolicyNote,
        notifyContractExpiring: cfgOut.notifyContractExpiring,
        notifyPayrollReminders: cfgOut.notifyPayrollReminders,
        notifyLeaveApprovals: cfgOut.notifyLeaveApprovals,
        notifyEmployeeWarnings: cfgOut.notifyEmployeeWarnings,
        requireMedicalCertificate: cfgOut.requireMedicalCertificate,
      },
    };

    const fd = new FormData();
    fd.append("payload", JSON.stringify(payload));
    if (section) fd.append("section", section);
    if (logoOut) fd.append("company_logo", logoOut);
    fd.append("remove_company_logo", String(removeLogoOut));

    try {
      const result = await submit(fd);
      if (!result.ok) {
        setFormError(result.error);
        const flat = flattenKonfigurimeFieldErrors(result.fieldErrors);
        setFieldErrors(flat);
        const firstPath = Object.keys(flat)[0];
        if (firstPath) setActiveTab(tabForKonfigurimePath(firstPath));
        toast.error((firstPath && flat[firstPath]) || result.error);
        return result;
      }
      if (!overrides?.silentSuccess) {
        toast.success(section ? `«${SECTION_LABEL[section]}» u ruajt.` : "Konfigurimet u ruajtën me sukses.");
      }
      if (!section || section === "dokumentet") {
        setCompanyLogoFile(null);
        setCompanyLogoPreview(null);
      }
      // `removeCompanyLogo` is deliberately left alone: clearing it here fires
      // before the refresh that nulls `initial.companyLogoStorageKey`, so the
      // logo box and its delete button flash back for a beat as if the removal
      // had failed. Once the refresh lands there is no key left to remove, and
      // staging a new upload clears the flag itself.
      /**
       * The effect keyed on `initial` resets company/cfg/reps and drops a
       * staged logo. Mid-wizard that would wipe what the client is typing, so
       * the setup card advances its own mirror and refreshes once at the end.
       */
      if (!overrides?.skipRouterRefresh) router.refresh();
      return result;
    } catch {
      toast.error("Gabim papritur gjatë ruajtjes.");
      setFormError("Gabim papritur gjatë ruajtjes.");
      return { ok: false, error: "Gabim papritur gjatë ruajtjes." };
    }
  };

  const activeSection = isSavableSection(activeTab) ? activeTab : null;
  const dirty = useMemo(
    () =>
      dirtySections(
        {
          company: initial.company,
          configuration: initial.configuration,
          representativeIds: initial.representatives.map((r) => r.employeeId ?? null),
          logoChanged: false,
        },
        {
          company,
          configuration: cfg,
          representativeIds: reps.map((r) => r.employeeId ?? null),
          logoChanged: companyLogoFile != null || (removeCompanyLogo && initial.companyLogoStorageKey != null),
        },
      ),
    [initial, company, cfg, reps, companyLogoFile, removeCompanyLogo],
  );
  const canSaveSection = activeSection != null && dirty.has(activeSection) && !locked;
  // Saved state only: a half-typed NUI is not "done" until it is saved.
  const readiness = useMemo(() => companyReadiness(initial), [initial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSection) return;
    await submitKonfigurime({ section: activeSection });
  };

  const patchRep = (rowKey: string, patch: Partial<KonfigurimeRepresentativeDto>) => {
    setReps((prev) => prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));
  };

  const addRep = () => {
    clearFieldErrorKey("representatives");
    setReps((prev) => [
      ...prev,
      {
        rowKey: randomClientId(),
        employeeId: null,
        fullName: "",
        position: null,
        signatureStorageKey: null,
        stampStorageKey: null,
      },
    ]);
  };

  const removeRep = (idx: number) => {
    const victim = reps[idx];
    if (!victim || reps.length <= 1) return;
    clearFieldErrorsByPrefix("representatives");
    setReps((prev) => prev.filter((r) => r.rowKey !== victim.rowKey));
  };

  if (!mounted) {
    return <KonfigurimePageSkeleton />;
  }

  return (
    <>
      <AppSubBar
        flush
        title="Konfigurimet"
        description="Parametrat e kompanisë aktive — vlejnë vetëm për të."
        actions={
          <div className="flex flex-col items-end gap-1">
            {activeSection ? (
              <Button
                type="submit"
                form="konfigurime-form"
                className="hidden md:inline-flex"
                disabled={!canSaveSection}
              >
                {pending ? "Duke ruajtur…" : `Ruaj «${SECTION_LABEL[activeSection]}»`}
              </Button>
            ) : null}
            {formError ? (
              <p className="max-w-xs text-right text-[11.5px] font-medium text-tone-danger-fg" role="alert">
                {formError}
              </p>
            ) : null}
          </div>
        }
      />
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as KonfigurimeTabId)}
        orientation="vertical"
        className="pt-4 md:grid md:grid-cols-[180px_minmax(0,1fr)] md:items-start md:gap-6"
      >
        <TabsList
          ref={tabListRef}
          aria-label="Seksionet e konfigurimeve"
          className="-mx-4 mb-3 flex w-[calc(100%+2rem)] max-w-none gap-4 px-4 md:sticky md:top-[60px] md:mx-0 md:mb-0 md:w-full md:flex-col md:items-stretch md:gap-0 md:border-b-0 md:px-0"
        >
          {NAV_GROUPS.map((group, gi) => (
            <div key={group.label} className="contents md:block">
              <p
                className={cn(
                  "hidden px-2.5 pb-1 text-[11px] font-medium text-ink-400 md:block",
                  gi > 0 && "pt-3",
                )}
              >
                {group.label}
              </p>
              {group.items.map((item) => (
                <TabsTrigger key={item.id} value={item.id} className={NAV_TRIGGER}>
                  {item.label}
                  {isSavableSection(item.id) && dirty.has(item.id) ? (
                    <span
                      className="ml-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-tone-warning-fg"
                      aria-label="ndryshime të paruajtura"
                      title="Ndryshime të paruajtura"
                    />
                  ) : null}
                </TabsTrigger>
              ))}
            </div>
          ))}
        </TabsList>

        <div className="min-w-0 space-y-4">
      {/* Sits OUTSIDE the form on purpose — see the rules in setup-wizard-card. */}
      <SetupWizardCard
        initial={initial}
        company={company}
        cfg={cfg}
        pending={pending}
        onPatchCompany={setCompany}
        onPatchConfiguration={setCfg}
        submitKonfigurime={submitKonfigurime}
        onGoToTab={setActiveTab}
        compact={activeTab !== "kompania"}
        completeSummary={(showSummary) => (
          <CompanyReadinessBar
            checks={readiness}
            onGoToTab={setActiveTab}
            onShowSetupSummary={showSummary}
          />
        )}
        onEmployeesCreated={(created) =>
          setEmployeeOptions((prev) => [
            ...prev,
            ...created.filter((c) => !prev.some((p) => p.id === c.id)),
          ])
        }
        onRepresentativeSaved={(employeeId) => {
          // Without this the main save button keeps sending the stale blank row
          // the loader synthesised, and Zod rejects the whole save — or worse,
          // sends the previous signer and silently reverts the one just chosen.
          const emp = employeeOptions.find((e) => e.id === employeeId) ?? null;
          setReps((prev) => [
            {
              rowKey: prev[0]?.rowKey ?? randomClientId(),
              ...(prev[0]?.id ? { id: prev[0].id } : {}),
              employeeId,
              fullName: emp?.fullName ?? prev[0]?.fullName ?? "",
              position: emp?.jobTitle ?? prev[0]?.position ?? null,
              signatureStorageKey: prev[0]?.signatureStorageKey ?? null,
              stampStorageKey: prev[0]?.stampStorageKey ?? null,
            },
          ]);
        }}
        onFinished={() => router.refresh()}
      />
      <form id="konfigurime-form" className={cn("pb-28 md:pb-8", className)} onSubmit={(e) => void handleSubmit(e)}>
          <TabsContent className="mt-0" value="kompania">
            <Card>
              <CardHeader>
                <CardTitle>Të dhënat e kompanisë</CardTitle>
                <CardDescription>
                  Informacioni bazë që përdoret në kontrata, raporte dhe komunikime zyrtare.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className={fieldGrid}>
                  <FormField inline label="Emri i Kompanisë" required hint="Si në regjistrimin e biznesit." error={fieldErrors["company.legalName"]}>
                    <Input
                      id="company-name"
                      className={cn(fieldErrors["company.legalName"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.legalName"]) || undefined}
                      value={company.legalName}
                      onChange={(e) => {
                        clearFieldErrorKey("company.legalName");
                        setCompany((c) => ({ ...c, legalName: e.target.value }));
                      }}
                      placeholder="Shoqëria Shembull Sh.p.k."
                      autoComplete="organization"
                      disabled={locked}
                    />
                  </FormField>
                  <FormField inline label="NUI" hint="Numri unik identifikues (fiskal)." error={fieldErrors["company.fiscalNumber"]}>
                    <Input
                      id="company-nui"
                      className={cn(fieldErrors["company.fiscalNumber"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.fiscalNumber"]) || undefined}
                      value={company.fiscalNumber ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("company.fiscalNumber");
                        setCompany((c) => ({ ...c, fiscalNumber: e.target.value || null }));
                      }}
                      placeholder="812345678"
                      disabled={locked}
                    />
                  </FormField>
                  <FormField inline label="Adresa" error={fieldErrors["company.addressLine"]}>
                    <Input
                      id="company-address"
                      className={cn(fieldErrors["company.addressLine"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.addressLine"]) || undefined}
                      value={company.addressLine ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("company.addressLine");
                        setCompany((c) => ({ ...c, addressLine: e.target.value || null }));
                      }}
                      placeholder="Rruga, numri, qyteti"
                      autoComplete="street-address"
                      disabled={locked}
                    />
                  </FormField>
                  <FormField inline label="Email" error={fieldErrors["company.email"]}>
                    <Input
                      id="company-email"
                      type="email"
                      className={cn(fieldErrors["company.email"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.email"]) || undefined}
                      value={company.email ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("company.email");
                        setCompany((c) => ({ ...c, email: e.target.value || null }));
                      }}
                      placeholder="info@kompania.com"
                      autoComplete="email"
                      disabled={locked}
                    />
                  </FormField>
                  <FormField inline label="Telefoni" error={fieldErrors["company.phone"]}>
                    <Input
                      id="company-phone"
                      type="tel"
                      className={cn(fieldErrors["company.phone"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.phone"]) || undefined}
                      value={company.phone ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("company.phone");
                        setCompany((c) => ({ ...c, phone: e.target.value || null }));
                      }}
                      placeholder="+383 44 000 000"
                      autoComplete="tel"
                      disabled={locked}
                    />
                  </FormField>
                  <FormField inline label="Website" error={fieldErrors["company.website"]}>
                    <Input
                      id="company-web"
                      type="text"
                      className={cn(fieldErrors["company.website"] && "border-destructive ring-1 ring-destructive/35")}
                      aria-invalid={Boolean(fieldErrors["company.website"]) || undefined}
                      value={company.website ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("company.website");
                        setCompany((c) => ({ ...c, website: e.target.value || null }));
                      }}
                      placeholder="https://www.kompania.com"
                      autoComplete="url"
                      disabled={locked}
                    />
                  </FormField>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent className="mt-0" value="autorizuari">
            <Card>
              <CardHeader className="gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Përfaqësuesit e autorizuar</CardTitle>
                  <CardDescription>Personat që nënshkruajnë dokumentet zyrtare dhe kontratat.</CardDescription>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={addRep} disabled={locked} className="shrink-0">
                  <UserPlus aria-hidden />
                  Shto përfaqësues
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {fieldErrors.representatives ? (
                  <p className="rounded-btn border border-tone-danger-border bg-tone-danger-bg px-3 py-2 text-[12.5px] font-medium text-tone-danger-fg" role="alert">
                    {fieldErrors.representatives}
                  </p>
                ) : null}
                {reps.map((rep, idx) => (
                  <div
                    key={rep.rowKey}
                    className="rounded-lg border border-line-soft bg-fill-faint p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[12.5px] font-semibold text-ink-900">Përfaqësuesi {idx + 1}</p>
                      {reps.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-tone-danger-fg hover:text-tone-danger-fg"
                          disabled={locked}
                          onClick={() => removeRep(idx)}
                        >
                          Hiq
                        </Button>
                      ) : null}
                    </div>
                    {(() => {
                      const selectedEmployee =
                        employeeOptions.find((emp) => emp.id === rep.employeeId) ?? null;
                      const linkedButInactive = Boolean(rep.employeeId) && !selectedEmployee;
                      const positionValue = selectedEmployee?.jobTitle ?? rep.position ?? "";
                      return (
                        <div className={fieldGrid}>
                          <FormField
                      inline
                            label="Punonjësi"
                            required
                            hint="Përfaqësuesi zgjidhet nga punonjësit e regjistruar."
                            error={fieldErrors[`representatives.${idx}.employeeId`]}
                          >
                            <select
                              id={`rep-employee-${rep.rowKey}`}
                              className={cn(
                                "flex h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/25",
                                fieldErrors[`representatives.${idx}.employeeId`] && "border-destructive ring-1 ring-destructive/35",
                              )}
                              aria-invalid={Boolean(fieldErrors[`representatives.${idx}.employeeId`]) || undefined}
                              value={rep.employeeId ?? ""}
                              onChange={(e) => {
                                clearFieldErrorKey(`representatives.${idx}.employeeId`);
                                const emp = employeeOptions.find((x) => x.id === e.target.value) ?? null;
                                patchRep(rep.rowKey, {
                                  employeeId: emp?.id ?? null,
                                  fullName: emp?.fullName ?? "",
                                  position: emp?.jobTitle ?? null,
                                });
                              }}
                              disabled={locked}
                            >
                              <option value="">Zgjidhni punonjësin</option>
                              {linkedButInactive ? (
                                <option value={rep.employeeId ?? ""}>
                                  {rep.fullName || "Punonjës joaktiv"} (joaktiv)
                                </option>
                              ) : null}
                              {employeeOptions.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.fullName}
                                </option>
                              ))}
                            </select>
                            {employeeOptions.length === 0 ? (
                              <p className="text-[11.5px] text-ink-500">
                                Nuk ka punonjës aktivë ende — shtojeni direkt me hapësirën më poshtë.
                              </p>
                            ) : null}
                            {canWriteEmployees ? (
                              <Link
                                href="/punonjesit?shto=1"
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-blue underline-offset-4 hover:underline"
                              >
                                + Shto Punonjës
                              </Link>
                            ) : null}
                          </FormField>
                          <FormField inline label="Pozita" hint="Plotësohet automatikisht nga pozita e punonjësit.">
                            <Input
                              id={`rep-role-${rep.rowKey}`}
                              value={positionValue}
                              placeholder="—"
                              readOnly
                              disabled
                            />
                            {rep.employeeId && !positionValue ? (
                              <p className="text-[11.5px] text-tone-danger-fg">
                                Ky punonjës nuk ka pozitë. Vendosni pozitën te profili i punonjësit.
                              </p>
                            ) : null}
                            <Link
                              href="/konfigurime?tab=pozitat"
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-blue underline-offset-4 hover:underline"
                            >
                              + Shto Pozitë
                            </Link>
                          </FormField>
                        </div>
                      );
                    })()}
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent className="mt-0" value="pagat">
            <Card>
              <CardHeader>
                <CardTitle>Paracaktimet e pagave</CardTitle>
                <CardDescription>
                  Vlerat ruhen në databazë dhe sinkronizohen me grupin aktiv të parametrave të pagës kur ekziston.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className={fieldGrid}>
                  <FormField inline label="Paga minimale aktuale" hint="Euro." error={fieldErrors["configuration.minimumSalaryCurrent"]}>
                    <div className="relative">
                      <Input
                        id="pay-min-current"
                        className={cn(
                          "pr-10 tabular-nums",
                          fieldErrors["configuration.minimumSalaryCurrent"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.minimumSalaryCurrent"]) || undefined}
                        value={cfg.minimumSalaryCurrent ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.minimumSalaryCurrent");
                          setCfg((c) => ({ ...c, minimumSalaryCurrent: e.target.value || null }));
                        }}
                        inputMode="decimal"
                        disabled={locked}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12.5px] text-ink-400">
                        €
                      </span>
                    </div>
                  </FormField>
                  {/* "Paga minimale nga 1 Korrik" u hoq nga UI (2026-08): €500 është
                      aktive që nga 1 korriku dhe jetohet te "Paga minimale aktuale".
                      Vlera e ruajtur në databazë vazhdon të dërgohet e paprekur. */}
                  <FormField
                      inline
                    label="Përqindja e Trustit"
                    hint="E njëjta për punonjës dhe punëdhënës (% në bruto; p.sh. 5 për 5% secili)."
                    error={fieldErrors["configuration.trustContributionPercent"]}
                  >
                    <div className="relative">
                      <Input
                        id="trust-rate"
                        className={cn(
                          "pr-8 tabular-nums",
                          fieldErrors["configuration.trustContributionPercent"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.trustContributionPercent"]) || undefined}
                        value={cfg.trustContributionPercent ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.trustContributionPercent");
                          setCfg((c) => ({ ...c, trustContributionPercent: e.target.value || null }));
                        }}
                        inputMode="decimal"
                        disabled={locked}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12.5px] text-ink-400">
                        %
                      </span>
                    </div>
                  </FormField>
                  <FormField inline label="Orët standarde javore" error={fieldErrors["configuration.standardWeeklyHours"]}>
                    <Input
                      id="weekly-hours"
                      className={cn(
                        "tabular-nums",
                        fieldErrors["configuration.standardWeeklyHours"] && "border-destructive ring-1 ring-destructive/35",
                      )}
                      aria-invalid={Boolean(fieldErrors["configuration.standardWeeklyHours"]) || undefined}
                      value={cfg.standardWeeklyHours ?? ""}
                      onChange={(e) => {
                        clearFieldErrorKey("configuration.standardWeeklyHours");
                        setCfg((c) => ({ ...c, standardWeeklyHours: e.target.value || null }));
                      }}
                      inputMode="decimal"
                      disabled={locked}
                    />
                  </FormField>
                </div>
              </CardContent>
            </Card>

            {/* Kiosk-hour policies — meaningless without the time clock, so a
                company without the entitlement never sees the panel at all. */}
            {initial.timeClockEnabled ? (
              <div className="mt-3">
                <RestDaysPanel />
              </div>
            ) : null}
          </TabsContent>

          <TabsContent className="mt-0" value="departamentet">
            <DepartmentsSettingsPanel initialDepartments={initial.departments} />
          </TabsContent>

          <TabsContent className="mt-0" value="pozitat">
            <JobTitlesSettingsPanel
              initialJobTitles={initial.jobTitles}
              departments={initial.departments.map((d) => d.name)}
            />
          </TabsContent>

          <TabsContent className="mt-0" value="festat">
            <HolidaySettingsPanel
              defaultYear={initial.holidaySettings.defaultYear}
              initialHolidays={initial.holidaySettings.holidays}
            />
          </TabsContent>

          <TabsContent className="mt-0" value="dokumentet">
            <div className="space-y-3">
              <Card>
                <CardHeader>
                  <CardTitle>Logoja e kompanisë</CardTitle>
                  <CardDescription>
                    Përdoret në dokumentet dhe raportet e reja. PNG, JPEG ose WebP, deri në 3 MB.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    <div className="flex h-24 w-full max-w-52 items-center justify-center overflow-hidden rounded-lg border border-line bg-fill-faint p-3">
                      {companyLogoPreview || (initial.companyLogoStorageKey && !removeCompanyLogo) ? (
                        <Image
                          src={companyLogoPreview ?? `/api/konfigurime/asset?key=${encodeURIComponent(initial.companyLogoStorageKey ?? "")}`}
                          alt="Logoja e kompanisë"
                          width={224}
                          height={112}
                          unoptimized
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[12.5px] text-ink-400">Nuk ka logo</span>
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="secondary" asChild disabled={locked}>
                          <label htmlFor="company-logo" className="cursor-pointer">
                            <ImagePlus aria-hidden />
                            {initial.companyLogoStorageKey && !removeCompanyLogo ? "Zëvendëso" : "Ngarko logon"}
                          </label>
                        </Button>
                        <Input
                          id="company-logo"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only !h-px !w-px"
                          disabled={locked}
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            if (!file) return;
                            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                              toast.error("Lejohen vetëm PNG, JPEG ose WebP.");
                              event.target.value = "";
                              return;
                            }
                            if (file.size > 3 * 1024 * 1024) {
                              toast.error("Logoja mund të jetë maksimumi 3 MB.");
                              event.target.value = "";
                              return;
                            }
                            setCompanyLogoFile(file);
                            setRemoveCompanyLogo(false);
                          }}
                        />
                        {(initial.companyLogoStorageKey || companyLogoFile) && !removeCompanyLogo ? (
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={locked}
                            onClick={() => {
                              setCompanyLogoFile(null);
                              setCompanyLogoPreview(null);
                              setRemoveCompanyLogo(true);
                            }}
                          >
                            <Trash2 aria-hidden />
                            Hiq logon
                          </Button>
                        ) : null}
                      </div>
                      <p className="max-w-md text-[11.5px] leading-snug text-ink-500">
                        Dimensionet e rekomanduara: 600 × 310 px. Në dokumente logoja shfaqet deri në
                        35 × 18 mm, duke ruajtur proporcionet.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Dosja e punonjësit</CardTitle>
                  <CardDescription>
                    Çka duhet të ketë çdo dosje: kontrata e punës, letërnjoftimi ose pasaporta dhe IBAN-i.
                    Diploma mbetet opsionale.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="-mx-4 -my-3 divide-y divide-line-soft">
                    <NotificationToggle
                      id="require-medical-certificate"
                      title="Kërko vërtetim mjekësor"
                      description="Për biznese që e kërkojnë (ushqim, shëndetësi, kujdes për fëmijë). Kur është aktiv, mungesa shfaqet si detyrë në Paneli."
                      checked={cfg.requireMedicalCertificate}
                      disabled={locked}
                      onCheckedChange={(v) => setCfg((c) => ({ ...c, requireMedicalCertificate: v }))}
                    />
                  </div>
                </CardContent>
              </Card>
              {/* Karta "Dokumentet — prefikset" u hoq nga UI (2026-08) me kërkesë:
                  vetëm logoja e kompanisë mbetet këtu. Vlerat e ruajtura të prefiksave
                  vazhdojnë të dërgohen të paprekura që motori i dokumenteve të mos prishet. */}
            </div>
          </TabsContent>

          <TabsContent className="mt-0" value="pushimet">
            <div className="space-y-3">
              <Card>
                <CardHeader>
                  <CardTitle>Pushimet — kuota referuese</CardTitle>
                  <CardDescription>
                    Kuotat e paracaktuara për politikën e kompanisë. Pushimi mjekësor i rregullt është 20 ditë pune në vit
                    (parazgjedhje ligjore); lëndimi në punë regjistrohet si nën-lloj i veçantë.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className={fieldGrid}>
                    <FormField inline label="Ditët vjetore" hint="Numër ditësh në vit." error={fieldErrors["configuration.annualLeaveDaysDefault"]}>
                      <Input
                        id="leave-annual"
                        className={cn(
                          "tabular-nums",
                          fieldErrors["configuration.annualLeaveDaysDefault"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.annualLeaveDaysDefault"]) || undefined}
                        value={cfg.annualLeaveDaysDefault ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.annualLeaveDaysDefault");
                          setCfg((c) => ({ ...c, annualLeaveDaysDefault: e.target.value || null }));
                        }}
                        inputMode="decimal"
                        disabled={locked}
                      />
                    </FormField>
                    <FormField inline label="Leje personale" error={fieldErrors["configuration.personalLeaveDaysDefault"]}>
                      <Input
                        id="leave-personal"
                        className={cn(
                          "tabular-nums",
                          fieldErrors["configuration.personalLeaveDaysDefault"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.personalLeaveDaysDefault"]) || undefined}
                        value={cfg.personalLeaveDaysDefault ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.personalLeaveDaysDefault");
                          setCfg((c) => ({ ...c, personalLeaveDaysDefault: e.target.value || null }));
                        }}
                        inputMode="decimal"
                        disabled={locked}
                      />
                    </FormField>
                    <FormField
                      inline
                      label="Ditë pune / javë"
                      hint="Baza e pushimit vjetor = ditë pune × 4 (parazgjedhje 5 → 20 ditë)."
                      error={fieldErrors["configuration.workingDaysPerWeek"]}
                    >
                      <Input
                        id="leave-workweek"
                        className={cn(
                          "tabular-nums",
                          fieldErrors["configuration.workingDaysPerWeek"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.workingDaysPerWeek"]) || undefined}
                        value={cfg.workingDaysPerWeek ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.workingDaysPerWeek");
                          setCfg((c) => ({ ...c, workingDaysPerWeek: e.target.value || null }));
                        }}
                        placeholder="5"
                        inputMode="decimal"
                        disabled={locked}
                      />
                    </FormField>
                    <FormField
                      inline
                      label="Pushim mjekësor (ditë pune/vit)"
                      hint="Parazgjedhja ligjore: 20 ditë pune në vit kalendarik. Lëndimi në punë / sëmundja profesionale nuk përdor këtë kuotë."
                      error={fieldErrors["configuration.medicalLeaveDaysDefault"]}
                    >
                      <Input
                        id="leave-medical-days"
                        className={cn(
                          "tabular-nums",
                          fieldErrors["configuration.medicalLeaveDaysDefault"] && "border-destructive ring-1 ring-destructive/35",
                        )}
                        aria-invalid={Boolean(fieldErrors["configuration.medicalLeaveDaysDefault"]) || undefined}
                        value={cfg.medicalLeaveDaysDefault ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.medicalLeaveDaysDefault");
                          setCfg((c) => ({ ...c, medicalLeaveDaysDefault: e.target.value || null }));
                        }}
                        placeholder="20"
                        inputMode="decimal"
                        disabled={locked}
                      />
                    </FormField>
                    <FormField
                      inline
                      label="Shënime HR — pushim mjekësor"
                     
                      hint="Politika shtesë e kompanisë, përfshirë trajtimin e lëndimit në punë (jashtë kuotës 20-ditore)."
                      error={fieldErrors["configuration.medicalLeavePolicyNote"]}
                    >
                      <Input
                        id="leave-medical"
                        className={cn(fieldErrors["configuration.medicalLeavePolicyNote"] && "border-destructive ring-1 ring-destructive/35")}
                        aria-invalid={Boolean(fieldErrors["configuration.medicalLeavePolicyNote"]) || undefined}
                        value={cfg.medicalLeavePolicyNote ?? ""}
                        onChange={(e) => {
                          clearFieldErrorKey("configuration.medicalLeavePolicyNote");
                          setCfg((c) => ({ ...c, medicalLeavePolicyNote: e.target.value || null }));
                        }}
                        placeholder="P.sh. procedura për lëndim në punë, raport mjekësor…"
                        disabled={locked}
                      />
                    </FormField>
                  </div>
                </CardContent>
              </Card>
              <TenureBonusCard
                initialEnabled={initial.leavePolicy.enableTenureBonus}
                everyYears={initial.leavePolicy.tenureBonusEveryYears}
                daysPerBlock={initial.leavePolicy.tenureBonusDaysPerBlock}
              />
              <LeaveMonthlyAccrualPanel />
            </div>
          </TabsContent>

          <TabsContent className="mt-0" value="njoftimet">
            <Card>
              <CardHeader>
                <CardTitle>Njoftimet</CardTitle>
                <CardDescription>
                  Zgjidhni çfarë shfaqet te «Sot për ty», në Paneli dhe te zilja. Gabimet që prekin pagën
                  (p.sh. pagë nën minimalen) shfaqen gjithmonë.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="-mx-4 -my-3 divide-y divide-line-soft">
                  <NotificationToggle
                    id="notify-contract-expiry"
                    title="Kontratat që skadojnë"
                    description="Detyrë kur një kontratë afron fundin pa u rinovuar."
                    checked={cfg.notifyContractExpiring}
                    disabled={locked}
                    onCheckedChange={(v) => setCfg((c) => ({ ...c, notifyContractExpiring: v }))}
                  />
                  <NotificationToggle
                    id="notify-payroll"
                    title="Pagat dhe ATK"
                    description="Kujtesa për pagën e muajit, deklarimin dhe pagesën në ATK."
                    checked={cfg.notifyPayrollReminders}
                    disabled={locked}
                    onCheckedChange={(v) => setCfg((c) => ({ ...c, notifyPayrollReminders: v }))}
                  />
                  <NotificationToggle
                    id="notify-leave"
                    title="Kërkesat për pushim"
                    description="Kërkesat që presin miratimin tuaj."
                    checked={cfg.notifyLeaveApprovals}
                    disabled={locked}
                    onCheckedChange={(v) => setCfg((c) => ({ ...c, notifyLeaveApprovals: v }))}
                  />
                  <NotificationToggle
                    id="notify-warnings"
                    title="Dosja e punonjësve"
                    description="Letërnjoftim, IBAN, pagë ose kontratë që mungon, dokumente që skadojnë, fundi i provës."
                    checked={cfg.notifyEmployeeWarnings}
                    disabled={locked}
                    onCheckedChange={(v) => setCfg((c) => ({ ...c, notifyEmployeeWarnings: v }))}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent className="mt-0" value="perdoruesit">
            <CompanyUsersPanel />
          </TabsContent>
      </form>
        </div>
      </Tabs>

      {/* Sits just above the app's bottom nav, which owns bottom-0 on phones. */}
      {activeSection ? (
        <div className="fixed inset-x-0 bottom-[calc(3.375rem+max(0.25rem,env(safe-area-inset-bottom)))] z-40 border-t border-line bg-white/95 px-3 py-2 backdrop-blur md:hidden">
          <Button
            type="submit"
            form="konfigurime-form"
            className="h-11 w-full text-[15px]"
            size="lg"
            disabled={!canSaveSection}
          >
            {pending ? "Duke ruajtur…" : `Ruaj «${SECTION_LABEL[activeSection]}»`}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/**
 * Neni 37.2 i Ligjit të Punës: +1 ditë pushimi vjetor për çdo 5 vjet të plota
 * përvojë pune. Motori e llogarit vetë nga data e punësimit — ky çelës vetëm
 * e ndez/fik për kompaninë dhe rillogarit balancat menjëherë.
 */
function TenureBonusCard(props: {
  initialEnabled: boolean;
  everyYears: number;
  daysPerBlock: string;
}) {
  const [enabled, setEnabled] = useState(props.initialEnabled);
  const [busy, setBusy] = useState(false);

  async function toggle(next: boolean) {
    setBusy(true);
    setEnabled(next);
    try {
      const res = await setLeaveTenureBonusAction({ enabled: next });
      if (!res.ok) {
        setEnabled(!next);
        toast.error(res.error);
        return;
      }
      toast.success(
        next
          ? "Ditët shtesë sipas përvojës u aktivizuan — balancat u rillogaritën."
          : "Ditët shtesë sipas përvojës u çaktivizuan — balancat u rillogaritën.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4 border-b-0">
        <div className="space-y-0.5">
          <CardTitle>Ditët shtesë sipas përvojës (Neni 37)</CardTitle>
          <CardDescription>
            Ligji i Punës Nr. 03/L-212, Neni 37.2: punëmarrësi fiton{" "}
            <strong className="font-medium text-ink-900">
              +{props.daysPerBlock} ditë pushimi vjetor për çdo {props.everyYears} vjet
            </strong>{" "}
            të plota përvojë pune. Kur është aktiv, sistemi e llogarit automatikisht nga data e
            punësimit dhe e përfshin në kuotën e akumuluar të secilit punonjës.
          </CardDescription>
        </div>
        <Switch
          checked={enabled}
          disabled={busy}
          onCheckedChange={(v) => void toggle(v)}
          aria-label="Aktivizo ditët shtesë sipas përvojës"
        />
      </CardHeader>
    </Card>
  );
}
