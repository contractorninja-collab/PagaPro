import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * THE button. Compact and flat: 28px by default, one 6px radius, never a pill.
 * Per-module BTN_* constants are thin `buttonVariants(...)` calls over this
 * cva, so a button cannot drift into its own height, radius or hover again.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-btn font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-brand-blue font-semibold text-white shadow-[0_1px_1px_rgba(37,99,235,0.25)] hover:bg-brand-blue-strong",
        secondary: "border border-line-strong bg-white text-ink-700 shadow-[0_1px_1px_rgba(15,23,42,0.04)] hover:bg-fill-faint",
        ghost: "text-ink-700 hover:bg-fill-hover",
        destructive: "bg-destructive font-semibold text-destructive-foreground hover:bg-destructive/90",
        destructiveOutline: "border border-line-strong bg-white text-tone-danger-fg hover:border-tone-danger-border hover:bg-tone-danger-bg",
        outlinePrimary: "border border-brand-blue bg-transparent text-brand-blue hover:bg-tone-info-bg",
        link: "text-brand-blue underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-6 rounded-[5px] px-2 text-[12px]",
        default: "h-7 px-2.5 text-[12.5px]",
        lg: "h-8 px-3 text-[13px]",
        icon: "h-7 w-7",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
