"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useCan } from "@/components/layout/capability-provider";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BTN_PRIMARY } from "@/modules/leaves/components/leave-ui";
import { LeaveRequestForm } from "@/modules/leaves/components/leave-request-form";
import type { PushimetEmployeeOptionDto } from "@/modules/leaves/types/pushimet";

/**
 * The header's "Regjistro pushim". On the Kërkesat tab the same form also sits
 * beside the queue; this dialog is the way in from every other tab.
 */
export function NewLeaveRequestButton({ employees }: { employees: PushimetEmployeeOptionDto[] }) {
  const [open, setOpen] = useState(false);
  const canWriteLeave = useCan("leave.write");

  // The form exists only to submit a request, so without leave.write the
  // control goes rather than opening a form that cannot be sent.
  if (!canWriteLeave) return null;

  return (
    <>
      <button type="button" className={BTN_PRIMARY} onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden />
        Regjistro pushim
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Regjistro pushim</DialogTitle>
          </DialogHeader>
          <LeaveRequestForm
            employees={employees}
            idPrefix="nl-dialog"
            approveOption
            onDone={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
