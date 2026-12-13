import { useMemo } from "react";
import type { PushimetBalanceRowDto } from "@/modules/leaves/types/pushimet";
import { LeaveBalanceTable } from "@/modules/leaves/components/leave-balance-table";
import type { AttentionContext } from "@/modules/leaves/helpers/leave-balance-attention";

/**
 * Personal and medical leave quotas, on the same terms as the annual sheet:
 * one row per person per quota, so the count is rows, not people. Non-annual
 * rows carry no carry-over, accrual or projection, and the table drops those
 * columns rather than printing a column of zeros.
 */
export function OtherLeaveBalancePanel({
  balances,
  attention,
}: {
  /** The full array; this filters out the annual rows the panel above owns. */
  balances: PushimetBalanceRowDto[];
  attention: AttentionContext;
}) {
  const rows = useMemo(
    () => balances.filter((b) => b.leaveType !== "PUSHIM_VJETOR"),
    [balances],
  );

  if (rows.length === 0) return null;

  return (
    <LeaveBalanceTable
      rows={rows}
      attention={attention}
      variant="other"
      title="Lloje të tjera me kuotë vjetore"
    />
  );
}
