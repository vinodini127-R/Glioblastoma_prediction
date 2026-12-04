import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine } from "recharts";

/** Patient's predicted survival curve (Cox) next to the observed Kaplan-Meier curve of the training cohort. */
export default function SurvivalCurve({ curve, cohortKm, cutoffMonths, medianMonths }) {
  const pts = [{ months: 0, survival: 1 }, ...curve];
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart margin={{ top: 10, right: 16, bottom: 10, left: -10 }}>
        <CartesianGrid stroke="#E8F0F8" />
        <XAxis type="number" dataKey="months" domain={[0, "dataMax"]} tickFormatter={(v) => Math.round(v)} label={{ value: "months", position: "insideBottomRight", offset: -4, fill: "#718096", fontSize: 12 }} tick={{ fill: "#718096", fontSize: 12 }} />
        <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fill: "#718096", fontSize: 12 }} />
        <Tooltip formatter={(v) => `${(v * 100).toFixed(0)}%`} labelFormatter={(v) => `${Number(v).toFixed(1)} months`} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0.5} stroke="#CBD5E1" strokeDasharray="4 4" />
        {cutoffMonths && <ReferenceLine x={cutoffMonths} stroke="#20A69B" strokeDasharray="4 4" label={{ value: "cut-off", fill: "#20A69B", fontSize: 11, position: "top" }} />}
        {cohortKm && <Line data={cohortKm} dataKey="survival" name="Training cohort (observed)" type="stepAfter" stroke="#A0AEC0" strokeWidth={2} dot={false} />}
        <Line data={pts} dataKey="survival" name="This patient (predicted)" type="stepAfter" stroke="#2876B8" strokeWidth={3} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
