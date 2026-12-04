import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileText, Download, AlertTriangle, Lightbulb, Cpu, Images, Sparkles, RotateCcw, FlaskConical, Info } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import ProcessingView from "@/components/results/ProcessingView";
import { CategoryCard, RiskCard, TimeCard } from "@/components/results/ResultCards";
import SurvivalCurve from "@/components/results/SurvivalCurve";
import ContributionChart from "@/components/results/ContributionChart";
import GradCamMri from "@/components/results/GradCamMri";
import GradCamHisto from "@/components/results/GradCamHisto";
import HeatmapLegend from "@/components/HeatmapLegend";
import ZoomableImage from "@/components/ZoomableImage";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Api, apiUrl, errorMessage, reportUrl } from "@/lib/api";
import { usePolling } from "@/hooks/usePolling";
import { MODALITY_COLORS, formatDate } from "@/lib/utils";

export default function Results() {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [err, setErr] = useState(null);
  const [cohortKm, setCohortKm] = useState(null);
  const load = useCallback(() => Api.prediction(id).then(setP).catch((e) => setErr(errorMessage(e))), [id]);
  useEffect(() => { load(); }, [load]);
  usePolling(load, 1500, p && (p.status === "queued" || p.status === "running"));
  useEffect(() => { Api.analytics().then((a) => setCohortKm(a?.cohort?.km || null)).catch(() => {}); }, []);

  if (err) return <div className="container py-10"><Alert variant="error" title="Could not load this prediction">{err}</Alert></div>;
  if (!p) return <div className="container space-y-4 py-10"><Skeleton className="h-10 w-80" /><Skeleton className="h-40 w-full" /></div>;
  if (p.status === "queued" || p.status === "running") return <div className="container py-10"><ProcessingView prediction={p} /></div>;
  if (p.status === "failed")
    return (
      <div className="container max-w-3xl space-y-4 py-10">
        <ProcessingView prediction={p} />
        <Alert variant="error" title="The prediction failed" action={<Button asChild variant="outline"><Link to="/predict"><RotateCcw />Start again</Link></Button>}>{p.error}</Alert>
      </div>
    );

  const r = p.results;
  const notes = r.notes || {};
  const gc = r.gradcam || {};
  const files = `/api/predictions/${p.id}/files`;
  const midZ = gc.slices?.[Math.floor(gc.slices.length / 2)];

  return (
    <div className="container pb-10">
      <PageHeader icon={FileText} eyebrow="Prediction results" title="Survival Prediction Report"
        subtitle={`Patient ${p.patient_id} · ${formatDate(p.created_at)} · model ${p.model_version}`}
        actions={<>
          <Button asChild variant="outline"><Link to="/predict"><Sparkles />New prediction</Link></Button>
          <Button asChild><a href={reportUrl(p.id)}><Download />DOWNLOAD PREDICTION REPORT</a></Button>
        </>} />

      {p.is_demo && (
        <Alert variant="warning" className="mb-5" title="Cohort example (in-sample)">
          This patient belongs to the training cohort, so the model has seen them: the result is optimistic and shows how the system works, not how well it predicts new patients.
        </Alert>
      )}
      {r.warnings?.length > 0 && (
        <Alert variant="warning" className="mb-5" title="Please note">
          <ul className="list-disc space-y-0.5 pl-4">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </Alert>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        <CategoryCard r={r} />
        <RiskCard r={r} />
        <TimeCard r={r} />
      </div>

      {p.observed && (
        <Card className="mt-5 border-dashed p-4">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">Observed, not predicted</Badge>
            Actual follow-up: <b>{(p.observed.time_days / 30.44).toFixed(1)} months</b> ({Math.round(p.observed.time_days)} days), {p.observed.event ? "death observed" : "alive / censored at last follow-up"}.
          </p>
        </Card>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-warning" />Why this prediction</CardTitle>
            <CardDescription>{r.explanation}</CardDescription>
          </CardHeader>
          <CardContent>
            <ContributionChart contributions={r.contributions} />
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-ink-muted">
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#E07A5F]" />raises risk</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />lowers risk</span>
            </div>
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Predicted survival curve</CardTitle><CardDescription>This patient's predicted curve compared with the observed survival of the training cohort.</CardDescription></CardHeader>
            <CardContent><SurvivalCurve curve={r.curve} cohortKm={cohortKm} cutoffMonths={r.cutoff_months} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Contribution by modality</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {Object.entries(r.modality_shares).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
                <div key={m}>
                  <div className="mb-1 flex justify-between text-sm"><span>{m}</span><span className="font-medium">{Math.round(v * 100)}%</span></div>
                  <div className="h-2 rounded-full bg-page"><div className="h-full rounded-full" style={{ width: `${v * 100}%`, background: MODALITY_COLORS[m] }} /></div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Cpu className="h-4 w-4 text-primary" />D · Model information</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-ink-muted">Feature extractors</dt><dd>PyRadiomics (MRI tumour sub-regions) · Phikon ViT-B pathology foundation model (histology){gc.mri_available ? " · SegResNet (MRI Grad-CAM)" : ""}</dd>
              <dt className="text-ink-muted">Fusion</dt><dd>Early fusion of 38 inputs (10 radiomics, 18 location/volume, 8 tissue clusters, age, sex)</dd>
              <dt className="text-ink-muted">Prediction algorithm</dt><dd>Cox proportional hazards, ridge penalty (α = 10)</dd>
              <dt className="text-ink-muted">Input modalities</dt><dd>MRI: {notes.mri_inputs?.join(", ")} · tumour: {notes.segmentation} · 1 H&E slide ({notes.n_patches} patches) · age, sex</dd>
              <dt className="text-ink-muted">Prediction date</dt><dd>{formatDate(p.created_at)}</dd>
              <dt className="text-ink-muted">Model version</dt><dd className="font-mono text-xs">{p.model_version}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Images className="h-4 w-4 text-primary" />E · Input image summary</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {midZ != null && (
              <div className="grid grid-cols-4 gap-2">
                {["flair", "t1", "t2", "t1gd"].filter((m) => gc.modalities.includes(m)).map((m) => (
                  <ZoomableImage key={m} aspect="aspect-square" layers={[{ src: apiUrl(`${files}/mri_${m}_z${String(midZ).padStart(3, "0")}.png`) }]} caption={m.toUpperCase()} />
                ))}
              </div>
            )}
            <div className="grid grid-cols-[1fr_1.3fr] gap-3">
              {gc.slide ? <ZoomableImage dark={false} pixelated={false} aspect="aspect-[4/3]" layers={[{ src: apiUrl(`${files}/slide_overlay.jpg`) }]} caption="Slide: tissue + sampled patches" />
                : <div className="flex items-center justify-center rounded-md bg-page p-3 text-center text-xs text-ink-muted">Stored cohort patches (slide preview not kept)</div>}
              <div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(gc.patches || []).slice(0, 12).map((x) => <img key={x.index} src={apiUrl(`${files}/patch_${String(x.index).padStart(3, "0")}.jpg`)} alt="" className="aspect-square w-full rounded-sm object-cover" />)}
                </div>
                <p className="mt-1 text-center text-xs font-medium text-ink-muted">Extracted patches ({notes.n_patches})</p>
              </div>
            </div>
            {notes.volumes_ml && <p className="text-xs text-ink-muted">Tumour volumes (ml): {Object.entries(notes.volumes_ml).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(" · ")}</p>}
          </CardContent>
        </Card>
      </div>

      <section className="mt-10 space-y-5">
        <div>
          <h2 className="section-title">AI Explainability – Understanding Model Predictions</h2>
          <p className="mt-1 max-w-3xl text-ink-muted">Explore the image regions that influenced the model's learned feature representation using Gradient-weighted Class Activation Mapping (Grad-CAM).</p>
        </div>
        <GradCamMri prediction={p} />
        <GradCamHisto prediction={p} />
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Info className="h-4 w-4 text-primary" />C · How to read the heatmaps</CardTitle></CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <HeatmapLegend />
            <div className="space-y-2 text-sm text-ink-muted">
              <p>Grad-CAM multiplies the network's internal feature maps by how strongly each feature changed the risk output. Warm areas are where the network's features had the most influence on this prediction.</p>
              <p>For MRI, only the tumour feeds the deep MRI model, so influence appears inside the tumour. For histology, the map shows which parts of a patch defined its tissue cluster.</p>
              <p className="font-medium text-ink">A heatmap shows where the model looked. It is not proof of a biological cause and does not replace expert review.</p>
            </div>
          </CardContent>
        </Card>
      </section>

      <div className="mt-8 flex flex-col items-center gap-3 rounded-lg bg-gradient-to-r from-primary-light to-lavender-light p-6 text-center">
        <p className="font-semibold">Save or share this result</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild><a href={reportUrl(p.id)}><Download />DOWNLOAD PREDICTION REPORT</a></Button>
          <Button asChild variant="outline"><Link to={`/history?q=${encodeURIComponent(p.patient_id)}`}><FlaskConical />Other runs for this patient</Link></Button>
        </div>
        <p className="flex items-center gap-1 text-xs text-ink-muted"><AlertTriangle className="h-3.5 w-3.5" />Research use only. Not clinically validated.</p>
      </div>
    </div>
  );
}
