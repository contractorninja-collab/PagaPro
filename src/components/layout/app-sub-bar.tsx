import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/patterns/status-pill";

/**
 * 1b sub-bar — the white breadcrumb/title/actions strip between the top-nav and the
 * canvas body. Full-bleed: it breaks out of the layout's canvas padding via negative
 * margins, so render it as the FIRST child of a page's content.
 *
 * - List pages: pass `eyebrow` + `title` (+ optional `description`, `actions`).
 * - Detail pages: pass `backHref` + `backLabel` for the breadcrumb, plus `title`,
 *   optional `status` pill and `actions`; set `dense` for the tighter detail padding.
 */
export function AppSubBar({
  eyebrow,
  title,
  description,
  backHref,
  backLabel,
  status,
  actions,
  phoneActions,
  tabs,
  flush = false,
  dense = false,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  backHref?: string;
  backLabel?: string;
  status?: ReactNode;
  actions?: ReactNode;
  /**
   * Phones only: a few icon buttons beside the title, replacing `actions`
   * below `sm`. Pair with a PhoneFab for the page's main action, so the header
   * stays one line and the list starts near the top of the screen.
   */
  phoneActions?: ReactNode;
  /** A module's sub-navigation, drawn as the bar's bottom edge. */
  tabs?: ReactNode;
  /** No gap below: the content (usually a full-width table) starts at the bar's edge. */
  flush?: boolean;
  dense?: boolean;
}) {
  return (
    <div
      className={cn(
        "-mx-4 -mt-4 border-b border-line bg-white px-4 md:-mx-6 md:-mt-5 md:px-6",
        flush ? "mb-0" : "mb-5",
        tabs ? (dense ? "pt-3" : "pt-4") : dense ? "pb-3.5 pt-3" : "py-4",
      )}
    >
      {backHref ? (
        <Link
          href={backHref}
          className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-500 transition-colors hover:text-brand-blue"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {backLabel ?? "Kthehu"}
        </Link>
      ) : eyebrow ? (
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-400">
          {eyebrow}
        </p>
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1
              className={cn(
                "m-0 font-display font-extrabold tracking-[-0.02em] text-brand-navy",
                dense ? "text-[19px] leading-tight" : "text-[21px] leading-tight",
              )}
            >
              {title}
            </h1>
            {status}
          </div>
          {description ? (
            <p className="mt-0.5 max-w-3xl text-[12.5px] leading-relaxed text-ink-500">{description}</p>
          ) : null}
        </div>
        {phoneActions ? (
          <div className="flex shrink-0 items-center gap-0.5 sm:hidden">{phoneActions}</div>
        ) : null}
        </div>

        {actions ? (
          <div
            className={cn(
              "shrink-0 flex-wrap items-center gap-1.5",
              phoneActions ? "hidden sm:flex" : "flex",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {tabs ? <div className="mt-2.5">{tabs}</div> : null}
    </div>
  );
}

/** Small semantic status pill for the sub-bar (info | success | warning | destructive | neutral | locked). */
export function SubBarStatus({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "warning" | "destructive" | "neutral" | "locked";
  children: ReactNode;
}) {
  return <StatusPill tone={tone}>{children}</StatusPill>;
}
