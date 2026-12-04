import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { History as HistoryIcon, Search, Download, Eye, FileDown, GitCompare, Loader2, X } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Api, errorMessage, exportCsvUrl, reportUrl } from "@/lib/api";
import { formatDate } from "@/lib/utils";

export default function History() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [sel, setSel] = useState([]);
  const [compare, setCompare] = useState(false);

  const load = useCallback(() => {
    setRows(null);
    Api.history({ q: q || undefined, date_from: from || undefined, date_to: to || undefined })
      .then(setRows).catch((e) => { setErr(errorMessage(e)); setRows([]); });
  }, [q, from, to]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setParams(q ? { q } : {}, { replace: true }); }, [q, setParams]);

  const toggle = (r) => setSel((s) => s.find((x) => x.id === r.id) ? s.filter((x) => x.id !== r.id) : [...s, r].slice(-4));
  const samePatient = sel.length >= 2 && sel.every((r) => r.patient_id === sel[0].patient_id);

  return (
    <div className="container pb-10">
      <PageHeader icon={HistoryIcon} eyebrow="Records" title="Patient History"
        subtitle="Every prediction is stored as a separate run, including the model version that produced it. Predicted values are never overwritten."
        actions={<Button variant="outline" asChild><a href={exportCsvUrl(q)}><FileDown />Export CSV</a></Button>} />

      <Card className="mb-4 grid gap-3 p-4 md:grid-cols-[1fr_180px_180px_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-ink-muted" />
          <Input className="pl-9" placeholder="Search by patient ID" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <Button variant="ghost" onClick={() => { setQ(""); setFrom(""); setTo(""); }}><X />Clear</Button>
      </Card>

      {sel.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-primary-light p-3 text-sm animate-fade-up">
          <span>{sel.length} run(s) selected{sel.length >= 2 && !samePatient ? " · choose runs of the same patient to compare" : ""}</span>
          <Button size="sm" disabled={!samePatient} onClick={() => setCompare(true)}><GitCompare />Compare runs</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel([])}>Clear selection</Button>
        </div>
      )}

      {err && <Alert variant="error" className="mb-4">{err}</Alert>}
      <Card className="overflow-hidden">
        {!rows ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 p-10 text-center text-ink-muted">
              <HistoryIcon className="h-10 w-10 text-primary/40" />
              <p>No predictions found{q ? ` for “${q}”` : ""}.</p>
              <Button asChild><Link to="/predict">Start a new prediction</Link></Button>
            </div>
          ) : (
            <Table>
              <THead><TR><TH className="w-10"></TH><TH>Patient ID</TH><TH>Age</TH><TH>Sex</TH><TH>Prediction date</TH><TH>Category</TH><TH>Risk score</TH><TH>Est. survival</TH><TH>Observed</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD><input type="checkbox" className="h-4 w-4 accent-[#2876B8]" checked={!!sel.find((x) => x.id === r.id)} onChange={() => toggle(r)} disabled={r.status !== "completed"} aria-label="Select for comparison" /></TD>
                    <TD className="font-medium">{r.patient_id}{r.is_demo && <Badge variant="warning" className="ml-2">cohort example</Badge>}</TD>
                    <TD>{Math.round(r.age)}</TD>
                    <TD className="capitalize">{r.sex}</TD>
                    <TD className="whitespace-nowrap text-ink-muted">{formatDate(r.created_at)}</TD>
                    <TD>{r.status === "completed" ? <Badge variant={r.survival_category === "long" ? "teal" : "warning"}>{r.survival_category === "long" ? "Long" : "Short"}</Badge> : <Badge variant={r.status === "failed" ? "danger" : "outline"}>{r.status}</Badge>}</TD>
                    <TD>{r.risk_score != null ? (r.risk_score >= 0 ? "+" : "") + r.risk_score.toFixed(2) : "—"}</TD>
                    <TD>{r.survival_months != null ? `${r.survival_months.toFixed(1)} mo` : "—"}</TD>
                    <TD className="text-xs text-ink-muted">{r.observed ? `${(r.observed.time_days / 30.44).toFixed(1)} mo${r.observed.event ? "" : " (censored)"}` : "—"}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" asChild><Link to={`/results/${r.id}`}><Eye />View</Link></Button>
                        {r.status === "completed" && <Button size="sm" variant="ghost" asChild><a href={reportUrl(r.id)}><Download />PDF</a></Button>}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
      <p className="mt-3 text-xs text-ink-muted">“Observed” is the real follow-up, shown only for research-cohort patients. All other columns are model predictions.</p>

      <Dialog open={compare} onOpenChange={setCompare}>
        <DialogContent>
          <DialogTitle>Compare prediction runs · {sel[0]?.patient_id}</DialogTitle>
          <DialogDescription>Runs can differ when inputs or the model version change.</DialogDescription>
          <div className="mt-4">
            <Table>
              <THead><TR><TH>Field</TH>{sel.map((r, i) => <TH key={r.id}>Run {i + 1}</TH>)}</TR></THead>
              <TBody>
                {[["Date", (r) => formatDate(r.created_at)], ["Model version", (r) => <span className="font-mono text-xs">{r.model_version}</span>],
                  ["Category", (r) => r.survival_category], ["Risk score", (r) => r.risk_score?.toFixed(3)],
                  ["Est. survival (months)", (r) => r.survival_months?.toFixed(1)], ["Age / sex", (r) => `${Math.round(r.age)} / ${r.sex}`]].map(([label, f]) => (
                  <TR key={label}><TD className="font-medium text-ink-muted">{label}</TD>{sel.map((r) => <TD key={r.id}>{f(r)}</TD>)}</TR>
                ))}
              </TBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
