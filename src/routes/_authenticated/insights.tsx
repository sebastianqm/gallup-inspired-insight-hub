import { createFileRoute, Link } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { ArrowRight, ArrowDownRight, ArrowUpRight, Minus, ShieldCheck, Sparkles, Target, Trophy, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CartesianGrid, ComposedChart, Line, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/lib/app-state";
import { itemsQ, scoresQ, waveShortLabel, wavesQ } from "@/lib/queries";
import { getManagerPlanHistory } from "@/lib/plan-screens.functions";
import { visibleResult } from "@/lib/plan-screens.rules";
import { PageTitle, Pill, PrivacyHidden, fmt, signed } from "@/components/hu/kit";
import { HelpLabel } from "@/components/hu/Hint";
import { cn, planNumber } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/insights")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Insight Explorer — HuddleUp" },
      { name: "description", content: "Your team's Q12 engagement at a glance: strengths, focus areas and trends, with privacy protection." },
      { property: "og:title", content: "Insight Explorer — HuddleUp" },
      { property: "og:description", content: "Clear, simple Q12 insights for every manager's own team." },
    ],
  }),
  component: Insights,
});

const GROUPS = [
  { id: "all", label: "All 12", items: [] as string[] },
  { id: "basic", label: "Basic needs", items: ["Q01", "Q02"] },
  { id: "individual", label: "Individual", items: ["Q03", "Q04", "Q05", "Q06"] },
  { id: "teamwork", label: "Teamwork", items: ["Q07", "Q08", "Q09", "Q10"] },
  { id: "growth", label: "Growth", items: ["Q11", "Q12"] },
];
const groupOf = (id: string) => GROUPS.find((g) => g.items.includes(id))?.label ?? "";
type Score = { team_id: string | null; wave_id: string | null; item_id: string | null; mean_score: number | null; favorable_pct: number | null; respondents: number | null; suppressed: boolean | null };

function Insights() {
  const copy = useCopy();
  const { teamId, role } = useApp();
  const [group, setGroup] = useState("all");
  const [picked, setPicked] = useState<string | null>(null);
  const [fromW, setFromW] = useState<string>("");
  const [toW, setToW] = useState<string>("");
  const [months, setMonths] = useState<number | null>(null);
  const { data: scores, isLoading } = useQuery(scoresQ(teamId));
  const { data: allScores } = useQuery(scoresQ());
  const { data: items } = useQuery(itemsQ);
  const { data: waves } = useQuery(wavesQ);
  const history = useQuery({ queryKey: ["manager-history", teamId], queryFn: () => getManagerPlanHistory(), enabled: role === "Manager" });
  const label = (id: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  const s = (scores ?? []) as Score[];
  const suppressed = s.some((x) => x.suppressed);
  const baseWave = waves?.find((w) => w.wave_type === "baseline")?.wave_id ?? "W0";
  const base = s.filter((x) => x.wave_id === baseWave && x.mean_score != null);

  const company = useMemo(() => {
    const m = new Map<string, number[]>();
    ((allScores ?? []) as Score[]).filter((x) => x.wave_id === baseWave && x.mean_score != null).forEach((x) => m.set(x.item_id!, [...(m.get(x.item_id!) ?? []), Number(x.mean_score)]));
    return new Map([...m].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  }, [allScores, baseWave]);

  const rows = base
    .map((r) => {
      const id = r.item_id!;
      const series = (waves ?? []).filter((w) => w.wave_type !== "historical_monthly").map((w) => s.find((x) => x.wave_id === w.wave_id && x.item_id === id)).filter((x) => x?.mean_score != null);
      const latest = series.at(-1) ?? r;
      return { id, mean: Number(r.mean_score), fav: Number(r.favorable_pct ?? 0), n: Number(r.respondents ?? 0), latest: Number(latest.mean_score), delta: Number(latest.mean_score) - Number(r.mean_score), pulses: series.length, company: company.get(id) };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const overall = rows.length ? rows.reduce((a, r) => a + r.mean, 0) / rows.length : 0;
  const companyOverall = company.size ? [...company.values()].reduce((a, b) => a + b, 0) / company.size : null;
  const fav = rows.length ? rows.reduce((a, r) => a + r.fav, 0) / rows.length : 0;
  const strength = [...rows].sort((a, b) => b.mean - a.mean)[0]!;
  const focus = [...rows].sort((a, b) => a.mean - b.mean)[0]!;
  const respondents = Math.max(0, ...rows.map((r) => r.n));
  const visible = group === "all" ? rows : rows.filter((r) => GROUPS.find((g) => g.id === group)!.items.includes(r.id));
  const sel = rows.find((r) => r.id === (picked ?? focus?.id));
  const allW = waves ?? [];
  const fromIdx = fromW ? allW.findIndex((w) => w.wave_id === fromW) : 0;
  const toIdx = toW ? allW.findIndex((w) => w.wave_id === toW) : allW.length - 1;
  const rangeW = allW.slice(Math.max(0, Math.min(fromIdx, toIdx)), Math.max(fromIdx, toIdx) + 1);
  // Presets mean months back from today; the From/To selects pick a wave range instead.
  const preset = (m: number | null) => { setMonths(m); setToW(""); setFromW(""); };
  const activePreset = months != null ? String(months) : !fromW && !toW ? "all" : null;
  /** Survey point names: date and type, never the wave code. */
  const waveName = (id: string) => (id === "W0" ? "Baseline survey" : id === "W1" || id === "W2" ? "Recognition check (Q04 only)" : "Monthly survey");
  const selId = sel?.id;
  const surveyAll = (waves ?? []).map((w) => {
    const x = s.find((y) => y.wave_id === w.wave_id && y.item_id === selId);
    return x?.mean_score != null ? { ts: Date.parse(`${w.wave_date}T12:00:00`), label: `${waveShortLabel(w.wave_id)} · ${waveName(w.wave_id)}`, value: Number(x.mean_score) } : null;
  }).filter((p): p is { ts: number; label: string; value: number } => !!p);
  const pulseAll = (history.data ?? [])
    .filter((p) => p.focus_item === selId && visibleResult(p))
    .map((p) => {
      const fu = p.plan_followups!;
      const date = String(fu.pulse_closed_at ?? p.closed_at ?? fu.followup_date).slice(0, 10);
      return { ts: Date.parse(`${date}T12:00:00`), date, planId: p.plan_id, number: planNumber(history.data, p.plan_id) ?? 0, value: Number(fu.pulse_score), answers: Number(fu.n_pulse ?? 0), change: Number(fu.delta), simulated: !!p.is_simulated };
    })
    .sort((a, b) => a.ts - b.ts);
  const startTs = months != null ? Date.now() - months * 30.44 * 86400000 : rangeW[0] ? Date.parse(`${rangeW[0].wave_date}T00:00:00`) : -Infinity;
  const surveyPts = months != null ? surveyAll.filter((p) => p.ts >= startTs) : surveyAll.filter((p) => rangeW.some((w) => Date.parse(`${w.wave_date}T12:00:00`) === p.ts));
  const pulsePts = pulseAll.filter((p) => p.ts >= startTs);
  const periodAvg = surveyPts.length ? surveyPts.reduce((a, t) => a + t.value, 0) / surveyPts.length : null;
  const periodChange = surveyPts.length > 1 ? surveyPts.at(-1)!.value - surveyPts[0]!.value : null;
  const lastFull = (waves ?? []).filter((w) => w.wave_type === "baseline" || w.wave_type === "historical_monthly").at(-1)?.wave_date ?? null;
  const lastRec = (waves ?? []).filter((w) => w.wave_type === "pulse_1" || w.wave_type === "pulse_2").at(-1)?.wave_date ?? null;
  const radar = rows.map((r) => ({ item: r.id, team: r.mean, company: r.company ?? null }));

  return (
    <div>
      <PageTitle title={copy("insights.title")} sub={copy("insights.sub")} />
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted" />)}</div>
      ) : suppressed || !rows.length ? (
        <PrivacyHidden />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi icon={<Sparkles className="size-4" />} tone="bg-primary text-primary-foreground" label="Engagement score" help="Average of all 12 items at baseline, 1–5 scale." value={fmt(overall, 2)} foot={companyOverall != null ? <Delta v={overall - companyOverall} suffix=" vs company" /> : "out of 5"} />
            <Kpi icon={<Users className="size-4" />} tone="bg-lavender text-lavender-foreground" label="Favorable" help="Share of answers rated 4 or 5." value={`${fmt(fav, 0)}%`} foot={<span className="inline-flex items-center gap-1"><ShieldCheck className="size-3.5" />{respondents} respondents</span>} />
            <Kpi icon={<Trophy className="size-4" />} tone="bg-mint text-mint-foreground" label="Top strength" help="Your team's highest item at baseline." value={strength.id} foot={`${label(strength.id)} · ${fmt(strength.mean, 2)}`} onClick={() => setPicked(strength.id)} />
            <Kpi icon={<Target className="size-4" />} tone="bg-peach text-peach-foreground" label="Focus area" help="Your team's lowest item at baseline — a good place to start." value={focus.id} foot={`${label(focus.id)} · ${fmt(focus.mean, 2)}`} onClick={() => setPicked(focus.id)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">All 12 elements</h2>
                <div className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
                  {GROUPS.map((g) => (
                    <button key={g.id} onClick={() => setGroup(g.id)} className={cn("rounded-full px-3 py-1 text-xs font-semibold transition", group === g.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{g.label}</button>
                  ))}
                </div>
              </div>
              <ul className="mt-4 divide-y">
                {visible.map((r) => (
                  <li key={r.id}>
                    <button onClick={() => setPicked(r.id)} className={cn("grid w-full grid-cols-[3rem_1fr_auto] items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-muted/60", sel?.id === r.id && "bg-mint/50")}>
                      <span className="font-mono text-xs font-bold text-muted-foreground">{r.id}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{label(r.id)}</span>
                        <span className="relative mt-1.5 block h-2 rounded-full bg-muted">
                          <span className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-700", r.id === focus.id ? "bg-peach-foreground" : r.id === strength.id ? "bg-primary" : "bg-primary/60")} style={{ width: `${((r.mean - 1) / 4) * 100}%` }} />
                          {r.company != null && <span title="Company average" className="absolute -top-0.5 h-3 w-0.5 rounded bg-foreground/50" style={{ left: `${((r.company - 1) / 4) * 100}%` }} />}
                        </span>
                      </span>
                      <span className="w-14 text-right font-display text-lg font-bold tabular-nums">{fmt(r.mean, 2)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">Bar = your team · thin line = company average · baseline wave</p>
            </section>

            <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] lg:col-span-2">
              <h2 className="text-lg font-bold">Team shape</h2>
              <p className="text-sm text-muted-foreground">Your team vs company across the 12 elements.</p>
              <div className="mt-2 h-72">
                <ResponsiveContainer>
                  <RadarChart data={radar} outerRadius="75%">
                    <PolarGrid stroke="var(--border)" />
                    <PolarAngleAxis dataKey="item" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
                    <Radar name="Company" dataKey="company" stroke="var(--muted-foreground)" fill="var(--muted-foreground)" fillOpacity={0.08} />
                    <Radar name="Your team" dataKey="team" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.25} strokeWidth={2} />
                    <Tooltip formatter={(v) => fmt(v, 2)} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {sel && (
            <section className="grid gap-6 rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] lg:grid-cols-5">
              <div className="lg:col-span-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{groupOf(sel.id)} · {sel.id}</div>
                <h2 className="mt-1 text-2xl font-bold">{label(sel.id)}</h2>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  <Mini label="Team" value={fmt(sel.mean, 2)} />
                  <Mini label="Company" value={fmt(sel.company, 2)} />
                  <Mini label="Favorable" value={`${fmt(sel.fav, 0)}%`} />
                </div>
                {sel.pulses > 1 && <div className="mt-4 text-sm">Latest pulse: <b className="tabular-nums">{fmt(sel.latest, 2)}</b> <Delta v={sel.delta} suffix=" since baseline" /></div>}
                <p className="mt-4 text-sm text-muted-foreground">Scores show patterns, not causes. A team conversation tells you why.</p>
                <Link to="/builder" className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90">Build a plan for {sel.id} <ArrowRight className="size-4" /></Link>
              </div>
              <div className="lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold">Over time</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex gap-1 rounded-full bg-muted p-1">
                      {([["3", 3], ["6", 6], ["12", 12], ["24", 24], ["all", null]] as const).map(([k, m]) => (
                        <button key={k} onClick={() => preset(m)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold transition", activePreset === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{m == null ? "All" : `${m}M`}</button>
                      ))}
                    </div>
                    <select aria-label="From" value={allW[Math.max(0, Math.min(fromIdx, toIdx))]?.wave_id ?? ""} onChange={(e) => { setMonths(null); setFromW(e.target.value); }} className="rounded-full border bg-card px-2 py-1 text-xs">
                      {allW.map((w) => <option key={w.wave_id} value={w.wave_id}>{waveShortLabel(w.wave_id)} · {waveName(w.wave_id)}</option>)}
                    </select>
                    <span className="text-xs text-muted-foreground">to</span>
                    <select aria-label="To" value={allW[Math.max(fromIdx, toIdx)]?.wave_id ?? ""} onChange={(e) => { setMonths(null); setToW(e.target.value); }} className="rounded-full border bg-card px-2 py-1 text-xs">
                      {allW.map((w) => <option key={w.wave_id} value={w.wave_id}>{waveShortLabel(w.wave_id)} · {waveName(w.wave_id)}</option>)}
                    </select>
                  </div>
                </div>
                {periodAvg != null && <div className="mt-2 flex gap-4 text-xs text-muted-foreground"><span>Period average <b className="tabular-nums text-foreground">{fmt(periodAvg, 2)}</b></span>{periodChange != null && <span>Change in period <Delta v={periodChange} /></span>}<span>{surveyPts.length} surveys</span></div>}
                {surveyPts.length === 0 && <p className="mt-2 text-xs text-muted-foreground">No company survey in these dates. Plan follow-up pulses appear when a plan on this item closes.</p>}
                <div className="mt-2 h-60">
                  {surveyPts.length + pulsePts.length > 0 ? (
                    <ResponsiveContainer>
                      <ComposedChart>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                        <XAxis type="number" dataKey="ts" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(ts) => new Date(Number(ts)).toLocaleDateString("en-US", { month: "short", year: "2-digit" })} tick={{ fontSize: 11 }} minTickGap={24} stroke="var(--muted-foreground)" />
                        <YAxis domain={[1, 5]} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                        <Tooltip content={<OverTimeTip />} />
                        <Line data={surveyPts} dataKey="value" name="Survey" stroke="var(--primary)" strokeWidth={3} dot={{ r: 5, fill: "var(--primary)" }} isAnimationActive={false} />
                        <Scatter data={pulsePts} dataKey="value" name="Plan follow-up pulse" fill="var(--peach-foreground)" isAnimationActive={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="grid h-full place-items-center rounded-2xl bg-muted/50 text-center text-sm text-muted-foreground">No measurements for this item in the selected dates.<br />Try a wider range.</div>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Last full survey: {fmtDate(lastFull)} · Last recognition check: {fmtDate(lastRec)} · Last plan follow-up pulse on this item: {pulseAll.length ? fmtDate(pulseAll.at(-1)!.date) : "none"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Follow-up pulses ask one question to the team at the end of a plan. They are not full surveys, so they are shown as separate dots, not joined to the survey line.</p>
                {pulseAll.length > 0 && (
                  <div className="mt-3 overflow-x-auto">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Plan follow-up pulses for {sel.id}</div>
                    <table className="mt-2 w-full text-sm">
                      <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1">Closed</th><th>Plan</th><th className="text-right">Pulse score</th><th className="text-right">Answers</th><th className="text-right">Change</th><th></th></tr></thead>
                      <tbody>
                        {pulseAll.map((p) => (
                          <tr key={p.planId} className="border-b last:border-0">
                            <td className="py-1.5">{fmtDate(p.date)}</td>
                            <td>Plan #{p.number}</td>
                            <td className="text-right tabular-nums">{fmt(p.value, 2)}</td>
                            <td className="text-right tabular-nums">{p.answers}</td>
                            <td className="text-right tabular-nums">{signed(p.change)}</td>
                            <td className="text-right">{p.simulated && <Pill>Simulated history</Pill>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/** Date-only strings are shown as local calendar dates, never shifted by time zones. */
const fmtDate = (d: string | null | undefined) => {
  if (!d) return "—";
  const s = String(d);
  return new Date(s.length <= 10 ? `${s}T12:00:00` : s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/** Tooltip for the Over time chart: surveys by date and type; pulses with plan number, score, answers and change. */
function OverTimeTip({ active, payload }: { active?: boolean; payload?: { payload: Record<string, unknown> }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]!.payload;
  return (
    <div className="rounded-lg border bg-card p-2 text-xs shadow">
      {typeof p["label"] === "string" ? (
        <><div className="font-semibold">{p["label"]}</div><div>Team score {fmt(p["value"], 2)}</div></>
      ) : (
        <>
          <div className="font-semibold">Plan #{String(p["number"])} follow-up pulse · {fmtDate(String(p["date"]))}</div>
          <div>Score {fmt(p["value"], 2)} · {String(p["answers"])} answers · change {signed(p["change"])}</div>
          {p["simulated"] ? <div className="text-muted-foreground">Simulated history</div> : null}
        </>
      )}
    </div>
  );
}

function Kpi({ icon, tone, label, help, value, foot, onClick }: { icon: React.ReactNode; tone: string; label: string; help: string; value: React.ReactNode; foot: React.ReactNode; onClick?: () => void }) {
  return (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) onClick(); }} className={cn("rounded-3xl border bg-card p-5 text-left shadow-[var(--shadow-card)] transition", onClick && "cursor-pointer hover:-translate-y-0.5 hover:shadow-md")}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <span className={cn("grid size-7 place-items-center rounded-lg", tone)}>{icon}</span>
        <HelpLabel help={help}>{label}</HelpLabel>
      </div>
      <div className="mt-3 font-display text-4xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 truncate text-sm text-muted-foreground">{foot}</div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-muted/60 p-3"><div className="text-[11px] font-semibold uppercase text-muted-foreground">{label}</div><div className="font-display text-xl font-bold tabular-nums">{value}</div></div>;
}

function Delta({ v, suffix = "" }: { v: number; suffix?: string }) {
  const I = v > 0.01 ? ArrowUpRight : v < -0.01 ? ArrowDownRight : Minus;
  return <span className={cn("inline-flex items-center gap-0.5 font-semibold", v > 0.01 ? "text-success" : v < -0.01 ? "text-destructive" : "text-muted-foreground")}><I className="size-3.5" />{v > 0 ? "+" : ""}{v.toFixed(2)}{suffix}</span>;
}
