import { useEffect, useState } from "react";
import { Brain, Download, Columns2, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import ZoomableImage from "@/components/ZoomableImage";
import { Api, apiUrl, errorMessage } from "@/lib/api";

const LABEL = { flair: "FLAIR", t1: "T1", t1gd: "T1Gd", t2: "T2" };

export default function GradCamMri({ prediction }) {
  const gc = prediction.results.gradcam;
  const mods = ["flair", "t1", "t2", "t1gd"].filter((m) => gc.modalities.includes(m));
  const [mod, setMod] = useState(mods[0]);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [idx, setIdx] = useState(0);
  const [opacity, setOpacity] = useState(0.5);
  const [layer, setLayer] = useState(gc.mri_available ? "gradcam" : "region");
  const [compare, setCompare] = useState(true);

  useEffect(() => {
    setData(null);
    Api.gradcamMri(prediction.id, mod).then((d) => {
      setData(d);
      setIdx((i) => (i < d.slices.length ? i : Math.floor(d.slices.length / 2)));
    }).catch((e) => setErr(errorMessage(e)));
  }, [prediction.id, mod]);
  useEffect(() => { if (data && idx === 0) setIdx(Math.floor(data.slices.length / 2)); }, [data]); // eslint-disable-line

  const s = data?.slices?.[idx];
  const heat = layer === "gradcam" ? s?.heatmap : s?.region;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><Brain className="h-4 w-4 text-primary" />A · MRI Grad-CAM</CardTitle>
          <CardDescription>
            {gc.mri_available
              ? "Gradient × activation of the SegResNet deep-MRI model. It uses all sequences at once, so switching modality changes only the background image."
              : "Radiomics region map: each tumour sub-region coloured by how much its features raised (red) or lowered (blue) the risk."}
          </CardDescription>
        </div>
        <Tabs value={mod} onValueChange={setMod}><TabsList>{mods.map((m) => <TabsTrigger key={m} value={m}>{LABEL[m]}</TabsTrigger>)}</TabsList></Tabs>
      </CardHeader>
      <CardContent className="space-y-4">
        {!gc.mri_available && <Alert variant="info">{gc.mri_message}</Alert>}
        {err && <Alert variant="error">{err}</Alert>}
        {!data ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Tabs value={layer} onValueChange={setLayer}>
                <TabsList>
                  <TabsTrigger value="gradcam" disabled={!gc.mri_available}>Grad-CAM</TabsTrigger>
                  <TabsTrigger value="region">Radiomics regions</TabsTrigger>
                </TabsList>
              </Tabs>
              <Button variant={compare ? "secondary" : "outline"} size="sm" onClick={() => setCompare(!compare)}><Columns2 />{compare ? "Three-panel view" : "Overlay only"}</Button>
              {heat && <Button variant="outline" size="sm" asChild><a href={apiUrl(heat)} download={`mri_${layer}_z${s.z}.png`}><Download />Download heatmap</a></Button>}
              {gc.mri_available && layer === "gradcam" && <Badge variant="outline">{Math.round((gc.raising_share || 0) * 100)}% of MRI influence raises risk</Badge>}
            </div>
            <div className={compare ? "grid gap-4 md:grid-cols-3" : "mx-auto max-w-lg"}>
              {compare && <ZoomableImage layers={[{ src: apiUrl(s.original) }, { src: apiUrl(s.segmentation), opacity: 0.35 }]} caption={`Original ${LABEL[mod]} + tumour regions`} />}
              {compare && <ZoomableImage layers={[{ src: apiUrl(heat) }]} caption={layer === "gradcam" ? "Grad-CAM heatmap" : "Region contribution map"} />}
              <ZoomableImage layers={[{ src: apiUrl(s.original) }, { src: apiUrl(heat), opacity }]} caption="Overlay" />
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <p className="mb-2 flex justify-between text-sm font-medium"><span>Slice through the tumour</span><span className="text-ink-muted">axial {s.z}</span></p>
                <Slider min={0} max={data.slices.length - 1} step={1} value={[idx]} onValueChange={([v]) => setIdx(v)} />
              </div>
              <div>
                <p className="mb-2 flex justify-between text-sm font-medium"><span>Heatmap opacity</span><span className="text-ink-muted">{Math.round(opacity * 100)}%</span></p>
                <Slider min={0} max={1} step={0.05} value={[opacity]} onValueChange={([v]) => setOpacity(v)} />
              </div>
            </div>
            {layer === "region" && data.region_contrib && (
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(data.region_contrib).filter(([, v]) => v !== 0).map(([k, v]) => (
                  <span key={k} className={`chip ${v > 0 ? "bg-[#FBE7E6] text-danger" : "bg-primary-light text-primary"}`}>
                    {{ NEC: "Necrosis", ED: "Edema", ET: "Enhancing", TC: "Tumour core", WT: "Whole tumour" }[k]}: {v > 0 ? "+" : ""}{v.toFixed(2)}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
