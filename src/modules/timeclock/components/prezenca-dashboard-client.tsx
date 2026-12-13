"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useCan } from "@/components/layout/capability-provider";
import { AlarmClock, AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { Button } from "@/components/ui/button";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listDayPunchesAction,
  syncTimeClockMonthToPayrollAction,
} from "@/modules/timeclock/actions/timeclock-actions";
import type { TimeClockSyncAccount } from "@/modules/payroll/services/payroll-timeclock-sync-service";
import type {
  PresenceMonthDto,
  PresencePunchDto,
} from "@/modules/timeclock/services/timeclock-presence-service";
import { PrezencaResolveDialog } from "@/modules/timeclock/components/prezenca-resolve-dialog";

const CARD = "rounded-lg border border-line bg-white";
const BOX_HEAD = "flex min-h-10 flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line px-4 py-1.5";
const NAV_BTN =
  "inline-flex h-7 w-7 items-center justify-center rounded-btn border border-line-strong bg-white text-ink-700 transition-colors hover:bg-fill-hover";
const MICRO = "text-[11.5px] font-medium text-ink-500";
const STRIP_CELL =
  "min-w-0 border-b border-r border-line-soft px-4 py-2.5 md:px-6 xl:border-b-0 xl:last:border-r-0";
const STRIP_VALUE = "mt-0.5 font-display text-[18px] font-bold leading-tight tabular-nums";
/** Grid row geometry, shared by the header and every employee row. */
const ROW_H = 36;

const h = (minutes: number): string => (minutes / 60).toFixed(1).replace(/\.0$/, "");

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function hhmm(iso: string | null): string {
  if (!iso) return "—";
  return iso.slice(11, 16);
}

export function PrezencaDashboardClient(props: {
  presence: PresenceMonthDto;
  payrollStatus: string | null;
  todayIso: string;
}) {
  const { presence } = props;
  const router = useRouter();
  const searchParams = useSearchParams();

  const [resolveTarget, setResolveTarget] = useState<{
    employeeId: string;
    employeeName: string;
    workDateIso: string;
    reviewReason: string | null;
    punches: PresencePunchDto[];
  } | null>(null);
  /**
   * Resolving a punch is timeclock.write, but syncing the month into payroll is
   * payroll.prepare — syncTimeClockMonthToPayrollAction asks for that one. The
   * two sit on the same screen and are not the same permission.
   */
  const canWriteTimeclock = useCan("timeclock.write");
  const canPreparePayroll = useCan("payroll.prepare");
  const [resolveLoading, setResolveLoading] = useState<string | null>(null);

  const [syncOpen, setSyncOpen] = useState(false);
  const [syncRunning, setSyncRunning] = useState(false);
  const [syncAccount, setSyncAccount] = useState<TimeClockSyncAccount | null>(null);

  const stepHref = (delta: number): string => {
    const { year, month } = shiftMonth(presence.year, presence.month, delta);
    const p = new URLSearchParams(searchParams.toString());
    p.set("year", String(year));
    p.set("month", String(month));
    return `/prezenca?${p.toString()}`;
  };

  // Fixed Albanian names, not toLocaleDateString: browsers without sq locale
  // data printed "December 2026" and the page failed hydration.
  const monthLabel = payrollMonthLabel(presence.year, presence.month);

  const daysInMonth = new Date(Date.UTC(presence.year, presence.month, 0)).getUTCDate();
  const dayNumbers = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
    [daysInMonth],
  );

  const isWeekendCol = (day: number): boolean => {
    const dow = new Date(Date.UTC(presence.year, presence.month - 1, day)).getUTCDay();
    return dow === 0 || dow === 6;
  };
  const isoOf = (day: number): string =>
    `${presence.year}-${String(presence.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  async function openResolve(exception: {
    employeeId: string;
    employeeName: string;
    workDateIso: string;
    reviewReason: string | null;
  }) {
    const key = `${exception.employeeId}:${exception.workDateIso}`;
    setResolveLoading(key);
    try {
      const r = await listDayPunchesAction({
        employeeId: exception.employeeId,
        workDateIso: exception.workDateIso,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setResolveTarget({ ...exception, punches: r.data ?? [] });
    } finally {
      setResolveLoading(null);
    }
  }

  async function runSync() {
    if (syncRunning) return;
    setSyncRunning(true);
    try {
      const r = await syncTimeClockMonthToPayrollAction({
        year: presence.year,
        month: presence.month,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setSyncAccount(r.data ?? null);
      router.refresh();
    } finally {
      setSyncRunning(false);
    }
  }

  const syncTitle =
    props.payrollStatus === null
      ? "Nuk ka payroll për këtë muaj"
      : props.payrollStatus !== "DRAFT"
        ? `Payroll-i është ${props.payrollStatus} — vetëm DRAFT sinkronizohet`
        : undefined;

  return (
    <>
      <AppSubBar
        flush
        title="Prezenca"
        description="Ditët e punës nga skanimet — rishikoni përjashtimet dhe sinkronizoni orët në payroll."
        actions={
          <>
            <div className="flex items-center gap-1">
              <Link href={stepHref(-1)} prefetch={false} aria-label="Muaji paraprak" className={NAV_BTN}>
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              </Link>
              <h2 className="min-w-[112px] text-center text-[13px] font-semibold text-ink-900">
                {monthLabel}
              </h2>
              <Link href={stepHref(1)} prefetch={false} aria-label="Muaji tjetër" className={NAV_BTN}>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            <Button
              type="button"
              disabled={presence.employees.length === 0}
              title={syncTitle}
              onClick={() => {
                setSyncAccount(null);
                setSyncOpen(true);
              }}
            >
              <RefreshCw aria-hidden />
              Sinkronizo me payroll
            </Button>
          </>
        }
      />

      {/* the month's figures, as one full-bleed strip */}
      <dl className="-mx-4 grid grid-cols-2 border-b border-line bg-white md:-mx-6 xl:grid-cols-4">
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Punonjës me skanime</dt>
          <dd className={`${STRIP_VALUE} text-ink-900`}>{presence.totals.employees}</dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Orë të punuara</dt>
          <dd className={`${STRIP_VALUE} text-ink-900`}>{h(presence.totals.workedMinutes)}</dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Orë shtesë</dt>
          <dd className={`${STRIP_VALUE} text-ink-900`}>{h(presence.totals.overtimeMinutes)}</dd>
        </div>
        <div className={STRIP_CELL}>
          <dt className={MICRO}>Për rishikim</dt>
          <dd
            className={`${STRIP_VALUE} ${
              presence.totals.reviewDays > 0 ? "text-tone-warning-fg" : "text-ink-900"
            }`}
          >
            {presence.totals.reviewDays}
          </dd>
        </div>
      </dl>

    <div className="space-y-4 pb-24 pt-4 md:pb-8">
      {/* exception queue and no-shows side by side — the queue first, because
          sync refuses employees with open days */}
      {presence.exceptions.length > 0 || presence.absences.length > 0 ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {presence.exceptions.length > 0 ? (
            <section className={`overflow-hidden ${CARD}`} aria-labelledby="prezenca-review-title">
              <header className={BOX_HEAD}>
                <AlertTriangle className="h-3.5 w-3.5 text-tone-warning-fg" aria-hidden />
                <h2 id="prezenca-review-title" className="text-[13px] font-semibold text-ink-900">
                  Ditë për rishikim
                  <span className="ml-1.5 font-normal tabular-nums text-ink-500">
                    {presence.exceptions.length}
                  </span>
                </h2>
                <p className="ml-auto text-[11.5px] text-ink-500">
                  Orët nuk llogariten derisa të zgjidhen
                </p>
              </header>
              <ul className="divide-y divide-line-soft">
                {presence.exceptions.map((ex) => {
                  const key = `${ex.employeeId}:${ex.workDateIso}`;
                  return (
                    <li key={key} className="flex min-h-[44px] items-center gap-3 px-4 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-ink-900">
                          {ex.employeeName}
                          <span className="ml-2 font-normal tabular-nums text-ink-500">
                            {ex.workDateIso.split("-").reverse().join(".")}
                            {ex.firstInAtIso ? ` · hyrja ${hhmm(ex.firstInAtIso)}` : ""}
                          </span>
                        </p>
                        <p className="truncate text-[12px] text-tone-warning-fg">{ex.reviewReason}</p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={resolveLoading === key || !canWriteTimeclock}
                        onClick={() => void openResolve(ex)}
                      >
                        {resolveLoading === key ? "Duke hapur…" : "Zgjidh…"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* Unexplained no-shows. A day with zero punches produces no derived row,
              so before this list an unexcused absence was simply invisible. */}
          {presence.absences.length > 0 ? (
            <section className={`overflow-hidden ${CARD}`} aria-labelledby="prezenca-absence-title">
              <header className={BOX_HEAD}>
                <AlarmClock className="h-3.5 w-3.5 text-tone-danger-fg" aria-hidden />
                <h2 id="prezenca-absence-title" className="text-[13px] font-semibold text-ink-900">
                  Mungesa të pashpjeguara
                  <span className="ml-1.5 font-normal tabular-nums text-ink-500">
                    {presence.absences.length}
                  </span>
                </h2>
                <p className="ml-auto text-[11.5px] text-ink-500">
                  Pa skanim, pa pushim të miratuar, pa festë
                </p>
              </header>
              <ul className="divide-y divide-line-soft">
                {presence.absences.map((a) => (
                  <li
                    key={`${a.employeeId}:${a.workDateIso}`}
                    className="flex h-[34px] items-center justify-between gap-2 px-4 text-[13px]"
                  >
                    <Link
                      href={`/punonjesit/${a.employeeId}`}
                      className="truncate font-medium text-ink-900 hover:underline"
                    >
                      {a.employeeName}
                    </Link>
                    <span className="shrink-0 tabular-nums text-ink-500">
                      {a.workDateIso.split("-").reverse().join(".")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* the month grid */}
      <section
        aria-label={`Prezenca · ${monthLabel}`}
        className="-mx-4 overflow-hidden border-y border-line bg-white md:-mx-6"
      >
        {presence.employees.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <AlarmClock className="mx-auto h-6 w-6 text-ink-300" aria-hidden />
            <p className="mt-2 text-[13px] font-semibold text-ink-900">
              Asnjë skanim për {monthLabel}.
            </p>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-500">
              Ditët shfaqen këtu sapo punonjësit të skanojnë kartelat në kiosk.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[940px] [--name-col:150px] md:[--name-col:240px]">
              {/* day header */}
              <div
                className="grid h-8 border-b border-line bg-fill-faint"
                style={{ gridTemplateColumns: `var(--name-col) repeat(${daysInMonth}, minmax(24px, 1fr)) 104px` }}
              >
                <div className="sticky left-0 z-[3] flex items-center border-r border-line-soft bg-fill-faint pl-4 pr-3 md:pl-6">
                  <span className={MICRO}>Punonjësi</span>
                </div>
                {dayNumbers.map((d) => (
                  <div
                    key={d}
                    className={`flex items-center justify-center text-[11px] font-medium tabular-nums ${
                      isWeekendCol(d) ? "text-ink-300" : "text-ink-500"
                    } ${isoOf(d) === props.todayIso ? "shadow-[inset_2px_0_0_#2563EB]" : ""}`}
                  >
                    {d}
                  </div>
                ))}
                <div className="flex items-center justify-end border-l border-line-soft pr-4 md:pr-6">
                  <span className={MICRO}>Orë</span>
                </div>
              </div>

              {presence.employees.map((emp) => {
                const byDay = new Map(emp.days.map((d) => [d.workDateIso, d]));
                return (
                  <div
                    key={emp.employeeId}
                    className="group grid border-b border-line-soft last:border-b-0 hover:bg-fill-faint"
                    style={{
                      gridTemplateColumns: `var(--name-col) repeat(${daysInMonth}, minmax(24px, 1fr)) 104px`,
                      height: ROW_H,
                    }}
                  >
                    <div className="sticky left-0 z-[3] flex min-w-0 items-center gap-1.5 border-r border-line-soft bg-white pl-4 pr-3 group-hover:bg-fill-faint md:pl-6">
                      <Link
                        href={`/punonjesit/${emp.employeeId}`}
                        className="min-w-0 truncate text-[13px] font-medium text-ink-900 hover:underline"
                      >
                        {emp.name}
                      </Link>
                      {emp.flags.length > 0 ? (
                        <span className="hidden shrink-0 gap-1 md:flex">
                          {emp.flags.map((f, i) => (
                            <span
                              key={i}
                              title={f.detail}
                              className={`rounded px-1 text-[10px] font-medium ${
                                f.severity === "warn"
                                  ? "bg-tone-danger-bg text-tone-danger-fg"
                                  : "bg-tone-info-bg text-tone-info-fg"
                              }`}
                            >
                              {f.article}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="hidden min-w-0 truncate text-[11.5px] text-ink-400 2xl:inline">
                          {emp.jobTitle ?? emp.departmentName ?? ""}
                        </span>
                      )}
                    </div>
                    {dayNumbers.map((d) => {
                      const day = byDay.get(isoOf(d));
                      const weekend = isWeekendCol(d);
                      if (!day) {
                        return (
                          <div
                            key={d}
                            className={`${weekend ? "bg-fill-faint" : ""} ${
                              isoOf(d) === props.todayIso ? "shadow-[inset_2px_0_0_#2563EB]" : ""
                            }`}
                          />
                        );
                      }
                      const review = day.status === "NEEDS_REVIEW";
                      return (
                        <div
                          key={d}
                          title={
                            review
                              ? `${emp.name} · ${day.reviewReason ?? "Për rishikim"}`
                              : `${emp.name} · ${h(day.workedMinutes)} orë · ${hhmm(day.firstInAtIso)}–${hhmm(day.lastOutAtIso)}`
                          }
                          className={`flex items-center justify-center text-[11px] font-medium tabular-nums ${
                            review
                              ? "bg-tone-warning-bg font-semibold text-tone-warning-fg"
                              : day.holidayMinutes > 0
                                ? "bg-[#fef9c3] text-[#854d0e]"
                                : weekend
                                  ? "bg-tone-info-bg text-tone-info-fg"
                                  : "bg-tone-success-bg text-tone-success-fg"
                          } ${isoOf(d) === props.todayIso ? "shadow-[inset_2px_0_0_#2563EB]" : ""}`}
                        >
                          {review ? "!" : h(day.workedMinutes)}
                        </div>
                      );
                    })}
                    <div className="flex flex-col items-end justify-center border-l border-line-soft pr-4 leading-tight md:pr-6">
                      <span className="text-[12.5px] font-semibold tabular-nums text-ink-900">
                        {h(emp.totals.workedMinutes)}
                      </span>
                      {emp.totals.overtimeMinutes > 0 ? (
                        <span className="whitespace-nowrap text-[10.5px] tabular-nums text-tone-warning-fg">
                          +{h(emp.totals.overtimeMinutes)} shtesë
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-fill-faint px-4 py-1.5 text-[11.5px] text-ink-500 md:px-6">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[3px] bg-tone-success-bg ring-1 ring-inset ring-tone-success-border" aria-hidden />
            Ditë pune
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[3px] bg-tone-info-bg ring-1 ring-inset ring-tone-info-fg/30" aria-hidden />
            Vikend i punuar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[3px] bg-[#fef9c3] ring-1 ring-inset ring-[#fde68a]" aria-hidden />
            Festë e punuar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[3px] bg-tone-warning-bg ring-1 ring-inset ring-tone-warning-border" aria-hidden />
            Për rishikim
          </span>
          <span className="ml-auto hidden text-ink-400 lg:inline">
            Etiketat Neni 23/27/30/31 tregojnë kufijtë e Ligjit të Punës — kaloni kursorin për detaje
          </span>
        </div>
      </section>

      <PrezencaResolveDialog
        target={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolved={() => {
          setResolveTarget(null);
          router.refresh();
        }}
      />

      {/* sync confirm/result */}
      <Dialog
        open={syncOpen}
        onOpenChange={(o) => {
          if (!o && !syncRunning) {
            setSyncOpen(false);
            setSyncAccount(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {syncAccount
                ? "Rezultati i sinkronizimit"
                : `Sinkronizo orët e ${monthLabel} me payroll?`}
            </DialogTitle>
          </DialogHeader>

          {syncAccount ? (
            <div className="space-y-3 text-[13px]">
              <p>
                {syncAccount.synced.length === 1
                  ? "1 punonjës u sinkronizua."
                  : `${syncAccount.synced.length} punonjës u sinkronizuan.`}
                {syncAccount.skipped.length > 0 ? (
                  <span className="ml-1 font-semibold text-tone-warning-fg">
                    {syncAccount.skipped.length} u kapërcyen:
                  </span>
                ) : null}
              </p>
              {syncAccount.skipped.length > 0 ? (
                <ul className="max-h-56 space-y-2 overflow-y-auto">
                  {syncAccount.skipped.map((s) => (
                    <li
                      key={s.employeeId}
                      className="rounded-btn border border-tone-warning-border bg-tone-warning-bg px-3 py-1.5 text-[12.5px]"
                    >
                      <p className="font-semibold text-tone-warning-fg">{s.employeeName}</p>
                      <p className="mt-0.5 text-tone-warning-fg">{s.reason}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
              {syncAccount.synced.length > 0 ? (
                <p className="text-[12px] text-ink-500">
                  Orët dhe shumat u rillogaritën në payroll-in DRAFT {syncAccount.month}/
                  {syncAccount.year}.{" "}
                  <Link
                    href={`/pagat/${syncAccount.payrollId}`}
                    className="font-semibold text-brand-blue hover:underline"
                  >
                    Hape payroll-in
                  </Link>
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2 text-[13px] text-ink-700">
              <p>
                Për çdo punonjës me skanime këtë muaj, orët e matura (të rregullta, shtesë, vikend,
                festë, natë) zëvendësojnë vlerat në payroll-in DRAFT dhe shumat rillogariten.
              </p>
              <p className="text-[12.5px] text-ink-500">
                Punonjësit me ditë për rishikim kapërcehen — zgjidhini më parë. Orët e pushimeve
                dhe shtesat manuale nuk preken.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              disabled={syncRunning}
              onClick={() => {
                setSyncOpen(false);
                setSyncAccount(null);
              }}
            >
              Mbyll
            </Button>
            {syncAccount ? null : (
              <Button
                type="button"
                disabled={syncRunning || !canPreparePayroll}
                onClick={() => void runSync()}
              >
                {syncRunning ? "Duke sinkronizuar…" : "Sinkronizo"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
}
