"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { PhoneFab } from "@/components/layout/phone-fab";
import { useCan } from "@/components/layout/capability-provider";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LeaveRequestForm } from "@/modules/leaves/components/leave-request-form";
import type { PushimetEmployeeOptionDto } from "@/modules/leaves/types/pushimet";

/**
 * The header's "Regjistro pushim" — the one way in to the register form, on
 * every tab. (It used to sit inline beside the queue as well, a second copy of
 * the same form taking a third of the page.)
 */
export function NewLeaveRequestButton({
  employees,
  variant = "button",
  allowHalfDay = false,
}: {
  employees: PushimetEmployeeOptionDto[];
  /** The company allows half-day annual leave (Pushimet → Rregullat). */
  allowHalfDay?: boolean;
  /** "fab": the phone floating button (hidden from `sm` up). */
  variant?: "button" | "fab";
}) {
  const [open, setOpen] = useState(false);
  const canWriteLeave = useCan("leave.write");

  // The form exists only to submit a request, so without leave.write the
  // control goes rather than opening a form that cannot be sent.
  if (!canWriteLeave) return null;

  return (
    <>
      {variant === "fab" ? (
        <PhoneFab icon={Plus} label="Regjistro pushim" onClick={() => setOpen(true)} />
      ) : (
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus aria-hidden />
          Regjistro pushim
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Regjistro pushim</DialogTitle>
          </DialogHeader>
          <LeaveRequestForm
            employees={employees}
            idPrefix="nl-dialog"
            approveOption
            allowHalfDay={allowHalfDay}
            onDone={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
