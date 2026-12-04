import { Link } from "react-router-dom";
import { Brain, Microscope, Activity, ArrowRight, Upload, Cpu, FileText, ShieldAlert } from "lucide-react";
import HeroVisual from "@/components/HeroVisual";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useHealth } from "@/hooks/useHealth";

const FEATURES = [
  { icon: Brain, tone: "bg-primary-light text-primary", title: "MRI Analysis", text: "FLAIR, T1, T1Gd and T2 volumes are normalised and the tumour sub-regions (necrosis, edema, enhancing tumour) are measured with radiomics and a BraTS-trained SegResNet." },
  { icon: Microscope, tone: "bg-lavender-light text-lavender", title: "Histopathology Analysis", text: "Tissue is detected on the H&E whole-slide image, patches are extracted at 20× and described by the Phikon pathology foundation model." },
  { icon: Activity, tone: "bg-teal-light text-teal", title: "AI Survival Prediction", text: "MRI, histology, age and sex are fused into one survival model that returns a risk score, a short/long survival category and an estimated survival time." },
];
const STEPS = [
  { icon: Upload, title: "Upload", text: "Patient details, MRI volumes and one slide." },
  { icon: Cpu, title: "Analyse", text: "Preprocessing, feature extraction and fusion." },
  { icon: Activity, title: "Predict", text: "Category, risk score and survival time." },
  { icon: FileText, title: "Explain & report", text: "Grad-CAM heatmaps and a PDF report." },
];

export default function Home() {
  const { health } = useHealth();
  return (
    <div>
      <section className="container grid items-center gap-10 py-12 md:py-20 lg:grid-cols-2">
        <div className="space-y-6 animate-fade-up">
          <span className="chip bg-teal-light text-[#13786f]">Multimodal deep learning · research prototype</span>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
            AI-Powered <span className="text-primary">Glioblastoma</span> Survival Prediction
          </h1>
          <p className="text-lg font-medium text-ink/80">Integrating MRI and Histopathology Data Through Multimodal Deep Learning.</p>
          <p className="max-w-xl text-ink-muted">Analyse brain MRI and histopathology images to generate research-based survival predictions using artificial intelligence.</p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" asChild><Link to="/predict">Start New Prediction<ArrowRight /></Link></Button>
            <Button size="lg" variant="outline" asChild><a href="#how">Explore How It Works</a></Button>
          </div>
          {health?.model_loaded && health.cv_c_index && (
            <p className="text-sm text-ink-muted">Trained on {health.n_train} TCGA-GBM patients · cross-validated C-index {health.cv_c_index.mean.toFixed(2)}</p>
          )}
        </div>
        <HeroVisual />
      </section>

      <section className="container grid gap-5 md:grid-cols-3">
        {FEATURES.map((f, i) => (
          <Card key={f.title} className="group p-6 transition-all hover:-translate-y-1 hover:shadow-lift animate-fade-up" style={{ animationDelay: `${i * 80}ms` }}>
            <span className={`mb-4 flex h-12 w-12 items-center justify-center rounded-lg ${f.tone}`}><f.icon className="h-6 w-6" /></span>
            <h3 className="mb-2 text-lg font-semibold">{f.title}</h3>
            <p className="text-sm leading-relaxed text-ink-muted">{f.text}</p>
          </Card>
        ))}
      </section>

      <section id="how" className="container scroll-mt-24 py-16">
        <div className="mb-8 text-center">
          <h2 className="section-title">How it works</h2>
          <p className="mt-2 text-ink-muted">From upload to an explained prediction in four steps.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="relative rounded-lg bg-white p-5 text-center shadow-card">
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2.5 text-xs font-semibold text-white">{i + 1}</span>
              <s.icon className="mx-auto mb-3 mt-2 h-7 w-7 text-primary" />
              <p className="font-semibold">{s.title}</p>
              <p className="mt-1 text-sm text-ink-muted">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild><Link to="/predict">Start New Prediction<ArrowRight /></Link></Button>
          <Button variant="outline" asChild><Link to="/about">Read the methodology</Link></Button>
        </div>
      </section>

      <section className="container">
        <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-[#FFFAF1] p-5 text-sm">
          <ShieldAlert className="h-5 w-5 shrink-0 text-warning" />
          <p><b>Research use only.</b> GliomaLens is a research prototype trained on a small public dataset. It is not a medical device, is not clinically validated, and must not be used for diagnosis or treatment decisions.</p>
        </div>
      </section>
    </div>
  );
}
