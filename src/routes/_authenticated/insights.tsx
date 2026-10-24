import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, HelpCircle, Lightbulb } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/lib/app-state";
import { analyzeTeam } from "@/lib/huddle.functions";
import { itemsQ, scoresQ, wavesQ } from "@/lib/queries";
import { Label, PageTitle, Panel, PrivacyHidden, fmt } from "@/components/hu/kit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HelpLabel } from "@/components/hu/Hint";

export const Route = createFileRoute("/_authenticated/insights")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Insight Explorer — HuddleUp" },
      { name: "description", content: "Explore your team's Q12 scores by wave, with privacy protection for small teams." },
      { property: "og:title", content: "Insight Explorer — HuddleUp" },
      { property: "og:description", content: "Q12 item scores and trends for your team." },
    ],
  }),
  component: Insights,
});

const waveLabel: Record<string, string> = { baseline: "Baseline", pulse_1: "Pulse 1", pulse_2: "Pulse 2" };

function Insights() {
  const { teamId } = useApp();
  const [wave, setWave] = useState("W2");
  const { data: scores } = useQuery(scoresQ(teamId));
  const { data: items } = useQuery(itemsQ);
  const { data: waves } = useQuery(wavesQ);
  const signal = useQuery({ queryKey: ["analyze", teamId], queryFn: () => analyzeTeam({ data: { teamId } }) });
  const suppressed = scores?.some((s) => s.suppressed);
  const rows = (scores ?? []).filter((s) => s.wave_id === wave).sort((a, b) => String(a.item_id).localeCompare(String(b.item_id)));
  const focus = signal.data && !signal.data.refused ? signal.data.focusItem : "Q04";
  const trend = (waves ?? []).map((w) => ({
    wave: waveLabel[w.wave_type],
    mean: Number(scores?.find((s) => s.wave_id === w.wave_id && s.item_id === focus)?.mean_score ?? 0),
  }));
  const label = (id: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  return (
    <div>
      <PageTitle
        title="Insight Explorer"
        sub="Mean score 1–5 and favorable share (4 or 5), team members only. Teams with fewer than 5 respondents are hidden."
        right={
          <Select value={wave} onValueChange={setWave}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>{waves?.map((w) => <SelectItem key={w.wave_id} value={w.wave_id}>{waveLabel[w.wave_type]} · {w.wave_date}</SelectItem>)}</SelectContent>
          </Select>
        }
      />
      {suppressed ? (
        <PrivacyHidden />
      ) : (
        <div className="grid gap-5 lg:grid-cols-5">
          <Panel className="lg:col-span-3">
            <Label><HelpLabel help="Average team-member response on a 1–5 scale. Pulse surveys measure Q04 only.">Mean score by Q12 item{wave !== "W0" ? " (pulses measure Q04 only)" : ""}</HelpLabel></Label>
            <div className="mt-3 h-72">
              <ResponsiveContainer>
                <BarChart data={rows.map((r) => ({ item: r.item_id, mean: Number(r.mean_score) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="item" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                  <YAxis domain={[1, 5]} tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                  <Tooltip formatter={(v) => [v, "Mean"]} labelFormatter={(l) => `${l} ${label(String(l))}`} />
                  <Bar dataKey="mean" fill="var(--chart-1)" radius={[8, 8, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel tint className="lg:col-span-2">
            <Label>Focus item {focus} · {label(focus)} across waves</Label>
            <div className="mt-3 h-72">
              <ResponsiveContainer>
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="wave" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                  <YAxis domain={[1, 5]} tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                  <Tooltip formatter={(v) => [v, "Mean"]} />
                  <Line type="monotone" dataKey="mean" stroke="var(--chart-2)" strokeWidth={3} dot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          {signal.data && !signal.data.refused && (
            <div className="grid gap-4 md:grid-cols-3 lg:col-span-5">
              <Panel tone="mint">
                <div className="flex items-center gap-2 font-bold text-foreground"><CheckCircle2 className="size-4" /> What we know</div>
                <ul className="mt-2 space-y-1.5 text-sm text-foreground/80">
                  <li>• {focus} is your team's lowest item at baseline ({fmt(signal.data.baseline, 2)}).</li>
                  <li>• Company average is {fmt(signal.data.companyAvg, 2)}.</li>
                  <li>• Latest pulse: {fmt(signal.data.current, 2)}, from {signal.data.respondents} respondents.</li>
                </ul>
              </Panel>
              <Panel tone="peach">
                <div className="flex items-center gap-2 font-bold text-foreground"><HelpCircle className="size-4" /> What we don't know</div>
                <ul className="mt-2 space-y-1.5 text-sm text-foreground/80">
                  <li>• Why each person answered the way they did.</li>
                  <li>• Scores show associations, not proof of cause.</li>
                  <li>• Confidence is {signal.data.confidence}. A conversation tells you more.</li>
                </ul>
              </Panel>
              <Panel tone="lavender" className="flex flex-col">
                <div className="flex items-center gap-2 font-bold text-foreground"><Lightbulb className="size-4" /> Next step</div>
                <p className="mt-2 flex-1 text-sm text-foreground/80">Turn this signal into a short plan of approved actions you can move and adjust.</p>
                <Link to="/builder" className="mt-3 inline-flex w-fit items-center gap-1 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90">Build the plan <ArrowRight className="size-4" /></Link>
              </Panel>
            </div>
          )}
          <Panel className="lg:col-span-5">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2">Item</th><th>Level</th><th className="text-right"><HelpLabel help="Team members who answered this item, excluding managers. Results require at least 5 respondents.">Respondents</HelpLabel></th><th className="text-right"><HelpLabel help="Average response on a 1–5 scale.">Mean</HelpLabel></th><th className="text-right"><HelpLabel help="Share of responses rated 4 or 5.">Favorable %</HelpLabel></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.item_id} className={`border-b last:border-0 ${r.item_id === focus ? "bg-mint/60" : ""}`}>
                    <td className="py-2"><span className="font-mono font-semibold">{r.item_id}</span> {label(String(r.item_id))}</td>
                    <td className="text-muted-foreground">{items?.find((i) => i.item_id === r.item_id)?.level}</td>
                    <td className="text-right tabular-nums">{r.respondents}</td>
                    <td className="text-right tabular-nums">{fmt(r.mean_score, 2)}</td>
                    <td className="text-right tabular-nums">{fmt(r.favorable_pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}
    </div>
  );
}
