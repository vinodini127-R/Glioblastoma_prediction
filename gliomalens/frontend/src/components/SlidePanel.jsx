import { useState } from "react";
import { Microscope, ScanSearch, Loader2, Grid3x3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import ZoomableImage from "@/components/ZoomableImage";
import { apiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Whole-slide preview, tissue detection + patch extraction (real backend job) and a patch gallery. */
export default function SlidePanel({ draftId, svs, histology, onExtract, extracting }) {
  const [open, setOpen] = useState(null);
  if (!svs?.valid) return null;
  const st = histology?.status || "none";
  const info = histology?.info || {};
  const n = info.n_patches || 0;
  const stamp = encodeURIComponent(svs.filename + svs.size);

  return (
    <Card className="animate-fade-up">
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><Microscope className="h-4 w-4 text-lavender" />Whole-slide preview</CardTitle>
          <CardDescription>{svs.info?.width?.toLocaleString()} × {svs.info?.height?.toLocaleString()} px · {svs.info?.magnification} ({svs.info?.mpp} µm/px, {svs.info?.mpp_source})</CardDescription>
        </div>
        {st === "done" && <Badge variant="success">{n} patches extracted</Badge>}
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-5 md:grid-cols-2">
          <ZoomableImage dark={false} pixelated={false} aspect="aspect-[4/3]"
            layers={[{ src: st === "done" ? apiUrl(`/api/drafts/${draftId}/histo/slide_overlay.jpg?${stamp}`) : apiUrl(`/api/drafts/${draftId}/slide-thumbnail?${stamp}`) }]}
            caption={st === "done" ? "Teal = detected tissue, blue boxes = sampled patches" : "Slide thumbnail"} />
          <div className="flex flex-col justify-center gap-4">
            <p className="text-sm text-ink-muted">
              The slide is opened with OpenSlide, tissue is detected from colour saturation and brightness, and up to 100 patches of 256 × 256 px at 0.5 µm/px (20×) are sampled from tissue areas, skipping background, dark and blurry tiles. These are the exact patches the model will use.
            </p>
            {st === "running" ? (
              <div className="space-y-2 rounded-md bg-page p-4">
                <p className="flex items-center gap-2 text-sm font-medium"><Loader2 className="h-4 w-4 animate-spin text-primary" />{histology.progress?.detail || "Working…"}</p>
                <Progress value={(histology.progress?.fraction || 0) * 100} />
              </div>
            ) : (
              <Button variant={st === "done" ? "outline" : "default"} onClick={onExtract} disabled={extracting} className="self-start">
                <ScanSearch />{st === "done" ? "Re-run tissue detection" : "Detect tissue & extract patches"}
              </Button>
            )}
            {st === "failed" && <Alert variant="error" title="Patch extraction failed">{histology.progress?.detail}</Alert>}
            {st === "done" && (
              <dl className="grid grid-cols-2 gap-2 rounded-md bg-page p-3 text-sm">
                <dt className="text-ink-muted">Tissue fraction</dt><dd className="font-medium">{Math.round((info.tissue_fraction || 0) * 100)}%</dd>
                <dt className="text-ink-muted">Tissue tiles</dt><dd className="font-medium">{info.tissue_tiles}</dd>
                <dt className="text-ink-muted">Rejected</dt><dd className="font-medium">{Object.entries(info.rejected || {}).map(([k, v]) => `${v} ${k}`).join(", ")}</dd>
              </dl>
            )}
            {st === "done" && n < 20 && <Alert variant="warning">Only {n} usable patches were found (training slides had about 100). Predictions may be less reliable.</Alert>}
          </div>
        </div>

        {st === "done" && n > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Grid3x3 className="h-4 w-4 text-primary" />Extracted patches <span className="font-normal text-ink-muted">(click to inspect)</span></p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-10">
              {Array.from({ length: n }).map((_, i) => (
                <button key={i} onClick={() => setOpen(i)} className={cn("group relative overflow-hidden rounded-sm border border-border transition-all hover:scale-[1.04] hover:shadow-lift focus-visible:ring-2 focus-visible:ring-primary")}>
                  <img loading="lazy" src={apiUrl(`/api/drafts/${draftId}/histo/patch_${String(i).padStart(3, "0")}.jpg`)} alt={`Patch ${i}`} className="aspect-square w-full object-cover" />
                  <span className="absolute bottom-0 left-0 bg-white/85 px-1 text-[10px] font-medium">{i}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      <Dialog open={open != null} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Patch {open}</DialogTitle>
          <DialogDescription>256 × 256 px at 0.5 µm/px (about 128 × 128 µm of tissue)</DialogDescription>
          {open != null && (
            <>
              <ZoomableImage dark={false} pixelated={false} layers={[{ src: apiUrl(`/api/drafts/${draftId}/histo/patch_${String(open).padStart(3, "0")}.jpg`) }]} />
              <div className="flex justify-between">
                <Button variant="outline" size="sm" disabled={open === 0} onClick={() => setOpen(open - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={open >= n - 1} onClick={() => setOpen(open + 1)}>Next</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
