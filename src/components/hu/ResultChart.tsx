import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatChartValue, type ChartSpec, type ChartLayout } from "@/lib/chat-chart.rules";

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
const pretty = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function ResultChart({ spec, layout = "dual" }: { spec: ChartSpec; layout?: ChartLayout }) {
  const dual = layout === "dual" && spec.groups.length === 2;
  const plots = dual ? [spec.groups] : spec.groups.map(group => [group]);
  return (
    <div className="mt-2 w-full space-y-4">
      {plots.map((groups) => <section key={groups.map(g => g.series[0]).join("-")} aria-label={groups.map(g => g.label).join(" / ")} className="min-w-0 rounded-md border bg-background p-2">
      <div className="flex flex-wrap justify-between gap-2 px-2 pt-1 text-xs font-semibold text-muted-foreground">{groups.map((group, i) => <h4 key={group.label}>{dual ? `${i === 0 ? "Left" : "Right"}: ` : ""}{group.label}</h4>)}</div>
      <div className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={spec.data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey={spec.x} minTickGap={24} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
          {groups.map((group, i) => <YAxis key={group.label} yAxisId={i} orientation={i === 1 ? "right" : "left"} width={group.unit === "currency" ? 68 : 40} tickFormatter={(v: number) => formatChartValue(v, group.unit)} allowDecimals={group.unit !== "count"} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} domain={group.domain} />)}
          <Tooltip
            contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--popover-foreground)" }}
            formatter={(v: unknown, name: string) => { const group = groups.find(g => g.series.includes(name)); return [v === null || v === undefined ? "Hidden (under 5 responses)" : group ? formatChartValue(Number(v), group.unit) : String(v), pretty(name)]; }}
          />
          <Legend formatter={(name: string) => pretty(name)} wrapperStyle={{ fontSize: 11 }} />
          {groups.flatMap((group, i) => group.series.map((s) => (
            <Line key={s} yAxisId={i} type="linear" dataKey={s} name={s} stroke={COLORS[spec.series.indexOf(s) % COLORS.length]} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
          )))}
        </LineChart>
      </ResponsiveContainer>
      </div>
      </section>)}
    </div>
  );
}
