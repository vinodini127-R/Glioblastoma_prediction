import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

/** Live view of the backend pipeline. Every value shown comes from the server's stage records. */
export default function ProcessingView({ prediction }) {
  const stages = prediction.stages || [];
  const done = stages.filter((s) => s.status === "done").length;
  const running = stages.find((s) => s.status === "running");
  const overall = ((done + (running?.progress || 0)) / Math.max(stages.length, 1)) * 100;
  return (
    <Card className="mx-auto max-w-3xl animate-fade-up">
      <CardHeader className="items-center text-center">
        <div className="relative mb-2 flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-primary/20 animate-pulse-ring" />
          <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white"><Loader2 className="h-7 w-7 animate-spin" /></span>
        </div>
        <CardTitle className="text-xl">Generating survival prediction</CardTitle>
        <CardDescription>Patient {prediction.patient_id} · {done} of {stages.length} steps complete{prediction.status === "queued" ? " · waiting for the processing queue" : ""}</CardDescription>
        <Progress value={overall} className="mt-3 h-2.5 w-full" />
      </CardHeader>
      <CardContent>
        <ol className="space-y-1">
          {stages.map((s, i) => (
            <li key={s.key} className={cn("flex items-start gap-3 rounded-md px-3 py-2.5 transition-colors", s.status === "running" && "bg-primary-light")}>
              <span className="mt-0.5">
                {s.status === "done" ? <CheckCircle2 className="h-5 w-5 text-success" />
                  : s.status === "running" ? <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  : s.status === "failed" ? <XCircle className="h-5 w-5 text-danger" />
                  : <Circle className="h-5 w-5 text-border" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", s.status === "pending" && "text-ink-muted")}>{i + 1}. {s.label}</p>
                {s.detail && <p className="truncate text-xs text-ink-muted">{s.detail}</p>}
                {s.status === "running" && s.progress > 0 && <Progress value={s.progress * 100} className="mt-1.5 h-1.5" />}
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
