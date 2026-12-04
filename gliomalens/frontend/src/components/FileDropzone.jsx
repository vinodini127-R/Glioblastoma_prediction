import { useRef, useState } from "react";
import { UploadCloud, FileCheck2, FileWarning, RefreshCw, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn, formatBytes } from "@/lib/utils";

/**
 * One upload card. `record` is the server's validation result for this file,
 * `progress` is the real upload progress (0..1) while uploading.
 */
export default function FileDropzone({ title, subtitle, accept, extensions, record, progress, uploading, error, onFile, onRemove, icon: Icon, tone = "primary", optional, children }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const pick = (files) => {
    const f = files?.[0];
    if (f) onFile(f);
  };
  const tones = { primary: "bg-primary-light text-primary", teal: "bg-teal-light text-teal", lavender: "bg-lavender-light text-lavender" };
  const status = uploading ? "uploading" : error ? "error" : record ? (record.valid ? "valid" : "invalid") : "empty";

  return (
    <div className="card-surface flex flex-col p-4 transition-shadow hover:shadow-lift">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          {Icon && <span className={cn("flex h-9 w-9 items-center justify-center rounded-md", tones[tone])}><Icon className="h-5 w-5" /></span>}
          <div>
            <p className="font-semibold leading-tight">{title}</p>
            <p className="text-xs text-ink-muted">{subtitle}</p>
          </div>
        </div>
        {status === "valid" && <Badge variant="success">Valid</Badge>}
        {status === "invalid" && <Badge variant="danger">Invalid</Badge>}
        {status === "error" && <Badge variant="danger">Failed</Badge>}
        {status === "empty" && optional && <Badge variant="outline">Optional</Badge>}
      </div>

      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />

      {status === "empty" || status === "error" ? (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}
          onClick={() => input.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
          className={cn("flex flex-1 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-6 text-center transition-colors",
            drag ? "border-primary bg-primary-light" : "border-border hover:border-primary/50 hover:bg-page")}
        >
          <UploadCloud className="mb-2 h-7 w-7 text-primary" />
          <p className="text-sm font-medium">Drag & drop or <span className="text-primary underline underline-offset-2">browse files</span></p>
          <p className="mt-1 text-xs text-ink-muted">{extensions}</p>
          {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}
        </div>
      ) : status === "uploading" ? (
        <div className="flex flex-1 flex-col justify-center gap-2 rounded-md bg-page p-4">
          <div className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin text-primary" />{progress >= 0.999 ? "Validating on server…" : `Uploading… ${Math.round(progress * 100)}%`}</div>
          <Progress value={progress * 100} />
        </div>
      ) : (
        <div className={cn("flex flex-1 flex-col gap-2 rounded-md p-3", record.valid ? "bg-[#F1FAF6]" : "bg-[#FDF1F0]")}>
          <div className="flex items-start gap-2">
            {record.valid ? <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-success" /> : <FileWarning className="mt-0.5 h-5 w-5 shrink-0 text-danger" />}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" title={record.filename}>{record.filename}</p>
              <p className="text-xs text-ink-muted">{formatBytes(record.size)}</p>
            </div>
          </div>
          <p className={cn("text-xs", record.valid ? "text-ink-muted" : "text-danger")}>{record.message}</p>
          <div className="mt-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={() => input.current?.click()}><RefreshCw />Replace</Button>
            <Button size="sm" variant="ghost" className="text-danger hover:bg-[#FBEDEC]" onClick={onRemove}><Trash2 />Remove</Button>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}
