import { teamProgressQ } from "@/components/hu/TeamProgress";
import { buildOnePager } from "@/lib/one-pager";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import { Download, Sparkles, ArrowRight } from "lucide-react";
import { cn, planNumber } from "@/lib/utils";
import { availableBlock } from "@/lib/maturity.rules";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam } from "@/lib/huddle.functions";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { blocksQ, itemsQ, plansQ, scoresQ, teamsQ, waveShortLabel, wavesQ } from "@/lib/queries";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HelpLabel } from "@/components/hu/Hint";
import { HomeFiltersProvider, useHomeFilters } from "@/components/hu/home/HomeFilters";
import { useTimeframe } from "@/components/hu/home/useTimeframe";
import { KpiCards, StickyFilterBar, TimeFrameCard } from "@/components/hu/home/TimeFrame";
import { direction, type ScoreRow, type TeamRow, type WaveRow } from "@/lib/timeframe.rules";
import { MessageCircle } from "lucide-react";
import { GallupPyramid, PyramidDiagnosis, TeamShape } from "@/components/hu/GallupPyramid";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Panel, PrivacyHidden, fmt, signed } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Manager Home — HuddleUp" },
      { name: "description", content: "Your team's top engagement signal and current action plan, built from approved management blocks." },
      { property: "og:title", content: "Manager Home — HuddleUp" },
      { property: "og:description", content: "One engagement signal, one short plan of approved actions." },
    ],
  }),
  component: Home,
});

function Home() {
  const { role } = useApp();
  return role === "HR" ? <HrHome /> : <HomeFiltersProvider><ManagerHome /></HomeFiltersProvider>;
}

function ManagerHome() {
  const { teamId, fullName } = useApp();
  const scores = useQuery(scoresQ(teamId));
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: teams } = useQuery(teamsQ);
  const { data: items } = useQuery(itemsQ);
  const { data: blocks } = useQuery(blocksQ);
  const { data: waves } = useQuery(wavesQ);
  const filters = useHomeFilters();
  const area = filters.focus;
  const setArea = (id: string | null) => { filters.setFocus(id); filters.setSelectedItem(id); };
  const companyQ = useQuery(scoresQ());
  const plans = useQuery(plansQ(teamId));
  const team = teams?.find((t) => t.team_id === teamId);
  const planNo = useCallback((id: string) => planNumber(plans.data, id) ?? null, [plans.data]);
  const m = useTimeframe({ teamId, headcount: team?.headcount ?? 0, rows: (companyQ.data ?? []) as ScoreRow[], waves: (waves ?? []) as WaveRow[], teams: (teams ?? []) as TeamRow[], plans: plans.data ?? [], planNo });
  const cardRef = useRef<HTMLElement | null>(null);
  // Every 12-item number uses the chosen window; the pyramid and Gallup priority read the same values.
  const pyScores = m.itemScores;
  const pyPri = m.priority;
  const focusArea = area ?? pyPri?.item ?? null;
  const signal = useQuery({ queryKey: ["analyze", teamId, focusArea ?? ""], queryFn: () => analyzeTeam({ data: { teamId, ...(focusArea ? { focusItem: focusArea } : {}) } }), placeholderData: (p) => p, enabled: !scores.isLoading && !companyQ.isLoading });
  const openPlans = (plans.data ?? []).filter((p) => !["removed", "completed"].includes(p.status));
  const approved = new Set((blocks ?? []).filter((b) => availableBlock(b, Date.now()) && b.q12_item !== "any").map((b) => b.q12_item));
  const label = (id?: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  const downloadPdf = async () => {
    if (!signal.data || signal.data.refused || !team) { toast.info("Your team data is still loading. Try again in a moment."); return; }
    toast.loading("Building your executive one-pager…", { id: "one-pager" });
    const sg = signal.data;
    try {
      const [all, progress, fin] = await Promise.all([qc.fetchQuery(scoresQ()), qc.fetchQuery(teamProgressQ).catch(() => null), getMyFinancialImpact().catch(() => null)]);
      const mine = (scores.data ?? []).filter((r) => !r.suppressed);
      const ids = (items ?? []).map((i) => i.item_id).sort();
      const doc = await buildOnePager({
        team: { name: team.name, function: team.function, headcount: team.headcount, manager: fullName || team.manager_name },
        respondents: sg.respondents ?? null,
        items: ids.map((id) => {
          const t = mine.find((r) => r.wave_id === "W0" && r.item_id === id);
          const co = (all ?? []).filter((r) => r.wave_id === "W0" && r.item_id === id && !r.suppressed).map((r) => Number(r.mean_score));
          return { id, label: label(id) ?? id, team: t ? Number(t.mean_score) : null, company: co.length ? co.reduce((x, y) => x + y, 0) / co.length : null, favorable: t?.favorable_pct != null ? Number(t.favorable_pct) : null };
        }),
        focus: { id: sg.focusItem, label: label(sg.focusItem) ?? sg.focusItem, suggested: sg.focusItem === sg.suggestedItem, trend: mine.filter((r) => r.item_id === sg.focusItem).sort((x, y) => String(x.wave_id).localeCompare(String(y.wave_id))).slice(-9).map((r) => ({ wave: waveShortLabel(String(r.wave_id)), value: Number(r.mean_score) })) },
        plans: (plans.data ?? []).filter((p) => p.status !== "removed").sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map((p) => {
          const pr = progress?.plans[p.plan_id];
          return { number: planNumber(plans.data, p.plan_id) ?? 0, area: p.focus_item ?? "", areaLabel: label(p.focus_item ?? undefined) ?? "", status: p.status === "proposed" ? (p.is_draft ? "draft" : "new") : p.status, progress: pr ? pr.teamProgress : null, members: pr?.members ?? null, viewed: pr?.viewed ?? null, blocks: [] };
        }),
        ...(fin && fin.impact.status === "ok" ? { financial: { total: fin.impact.totalImpact, illustrative: fin.impact.illustrative } } : {}),
      });
      doc.save(`${team.name.replace(/\s+/g, "-").toLowerCase()}-team-snapshot.pdf`);
      toast.success("One-pager ready", { id: "one-pager" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the one-pager.", { id: "one-pager" });
    }
  };

  const first = (fullName || "").split(" ")[0] || "there";
  const s = signal.data && !signal.data.refused ? signal.data : null;
  const gap = s && s.baseline != null && s.companyAvg != null ? Number(s.baseline) - Number(s.companyAvg) : null;
  const strength = [...pyScores].sort((a, b) => b.team - a.team)[0];
  const focusPlan = s ? openPlans.find((p) => p.focus_item === s.focusItem) : undefined;
  const canPlan = s ? approved.has(s.focusItem) : false;
  const running = openPlans.filter((p) => ["accepted", "in_progress"].includes(p.status));
  const waiting = openPlans.length - running.length;
  const waveIds = (waves ?? []).map((w) => w.wave_id);
  const trend = s ? waveIds.map((w) => { const r = (scores.data ?? []).find((x) => x.wave_id === w && x.item_id === s.focusItem && !x.suppressed); return r?.mean_score != null ? { wave: waveShortLabel(String(w)), team: Number(r.mean_score) } : null; }).filter((x): x is { wave: string; team: number } => !!x).slice(-12) : [];
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const pick = (id: string) => setArea(id);
  const why = !s ? "" : area && area !== pyPri?.item ? "You chose this area." : pyPri?.reason === "lower_half_first" ? "Lowest of the first six elements. The levels above rest on these." : "The first six elements are all 4.0 or higher. This is your lowest element overall.";
  const k = m.kpis.engagement;
  const dir = direction(k.change);
  const line1 = dir === "up" ? "Your team is improving." : dir === "down" ? "Your team is slipping." : "Your team is holding steady.";
  const chosen = area && area !== pyPri?.item ? area : null;
  const line2 = chosen ? `You are focusing on ${label(chosen)}.` : pyPri ? `${label(pyPri.item)} is where to start.` : null;
  const benchGap = k.value != null && k.bench != null ? k.value - k.bench : null;
  const summary = k.value == null ? null : `Engagement averaged ${fmt(k.value, 2)} for ${m.view.span}${k.change != null && m.cmp.available ? `, ${signed(k.change)} vs ${m.cmp.span}` : ""}${benchGap != null ? `, ${Math.abs(benchGap).toFixed(2)} ${benchGap < 0 ? "below" : "above"} ${m.bench.key === "company" ? "company overall" : m.bench.label}` : ""}.`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted-foreground">{greet}, {first}{team ? <> · <b className="text-foreground">{team.name}</b> · {team.headcount} people</> : null}</p>
          <h1 className="mt-1 font-display text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl" data-testid="home-headline">
            <span className="block">{companyQ.isPending ? "Loading your team…" : line1}</span>
            {line2 && !companyQ.isPending && <span className="block text-peach-foreground">{line2}</span>}
          </h1>
          {summary && !companyQ.isPending && <p className="mt-3 max-w-3xl text-[15px] text-muted-foreground" data-testid="home-summary">{summary}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {s && <Button help="Download a one-page executive snapshot of how your team is doing today." variant="outline" className="rounded-full bg-card" onClick={downloadPdf}><Download /> One-pager</Button>}
          <Button help="Open the Ask HuddleUp chat with your analyst." className="rounded-full" onClick={() => window.dispatchEvent(new CustomEvent("hu:ask", { detail: "" }))}><MessageCircle /> Ask the analyst</Button>
        </div>
      </header>

      {companyQ.isPending || !waves || !teams ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading survey time frame"><div className="h-72 animate-pulse rounded-3xl bg-muted" /><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div></div>
      ) : (<>
        <StickyFilterBar m={m} cardRef={cardRef} />
        <TimeFrameCard m={m} cardRef={cardRef} />
        <KpiCards m={m} />
      </>)}

      {signal.isPending && <div className="h-96 animate-pulse rounded-3xl bg-muted" />}
      {signal.data?.refused && <PrivacyHidden />}

      {/* 2 · Where is it and 3 · where do I work? */}
      {s && pyScores.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]" aria-label="Engagement pyramid">
            <h2 className="font-display text-xl font-bold"><HelpLabel help="Gallup's 12 elements in four levels. Lower levels are the foundation. Tap any element to see it.">Where your team stands</HelpLabel></h2>
            <div className="mt-1 mb-4"><PyramidDiagnosis scores={pyScores} label={(id) => label(id) ?? id} /></div>
            <GallupPyramid scores={pyScores} label={(id) => label(id) ?? id} selected={s.focusItem} onSelect={pick} />
            <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-xs font-semibold">
              <span className="rounded-full bg-peach px-2.5 py-1 text-peach-foreground">Needs attention</span>
              <span className="rounded-full bg-sun px-2.5 py-1 text-sun-foreground">Steady</span>
              <span className="rounded-full bg-mint px-2.5 py-1 text-mint-foreground">Strong</span>
            </div>
          </section>

          <section key={s.focusItem} className="flex flex-col rounded-3xl bg-primary p-6 text-primary-foreground shadow-[var(--shadow-card)] animate-in fade-in duration-300 sm:p-8" aria-label="Where to work">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-bold text-mint-foreground">
              <Sparkles className="size-3.5" /> {area && area !== pyPri?.item ? "Your chosen area" : "Work here first"}
            </span>
            <p className="mt-4 text-sm font-semibold text-primary-foreground/80">{s.focusItem}</p>
            <h2 className="font-display text-3xl font-bold leading-tight">{label(s.focusItem)}</h2>
            <p className="mt-2 text-[15px] text-primary-foreground/85">{why}</p>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-card p-4 text-card-foreground">
              <Fig label="Your team" value={fmt(s.baseline, 2)} />
              <Fig label="Company" value={fmt(s.companyAvg, 2)} muted />
              <Fig label="Gap" value={gap == null ? "—" : signed(gap)} tone={gap == null ? undefined : gap >= 0 ? "up" : "down"} />
              {trend.length > 1 && (
                <div className="col-span-3 mt-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Last {trend.length} surveys</span><span className="font-bold tabular-nums text-foreground">{signed(trend.at(-1)!.team - trend[0]!.team)}</span></div>
                  <div className="h-28"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                    <XAxis dataKey="wave" tick={{ fontSize: 10 }} interval="preserveStartEnd" /><YAxis domain={[1, 5]} hide /><Tooltip formatter={(v) => fmt(v as number, 2)} />
                    <Area type="monotone" dataKey="team" name="Your team" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
                  </AreaChart></ResponsiveContainer></div>
                </div>
              )}
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-3 pt-6">
              {focusPlan ? (
                <Button size="lg" variant="secondary" className="rounded-full" onClick={() => nav({ to: "/builder", search: { plan: focusPlan.plan_id } })}>Open Plan #{planNumber(plans.data, focusPlan.plan_id) ?? focusPlan.plan_id} <ArrowRight /></Button>
              ) : (
                <Button size="lg" variant="secondary" className="rounded-full" disabled={!canPlan} onClick={() => nav({ to: "/builder", search: { step: 1, area: s.focusItem } })}><Sparkles /> Build my action plan</Button>
              )}
              <Link to="/coach" className="text-sm font-semibold underline-offset-4 hover:underline">Talk it through with the coach</Link>
              {area && area !== pyPri?.item && <button type="button" onClick={() => setArea(null)} className="text-sm font-semibold underline-offset-4 hover:underline">← Back to priority ({pyPri?.item})</button>}
            </div>
            {!canPlan && !focusPlan && <p className="mt-2 text-xs text-primary-foreground/80">No approved activities for this area yet.</p>}
          </section>
        </div>
      )}

      {s && pyScores.length > 0 && (
        <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]" aria-label="Team shape">
          <h2 className="font-display text-xl font-bold"><HelpLabel help="Your team's 12 scores against the company. A dent shows where your team falls behind.">Team shape vs. company</HelpLabel></h2>
          <p className="mt-1 text-sm text-muted-foreground">{strength ? <>Strongest: <b className="text-foreground">{strength.id} {label(strength.id)}</b>. </> : null}Focus: <b className="text-foreground">{s.focusItem} {label(s.focusItem)}</b>.</p>
          <div className="mt-3"><TeamShape scores={pyScores} selected={s.focusItem} /></div>
        </section>
      )}

      {/* 4 · What is already moving? */}
      <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Plans in motion <span className="text-muted-foreground">· {running.length}</span></h2>
          <Link to="/builder" className="text-sm font-semibold text-primary hover:underline">{waiting > 0 ? `${waiting} more waiting for review →` : "All plans →"}</Link>
        </div>
        {!running.length ? <div className="mt-3"><Empty>No plan running yet. Start with the area above.</Empty></div> : (
          <ul className="mt-3 divide-y">
            {running.map((pl) => {
              const live = [...pl.plan_blocks].filter((pb) => pb.decision !== "removed");
              const doneN = live.filter((pb) => pl.events.some((e) => e.block_id === (pb.replaced_by_block_id ?? pb.block_id) && e.event_type === "completed")).length;
              const pct = live.length ? Math.round((doneN / live.length) * 100) : 0;
              return (
                <li key={pl.plan_id}>
                  <Link to="/builder" search={{ plan: pl.plan_id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-xl px-2 py-3 transition hover:bg-muted sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-muted-foreground">Plan #{planNumber(plans.data, pl.plan_id) ?? pl.plan_id} · {pl.focus_item} · {pl.status === "accepted" ? "starting" : "in progress"}</div>
                      <div className="truncate font-semibold text-foreground">{label(pl.focus_item ?? undefined)}</div>
                    </div>
                    <div className="hidden h-2 overflow-hidden rounded-full bg-muted sm:block"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                    <span className="text-sm font-bold tabular-nums">{doneN}/{live.length}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}


function Fig({ label: l, value, muted, tone }: { label: string; value: string; muted?: boolean; tone?: "up" | "down" | undefined }) {
  return (
    <div>
      <div className="text-xs font-semibold text-muted-foreground">{l}</div>
      <div className={cn("font-display text-2xl font-bold tabular-nums", muted ? "text-muted-foreground" : "text-foreground", tone === "up" && "text-success", tone === "down" && "text-destructive")}>{value}</div>
    </div>
  );
}

function HrHome() {
  const { data: items } = useQuery(itemsQ);
  const { data: scores } = useQuery(scoresQ());
  const { data: teams } = useQuery(teamsQ);
  const visible = (scores ?? []).filter((s) => !s.suppressed);
  const hidden = new Set((scores ?? []).filter((s) => s.suppressed).map((s) => s.team_id)).size;
  const avg = (item: string, wave: string) => {
    const r = visible.filter((s) => s.item_id === item && s.wave_id === wave);
    return r.length ? r.reduce((a, b) => a + Number(b.mean_score), 0) / r.length : null;
  };
  return (
    <div>
      <PageTitle title="Organization overview" sub={`Aggregates across ${(teams?.length ?? 0) - hidden} teams. ${hidden} team hidden for having fewer than 5 respondents. No team-level or individual data is shown.`} />
      <Panel>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2">Item</th><th>Level</th><th className="text-right">Baseline mean</th><th className="text-right">Pulse 2 mean</th><th className="text-right">Change</th>
            </tr>
          </thead>
          <tbody>
            {items?.map((i) => {
              const a = avg(i.item_id, "W0"), b = avg(i.item_id, "W2");
              return (
                <tr key={i.item_id} className="border-b last:border-0">
                  <td className="py-2"><span className="font-mono font-semibold">{i.item_id}</span> {i.short_label}</td>
                  <td className="text-muted-foreground">{i.level}</td>
                  <td className="text-right tabular-nums">{fmt(a, 2)}</td>
                  <td className="text-right tabular-nums">{fmt(b, 2)}</td>
                  <td className="text-right tabular-nums">{a !== null && b !== null ? signed(b - a) : "Not in pulse"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
