import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef(({ className, invalid, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-10 w-full rounded-md border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:border-primary disabled:opacity-50",
      invalid ? "border-danger" : "border-input",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";
