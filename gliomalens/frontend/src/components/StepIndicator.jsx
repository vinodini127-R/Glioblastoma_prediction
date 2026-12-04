import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export default function StepIndicator({ steps, current, onSelect, complete = [] }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Progress">
      {steps.map((s, i) => {
        const done = complete[i];
        const active = i === current;
        return (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => onSelect?.(i)}
              className={cn("flex w-full items-center gap-3 rounded-md border p-3 text-left transition-all",
                active ? "border-primary bg-white shadow-card" : "border-transparent bg-white/60 hover:bg-white")}
              aria-current={active ? "step" : undefined}
            >
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                done ? "bg-success text-white" : active ? "bg-primary text-white" : "bg-primary-light text-primary")}>
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium uppercase tracking-wide text-ink-muted">Step {i + 1}</span>
                <span className="block truncate text-sm font-semibold">{s.title}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
