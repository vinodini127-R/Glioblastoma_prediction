import { AlertTriangle, Info, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const styles = {
  info: ["bg-primary-light border-primary/20 text-ink", Info, "text-primary"],
  warning: ["bg-[#FDF5E7] border-warning/30 text-ink", AlertTriangle, "text-warning"],
  success: ["bg-[#E7F5EF] border-success/30 text-ink", CheckCircle2, "text-success"],
  error: ["bg-[#FBEDEC] border-danger/30 text-ink", XCircle, "text-danger"],
};
export function Alert({ variant = "info", title, children, className, action }) {
  const [box, Icon, ic] = styles[variant];
  return (
    <div className={cn("flex gap-3 rounded-md border p-4 text-sm", box, className)} role={variant === "error" ? "alert" : "status"}>
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", ic)} />
      <div className="flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink/80">{children}</div>}
      </div>
      {action}
    </div>
  );
}
