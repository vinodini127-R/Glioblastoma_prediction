import { useEffect, useMemo, useState } from "react";
import { BarChart3, Loader2, Users, Target, Clock, ShieldCheck } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine, LineChart, Line, Cell, ErrorBar } from "recharts";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Api, errorMessage } from "@/lib/api";
import { MODALITY_COLORS, prettyFeature } from "@/lib/utils";

const MODEL_COLORS = { "Cox (ridge)": "#2876B8", "Random survival forest": "#20A69B", "Multi-task neural net": "#8C7BD1" };

function Stat({ icon: Icon, label, value, sub, tone = "bg-primary-light text-primary" }) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <span className={`flex h-11 w-11 items-center justify-center rounded-md ${tone}`}><Icon className="h-5 w-5" /></span>
      <div><p className="text-sm text-ink-muted">{label}</p><p className="text-2xl font-semibold">{value}</p>{sub && <p className="text-xs text-ink-muted">{sub}</p>}</div>
    </Card>
  );
}

export default function Analytics() {
  const [a, setA] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { Api.analytics().then(setA).catch((e) => setErr(errorMessage(e))); }, []);

  const armData = useMemo(() => {
    if (!a?.arms) return [];
    const by = {};
    a.arms.forEach((r) => { by[r.arm] = by[r.arm] || { arm: r.arm }; by[r.arm][r.model] = +r.c_index.toFixed(3); });
    return Object.values(by);
  }, [a]);
  const km = useMemo(() => a?.risk_groups_km, [a]);

  if (err) return <div className="container py-10"><Alert variant="error">{err}</Alert></div>;
  if (!a) return <div className="container flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!a.available) return <div className="container py-10"><Alert variant="warning" title="Research results not found">Set GLIOMA_V2_DIR in backend/.env to the notebook output folder.</Alert></div>;

  const c = a.cohort || {};
  const fcv = a.final_cv || {};
  return (
    <div className="container pb-10">
      <PageHeader icon={BarChart3} eyebrow="Research" title="Research Analytics"
        subtitle="How the models were evaluated: repeated 5-fold cross-validation on the TCGA-GBM cohort, baseline comparisons and a label-permutation test." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Users} label="Patients (MRI + histology)" value={c.n ?? "—"} sub={`${c.deaths ?? "—"} deaths · median follow-up ${c.median_days ? (c.median_days / 30.44).toFixed(1) : "—"} mo`} />
        <Stat icon={Target} label="Final model C-index (CV)" value={fcv["C-index"] ? fcv["C-index"].mean.toFixed(3) : "—"} sub={fcv["C-index"] ? `± ${fcv["C-index"].sd.toFixed(3)} · 0.5 = chance` : ""} tone="bg-teal-light text-teal" />
        <Stat icon={ShieldCheck} label="Category AUC (CV)" value={fcv["Cat AUC"] ? fcv["Cat AUC"].mean.toFixed(3) : "—"} sub="short vs long survival" tone="bg-lavender-light text-lavender" />
        <Stat icon={Clock} label="Survival-time error (CV)" value={fcv["Time MAE (days)"] ? `${(fcv["Time MAE (days)"].mean / 30.44).toFixed(1)} mo` : "—"} sub="mean absolute error, deaths only" tone="bg-[#FCF1DF] text-warning" />
      </div>

      {armData.length > 0 && (
        <Card className="mt-5">
          <CardHeader><CardTitle>C-index by feature set and model</CardTitle><CardDescription>Out-of-fold C-index, mean of 10 repeats of 5-fold CV. Values below the dashed line (0.5) are no better than chance.</CardDescription></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={Math.max(360, armData.length * 34)}>
              <BarChart data={armData} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid stroke="#EEF3F8" horizontal={false} />
                <XAxis type="number" domain={[0.3, 0.75]} tick={{ fill: "#718096", fontSize: 11 }} />
                <YAxis type="category" dataKey="arm" width={290} tick={{ fill: "#233B53", fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine x={0.5} stroke="#94A3B8" strokeDasharray="4 4" />
                {Object.keys(MODEL_COLORS).map((m) => <Bar key={m} dataKey={m} fill={MODEL_COLORS[m]} radius={[0, 4, 4, 0]} barSize={8} />)}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        {a.permutation && (
          <Card>
            <CardHeader><CardTitle>Permutation test</CardTitle><CardDescription>Is each feature set better than chance? Survival labels were shuffled 200 times (Cox, fixed penalty).</CardDescription></CardHeader>
            <CardContent>
              <Table>
                <THead><TR><TH>Feature set</TH><TH>C-index</TH><TH>Chance (95th)</TH><TH>p</TH></TR></THead>
                <TBody>
                  {a.permutation.map((r) => (
                    <TR key={r.arm}><TD className="text-xs">{r.arm}</TD><TD>{r.observed_c.toFixed(3)}</TD><TD className="text-ink-muted">{r.null_95.toFixed(3)}</TD>
                      <TD><Badge variant={r.p < 0.05 ? "success" : "outline"}>{r.p.toFixed(3)}</Badge></TD></TR>
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>
        )}
        {km && (
          <Card>
            <CardHeader><CardTitle>Survival by predicted risk group</CardTitle><CardDescription>Kaplan–Meier curves of the training cohort split at the median risk of the final model. In-sample, so optimistic.</CardDescription></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart margin={{ left: -10, right: 10 }}>
                  <CartesianGrid stroke="#EEF3F8" />
                  <XAxis type="number" dataKey="months" tick={{ fill: "#718096", fontSize: 11 }} tickFormatter={(v) => Math.round(v)} />
                  <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fill: "#718096", fontSize: 11 }} />
                  <Tooltip formatter={(v) => `${Math.round(v * 100)}%`} labelFormatter={(v) => `${Number(v).toFixed(1)} months`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {km.low && <Line data={km.low} dataKey="survival" name="Predicted low risk" type="stepAfter" stroke="#20A69B" strokeWidth={2.5} dot={false} />}
                  {km.high && <Line data={km.high} dataKey="survival" name="Predicted high risk" type="stepAfter" stroke="#E07A5F" strokeWidth={2.5} dot={false} />}
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        {a.feature_importance && (
          <Card>
            <CardHeader><CardTitle>Most influential features</CardTitle><CardDescription>Average absolute contribution to the final model's risk score.</CardDescription></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={420}>
                <BarChart data={a.feature_importance.map((f) => ({ ...f, label: prettyFeature(f.feature) }))} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <XAxis type="number" tick={{ fill: "#718096", fontSize: 11 }} />
                  <YAxis type="category" dataKey="label" width={220} tick={{ fill: "#233B53", fontSize: 10.5 }} />
                  <Tooltip formatter={(v) => v.toFixed(3)} />
                  <Bar dataKey="mean_abs_contribution" name="Mean |contribution|" radius={[0, 4, 4, 0]}>
                    {a.feature_importance.map((f) => <Cell key={f.feature} fill={MODALITY_COLORS[f.modality] || "#2876B8"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="mt-2 flex flex-wrap gap-3 text-xs">{Object.entries(MODALITY_COLORS).map(([m, col]) => <span key={m} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: col }} />{m}</span>)}</div>
            </CardContent>
          </Card>
        )}
        {a.clusters && (
          <Card>
            <CardHeader><CardTitle>Histology tissue clusters</CardTitle><CardDescription>Hazard ratio per 1-SD increase in the fraction of patches in each Phikon cluster.</CardDescription></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={[...a.clusters].sort((x, y) => x.cluster - y.cluster)}>
                  <CartesianGrid stroke="#EEF3F8" vertical={false} />
                  <XAxis dataKey="cluster" tickFormatter={(v) => `C${v}`} tick={{ fill: "#718096", fontSize: 11 }} />
                  <YAxis domain={[0.5, 1.5]} tick={{ fill: "#718096", fontSize: 11 }} />
                  <ReferenceLine y={1} stroke="#94A3B8" />
                  <Tooltip formatter={(v) => v.toFixed(2)} labelFormatter={(v) => `Cluster ${v}`} />
                  <Bar dataKey="hazard_ratio_per_SD" name="Hazard ratio" radius={[4, 4, 0, 0]}>
                    {[...a.clusters].sort((x, y) => x.cluster - y.cluster).map((cl) => <Cell key={cl.cluster} fill={cl.hazard_ratio_per_SD > 1 ? "#E07A5F" : "#20A69B"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <p className="text-xs text-ink-muted">Above 1 = more of this tissue type goes with shorter survival.</p>
            </CardContent>
          </Card>
        )}
      </div>

      {c.n && (
        <Card className="mt-5 p-5 text-sm text-ink-muted">
          Cohort: {c.n} TCGA-GBM patients, age {Math.round(c.age_min)}–{Math.round(c.age_max)} (mean {c.age_mean.toFixed(0)}), {c.male} male / {c.female} female. All numbers on this page come from the notebook result files; nothing is simulated.
        </Card>
      )}
    </div>
  );
}
