import { BookOpen, Brain, Microscope, Merge, Activity, Eye, ShieldAlert, Database } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const PIPE = [
  { icon: Database, title: "Data", text: "TCGA-GBM patients with pre-operative MRI (BraTS-TCGA-GBM: FLAIR, T1, T1Gd, T2 and tumour labels), H&E diagnostic slides, survival, age and sex, matched by TCGA patient ID. 56 patients have both modalities." },
  { icon: Brain, title: "MRI branch", text: "Intensities are z-scored inside the brain. PyRadiomics measures shape, intensity and texture in five tumour regions (necrosis, edema, enhancing, tumour core, whole tumour) on FLAIR, T1Gd and T2, plus tumour volumes, ratios and location. Inside each training fold, the 10 radiomics features most related to survival are kept. A BraTS SegResNet encoder provides deep MRI features, auto-segmentation and the MRI Grad-CAM." },
  { icon: Microscope, title: "Histopathology branch", text: "OpenSlide reads the slide, tissue is detected, and up to 100 patches of 256 px at 0.5 µm/px are sampled. Each patch is embedded by Phikon, a ViT-B foundation model trained on 40 million pathology tiles. Patches are grouped into 8 tissue clusters (k-means), and each patient is described by the fraction of patches in each cluster." },
  { icon: Merge, title: "Multimodal fusion", text: "Early (feature-level) fusion: the 10 radiomics features, 18 location/volume features, 8 tissue-cluster fractions, age and sex are standardised and concatenated into 38 inputs." },
  { icon: Activity, title: "Survival model", text: "A Cox proportional-hazards model with ridge penalty gives the risk score (log relative hazard), the survival curve, the probability of surviving beyond the cohort median (short vs long category) and the predicted median survival time." },
  { icon: Eye, title: "Explainability", text: "Each feature's exact contribution to the risk score (linear model), a radiomics region map, Grad-CAM on the SegResNet MRI encoder (gradient × activation) and Grad-CAM on Phikon for individual histology patches." },
];

export default function About() {
  return (
    <div className="container pb-10">
      <PageHeader icon={BookOpen} eyebrow="About" title="About and Methodology"
        subtitle="AI-Based Glioblastoma Survival Prediction Using MRI and Histopathology Data" />
      <Card className="mb-6 p-6">
        <h2 className="mb-2 text-lg font-semibold">The problem</h2>
        <p className="text-ink-muted">Glioblastoma is the most aggressive primary brain tumour, and survival varies widely between patients. MRI shows the tumour's size, location and structure; histopathology shows its cells and tissue. GliomaLens combines both, with age and sex, to estimate survival for research purposes.</p>
      </Card>
      <div className="grid gap-5 md:grid-cols-2">
        {PIPE.map((p, i) => (
          <Card key={p.title}>
            <CardHeader className="flex-row items-center gap-3 space-y-0">
              <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-light text-primary"><p.icon className="h-5 w-5" /></span>
              <CardTitle>{i + 1}. {p.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-relaxed text-ink-muted">{p.text}</CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-6 p-6">
        <h2 className="mb-2 text-lg font-semibold">How the model was evaluated</h2>
        <p className="text-sm text-ink-muted">Every model was evaluated with 5-fold cross-validation repeated 10 times, with all feature selection, clustering and scaling refitted inside each training fold, so test patients never influenced the model. Encoders were compared with frozen ImageNet ResNet18 baselines, and a label-permutation test checked which feature sets beat chance. See Research Analytics for the numbers.</p>
      </Card>
      <Card className="mt-6 border-warning/30 bg-[#FFFAF1] p-6">
        <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold"><ShieldAlert className="h-5 w-5 text-warning" />Limitations and intended use</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink/80">
          <li>Small cohort (56 patients) from one public dataset, without an external test set. Cross-validated accuracy is modest (C-index about 0.6).</li>
          <li>Scans and slides that differ from TCGA/BraTS (protocol, scanner, staining) may give unreliable predictions.</li>
          <li>Molecular markers (IDH, MGMT methylation), extent of resection and treatment are not used.</li>
          <li>Grad-CAM shows where the model looked, not a biological cause.</li>
          <li><b>For research use only.</b> Not a medical device and not for clinical decisions.</li>
        </ul>
      </Card>
    </div>
  );
}
