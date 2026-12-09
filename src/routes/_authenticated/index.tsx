import { teamProgressQ } from "@/components/hu/TeamProgress";
import { buildOnePager } from "@/lib/one-pager";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { planNumber } from "@/lib/utils";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam } from "@/lib/huddle.functions";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { blocksQ, itemsQ, plansQ, scoresQ, teamsQ, waveShortLabel, wavesQ } from "@/lib/queries";
import { HomeFiltersProvider, useHomeFilters } from "@/components/hu/home/HomeFilters";
import { useTimeframe } from "@/components/hu/home/useTimeframe";
import { KpiCards, StickyFilterBar, TimeFrameCard } from "@/components/hu/home/TimeFrame";
import { direction, itemValue, favorable, type ScoreRow, type TeamRow, type WaveRow } from "@/lib/timeframe.rules";
import { AnalystPortrait } from "@/components/hu/AnalystPortrait";
import { HomeBackdrop, SectionLabel } from "@/components/hu/home/HomeVisuals";
import { HomeFocus } from "@/components/hu/home/HomeFocus";
import { HomeTrend, HomeBenchmark, HomeHeatmap } from "@/components/hu/home/HomeCharts";
import { HomePlans } from "@/components/hu/home/HomePlans";
import { HomeAnalyst, scrollHome } from "@/components/hu/home/HomeAnalyst";
import hero from "@/assets/home/huddle-hero.svg";
import { Button } from "@/components/ui/button";
import { PageTitle, Panel, PrivacyHidden, fmt, signed } from "@/components/hu/kit";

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
  const qc = useQueryClient();
  const { data: teams } = useQuery(teamsQ);
  const { data: items } = useQuery(itemsQ);
  const { data: blocks } = useQuery(blocksQ);
  const { data: waves } = useQuery(wavesQ);
  const filters = useHomeFilters();
  const area = filters.focus;
  const companyQ = useQuery(scoresQ());
  const plans = useQuery(plansQ(teamId));
  const team = teams?.find((t) => t.team_id === teamId);
  const planNo = useCallback((id: string) => planNumber(plans.data, id) ?? null, [plans.data]);
  const m = useTimeframe({ teamId, headcount: team?.headcount ?? 0, rows: (companyQ.data ?? []) as ScoreRow[], waves: (waves ?? []) as WaveRow[], teams: (teams ?? []) as TeamRow[], plans: plans.data ?? [], planNo });
  const cardRef = useRef<HTMLElement | null>(null);
  const analystInputRef = useRef<HTMLInputElement | null>(null);
  const [analystExpanded, setAnalystExpanded] = useState(false);
  useEffect(() => {
    if (analystExpanded) analystInputRef.current?.focus({ preventScroll: true });
  }, [analystExpanded]);
  // Every 12-item number uses the chosen window; the pyramid and Gallup priority read the same values.
  const pyScores = m.itemScores;
  const pyPri = m.priority;
  const focusArea = area ?? pyPri?.item ?? null;
  const initializedItemTeam = useRef<string | null>(null);
  useEffect(() => {
    if (!pyPri?.item || initializedItemTeam.current === teamId) return;
    initializedItemTeam.current = teamId;
    filters.setSelectedItem(pyPri.item);
  }, [teamId, pyPri?.item, filters.setSelectedItem]);
  const signal = useQuery({ queryKey: ["analyze", teamId, focusArea ?? ""], queryFn: () => analyzeTeam({ data: { teamId, ...(focusArea ? { focusItem: focusArea } : {}) } }), placeholderData: (p) => p, enabled: !scores.isLoading && !companyQ.isLoading });
  const label = (id?: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  const downloadPdf = async () => {
    if (!signal.data || signal.data.refused || !team) { toast.info("Your team data is still loading. Try again in a moment."); return; }
    toast.loading("Building your executive one-pager…", { id: "one-pager" });
    try {
      const [progress, fin] = await Promise.all([qc.fetchQuery(teamProgressQ).catch(() => null), getMyFinancialImpact().catch(() => null)]);
      const mine = (scores.data ?? []).filter((r) => !r.suppressed);
      const ids = (items ?? []).map((i) => i.item_id).sort();
      const doc = await buildOnePager({
        team: { name: team.name, function: team.function, headcount: team.headcount, manager: fullName || team.manager_name },
        respondents: mine.filter(r => r.wave_id != null && m.view.ids.includes(r.wave_id)).reduce<number | null>((min,r) => r.respondents == null ? min : min == null ? r.respondents : Math.min(min,r.respondents), null),
        scope: { window: m.view.label, compare: m.cmp.label, benchmark: m.benchOn ? m.bench.label : "Benchmark off" },
        items: ids.map((id) => {
          return { id, label: label(id) ?? id, team: itemValue(homeData.rows, [teamId], id, m.view.ids), company: m.benchOn ? itemValue(homeData.rows, m.bench.teamIds, id, m.view.ids) : null, favorable: favorable(homeData.rows.filter(r => r.item_id === id), [teamId], m.view.ids) };
        }),
        focus: focusArea ? { id: focusArea, label: label(focusArea) ?? focusArea, suggested: focusArea === m.priority?.item, trend: m.view.ids.flatMap(wave => { const value = itemValue(homeData.rows,[teamId],focusArea,[wave]); return value == null ? [] : [{ wave: waveShortLabel(wave), value }]; }) } : null,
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
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const k = m.kpis.engagement;
  const dir = direction(k.change);
  const line1 = dir === "up" ? "Your team is improving." : dir === "down" ? "Your team is slipping." : "Your team is holding steady.";
  const chosen = area && area !== pyPri?.item ? area : null;
  const line2 = chosen ? `You are focusing on ${label(chosen)}.` : pyPri ? `${label(pyPri.item)} is where to start.` : null;
  const benchGap = k.value != null && k.bench != null ? k.value - k.bench : null;
  const summary = k.value == null ? null : `Engagement averaged ${fmt(k.value, 2)} for ${m.view.span}${k.change != null && m.cmp.available ? `, ${signed(k.change)} vs ${m.cmp.span}` : ""}${benchGap != null ? `, ${Math.abs(benchGap).toFixed(2)} ${benchGap < 0 ? "below" : "above"} ${m.bench.key === "company" ? "company overall" : m.bench.label}` : ""}.`;

  const homeData = { m, rows: (companyQ.data ?? []) as ScoreRow[], waves: (waves ?? []) as WaveRow[], teamId, label: (id: string) => label(id) ?? id, plans: plans.data ?? [], blocks: blocks ?? [] };
  return (
    <div className="relative isolate space-y-9">
      <HomeBackdrop />
      <header className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.6fr)]">
        <div className="min-w-0">
          <p className="inline-block rounded-full border bg-card px-4 py-2 text-xs font-semibold text-muted-foreground">👋 {greet}, {first}{team ? <> · <b className="text-foreground">{team.name}</b> · {team.headcount} people</> : null}</p>
          <h1 className="mt-4 font-display text-4xl font-bold leading-tight text-foreground sm:text-5xl" data-testid="home-headline">
            <span className="block">{companyQ.isPending ? "Loading your team…" : line1}</span>
            {line2 && !companyQ.isPending && <span className="block text-peach-foreground">{line2}</span>}
          </h1>
          {summary && !companyQ.isPending && <p className="mt-3 max-w-3xl text-[15px] text-muted-foreground" data-testid="home-summary">{summary}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button help="Download a one-page executive snapshot of how your team is doing today." variant="outline" className="rounded-full bg-card" disabled={!s} onClick={downloadPdf}><Download /> One-pager</Button>
          <Button aria-label="Ask the analyst" help="Ask your analyst about the surveys shown on Home." className="rounded-full" disabled={companyQ.isPending || !waves || !teams} onClick={() => { setAnalystExpanded(true); scrollHome('home-analyst'); if (analystExpanded) analystInputRef.current?.focus({ preventScroll: true }); }}><AnalystPortrait className="size-6" label={false} /> Ask the analyst</Button>
        </div>
        </div>
        <img src={hero} alt="Illustration of a team huddling around a rising chart" className="mx-auto hidden w-full max-w-[360px] sm:block lg:max-w-[420px]" />
      </header>

      {companyQ.isPending || !waves || !teams ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading survey time frame"><div className="h-72 animate-pulse rounded-3xl bg-muted" /><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div></div>
      ) : (<>
        <StickyFilterBar m={m} cardRef={cardRef} />
        <TimeFrameCard m={m} cardRef={cardRef} />
        <HomeAnalyst {...homeData} inputRef={analystInputRef} headcount={team?.headcount ?? 0} expanded={analystExpanded} onExpandedChange={setAnalystExpanded} />
        <section><SectionLabel n={1} /><KpiCards m={m} /></section>
      </>)}

      {signal.isPending && <div className="h-96 animate-pulse rounded-3xl bg-muted" />}
      {signal.data?.refused && <PrivacyHidden />}

      {!companyQ.isPending && pyScores.length === 12 && <>
        <section><SectionLabel n={2} /><HomeFocus {...homeData} /></section>
        <section><SectionLabel n={3} /><div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><HomeTrend {...homeData} /><div id="home-benchmark" className="grid scroll-mt-32"><HomeBenchmark {...homeData} /></div></div></section>
        <section><SectionLabel n={4} /><HomeHeatmap {...homeData} /></section>
        <section><SectionLabel n={5} /><HomePlans {...homeData} /></section>
      </>}
      <p className="pt-3 text-center text-xs text-muted-foreground">Team results show only with 5 or more responses.</p>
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
