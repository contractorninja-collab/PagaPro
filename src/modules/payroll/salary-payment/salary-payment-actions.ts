"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCapability } from "@/server/company-context";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import {
  companySenderName,
  queueEmployeeWhatsApp,
  type WhatsAppQueueSummary,
} from "@/modules/notifications/services/employee-whatsapp-queue";
import { formatMessageDate, sendQueuedWhatsAppSoon } from "@/modules/notifications/services/send-soon";
import { clearSalariesPaid, recordSalariesPaid, salaryPaidDedupeKey } from "./salary-payment-service";

export type SalaryPaymentActionResult =
  | { ok: true; whatsapp?: WhatsAppQueueSummary }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const recordSchema = z.object({
  payrollId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Zgjidhni datën."),
});

/** Records the date salaries reached employees and tells them on WhatsApp. */
export async function recordSalariesPaidAction(raw: unknown): Promise<SalaryPaymentActionResult> {
  const gate = await requireCapability("payroll.prepare");
  if (!gate.ok) return { ok: false, error: gate.error };
  const parsed = recordSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Zgjidhni datën.", fieldErrors: { date: "Zgjidhni datën." } };
  }
  const { companyId, user } = gate.context;
  const result = await recordSalariesPaid({
    companyId,
    payrollId: parsed.data.payrollId,
    date: parsed.data.date,
    actorUserId: user.id,
  });
  if (!result.ok) {
    switch (result.code) {
      case "NOT_FOUND":
        return { ok: false, error: "Paga e këtij muaji nuk u gjet." };
      case "NOT_APPROVED":
        return { ok: false, error: "Pagesa shënohet vetëm pasi paga e muajit të jetë e miratuar." };
      case "future":
        return { ok: false, error: "Data nuk mund të jetë në të ardhmen.", fieldErrors: { date: "Data nuk mund të jetë në të ardhmen." } };
      case "before_period":
        return { ok: false, error: "Data nuk mund të jetë para muajit të pagës.", fieldErrors: { date: "Data nuk mund të jetë para muajit të pagës." } };
      default:
        return { ok: false, error: "Data nuk është e vlefshme.", fieldErrors: { date: "Data nuk është e vlefshme." } };
    }
  }

  let whatsapp: WhatsAppQueueSummary | undefined;
  try {
    const company = await companySenderName(companyId);
    const month = payrollMonthLabel(result.year, result.month).toLocaleLowerCase("sq");
    const date = formatMessageDate(parsed.data.date);
    whatsapp = await queueEmployeeWhatsApp(
      companyId,
      result.employeeIds.map((employeeId) => ({
        employeeId,
        topic: "SALARY_PAID" as const,
        payload: { template: "salary_paid" as const, params: [company, month, date] },
        dedupeKey: salaryPaidDedupeKey(parsed.data.payrollId, employeeId),
      })),
    );
    if (whatsapp.queued > 0) sendQueuedWhatsAppSoon(companyId);
  } catch (err) {
    // The payment record stands; only the messages failed to queue.
    console.error("[pagapro] whatsapp: queueing salary-paid messages failed", err);
  }

  revalidatePath(`/pagat/${parsed.data.payrollId}`);
  return { ok: true, whatsapp };
}

export async function clearSalariesPaidAction(payrollId: string): Promise<SalaryPaymentActionResult> {
  const gate = await requireCapability("payroll.prepare");
  if (!gate.ok) return { ok: false, error: gate.error };
  if (typeof payrollId !== "string" || !payrollId) return { ok: false, error: "Kërkesë e pavlefshme." };
  const { companyId, user } = gate.context;
  const result = await clearSalariesPaid({ companyId, payrollId, actorUserId: user.id });
  if (!result.ok) return { ok: false, error: "Paga e këtij muaji nuk u gjet." };
  revalidatePath(`/pagat/${payrollId}`);
  return { ok: true };
}
