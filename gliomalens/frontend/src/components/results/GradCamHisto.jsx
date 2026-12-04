import { useEffect, useMemo, useState } from "react";
import { Microscope, Download, Loader2, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import ZoomableImage from "@/components/ZoomableImage";
import { Api, apiUrl, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function GradCamHisto({ prediction }) {
  const gc = prediction.results.gradcam;
  const [filter, setFilter] = useState("raising");
  const [sel, setSel] = useState(gc.top_raising?.[0] ?? 0);
  const [cam, setCam] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [opacity, setOpacity] = useState(0.45);

  const list = useMemo(() => {
    const p = [...gc.patches];
    if (filter === "raising") return p.sort((a, b) => b.score - a.score);
    if (filter === "lowering") return p.sort((a, b) => a.score - b.score);
    return p;
  }, [gc.patches, filter]);

  useEffect(() => {
    setLoading(true); setErr(null);
    Api.gradcamHisto(prediction.id, sel).then(setCam).catch((e) => setErr(errorMessage(e))).finally(() => setLoading(false));
  }, [prediction.id, sel]);

  const base = `/api/predictions/${prediction.id}/files`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Microscope className="h-4 w-4 text-lavender" />B · Histopathology Grad-CAM</CardTitle>
        <CardDescription>Select a patch. The heatmap shows which parts of it drove its effect on the risk, through the Phikon foundation model and the learned tissue clusters. Computed on demand.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-3">
          <Tabs value={filter} onValueChange={setFilter}>
            <TabsList>
              <TabsTrigger value="raising"><ArrowUpRight />Raising risk</TabsTrigger>
              <TabsTrigger value="lowering"><ArrowDownRight />Lowering risk</TabsTrigger>
              <TabsTrigger value="all">All ({gc.patches.length})</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="grid max-h-[460px] grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
            {list.map((p) => (
              <button key={p.index} onClick={() => setSel(p.index)}
                className={cn("relative overflow-hidden rounded-sm border-2 transition-all hover:scale-[1.03]", sel === p.index ? "border-primary shadow-lift" : "border-transparent")}>
                <img loading="lazy" src={apiUrl(`${base}/patch_${String(p.index).padStart(3, "0")}.jpg`)} alt={`Patch ${p.index}`} className="aspect-square w-full object-cover" />
                <span className={cn("absolute bottom-0 right-0 px-1 text-[10px] font-semibold text-white", p.score > 0 ? "bg-[#E07A5F]" : "bg-primary")}>{p.score > 0 ? "+" : ""}{p.score.toFixed(2)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          {err && <Alert variant="error">{err}</Alert>}
          {loading || !cam ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2 text-sm text-ink-muted"><Loader2 className="h-6 w-6 animate-spin text-primary" />Computing Grad-CAM for patch {sel}…</div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <ZoomableImage dark={false} pixelated={false} layers={[{ src: apiUrl(cam.original) }]} caption="Original patch" />
                <ZoomableImage pixelated={false} layers={[{ src: apiUrl(cam.heatmap) }]} caption="Grad-CAM heatmap" />
                <ZoomableImage dark={false} pixelated={false} layers={[{ src: apiUrl(cam.original) }, { src: apiUrl(cam.heatmap), opacity }]} caption="Overlay" />
              </div>
              <div>
                <p className="mb-2 flex justify-between text-sm font-medium"><span>Heatmap opacity</span><span className="text-ink-muted">{Math.round(opacity * 100)}%</span></p>
                <Slider min={0} max={1} step={0.05} value={[opacity]} onValueChange={([v]) => setOpacity(v)} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-page p-3 text-sm">
                <span>Patch <b>{cam.patch}</b> · tissue cluster <b>{cam.cluster}</b> · risk push <b className={cam.score > 0 ? "text-[#c4553a]" : "text-primary"}>{cam.score > 0 ? "+" : ""}{cam.score.toFixed(3)}</b></span>
                <Button size="sm" variant="outline" asChild><a href={apiUrl(cam.heatmap)} download={`patch_${cam.patch}_gradcam.png`}><Download />Download</a></Button>
              </div>
              <p className="text-xs text-ink-muted">Risk push = how much the risk score would change if an average patch were replaced by this one (positive raises risk).</p>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
