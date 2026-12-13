import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Variant-D section box for the settings pages. Same API as `ui/card` so the
 * panels swap their import and nothing else: a bordered white box with a
 * one-line header (13px title, 12px description) and compact body padding.
 */
export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("rounded-lg border border-line bg-white", className)} {...props} />
  ),
);
Card.displayName = "SettingsCard";

export const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("flex flex-col gap-0.5 border-b border-line px-4 py-2.5", className)}
      {...props}
    />
  ),
);
CardHeader.displayName = "SettingsCardHeader";

export const CardTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn("text-[13px] font-semibold leading-snug text-ink-900", className)} {...props} />
  ),
);
CardTitle.displayName = "SettingsCardTitle";

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn("text-[12px] leading-snug text-ink-500", className)} {...props} />
));
CardDescription.displayName = "SettingsCardDescription";

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("px-4 py-3", className)} {...props} />,
);
CardContent.displayName = "SettingsCardContent";

export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("flex items-center border-t border-line-soft bg-fill-faint px-4 py-2", className)}
      {...props}
    />
  ),
);
CardFooter.displayName = "SettingsCardFooter";
