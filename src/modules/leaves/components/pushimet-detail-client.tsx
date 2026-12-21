"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useCan } from "@/components/layout/capability-provider";
import { AppSubBar } from "@/components/layout/app-sub-bar";
import { LeaveStatusBadge } from "@/modules/leaves/components/leave-status-badge";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEAVE_TYPE_TONES } from "@/modules/leaves/components/leave-ui";
import { formatLeaveRange } from "@/modules/leaves/helpers/leave-date-range";
import { fmtDays } from "@/modules/leaves/helpers/leave-balance-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  approveLeaveRequestAction,
  cancelLeaveRequestAction,
  generateLeaveDocumentAction,
  linkSickInterruptingAnnualLeaveAction,
  rejectLeaveRequestAction,
  revokeLeaveRequestAction,
} from "@/modules/leaves/actions/leave-actions";
import { formatSqDate } from "@/modules/employees/components/employees-labels";
import {
  LEAVE_TYPE_LABELS_SQ,
  LEAVE_SUBTYPE_LABELS_SQ,
  leaveEventLabelSq,
} from "@/modules/leaves/helpers/leave-type-metadata";
import { payrollImpactLabel } from "@/modules/leaves/helpers/payroll-impact-label";
import { LEAVE_STATUS_LABELS_SQ } from "@/modules/leaves/helpers/leave-status-labels";
import type {
  PushimetLeaveRowDto,
  PushimetTemplateOptionDto,
} from "@/modules/leaves/types/pushimet";

export type PushimetDetailSerialized = {
  row: PushimetLeaveRowDto;
  documents: {
    leaveDocumentId: string;
    artifactId: string;
    title: string | null;
    createdAtIso: string;
  }[];
  createdByLabel: string | null;
};

export type PushimetTimelineSerialized = {
  id: string;
  occurredAtIso: string;
  eventType: string;
  title: string;
  body: string | null;
  actorLabel: string | null;
  metadataJson: string | null;
};

export type PushimetBalanceSerialized = {
  id: string;
  leaveType: PushimetLeaveRowDto["type"];
  year: number;
  yearlyQuota: string;
  accruedDays: string;
  usedDays: string;
  pendingDays: string;
  remainingDays: string;
  carryOverDays: string;
};

/** Header actions: full-width touch targets on phones, the compact D size from sm up. */
const PHONE_ACTION = "h-11 flex-1 text-[14px] sm:h-7 sm:flex-none sm:text-[12.5px]";

const BAL_TH =
  "h-8 whitespace-nowrap border-y border-line-soft bg-fill-faint px-3 text-left align-middle text-[11.5px] font-medium text-ink-500 first:pl-4 last:pr-4 md:first:pl-5 md:last:pr-5";
const BAL_TD =
  "h-[34px] whitespace-nowrap border-b border-line-soft px-3 align-middle text-[13px] text-ink-700 first:pl-4 last:pr-4 md:first:pl-5 md:last:pr-5";
const CONTROL =
  "h-8 w-full rounded-btn border border-line-strong bg-white px-2.5 text-[13px] text-ink-900 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";
const TEXTAREA =
  "w-full rounded-btn border border-line-strong bg-white px-2.5 py-2 text-[13px] text-ink-900 placeholder:text-ink-400 focus-visible:border-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

export function PushimetDetailClient(props: {
  detail: PushimetDetailSerialized;
  timeline: PushimetTimelineSerialized[];
  balancesByYear: { year: number; rows: PushimetBalanceSerialized[] }[];
  upcoming: PushimetLeaveRowDto[];
  history: PushimetLeaveRowDto[];
  templates: PushimetTemplateOptionDto[];
}) {
  const router = useRouter();
  const { row } = props.detail;

  const canWriteLeave = useCan("leave.write");
  const canWriteDocuments = useCan("documents.write");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [genOpen, setGenOpen] = useState(false);
  const [genTemplateId, setGenTemplateId] = useState(
    props.templates[0]?.id ?? "",
  );
  const [linkInterruptOpen, setLinkInterruptOpen] = useState(false);
  const [sickInterruptLeaveId, setSickInterruptLeaveId] = useState("");

  function refresh() {
    router.refresh();
  }

  async function approve() {
    const r = await approveLeaveRequestAction(row.id);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Pushimi u miratua.");
    refresh();
  }

  async function cancel() {
    const r = await cancelLeaveRequestAction(row.id);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Kërkesa u anulua.");
    refresh();
  }

  async function rejectConfirm() {
    const r = await rejectLeaveRequestAction({
      leaveId: row.id,
      rejectionReason: rejectReason.trim() || undefined,
    });
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Pushimi u refuzua.");
    setRejectOpen(false);
    setRejectReason("");
    refresh();
  }

  async function revokeConfirm() {
    const r = await revokeLeaveRequestAction({
      leaveId: row.id,
      reason: revokeReason.trim() || undefined,
    });
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Pushimi u revokua dhe balancat u rikthyen.");
    setRevokeOpen(false);
    setRevokeReason("");
    refresh();
  }

  async function generateConfirm() {
    if (!genTemplateId) {
      toast.error("Zgjidhni një shabllon.");
      return;
    }
    const r = await generateLeaveDocumentAction({
      leaveRequestId: row.id,
      documentTemplateId: genTemplateId,
    });
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Dokumenti u gjenerua.");
    setGenOpen(false);
    refresh();
  }

  async function confirmLinkInterrupt() {
    const trimmed = sickInterruptLeaveId.trim();
    if (!trimmed) {
      toast.error("Vendosni ID të pushimit mjekësor të miratuar.");
      return;
    }
    const r = await linkSickInterruptingAnnualLeaveAction({
      annualLeaveId: row.id,
      sickLeaveId: trimmed,
    });
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success("Lidhja Art 34.2 u ruajt.");
    setLinkInterruptOpen(false);
    setSickInterruptLeaveId("");
    refresh();
  }

  const payrollNarrative =
    row.status === "APPROVED"
      ? row.affectsPayroll
        ? row.isPaid
          ? "Ky pushim klasifikohet si i paguar: orët e pushimit të paguar përfshihen në gjenerimin e payroll-it mujor si orë të mbuluara nga paga bazë."
          : "Ky pushim është pa pagesë: orët përjashtohen nga paga efektive dhe përpunohen si zbritje në spreadsheet-in e payroll-it."
        : "Ky rekord nuk ndikon në payroll (flamuri affectsPayroll është i fikur — përdoret për përjashtime operative)."
      : row.status === "CANCELLED" || row.status === "REJECTED"
        ? "Statusi nuk gjeneron rreshta payroll."
        : "Pas miratimit, sistemi sinjalizon automatikisht payroll-in për periudhat përkatëse.";

  const days = row.workingDays ?? row.totalDays;
  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Periudha",
      value: formatLeaveRange(row.startDateIso, row.endDateIso, row.dayPart),
    },
    {
      label: "Ditë pune",
      value: row.workingDays ? fmtDays(row.workingDays) : "—",
    },
    {
      label: "Ditë kalendari",
      value: row.totalDays ? fmtDays(row.totalDays) : "—",
    },
    { label: "Orë", value: row.totalHours ? fmtDays(row.totalHours) : "—" },
    { label: "Pagat", value: payrollImpactLabel(row) },
  ];

  return (
    <>
      <AppSubBar
        dense
        backHref="/pushimet"
        backLabel="Pushimet"
        title={
          <>
            {row.employeeName}
            <span className="font-normal text-ink-400"> · </span>
            {LEAVE_TYPE_LABELS_SQ[row.type]}
          </>
        }
        status={<LeaveStatusBadge status={row.status} />}
        description={
          <>
            <span>
              {row.departmentName ?? "Pa departament"}
              {days ? ` · ${fmtDays(days)} ditë` : ""}
              {" · "}
              <Link
                href={`/punonjesit/${row.employeeId}`}
                className="font-medium text-brand-blue hover:underline"
              >
                Profili i punonjësit
              </Link>
            </span>
          </>
        }
        tabs={
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-soft pb-3 pt-2.5">
            {facts.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-[11px] text-ink-500">{f.label}</dt>
                <dd className="m-0 font-display text-[15px] font-bold tabular-nums leading-tight text-ink-900">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        }
        actions={
          <>
            {row.status === "PENDING" && canWriteLeave ? (
              <>
                <Button type="button" className={PHONE_ACTION} onClick={() => void approve()}>
                  Mirato
                </Button>
                <Button
                  type="button"
                  className={PHONE_ACTION}
                  variant="destructiveOutline"
                  onClick={() => setRejectOpen(true)}
                >
                  Refuzo
                </Button>
              </>
            ) : null}
            {(row.status === "DRAFT" || row.status === "PENDING") &&
            canWriteLeave ? (
              <Button
                type="button"
                className={PHONE_ACTION}
                variant="secondary"
                onClick={() => void cancel()}
              >
                Anulo
              </Button>
            ) : null}
            {row.status === "APPROVED" ? (
              <>
                {/* Two capabilities in one branch: the document is
                    documents.write, revoking the leave is leave.write. */}
                {canWriteLeave ? (
                  <Button
                    type="button"
                    className={PHONE_ACTION}
                    variant="secondary"
                    onClick={() => setRevokeOpen(true)}
                  >
                    Revoko
                  </Button>
                ) : null}
                {canWriteDocuments ? (
                  <Button type="button" className={PHONE_ACTION} onClick={() => setGenOpen(true)}>
                    Gjenero dokument
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
          <Section title="Kërkesa">
            <dl className="m-0 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              <Field label="Lloji" value={LEAVE_TYPE_LABELS_SQ[row.type]} />
              <Field
                label="Nën-lloji"
                value={
                  row.subtype === "NONE"
                    ? "—"
                    : LEAVE_SUBTYPE_LABELS_SQ[row.subtype]
                }
              />
              <Field
                label="Fillimi"
                value={formatSqDate(row.startDateIso)}
                className="tabular-nums"
              />
              <Field
                label="Mbarimi"
                value={formatSqDate(row.endDateIso)}
                className="tabular-nums"
              />
              <Field
                label="Ditë kalendari"
                value={row.totalDays ?? "—"}
                className="tabular-nums"
              />
              <Field
                label="Ditë pune"
                value={row.workingDays ?? "—"}
                className="tabular-nums"
              />
              <Field
                label="Orë gjithsej"
                value={row.totalHours ?? "—"}
                className="tabular-nums"
              />
              <Field
                label="Statusi"
                value={LEAVE_STATUS_LABELS_SQ[row.status]}
              />
              <Field
                label="Arsyeja"
                value={
                  <span className="whitespace-pre-wrap">
                    {row.reason?.trim() || "—"}
                  </span>
                }
                wide
              />
              {row.rejectionReason ? (
                <Field
                  label="Refuzimi"
                  value={
                    <span className="whitespace-pre-wrap">
                      {row.rejectionReason}
                    </span>
                  }
                  className="text-tone-danger-fg"
                  wide
                />
              ) : null}
              {row.balanceOverrideApprovedBy ? (
                <Field
                  label="Tejkalim bilanci"
                  value={`Aprovuar me shkrim nga: ${row.balanceOverrideApprovedBy}. Bilanci shkon në minus dhe rimbushet me akumulimin e muajve në vijim.`}
                  className="text-tone-warning-fg"
                  wide
                />
              ) : null}
              <Field
                label="Vendimi"
                value={
                  row.decidedAtIso
                    ? `${formatSqDate(row.decidedAtIso)}${row.decidedByLabel ? ` · ${row.decidedByLabel}` : ""}`
                    : "—"
                }
              />
              <Field
                label="Krijuar nga"
                value={props.detail.createdByLabel ?? "—"}
              />
            </dl>
            <p className="m-0 mt-2.5 text-[12px] leading-relaxed text-ink-500">
              {payrollNarrative}
            </p>
          </Section>

          {row.type === "PUSHIM_VJETOR" && row.status === "APPROVED" ? (
            <Section title="Ndërprerje gjatë pushimit vjetor (Neni 34.2)">
              {row.interruptedByLeaveRequestId ? (
                <p className="m-0 text-[13px] text-ink-700">
                  I lidhur me pushimin mjekësor:{" "}
                  <Link
                    href={`/pushimet/${row.interruptedByLeaveRequestId}`}
                    className="font-medium text-brand-blue hover:underline"
                  >
                    {row.interruptedByLeaveRequestId.slice(0, 12)}…
                  </Link>
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="m-0 min-w-0 flex-[1_1_320px] text-[12.5px] leading-relaxed text-ink-500">
                    Nëse punonjësi është sëmurë gjatë këtij intervali, lidhni
                    kërkesën mjekësore për të shmangur dyfishimin e orëve në
                    pagë.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!canWriteLeave}
                    onClick={() => setLinkInterruptOpen(true)}
                  >
                    Lidh pushim mjekësor…
                  </Button>
                </div>
              )}
            </Section>
          ) : null}

          <Section title="Bilanci i punonjësit">
            {props.balancesByYear.length === 0 ? (
              <p className="m-0 text-[12.5px] text-ink-500">
                Nuk ka të dhëna bilanci për punonjësin.
              </p>
            ) : (
              <>
              <ul className="-mx-4 divide-y divide-line-soft sm:hidden">
                {props.balancesByYear.flatMap((group) =>
                  group.rows.map((b) => {
                    const annual = b.leaveType === "PUSHIM_VJETOR";
                    const negative = parseFloat(b.remainingDays) < 0;
                    return (
                      <li key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] text-ink-900">
                            <span className="tabular-nums text-ink-400">{group.year}</span>{" "}
                            {LEAVE_TYPE_LABELS_SQ[b.leaveType]}
                          </span>
                          <span className="block text-[12px] tabular-nums text-ink-500">
                            përdorur {fmtDays(b.usedDays)} nga {fmtDays(b.yearlyQuota)}
                            {annual && parseFloat(b.pendingDays) > 0 ? ` · ${fmtDays(b.pendingDays)} në pritje` : ""}
                            {annual && parseFloat(b.carryOverDays) > 0 ? ` · ${fmtDays(b.carryOverDays)} bartur` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span
                            className={`block text-[17px] font-semibold leading-tight tabular-nums ${
                              negative ? "text-tone-danger-fg" : "text-ink-900"
                            }`}
                          >
                            {fmtDays(b.remainingDays)}
                          </span>
                          <span className="block text-[11px] text-ink-500">mbetur</span>
                        </span>
                      </li>
                    );
                  }),
                )}
              </ul>
              <div className="-mx-4 hidden overflow-x-auto sm:block md:-mx-5">
                <table className="w-full min-w-[620px] border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <th className={BAL_TH}>Viti · lloji</th>
                      <th className={`${BAL_TH} text-right`}>Kuota</th>
                      <th className={`${BAL_TH} text-right`}>Akumuluar</th>
                      <th className={`${BAL_TH} text-right`}>Bartur</th>
                      <th className={`${BAL_TH} text-right`}>Përdorur</th>
                      <th className={`${BAL_TH} text-right`}>Në pritje</th>
                      <th className={`${BAL_TH} text-right`}>Mbetur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.balancesByYear.flatMap((group) =>
                      group.rows.map((b) => {
                        const annual = b.leaveType === "PUSHIM_VJETOR";
                        const negative = parseFloat(b.remainingDays) < 0;
                        return (
                          <tr key={b.id} className="hover:bg-fill-faint">
                            <td className={BAL_TD}>
                              <span className="tabular-nums text-ink-400">
                                {group.year}
                              </span>{" "}
                              <span className="text-ink-900">
                                {LEAVE_TYPE_LABELS_SQ[b.leaveType]}
                              </span>
                            </td>
                            <td className={`${BAL_TD} text-right tabular-nums`}>
                              {fmtDays(b.yearlyQuota)}
                            </td>
                            <td className={`${BAL_TD} text-right tabular-nums`}>
                              {annual ? fmtDays(b.accruedDays) : "—"}
                            </td>
                            <td className={`${BAL_TD} text-right tabular-nums`}>
                              {annual ? fmtDays(b.carryOverDays) : "—"}
                            </td>
                            <td className={`${BAL_TD} text-right tabular-nums`}>
                              {fmtDays(b.usedDays)}
                            </td>
                            <td className={`${BAL_TD} text-right tabular-nums`}>
                              {annual ? fmtDays(b.pendingDays) : "—"}
                            </td>
                            <td
                              className={`${BAL_TD} text-right font-semibold tabular-nums ${
                                negative
                                  ? "text-tone-danger-fg"
                                  : "text-ink-900"
                              }`}
                            >
                              {fmtDays(b.remainingDays)}
                            </td>
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
              </>
            )}
            <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-ink-400">
              Akumuluar = ditët e fituara deri sot. Festat zyrtare dhe pushimi
              mjekësor i miratuar gjatë pushimit vjetor nuk zbriten nga bilanci
              (Neni 34).
            </p>
          </Section>

          <Section title="Aktiviteti">
            {props.timeline.length === 0 ? (
              <p className="m-0 text-[12.5px] text-ink-500">
                Ende pa ngjarje të lidhura.
              </p>
            ) : (
              <ol className="m-0 list-none p-0">
                {props.timeline.map((ev) => (
                  <li
                    key={ev.id}
                    className="grid grid-cols-[92px_minmax(0,1fr)] gap-3 border-b border-line-soft py-1.5 text-[13px] last:border-0"
                  >
                    <span className="tabular-nums text-ink-400">
                      {formatSqDate(ev.occurredAtIso)}
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-ink-900">
                        {ev.title}
                        <span className="ml-2 text-[11.5px] text-ink-400">
                          {leaveEventLabelSq(ev.eventType)}
                          {ev.actorLabel ? ` · ${ev.actorLabel}` : ""}
                        </span>
                      </p>
                      {ev.body ? (
                        <p className="m-0 mt-0.5 whitespace-pre-wrap text-[12px] text-ink-500">
                          {ev.body}
                        </p>
                      ) : null}
                      {/* The raw JSON is audit material, not reading material — it
                          stays available but folded away instead of dumped inline. */}
                      {ev.metadataJson ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[11.5px] font-medium text-ink-400 hover:text-brand-blue">
                            Të dhëna teknike
                          </summary>
                          <pre className="mt-1 max-h-40 overflow-auto rounded-btn border border-line-soft bg-fill-faint p-2 text-[11px] leading-snug text-ink-500">
                            {ev.metadataJson}
                          </pre>
                        </details>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        <aside className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
          <RailBlock title="Dokumentet">
            {props.detail.documents.length === 0 ? (
              <p className="m-0 text-[12.5px] text-ink-500">
                Ende pa dokument. Pas miratimit gjenerohet nga shabllonet e
                pushimit.
              </p>
            ) : (
              <ul className="m-0 list-none space-y-1.5 p-0">
                {props.detail.documents.map((d) => (
                  <li
                    key={d.leaveDocumentId}
                    className="flex items-start gap-2 text-[12.5px]"
                  >
                    <FileText
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <Link
                        href={`/dokumentet/${d.artifactId}`}
                        className="block truncate font-medium text-ink-900 hover:text-brand-blue hover:underline"
                      >
                        {d.title ?? "Dokument"}
                      </Link>
                      <span className="text-[11.5px] tabular-nums text-ink-400">
                        {formatSqDate(d.createdAtIso)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </RailBlock>

          <RailBlock title="Në vijim">
            <LeaveMiniList
              rows={props.upcoming}
              currentId={row.id}
              empty="Asnjë pushim tjetër në horizont."
            />
          </RailBlock>

          <RailBlock title="Historiku">
            <LeaveMiniList
              rows={props.history}
              currentId={row.id}
              empty="Nuk ka historik."
            />
          </RailBlock>
        </aside>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refuzo kërkesën</DialogTitle>
          </DialogHeader>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={4}
            className={TEXTAREA}
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRejectOpen(false)}
            >
              Mbyll
            </Button>
            <Button type="button" onClick={() => void rejectConfirm()}>
              Konfirmo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoko pushimin e miratuar</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-ink-500">
            Pushimi kalon në status të anuluar dhe ditët kthehen në balancë. E
            pamundur nëse përputhet me një payroll të kyçur. Arsyeja
            (opsionale):
          </p>
          <textarea
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            rows={3}
            className={TEXTAREA}
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRevokeOpen(false)}
            >
              Mbyll
            </Button>
            <Button type="button" onClick={() => void revokeConfirm()}>
              Revoko
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gjenero dokument</DialogTitle>
          </DialogHeader>
          {props.templates.length === 0 ? (
            <p className="text-[13px] text-ink-500">
              Nuk ka shabllone LEAVE aktive. Kaloni te moduli Dokumentet për të
              publikuar një version.
            </p>
          ) : (
            <select
              value={genTemplateId}
              onChange={(e) => setGenTemplateId(e.target.value)}
              className={CONTROL}
            >
              {props.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setGenOpen(false)}
            >
              Anulo
            </Button>
            <Button
              type="button"
              disabled={props.templates.length === 0}
              onClick={() => void generateConfirm()}
            >
              Gjenero
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkInterruptOpen} onOpenChange={setLinkInterruptOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lidh ndërprerjen (Art 34.2)</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-ink-500">
            Vendosni ID-në e pushimit mjekësor të miratuar që mbivendoset me
            këtë pushim vjetor.
          </p>
          <input
            value={sickInterruptLeaveId}
            onChange={(e) => setSickInterruptLeaveId(e.target.value)}
            placeholder="ID kërkese"
            className={`${CONTROL} font-mono`}
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setLinkInterruptOpen(false)}
            >
              Anulo
            </Button>
            <Button type="button" onClick={() => void confirmLinkInterrupt()}>
              Ruaj lidhjen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ------------------------------------------------------------------ pieces */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="px-4 py-3.5 md:px-5">
      <h2 className="m-0 mb-1 text-[13px] font-semibold text-ink-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({
  label,
  value,
  className,
  wide = false,
}: {
  label: string;
  value: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[132px_minmax(0,1fr)] gap-3 border-b border-line-soft py-1.5 text-[13px]",
        wide && "sm:col-span-2",
      )}
    >
      <dt className="text-ink-500">{label}</dt>
      <dd className={cn("m-0 min-w-0 break-words text-ink-900", className)}>
        {value}
      </dd>
    </div>
  );
}

function RailBlock({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="px-4 py-3">
      <h3 className="m-0 mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-400">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Other leave of the same person: one line each, the current one marked. */
function LeaveMiniList({
  rows,
  currentId,
  empty,
}: {
  rows: PushimetLeaveRowDto[];
  currentId: string;
  empty: string;
}) {
  if (rows.length === 0)
    return <p className="m-0 text-[12.5px] text-ink-500">{empty}</p>;
  return (
    <ul className="m-0 list-none space-y-1 p-0">
      {rows.map((r) => {
        const current = r.id === currentId;
        return (
          <li key={r.id}>
            <Link
              href={`/pushimet/${r.id}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mx-1.5 flex items-center gap-2 rounded-btn px-1.5 py-1 text-[12.5px] transition-colors hover:bg-fill-faint",
                current && "bg-fill",
              )}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${LEAVE_TYPE_TONES[r.type].dot}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-ink-900">
                {LEAVE_TYPE_LABELS_SQ[r.type]}
                <span className="text-ink-400">
                  {" "}
                  · {LEAVE_STATUS_LABELS_SQ[r.status]}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-ink-500">
                {formatLeaveRange(r.startDateIso, r.endDateIso)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
