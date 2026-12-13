import type { TerminationStatus, TerminationType } from "@prisma/client";

/**
 * The Largimet checklist, derived purely from the termination row. The list
 * ("2 nga 5") and the case view both read it, so they can never disagree.
 *
 * The unused-leave step is informational and is not counted: nothing in the
 * workflow depends on it.
 */
export type TerminationStepKey = "reason" | "approval" | "document" | "finalPay" | "complete";

export type TerminationStepState = "done" | "active" | "blocked" | "idle";

export interface TerminationProgressInput {
  type: TerminationType;
  status: TerminationStatus;
  reason: string | null;
  details: string | null;
  finalPayrollRequired: boolean;
  finalPayrollId: string | null;
  generatedDocumentId: string | null;
}

export interface TerminationProgress {
  steps: Record<TerminationStepKey, TerminationStepState>;
  done: number;
  total: number;
  /** The first step still to do, or null once the case is closed. */
  next: TerminationStepKey | null;
  closed: boolean;
}

export const TERMINATION_STEP_ORDER: readonly TerminationStepKey[] = [
  "reason",
  "approval",
  "document",
  "finalPay",
  "complete",
];

export const TERMINATION_NEXT_STEP_LABELS: Record<TerminationStepKey, string> = {
  reason: "Plotëso arsyen",
  approval: "Në pritje të miratimit",
  document: "Gjenero vendimin",
  finalPay: "Përgatit pagën e fundit",
  complete: "Gati për përfundim",
};

export function reasonStepComplete(input: Pick<TerminationProgressInput, "type" | "reason" | "details">) {
  if (input.type === "PA_PARALAJMERIM" || input.type === "NGA_PUNEDHENESI") {
    return Boolean(input.reason?.trim());
  }
  if (input.type === "MANUAL") return Boolean(input.details?.trim());
  return true;
}

export function computeTerminationProgress(input: TerminationProgressInput): TerminationProgress {
  const approved = input.status === "APPROVED" || input.status === "COMPLETED";
  const completed = input.status === "COMPLETED";
  const cancelled = input.status === "CANCELLED";

  const isDone: Record<TerminationStepKey, boolean> = {
    reason: reasonStepComplete(input),
    approval: approved,
    document: input.generatedDocumentId != null,
    finalPay: !input.finalPayrollRequired || input.finalPayrollId != null,
    complete: completed,
  };

  const steps = {} as Record<TerminationStepKey, TerminationStepState>;
  let next: TerminationStepKey | null = null;
  for (const key of TERMINATION_STEP_ORDER) {
    if (isDone[key]) {
      steps[key] = "done";
      continue;
    }
    if (cancelled || completed) {
      steps[key] = "idle";
      continue;
    }
    // Completing needs approval and, when required, the final pay run.
    const blocked = key === "complete" && (!isDone.approval || !isDone.finalPay || !isDone.reason);
    steps[key] = blocked ? "blocked" : next == null ? "active" : "idle";
    if (next == null && !blocked) next = key;
  }

  const done = TERMINATION_STEP_ORDER.filter((k) => isDone[k]).length;
  return {
    steps,
    done,
    total: TERMINATION_STEP_ORDER.length,
    next: cancelled || completed ? null : next,
    closed: cancelled || completed,
  };
}
