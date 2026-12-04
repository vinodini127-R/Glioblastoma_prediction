import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("chip", {
  variants: {
    variant: {
      default: "bg-primary-light text-primary",
      teal: "bg-teal-light text-[#13786f]",
      lavender: "bg-lavender-light text-[#6a58b8]",
      success: "bg-[#E2F4EC] text-success",
      warning: "bg-[#FCF1DF] text-[#a86f12]",
      danger: "bg-[#FBE7E6] text-danger",
      outline: "border border-border text-ink-muted bg-white",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
