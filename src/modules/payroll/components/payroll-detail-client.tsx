"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { useCan } from "@/components/layout/capability-provider";
import type { Capability } from "@/server/permissions";
import type { PayrollPeriodStatus } from "@prisma/client";
import { AppSubBar, SubBarStatus } from "@/components/layout/app-sub-bar";
import {
  SalaryPaymentStrip,
  type SalaryPaymentStripProps,
} from "@/modules/payroll/salary-payment/salary-payment-strip";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PayrollDetailDto } from "@/modules/payroll/services/payroll-period-service";
import type { PayrollActionResult } from "@/modules/payroll/actions/payroll-actions";
import {
  approvePayrollAction,
  archivePayrollAtkExportAction,
  archivePayrollAction,
  generatePayrollAtkExportAction,
  generatePayrollPdfsAction,
  lockPayrollAction,
  includeAllEmployeesInPayrollAction,
  regeneratePayrollAction,
  returnPayrollReviewToDraftAction,
  validatePayrollAction,
} from "@/modules/payroll/actions/payroll-actions";
import { PayrollSpreadsheet } from "@/modules/payroll/components/spreadsheet/payroll-spreadsheet";
import { PayrollCorrectionsPanel } from "@/modules/payroll/components/corrections/payroll-corrections-panel";
import { PayrollDocumentsTab } from "@/modules/payroll/components/tabs/payroll-documents-tab";
import { PayrollAtkTab } from "@/modules/payroll/components/tabs/payroll-atk-tab";
import { PayrollHistoryTab } from "@/modules/payroll/components/tabs/payroll-history-tab";
import { canGenerateAtkExport } from "@/modules/payroll/atk/atk-export-eligibility";
import { cn } from "@/lib/utils";

/** Underline tabs at the sub-bar's bottom edge, same as every other module. */
const TAB_TRIGGER =
  "-mb-px flex shrink-0 items-center gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-0 pb-2 pt-1 text-[13px] font-medium text-ink-500 shadow-none transition-colors hover:text-ink-900 data-[state=active]:border-brand-blue data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-ink-900 data-[state=active]:shadow-none";
const TAB_COUNT = "rounded-[4px] bg-fill px-1.5 text-[11px] font-semibold tabular-nums leading-[18px] text-ink-500";

/** Plain payroll decimal string → EUR display (e.g. €999,999.99) without clipping large amounts. */
function formatPayrollEuro(amountStr: string | null): string {
  // Redacted for this viewer — render an em dash, never "€null".
  if (amountStr == null) return "—";
  const normalized = String(amountStr).trim().replace(",", ".");
  const n = Number(normalized);
  if (!Number.isFinite(n)) return `€${amountStr}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/** Integer headcount with grouping (e.g. 1,250). */
function formatHeadcount(raw: string): string {
  const n = Number(String(raw).replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(n)) return String(raw);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(n));
}

/**
 * Totals as a stat strip at the top of the body, matching Punonjësit. They used
 * to occupy the sub-bar's `actions` slot, which pushed the actual workflow
 * actions below the tab bar where they floated over every panel.
 */
function PayrollTotalsStrip({ data }: { data: PayrollDetailDto }) {
  const { totals } = data;
  // Server redaction nulls the money totals for viewers without aggregate
  // rights; a strip of six em dashes is noise, so collapse to headcount only.
  const moneyVisible = totals.gross != null;
  const cells: Array<{ label: string; display: string; accent?: boolean }> = moneyVisible ? [
    { label: "Bruto", display: formatPayrollEuro(totals.gross) },
    { label: "Neto", display: formatPayrollEuro(totals.net), accent: true },
    { label: "Tatimi", display: formatPayrollEuro(totals.pitWithheld) },
    { label: "Trust 1", display: formatPayrollEuro(totals.pensionEmployee) },
    { label: "Trust 2", display: formatPayrollEuro(totals.pensionEmployer) },
    { label: "Punonjës", display: formatHeadcount(String(totals.headcount)) },
  ] : [{ label: "Punonjës", display: formatHeadcount(String(totals.headcount)) }];

  return (
    <div
      aria-label="Totalet"
      className={cn(
        "-mx-4 grid border-b border-line bg-white md:-mx-6",
        moneyVisible ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-6" : "grid-cols-1",
      )}
    >
      {cells.map((cell) => (
        <div
          key={cell.label}
          className="min-w-0 border-b border-r border-line-soft px-4 py-2.5 md:px-6 xl:border-b-0 xl:last:border-r-0"
        >
          <p className="truncate text-[11.5px] font-medium text-ink-500">{cell.label}</p>
          <p
            className={cn(
              "mt-0.5 truncate font-display text-[18px] font-bold leading-tight text-ink-900 [font-variant-numeric:tabular-nums]",
              cell.accent && "text-brand-blue",
            )}
            title={cell.display}
          >
            {cell.display}
          </p>
        </div>
      ))}
    </div>
  );
}

const SUB_BAR_STATUS: Record<
  PayrollPeriodStatus,
  { tone: "info" | "success" | "warning" | "destructive" | "neutral" | "locked"; label: string }
> = {
  DRAFT: { tone: "warning", label: "Draft" },
  REVIEWED: { tone: "info", label: "Në shqyrtim" },
  APPROVED: { tone: "success", label: "I miratuar" },
  LOCKED: { tone: "locked", label: "I kyçur" },
  ARCHIVED: { tone: "neutral", label: "I arkivuar" },
};

function PayrollSubBarStatus({ status }: { status: PayrollPeriodStatus }) {
  const s = SUB_BAR_STATUS[status];
  return <SubBarStatus tone={s.tone}>{s.label}</SubBarStatus>;
}

/**
 * One descriptor per action. Desktop renders `label` with its `hint` beneath;
 * the mobile bar renders `shortLabel` alone. Previously two hand-written lists,
 * which is how "Kyç payroll & snapshot" and "Kyç" ended up as the same button
 * under two different names.
 */
interface WorkflowAction {
  id: string;
  label: string;
  shortLabel: string;
  /** One line saying what pressing this actually does. */
  hint: string;
  variant: "default" | "secondary" | "outlinePrimary";
  run: () => void;
  disabled?: boolean;
  /**
   * The capability the underlying server action requires. Declared per action
   * because this one bar spans both halves of the payroll split: preparing is
   * payroll.prepare, and the steps that freeze amounts — approve, lock, return,
   * archive — are payroll.signoff. An HR_MANAGER holds the first and not the
   * second, so gating the bar as a unit would be wrong for exactly the role it
   * matters most for.
   */
  capability: Capability;
}

/**
 * A workflow button carries its own explanation — nobody should have to guess.
 * The hint is the button's tooltip, and the next step's hint is also spelled
 * out in the header's facts line.
 */
function WorkflowButton({ action }: { action: WorkflowAction }) {
  return (
    <Button
      type="button"
      variant={action.variant}
      onClick={action.run}
      disabled={action.disabled}
      title={action.hint}
    >
      {action.label}
    </Button>
  );
}

export function PayrollDetailClient(props: {
  data: PayrollDetailDto;
  /** Approved months only: the "Pagat u paguan" step. */
  salaryPayment?: Omit<SalaryPaymentStripProps, "canEdit">;
  initialTab?: "atk";
  /** Arrived from the "Deklaro" task: point at the ATK download. */
  highlightAtkDownload?: boolean;
}) {
  const { data } = props;
  const router = useRouter();
  const { payroll } = data;
  const draftEditable = payroll.status === "DRAFT";
  const [atkPending, startAtkTransition] = useTransition();

  /**
   * The payroll split, read once. Preparing a period and signing it off are
   * different capabilities held by different roles, and this page mixes them —
   * the workflow bar, the ATK tab and the corrections panel all consult one or
   * the other.
   */
  const canPreparePayroll = useCan("payroll.prepare");
  const canSignOffPayroll = useCan("payroll.signoff");

  const latestAtkExport = data.atkExports.find((x) => !x.isArchived);
  const canGenerateAtk = canGenerateAtkExport({
    status: payroll.status,
    hasActiveExport: latestAtkExport !== undefined,
  });

  const [tab, setTab] = useState<string>(props.initialTab ?? "spreadsheet");

  async function exec(label: string, p: Promise<PayrollActionResult<unknown>>) {
    try {
      const r = await p;
      if (!r.ok) {
        toast.error("error" in r ? r.error : "Veprimi dështoi.");
        return;
      }
      toast.success(label);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Veprimi dështoi për një gabim të papritur.");
    }
  }

  const [pdfPending, setPdfPending] = useState(false);
  const canGeneratePdfs =
    canPreparePayroll && (payroll.status === "APPROVED" || payroll.status === "LOCKED");

  async function generatePdfs() {
    setPdfPending(true);
    try {
      const r = await generatePayrollPdfsAction(payroll.id);
      if (!r.ok) {
        toast.error("error" in r ? r.error : "Gjenerimi i PDF dështoi.");
        return;
      }
      toast.success("PDF-t u gjeneruan.");
      setTab("documents");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gjenerimi i PDF dështoi për një gabim të papritur.");
    } finally {
      setPdfPending(false);
    }
  }

  /**
   * The chain is Llogarit Pagat → Valido → Mirato → Aprovo Pagat → Mbyll dhe
   * Arkivo, and each step only appears once the one before it has been done —
   * so the page never offers an action the payroll is not ready for.
   *
   * Kthehu reaches back over every step up to the freeze. Aprovo Pagat writes
   * the compliance snapshot, so nothing after it can be undone.
   */
  const hasEntries = data.entries.length > 0;
  const validated = payroll.validatedAt != null;
  const workflowActions: WorkflowAction[] = [];
  const heldCapabilities = {
    "payroll.prepare": canPreparePayroll,
    "payroll.signoff": canSignOffPayroll,
  } as const;

  if (draftEditable) {
    workflowActions.push({
      id: "regenerate",
      label: "Llogarit Pagat",
      shortLabel: "Llogarit Pagat",
      hint: "Ndërton rreshtat nga punonjësit aktivë të muajit.",
      variant: hasEntries ? "secondary" : "default",
      capability: "payroll.prepare",
      run: () => void exec("Pagat u llogaritën.", regeneratePayrollAction(payroll.id)),
    });
    if (hasEntries) {
      workflowActions.push({
        id: "validate",
        label: "Valido",
        shortLabel: "Valido",
        hint: "Kontrollon të dhënat dhe shfaq sinjalizimet përpara miratimit.",
        variant: validated ? "secondary" : "default",
        capability: "payroll.prepare",
        run: () => void exec("Të dhënat u validuan.", validatePayrollAction(payroll.id)),
      });
    }
    if (hasEntries && validated) {
      workflowActions.push({
        id: "approve",
        label: "Mirato",
        shortLabel: "Mirato",
        hint: "Kontrollet janë kryer — pagat janë gati për hapat e fundit.",
        variant: "default",
        capability: "payroll.signoff",
        run: () => void exec("Pagat u miratuan.", approvePayrollAction(payroll.id)),
      });
    }
  }

  // Legacy rows that entered REVIEWED under the previous chain still move on.
  if (payroll.status === "REVIEWED") {
    workflowActions.push({
      id: "approve",
      label: "Mirato",
      shortLabel: "Mirato",
      hint: "Kontrollet janë kryer — pagat janë gati për hapat e fundit.",
      variant: "default",
      capability: "payroll.signoff",
      run: () => void exec("Pagat u miratuan.", approvePayrollAction(payroll.id)),
    });
  }

  if (payroll.status === "APPROVED") {
    workflowActions.push({
      id: "lock",
      label: "Aprovo Pagat",
      shortLabel: "Aprovo Pagat",
      hint: "Ngrin pagat. Pas këtij hapi nuk mund të ktheheni për t'i ndryshuar.",
      variant: "default",
      capability: "payroll.signoff",
      run: () => void exec("Pagat u aprovuan dhe u ngrinë.", lockPayrollAction(payroll.id)),
    });
  }

  if (payroll.status === "REVIEWED" || payroll.status === "APPROVED") {
    workflowActions.push({
      id: "return",
      label: "Kthehu",
      shortLabel: "Kthehu",
      hint: "Kthehu një hap prapa për të ndryshuar pagat.",
      variant: "outlinePrimary",
      capability: "payroll.signoff",
      run: () => void exec("U kthye për redaktim.", returnPayrollReviewToDraftAction(payroll.id)),
    });
  }

  if (payroll.status === "LOCKED") {
    workflowActions.push({
      id: "archive",
      label: "Mbyll dhe Arkivo",
      shortLabel: "Mbyll dhe Arkivo",
      hint: "Mbyll muajin dhe e kalon në arkiv.",
      variant: "secondary",
      capability: "payroll.signoff",
      run: () => void exec("Muaji u mbyll dhe u arkivua.", archivePayrollAction(payroll.id)),
    });
  }

  /**
   * One filter for the whole bar. Buttons are removed rather than disabled: a
   * payroll workflow reads as a sequence, and a greyed-out "Aprovo Pagat" would
   * suggest the month is stuck rather than that somebody else signs it off.
   */
  const visibleWorkflowActions = workflowActions.filter(
    (a) => heldCapabilities[a.capability as keyof typeof heldCapabilities] ?? false,
  );

  const correctionEmployees = data.entries.map((e) => ({
    id: e.employeeId,
    label: `${e.employeeName} (${e.personalId})`,
  }));

  // Sub-bar description: company · working calendar · public holidays.
  const calendarSummary = data.workingCalendar
    ? `${data.workingCalendar.expectedWorkingDays} ditë pune · ${data.workingCalendar.expectedRegularHours} orë (${data.workingCalendar.hoursPerWorkingDay}h/ditë)`
    : payroll.expectedWorkingDays != null
      ? `${payroll.expectedWorkingDays} ditë pune · ${payroll.expectedRegularHours ?? "—"} orë të pritura`
      : null;
  const holidaySummary =
    data.workingCalendar && data.workingCalendar.weekdayPublicHolidayDates.length > 0
      ? `Festë publike: ${data.workingCalendar.weekdayPublicHolidayDates.join(", ")}.`
      : null;
  const subBarDescription = [[data.companyLabel, calendarSummary].filter(Boolean).join(" · "), holidaySummary]
    .filter(Boolean)
    .join(" ");

  const nextStep = visibleWorkflowActions.find((a) => a.variant === "default") ?? null;
  const counts = {
    documents: data.documents.length,
    atk: data.atkExports.filter((x) => !x.isArchived).length,
    corrections: data.corrections.length,
  };

  return (
    <Tabs value={tab} onValueChange={setTab} className="w-full">
      <AppSubBar
        dense
        flush
        backHref="/pagat"
        backLabel="Pagat"
        title={payroll.monthLabel}
        status={<PayrollSubBarStatus status={payroll.status} />}
        description={
          subBarDescription || nextStep ? (
            <>
              {subBarDescription}
              {nextStep ? (
                <span className="text-ink-700">
                  {subBarDescription ? " · " : ""}
                  <span className="font-medium">Hapi tjetër:</span> {nextStep.hint}
                </span>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          visibleWorkflowActions.length > 0 ? (
            <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
              {visibleWorkflowActions.map((a) => (
                <WorkflowButton key={a.id} action={a} />
              ))}
            </div>
          ) : undefined
        }
        tabs={
          <TabsList className="flex h-auto w-full justify-start gap-5 overflow-x-auto rounded-none border-0 bg-transparent p-0 text-ink-500 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabsTrigger className={TAB_TRIGGER} value="spreadsheet">
              Pasqyra
              <span className={TAB_COUNT}>{data.entries.length}</span>
            </TabsTrigger>
            <TabsTrigger className={TAB_TRIGGER} value="documents">
              Dokumente
              {counts.documents > 0 ? <span className={TAB_COUNT}>{counts.documents}</span> : null}
            </TabsTrigger>
            <TabsTrigger className={TAB_TRIGGER} value="atk">
              ATK
              {counts.atk > 0 ? <span className={TAB_COUNT}>{counts.atk}</span> : null}
            </TabsTrigger>
            <TabsTrigger className={TAB_TRIGGER} value="history">
              Historia
            </TabsTrigger>
            <TabsTrigger className={TAB_TRIGGER} value="corrections">
              Korrigjimet
              {counts.corrections > 0 ? <span className={TAB_COUNT}>{counts.corrections}</span> : null}
            </TabsTrigger>
          </TabsList>
        }
      />
      <div className="pb-20 lg:pb-8">
        <PayrollTotalsStrip data={data} />

        {props.salaryPayment ? (
          <SalaryPaymentStrip {...props.salaryPayment} canEdit={canPreparePayroll} />
        ) : null}

        {payroll.validationWarnings.length > 0 ? (
          <section className="-mx-4 border-b border-tone-warning-border bg-tone-warning-bg px-4 py-2 md:-mx-6 md:px-6">
            <h2 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-900">
              <AlertTriangle className="h-3.5 w-3.5 text-tone-warning-fg" aria-hidden />
              Sinjalizime validimi
              <span className="font-normal tabular-nums text-ink-500">{payroll.validationWarnings.length}</span>
            </h2>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12.5px] leading-relaxed text-ink-700">
              {payroll.validationWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.restrictedToEmployeeCount > 0 ? (
          <section className="-mx-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-tone-warning-border bg-tone-warning-bg px-4 py-2 md:-mx-6 md:px-6">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-tone-warning-fg" aria-hidden />
            <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed">
              <h2 className="inline font-semibold text-ink-900">
                Ky payroll është i kufizuar te {data.restrictedToEmployeeCount} punonjës.
              </h2>{" "}
              <span className="text-ink-700">
                Ripëllogaritja përfshin vetëm këta punonjës — punonjësit e tjerë të përshtatshëm nuk
                shfaqen. Hiqni kufizimin që payroll-i të mbulojë të gjithë punonjësit e muajit.
              </span>
            </div>
            {draftEditable && canPreparePayroll ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  void exec("U përfshinë të gjithë punonjësit.", includeAllEmployeesInPayrollAction(payroll.id))
                }
              >
                Përfshi të gjithë punonjësit
              </Button>
            ) : null}
          </section>
        ) : null}

        {/* Reference data, not an alert — closed by default so it stops sitting
            between the header and the work. */}
        {data.operationalSettings ? (
          <details className="group -mx-4 border-b border-line bg-white md:-mx-6">
            <summary className="flex h-9 cursor-pointer select-none list-none items-center gap-1.5 px-4 text-[12.5px] font-medium text-ink-500 hover:text-ink-900 md:px-6">
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
              Parametrat e llogaritjes
            </summary>
            <div className="grid gap-x-6 gap-y-1.5 border-t border-line-soft px-4 py-3 text-[12px] leading-relaxed text-ink-500 sm:grid-cols-2 md:px-6 lg:grid-cols-4">
              <p>Paga minimale ligjore: €{data.operationalSettings.minimumSalaryMonthly}</p>
              <p>Pensioni pun.: {(Number(data.operationalSettings.pensionEmployeePercent) * 100).toFixed(2)}%</p>
              <p>Pensioni për.: {(Number(data.operationalSettings.pensionEmployerPercent) * 100).toFixed(2)}%</p>
              <p>Orët javore (konfigurim kompanie): {data.operationalSettings.standardWeeklyHours}h</p>
              <p>Orë/ditë (payroll_settings): {data.operationalSettings.hoursPerWorkingDay}h</p>
              <p>
                Normë javore referuese (overtime): {data.operationalSettings.overtimeWeeklyThresholdHours}h/javë ·
                Sinjal OT: {data.operationalSettings.overtimeWeeklyCapHours}h/javë
              </p>
              <p>Përshkrim natë (HR): {data.operationalSettings.nightWorkPeriodDescription}</p>
              <p className="sm:col-span-2">
                Festat operative (Konfigurimet → Festat + legacy JSON): +
                {data.operationalSettings.payrollExtraHolidayDates.length} rreshta JSON shtesë · −
                {data.operationalSettings.payrollExcludedHolidayDates.length} përjashtime JSON · kalendari mujor
                në payroll përdor bashkimin DB + JSON.
              </p>
              <p>
                Multi OT / WE / HO / Natë: {data.operationalSettings.overtimeMultiplier} /{" "}
                {data.operationalSettings.weekendMultiplier} / {data.operationalSettings.holidayMultiplier} /{" "}
                {data.operationalSettings.nightWorkMultiplier}
              </p>
              <p>
                Pushimi mjekësor (% e normës):{" "}
                {(Number(data.operationalSettings.sickLeavePayPercent) * 100).toFixed(2)}% — Neni 60, Ligji i
                Punës: 100% është minimumi ligjor dhe zbatohet automatikisht si dysheme.
              </p>
            </div>
          </details>
        ) : null}

          <TabsContent value="spreadsheet" className="mt-4 space-y-3">
            <PayrollSpreadsheet
              payrollId={payroll.id}
              status={payroll.status}
              entries={data.entries}
              footerTotals={data.totals}
              pensionEmployeePercent={data.operationalSettings?.pensionEmployeePercent}
              pensionEmployerPercent={data.operationalSettings?.pensionEmployerPercent}
            />
          </TabsContent>

          <TabsContent value="documents" className="mt-4">
            <PayrollDocumentsTab
              payrollId={payroll.id}
              status={payroll.status}
              documents={data.documents}
              canGenerate={canGeneratePdfs}
              pending={pdfPending}
              onGenerate={() => void generatePdfs()}
            />
          </TabsContent>

          <TabsContent value="atk" className="mt-4">
            <PayrollAtkTab
              highlight={props.highlightAtkDownload ?? false}
              status={payroll.status}
              exports={data.atkExports}
              canGenerate={canPreparePayroll && canGenerateAtk}
              pending={atkPending}
              onGenerate={() =>
                startAtkTransition(() => {
                  void generatePayrollAtkExportAction(payroll.id).then((r) => {
                    if (!r.ok) {
                      toast.error(r.error);
                      return;
                    }
                    toast.success("Eksporti ATK u gjenerua.");
                    router.refresh();
                  });
                })
              }
              onArchive={(exportId) =>
                void exec("Eksporti u arkivua.", archivePayrollAtkExportAction(exportId))
              }
            />
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <PayrollHistoryTab timeline={data.timeline} auditTrail={data.auditTrail} />
          </TabsContent>

          <TabsContent value="corrections" className="mt-4">
            <PayrollCorrectionsPanel
              payrollId={payroll.id}
              status={payroll.status}
              allowCreate={
                canPreparePayroll && (payroll.status === "LOCKED" || payroll.status === "ARCHIVED")
              }
              corrections={data.corrections}
              employeeOptions={correctionEmployees}
            />
          </TabsContent>

        {/* Same capability filter as the desktop bar — iterating the unfiltered
            list gave an HR_MANAGER on a phone clickable Mirato/Kyç buttons that
            only failed server-side. */}
        {visibleWorkflowActions.length > 0 ? (
          // Below md the app's bottom nav owns bottom-0, so this bar rides just above it.
          <div className="fixed inset-x-0 bottom-[calc(3.375rem+max(0.25rem,env(safe-area-inset-bottom)))] z-40 border-t border-line bg-white/95 px-3 py-2 backdrop-blur md:bottom-0 md:p-3 lg:hidden">
            <div className="mx-auto flex max-w-lg flex-wrap gap-2">
              {visibleWorkflowActions.map((a) => (
                <Button
                  key={a.id}
                  size="sm"
                  variant={a.variant}
                  className="h-11 flex-1 text-[14px] md:h-6 md:text-[12px]"
                  type="button"
                  onClick={a.run}
                  disabled={a.disabled}
                >
                  {a.shortLabel}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Tabs>
  );
}
