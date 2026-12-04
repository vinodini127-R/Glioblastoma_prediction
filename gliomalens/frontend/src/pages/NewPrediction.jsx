import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Brain, Microscope, UserRound, ClipboardCheck, ArrowLeft, ArrowRight, Sparkles, Layers, CheckCircle2, XCircle, MinusCircle, FlaskConical, Loader2 } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import StepIndicator from "@/components/StepIndicator";
import FileDropzone from "@/components/FileDropzone";
import MriUploadPreview from "@/components/MriUploadPreview";
import SlidePanel from "@/components/SlidePanel";
import ModelStatusBanner from "@/components/ModelStatusBanner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Api, errorMessage } from "@/lib/api";
import { usePolling } from "@/hooks/usePolling";
import { useHealth } from "@/hooks/useHealth";
import { cn } from "@/lib/utils";

const STEPS = [{ title: "Patient information" }, { title: "MRI upload" }, { title: "Histopathology upload" }, { title: "Review & predict" }];
const MRI = [
  { kind: "flair", title: "FLAIR MRI", subtitle: "Fluid-attenuated inversion recovery" },
  { kind: "t1", title: "T1 MRI", subtitle: "T1-weighted (pre-contrast)" },
  { kind: "t2", title: "T2 MRI", subtitle: "T2-weighted" },
  { kind: "t1gd", title: "T1Gd MRI", subtitle: "T1 post-contrast (recommended)" },
];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/;

export default function NewPrediction() {
  const nav = useNavigate();
  const { health } = useHealth();
  const [step, setStep] = useState(0);
  const [patient, setPatient] = useState({ patient_id: "", age: "", sex: "" });
  const [touched, setTouched] = useState(false);
  const [draftId, setDraftId] = useState(null);
  const [files, setFiles] = useState({});
  const [histology, setHistology] = useState({ status: "none" });
  const [uploading, setUploading] = useState({});
  const [uploadErr, setUploadErr] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState(null);
  const queue = useRef(Promise.resolve());
  const draftRef = useRef(null);

  // ------------------------------------------------------------------ validation
  const pErrors = useMemo(() => {
    const e = {};
    if (!ID_RE.test(patient.patient_id.trim())) e.patient_id = "Enter a patient ID (letters, digits, '-', '_', '.')";
    const a = Number(patient.age);
    if (patient.age === "" || !Number.isFinite(a) || a < 0 || a > 120) e.age = "Enter an age between 0 and 120";
    if (!patient.sex) e.sex = "Select sex";
    return e;
  }, [patient]);
  const validMri = MRI.filter((m) => files[m.kind]?.valid).map((m) => m.kind);
  const hasMask = !!files.mask?.valid;
  const invalidFiles = Object.entries(files).filter(([, f]) => !f.valid).map(([k]) => k);
  const mriOk = validMri.length > 0 && (hasMask || validMri.length === 4) && !invalidFiles.some((k) => k !== "svs");
  const svsOk = !!files.svs?.valid;
  const busy = Object.keys(uploading).length > 0;
  const complete = [Object.keys(pErrors).length === 0, mriOk, svsOk, false];
  const ready = complete[0] && mriOk && svsOk && !busy && histology.status !== "running" && health?.model_loaded;

  // ------------------------------------------------------------------ uploads (serialised so they share one draft)
  const upload = useCallback((kind, file) => {
    setUploadErr((e) => ({ ...e, [kind]: null }));
    setUploading((u) => ({ ...u, [kind]: 0 }));
    queue.current = queue.current.then(async () => {
      try {
        const res = await Api.upload(file, kind, draftRef.current, (p) => setUploading((u) => ({ ...u, [kind]: p })));
        draftRef.current = res.draft_id;
        setDraftId(res.draft_id);
        setFiles(res.files);
        setHistology(res.histology);
      } catch (err) {
        setUploadErr((e) => ({ ...e, [kind]: errorMessage(err) }));
      } finally {
        setUploading((u) => { const c = { ...u }; delete c[kind]; return c; });
      }
    });
  }, []);

  const remove = async (kind) => {
    try {
      const res = await Api.removeUpload(draftRef.current, kind);
      setFiles(res.files);
      setHistology(res.histology);
    } catch (err) {
      setUploadErr((e) => ({ ...e, [kind]: errorMessage(err) }));
    }
  };

  const extract = async () => {
    try {
      const res = await Api.preprocess(draftRef.current);
      setHistology(res.histology);
    } catch (err) {
      setHistology({ status: "failed", progress: { detail: errorMessage(err) } });
    }
  };
  usePolling(async () => {
    const d = await Api.draft(draftRef.current);
    setHistology(d.histology);
  }, 1500, histology.status === "running");

  const submit = async () => {
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const { prediction_id } = await Api.run({ draft_id: draftId, patient_id: patient.patient_id.trim(), age: Number(patient.age), sex: patient.sex });
      nav(`/results/${prediction_id}`);
    } catch (err) {
      setSubmitErr(errorMessage(err));
      setSubmitting(false);
    }
  };

  const next = () => {
    if (step === 0) { setTouched(true); if (!complete[0]) return; }
    setStep((s) => Math.min(3, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ------------------------------------------------------------------ render
  return (
    <div className="container pb-10">
      <PageHeader icon={Sparkles} eyebrow="Survival prediction" title="New Prediction"
        subtitle="Enter patient details, upload MRI and a histopathology slide, and generate the survival prediction."
        actions={<CohortExample disabled={!health?.model_loaded} />} />
      <ModelStatusBanner className="mb-5" />
      <StepIndicator steps={STEPS} current={step} complete={complete} onSelect={(i) => { if (i > 0) setTouched(true); setStep(i); }} />

      <div className="mt-6 space-y-6">
        {step === 0 && (
          <Card className="animate-fade-up">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserRound className="h-4 w-4 text-primary" />Patient information</CardTitle>
              <CardDescription>Only the details the model uses are collected. Use a pseudonymised research ID, never a name.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-3">
              <Field label="Patient ID" error={touched && pErrors.patient_id}>
                <Input value={patient.patient_id} maxLength={64} placeholder="e.g. TCGA-06-0145 or STUDY-017"
                  invalid={touched && !!pErrors.patient_id} onChange={(e) => setPatient({ ...patient, patient_id: e.target.value })} />
              </Field>
              <Field label="Age at diagnosis (years)" error={touched && pErrors.age}>
                <Input type="number" min={0} max={120} value={patient.age} placeholder="e.g. 58"
                  invalid={touched && !!pErrors.age} onChange={(e) => setPatient({ ...patient, age: e.target.value })} />
              </Field>
              <Field label="Sex" error={touched && pErrors.sex}>
                <Select value={patient.sex} onValueChange={(v) => setPatient({ ...patient, sex: v })}>
                  <SelectTrigger invalid={touched && !!pErrors.sex}><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="male">Male</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </CardContent>
          </Card>
        )}

        {step === 1 && (
          <>
            <Alert variant="info" title="Which MRI files are needed?">
              Upload any of FLAIR, T1, T2 (and T1Gd if available) as <b>.nii / .nii.gz</b>, co-registered in BraTS format (240 × 240 × 155, 1 mm).
              The model measures the tumour, so also upload the <b>tumour mask</b>. Without a mask, all four sequences are needed so the tumour can be segmented automatically.
              Sequences you leave out are filled with typical cohort values, which makes the prediction less specific.
            </Alert>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {MRI.map((m) => (
                <FileDropzone key={m.kind} icon={Brain} title={m.title} subtitle={m.subtitle} optional accept=".nii,.gz" extensions=".nii or .nii.gz"
                  record={files[m.kind]} uploading={uploading[m.kind] != null} progress={uploading[m.kind] || 0} error={uploadErr[m.kind]}
                  onFile={(f) => upload(m.kind, f)} onRemove={() => remove(m.kind)} />
              ))}
              <FileDropzone icon={Layers} tone="lavender" title="Tumour mask" subtitle="BraTS labels 1 / 2 / 4" optional={validMri.length === 4}
                accept=".nii,.gz" extensions=".nii or .nii.gz" record={files.mask} uploading={uploading.mask != null}
                progress={uploading.mask || 0} error={uploadErr.mask} onFile={(f) => upload("mask", f)} onRemove={() => remove("mask")} />
            </div>
            {validMri.length > 0 && !hasMask && validMri.length < 4 && (
              <Alert variant="warning">Add the tumour mask, or upload all four sequences so the tumour can be segmented automatically.</Alert>
            )}
            {validMri.length === 4 && !hasMask && <Alert variant="success">All four sequences uploaded: the tumour will be segmented automatically (SegResNet BraTS model).</Alert>}
            {draftId && <MriUploadPreview draftId={draftId} files={files} />}
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid gap-4 md:grid-cols-[minmax(0,380px)_1fr]">
              <FileDropzone icon={Microscope} tone="lavender" title="Histopathology slide" subtitle="H&E whole-slide image" accept=".svs" extensions=".svs (Aperio whole-slide image)"
                record={files.svs} uploading={uploading.svs != null} progress={uploading.svs || 0} error={uploadErr.svs}
                onFile={(f) => upload("svs", f)} onRemove={() => remove("svs")} />
              <Card className="flex items-center p-5">
                <div className="space-y-2 text-sm text-ink-muted">
                  <p className="font-semibold text-ink">What happens to the slide</p>
                  <p>1. The file is checked with OpenSlide (format, size, resolution).</p>
                  <p>2. Tissue is detected and up to 100 patches are extracted at 20×. You can run this now and inspect the patches, or it runs automatically when you generate the prediction.</p>
                  <p>3. Each patch is described by the Phikon pathology foundation model.</p>
                </div>
              </Card>
            </div>
            {draftId && <SlidePanel draftId={draftId} svs={files.svs} histology={histology} onExtract={extract} extracting={histology.status === "running"} />}
          </>
        )}

        {step === 3 && (
          <Card className="animate-fade-up">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-primary" />Review</CardTitle>
              <CardDescription>Check the inputs before generating the prediction.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 md:grid-cols-3">
                <Summary title="Patient information" ok={complete[0]} onEdit={() => setStep(0)} rows={[
                  ["Patient ID", patient.patient_id || "—"], ["Age", patient.age || "—"], ["Sex", patient.sex || "—"]]} />
                <Summary title="MRI" ok={mriOk} onEdit={() => setStep(1)} rows={[
                  ...MRI.map((m) => [m.title.replace(" MRI", ""), status(files[m.kind])]),
                  ["Tumour mask", hasMask ? status(files.mask) : validMri.length === 4 ? "Automatic segmentation" : "Missing"]]} />
                <Summary title="Histopathology" ok={svsOk} onEdit={() => setStep(2)} rows={[
                  ["SVS file", status(files.svs)],
                  ["Patches", histology.status === "done" ? `${histology.info?.n_patches} extracted` : histology.status === "running" ? "Extracting…" : "Extracted during prediction"]]} />
              </div>
              {submitErr && <Alert variant="error" title="Could not start the prediction">{submitErr}</Alert>}
              {!ready && (
                <Alert variant="warning" title="Not ready yet">
                  {!complete[0] && "Complete the patient information. "}
                  {!mriOk && "Upload at least one valid MRI sequence and a tumour mask (or all four sequences). "}
                  {!svsOk && "Upload a valid .svs slide. "}
                  {busy && "Wait for uploads to finish. "}
                  {histology.status === "running" && "Wait for patch extraction to finish. "}
                  {health && !health.model_loaded && "The trained model is not loaded on the server."}
                </Alert>
              )}
              <div className="flex flex-col items-center gap-2 rounded-lg bg-gradient-to-r from-primary-light to-teal-light p-6 text-center">
                <Button size="lg" disabled={!ready || submitting} onClick={submit} className="min-w-72">
                  {submitting ? <Loader2 className="animate-spin" /> : <Sparkles />}GENERATE SURVIVAL PREDICTION
                </Button>
                <p className="text-xs text-ink-muted">Processing usually takes 1–5 minutes (radiomics and slide analysis). Research use only.</p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex justify-between">
          <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}><ArrowLeft />Back</Button>
          {step < 3 && <Button onClick={next}>Continue<ArrowRight /></Button>}
        </div>
      </div>
    </div>
  );
}

function status(f) {
  if (!f) return "Not uploaded";
  return f.valid ? "Uploaded" : "Invalid";
}

function Field({ label, error, children }) {
  return (
    <div className="space-y-1.5">
      <Label>{label} <span className="text-danger">*</span></Label>
      {children}
      {error && <p className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

function Summary({ title, ok, rows, onEdit }) {
  return (
    <div className={cn("rounded-md border p-4", ok ? "border-success/30 bg-[#F4FBF8]" : "border-warning/40 bg-[#FFFAF1]")}>
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-2 font-semibold">{ok ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-warning" />}{title}</p>
        <button className="text-xs font-medium text-primary hover:underline" onClick={onEdit}>Edit</button>
      </div>
      <p className="mb-2 text-xs font-medium text-ink-muted">{ok ? "Complete" : "Incomplete"}</p>
      <ul className="space-y-1 text-sm">
        {rows.map(([k, v]) => (
          <li key={k} className="flex justify-between gap-2">
            <span className="text-ink-muted">{k}</span>
            <span className={cn("flex items-center gap-1 font-medium", v === "Invalid" || v === "Missing" ? "text-danger" : v === "Not uploaded" ? "text-ink-muted" : "")}>
              {v === "Uploaded" && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
              {v === "Not uploaded" && <MinusCircle className="h-3.5 w-3.5" />}{v}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Runs the real model on a research-cohort patient (stored data). Clearly labelled as in-sample. */
function CohortExample({ disabled }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const [pid, setPid] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = (v) => {
    setOpen(v);
    if (v && !list) Api.cohortPatients().then(setList).catch((e) => setErr(errorMessage(e)));
  };
  const go = async () => {
    setBusy(true);
    try {
      const { prediction_id } = await Api.cohortExample(pid);
      nav(`/results/${prediction_id}`);
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={load}>
      <DialogTrigger asChild><Button variant="outline" disabled={disabled}><FlaskConical />Try a cohort example</Button></DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogTitle>Run a research-cohort example</DialogTitle>
        <DialogDescription>
          Runs the real model on one of the TCGA training patients using their stored MRI, slide patches and features. Because the model was trained on these patients, the result is <b>in-sample</b> (optimistic) and is labelled as a cohort example everywhere.
        </DialogDescription>
        <div className="mt-4 space-y-3">
          <Select value={pid} onValueChange={setPid}>
            <SelectTrigger><SelectValue placeholder={list ? "Choose a patient…" : "Loading…"} /></SelectTrigger>
            <SelectContent>
              {(list || []).map((p) => <SelectItem key={p.patient_id} value={p.patient_id}>{p.patient_id} · {Math.round(p.age)} y · {p.sex}</SelectItem>)}
            </SelectContent>
          </Select>
          {err && <Alert variant="error">{err}</Alert>}
          <Button className="w-full" disabled={!pid || busy} onClick={go}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}Run cohort example</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
