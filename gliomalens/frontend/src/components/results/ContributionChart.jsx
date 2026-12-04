import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ReferenceLine } from "recharts";
import { prettyFeature } from "@/lib/utils";

export default function ContributionChart({ contributions, n = 10 }) {
  const data = contributions.slice(0, n).map((c) => ({ ...c, label: prettyFeature(c.feature) })).reverse();
  return (
    <ResponsiveContainer width="100%" height={n * 30 + 30}>
      <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20 }}>
        <XAxis type="number" tick={{ fill: "#718096", fontSize: 11 }} />
        <YAxis type="category" dataKey="label" width={230} tick={{ fill: "#233B53", fontSize: 11 }} />
        <ReferenceLine x={0} stroke="#94A3B8" />
        <Tooltip formatter={(v) => v.toFixed(3)} labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.modality || ""}`} />
        <Bar dataKey="value" name="Contribution to risk" radius={[4, 4, 4, 4]}>
          {data.map((d) => <Cell key={d.feature} fill={d.value > 0 ? "#E07A5F" : "#2876B8"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
