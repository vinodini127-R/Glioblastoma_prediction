import { useEffect, useMemo, useState } from "react";
import { Eye } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import ZoomableImage from "@/components/ZoomableImage";
import { mriPreviewUrl } from "@/lib/api";

const LABELS = { flair: "FLAIR", t1: "T1", t1gd: "T1Gd", t2: "T2", mask: "Mask" };

/** Preview of uploaded MRI volumes: modality switching, slice slider, zoom, dimensions. */
export default function MriUploadPreview({ draftId, files }) {
  const kinds = useMemo(() => ["flair", "t1", "t1gd", "t2", "mask"].filter((k) => files[k]?.valid), [files]);
  const [kind, setKind] = useState(kinds[0]);
  const [z, setZ] = useState(null);
  const info = files[kind]?.info || {};
  const nz = info.n_slices || 155;
  useEffect(() => { if (!kinds.includes(kind)) setKind(kinds[0]); }, [kinds, kind]);
  useEffect(() => { if (z == null && info.n_slices) setZ(Math.floor(info.n_slices / 2)); }, [info.n_slices, z]);
  if (!kinds.length) return null;
  const showMask = files.mask?.valid && kind !== "mask";

  return (
    <Card className="animate-fade-up">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2"><Eye className="h-4 w-4 text-primary" />MRI preview</CardTitle>
          <CardDescription>Axial slices of the uploaded volumes, normalised for display.</CardDescription>
        </div>
        <Badge variant="success">Preprocessing check passed</Badge>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="mx-auto w-full max-w-md">
          <ZoomableImage layers={[
            { src: mriPreviewUrl(draftId, kind, z), alt: `${LABELS[kind]} slice ${z}` },
            showMask ? { src: mriPreviewUrl(draftId, "mask", z), opacity: 0.35, blend: "multiply" } : null,
          ]} caption={`${LABELS[kind]} · slice ${z ?? "-"} of ${nz - 1}${showMask ? " · mask overlay" : ""}`} />
        </div>
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-medium">Modality</p>
            <Tabs value={kind} onValueChange={setKind}>
              <TabsList className="flex-wrap h-auto">
                {kinds.map((k) => <TabsTrigger key={k} value={k}>{LABELS[k]}</TabsTrigger>)}
              </TabsList>
            </Tabs>
          </div>
          <div>
            <p className="mb-2 flex justify-between text-sm font-medium"><span>Slice</span><span className="text-ink-muted">{z}</span></p>
            <Slider min={0} max={nz - 1} step={1} value={[z ?? 0]} onValueChange={([v]) => setZ(v)} />
          </div>
          <dl className="grid grid-cols-2 gap-2 rounded-md bg-page p-3 text-sm">
            <dt className="text-ink-muted">Dimensions</dt><dd className="font-medium">{info.shape?.join(" × ")}</dd>
            <dt className="text-ink-muted">Voxel size</dt><dd className="font-medium">{info.spacing_mm?.join(" × ")} mm</dd>
            {info.labels && <><dt className="text-ink-muted">Mask labels</dt><dd className="font-medium">{info.labels.join(", ")}</dd></>}
          </dl>
          {info.warnings?.length > 0 && <p className="text-xs text-warning">{info.warnings.join("; ")}</p>}
          {files.mask?.valid && (
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="chip bg-lavender-light text-[#6a58b8]">Necrosis</span>
              <span className="chip bg-[#FCF1DF] text-[#a86f12]">Edema</span>
              <span className="chip bg-teal-light text-[#13786f]">Enhancing</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
