import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface FormStackProps {
  children: ReactNode;
  className?: string;
}

/** Vertical rhythm for form-heavy screens — single column, consistent gaps */
export function FormStack({ children, className }: FormStackProps) {
  return <div className={cn("flex max-w-xl flex-col gap-6", className)}>{children}</div>;
}

export interface FormFieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
  /** Label on the left, control on the right (from sm up) — the dense side-panel forms. */
  inline?: boolean;
}

export function FormField({ label, hint, error, required, children, className, inline = false }: FormFieldProps) {
  if (inline) {
    return (
      <div className={cn("grid gap-1 sm:grid-cols-[150px_minmax(0,1fr)] sm:items-start sm:gap-3", className)}>
        <span className="text-[13px] text-ink-600 sm:pt-[7px]">
          {label}
          {required ? (
            <span className="ml-0.5 text-tone-danger-fg" aria-hidden>
              *
            </span>
          ) : null}
        </span>
        <div className="min-w-0 space-y-1">
          {children}
          {hint ? <p className="text-[11.5px] leading-snug text-ink-400">{hint}</p> : null}
          {error ? (
            <p className="text-[11.5px] font-medium text-tone-danger-fg" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {required ? (
          <span className="text-xs font-normal text-muted-foreground" aria-hidden>
            *
          </span>
        ) : null}
      </div>
      {children}
      {/* Below the control, so inputs in adjacent columns share a baseline —
          a hint above pushed its input down and broke the row alignment. */}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
