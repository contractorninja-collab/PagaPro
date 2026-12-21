"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { FileStack, MoreVertical, TriangleAlert } from "lucide-react";
import { useCan } from "@/components/layout/capability-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * "Lësho vërejtje" lives in the sub-bar next to the other register actions.
 *
 * It used to be one of the quick-start tiles, but those are now filters (click
 * a category, see that category) — an action that opens a dialog doesn't
 * belong mixed into a row of things that filter. Self-contained so it can sit
 * in the server-rendered sub-bar without threading dialog state through the
 * register's client component.
 */
export function WarningIssueTrigger({
  children,
  variant = "button",
  templatesHref,
}: {
  children: ReactNode;
  /**
   * "phone-menu": the phone header's ⋮ menu — "Lësho vërejtje" plus, when
   * given, a link to the templates. The dialog sits outside the menu so it
   * survives the menu closing.
   */
  variant?: "button" | "phone-menu";
  templatesHref?: string;
}) {
  const [open, setOpen] = useState(false);

  /**
   * Issuing a vërejtje is a disciplinary act against an employee record, so it
   * is employees.write rather than documents.write — the document is a
   * by-product. Gated here rather than at the mount so it holds wherever the
   * trigger is placed.
   */
  const canIssueWarnings = useCan("employees.write");
  if (variant === "phone-menu") {
    if (!canIssueWarnings && !templatesHref) return null;
  } else if (!canIssueWarnings) {
    return null;
  }

  return (
    <>
      {variant === "phone-menu" ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="h-10 w-10 p-0 [&_svg]:h-5 [&_svg]:w-5"
              aria-label="Më shumë veprime"
            >
              <MoreVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {canIssueWarnings ? (
              <DropdownMenuItem className="h-10 cursor-pointer" onSelect={() => setOpen(true)}>
                <TriangleAlert className="mr-2 h-4 w-4" aria-hidden />
                Lësho vërejtje
              </DropdownMenuItem>
            ) : null}
            {templatesHref ? (
              <DropdownMenuItem asChild className="h-10 cursor-pointer">
                <Link href={templatesHref}>
                  <FileStack className="mr-2 h-4 w-4" aria-hidden />
                  Shabllonet
                </Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Lësho vërejtje
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Lësho vërejtje</DialogTitle>
            <DialogDescription>
              Zgjidhni punonjësit, masën sipas nenit 85 dhe përshkrimin e shkeljes.
            </DialogDescription>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    </>
  );
}
