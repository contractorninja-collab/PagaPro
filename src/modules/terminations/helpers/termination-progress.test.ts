import { describe, expect, it } from "vitest";
import {
  computeTerminationProgress,
  type TerminationProgressInput,
} from "@/modules/terminations/helpers/termination-progress";

const base: TerminationProgressInput = {
  type: "LARGIM_VULLNETAR",
  status: "DRAFT",
  reason: null,
  details: null,
  finalPayrollRequired: true,
  finalPayrollId: null,
  generatedDocumentId: null,
};

describe("computeTerminationProgress", () => {
  it("a fresh voluntary draft has the reason done and approval next", () => {
    const p = computeTerminationProgress(base);
    expect(p.done).toBe(1);
    expect(p.total).toBe(5);
    expect(p.next).toBe("approval");
    expect(p.steps.complete).toBe("blocked");
  });

  it("an employer-initiated case without a reason starts at the reason", () => {
    const p = computeTerminationProgress({ ...base, type: "NGA_PUNEDHENESI" });
    expect(p.done).toBe(0);
    expect(p.next).toBe("reason");
  });

  it("approved with payroll prepared but no document points at the document", () => {
    const p = computeTerminationProgress({ ...base, status: "APPROVED", finalPayrollId: "p1" });
    expect(p.done).toBe(3);
    expect(p.next).toBe("document");
    expect(p.steps.complete).toBe("idle");
  });

  it("completion unlocks once approved and the final pay is not required", () => {
    const p = computeTerminationProgress({
      ...base,
      status: "APPROVED",
      finalPayrollRequired: false,
      generatedDocumentId: "d1",
    });
    expect(p.done).toBe(4);
    expect(p.next).toBe("complete");
    expect(p.steps.complete).toBe("active");
  });

  it("approved without the required final pay keeps completion blocked", () => {
    const p = computeTerminationProgress({ ...base, status: "APPROVED", generatedDocumentId: "d1" });
    expect(p.next).toBe("finalPay");
    expect(p.steps.complete).toBe("blocked");
  });

  it("completed and cancelled cases are closed with no next step", () => {
    const done = computeTerminationProgress({
      ...base,
      status: "COMPLETED",
      finalPayrollId: "p1",
      generatedDocumentId: "d1",
    });
    expect(done).toMatchObject({ done: 5, closed: true, next: null });
    const cancelled = computeTerminationProgress({ ...base, status: "CANCELLED" });
    expect(cancelled).toMatchObject({ closed: true, next: null });
    expect(cancelled.steps.approval).toBe("idle");
  });
});
