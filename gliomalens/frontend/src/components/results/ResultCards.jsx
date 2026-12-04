import { Activity, Gauge, Hourglass, Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, ordinal } from "@/lib/utils";

function Tile({ icon: Icon, tone, title, children, help }) {
  const tones = { primary: "from-primary-light text-primary", teal: "from-teal-light text-teal", lavender: "from-lavender-light text-lavender" };
  return (
    <Card className="relative overflow-hidden p-5 animate-fade-up">
      <div className={cn("absolute inset-x-0 top-0 h-20 bg-gradient-to-b to-transparent", tones[tone])} />
      <div className="relative">
        <div className="mb-4 flex items-center justify-between">
          <span className={cn("flex items-center gap-2 text-sm font-semibold", tones[tone].split(" ")[1])}><Icon className="h-4 w-4" />{title}</span>
          {help && (
            <Tooltip><TooltipTrigger asChild><button aria-label="More information"><Info className="h-4 w-4 text-ink-muted" /></button></TooltipTrigger>
              <TooltipContent>{help}</TooltipContent></Tooltip>
          )}
        </div>
        {children}
      </div>
    </Card>
  );
}

export function CategoryCard({ r }) {
  const long = r.survival_category === "long";
  return (
    <Tile icon={Activity} tone="teal" title="A · Survival category" help={`Long = predicted probability of surviving beyond the cohort median (${r.cutoff_months.toFixed(1)} months) is at least 50%.`}>
      <p className="text-3xl font-semibold">{long ? "Long" : "Short"} Survival</p>
      <p className="mt-1 text-sm text-ink-muted">Probability of surviving beyond {r.cutoff_months.toFixed(0)} months</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-teal-light"><div className="h-full rounded-full bg-teal" style={{ width: `${r.p_long * 100}%` }} /></div>
        <span className="text-sm font-semibold">{Math.round(r.p_long * 100)}%</span>
      </div>
      <Badge variant={long ? "teal" : "warning"} className="mt-3">{long ? "Above" : "Below"} the {r.cutoff_months.toFixed(0)}-month cohort median</Badge>
    </Tile>
  );
}

export function RiskCard({ r }) {
  const [lo, hi] = r.risk_range;
  const pos = (v) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100));
  return (
    <Tile icon={Gauge} tone="primary" title="B · Survival risk score" help="The model's log relative hazard (Cox model). Higher = higher predicted risk of death compared with the training cohort.">
      <div className="flex items-end gap-3">
        <p className="text-3xl font-semibold">{r.risk_score >= 0 ? "+" : ""}{r.risk_score.toFixed(2)}</p>
        <Badge variant={r.risk_group === "high" ? "danger" : "success"} className="mb-1.5">{r.risk_group === "high" ? "High" : "Low"} risk</Badge>
      </div>
      <p className="mt-1 text-sm text-ink-muted">{ordinal(r.risk_percentile)} percentile of the training cohort</p>
      <div className="relative mt-5 h-3 rounded-full bg-gradient-to-r from-[#CDEFE5] via-[#FBEFD6] to-[#F8D3CF]">
        <div className="absolute top-1/2 h-5 w-0.5 -translate-y-1/2 bg-ink-muted/60" style={{ left: `${pos(r.risk_threshold)}%` }} title="Cohort median" />
        <div className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-primary shadow" style={{ left: `${pos(r.risk_score)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-ink-muted"><span>Lower risk ({lo.toFixed(1)})</span><span>cohort median</span><span>Higher risk ({hi.toFixed(1)})</span></div>
    </Tile>
  );
}

export function TimeCard({ r }) {
  return (
    <Tile icon={Hourglass} tone="lavender" title="C · Estimated survival time" help="Median of the patient's predicted survival curve: the time by which the model expects a 50% probability of death.">
      <p className="text-3xl font-semibold">{r.median_months.toFixed(1)} <span className="text-lg font-medium text-ink-muted">months</span>{r.median_capped && <span className="text-lg font-medium text-ink-muted"> +</span>}</p>
      <p className="mt-1 text-sm text-ink-muted">Predicted median survival ({Math.round(r.median_days)} days)</p>
      <p className="mt-3 text-xs text-ink-muted">
        {r.median_capped
          ? "The predicted curve stays above 50% for the whole follow-up seen in training, so the true median may be longer."
          : "An estimate with wide uncertainty: in cross-validation the typical error was several months."}
      </p>
    </Tile>
  );
}
