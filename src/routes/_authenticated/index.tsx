import { MemberCount, teamProgressQ } from "@/components/hu/TeamProgress";
import { buildOnePager } from "@/lib/one-pager";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Sparkles, ArrowRight, Send } from "lucide-react";
import { cn, planNumber } from "@/lib/utils";
import { availableBlock } from "@/lib/maturity.rules";
import { EXAMPLES } from "@/components/hu/ChatPanel";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam } from "@/lib/huddle.functions";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { getManagerPlanHistory } from "@/lib/plan-screens.functions";
import { changeDirection, closedPlans, summarizeHistory, visibleResult, type HistoryPlan } from "@/lib/plan-screens.rules";
import { FOLLOW_UP_QUESTIONS } from "@/lib/lifecycle.rules";
import { blocksQ, itemsQ, plansQ, scoresQ, sourcesQ, teamsQ, waveShortLabel } from "@/lib/queries";
import { HelpLabel } from "@/components/hu/Hint";
import { Button } from "@/components/ui/button";
import { Empty, PageTitle, Panel, Pill, PrivacyHidden, fmt, signed } from "@/components/hu/kit";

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

const statusTone = { proposed: "soft", accepted: "navy", in_progress: "warn", completed: "ok", removed: "bad" } as const;

function Home() {
  const { role } = useApp();
  return role === "HR" ? <HrHome /> : <ManagerHome />;
}

function ManagerHome() {
  const { teamId, fullName, role } = useApp();
  const scores = useQuery(scoresQ(teamId));
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: teams } = useQuery(teamsQ);
  const { data: items } = useQuery(itemsQ);
  const { data: blocks } = useQuery(blocksQ);
  const { data: sources } = useQuery(sourcesQ);
  const [area, setArea] = useState<string | null>(null);
  const signal = useQuery({ queryKey: ["analyze", teamId, area ?? ""], queryFn: () => analyzeTeam({ data: { teamId, ...(area ? { focusItem: area } : {}) } }), placeholderData: (p) => p });
  const plans = useQuery(plansQ(teamId));
  const history = useQuery({ queryKey: ["manager-history", teamId], queryFn: () => getManagerPlanHistory(), enabled: role === "Manager" });
  const team = teams?.find((t) => t.team_id === teamId);
  const openPlans = (plans.data ?? []).filter((p) => !["removed", "completed"].includes(p.status));
  const plan = openPlans[0];
  const approved = new Set((blocks ?? []).filter((b) => availableBlock(b,Date.now()) && b.q12_item !== "any").map((b) => b.q12_item));
  const label = (id?: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  // "Build my action plan" opens the guided flow at step 1 with the chosen area; the builder creates the recommendation.
  const builderSearch: { step: number; area?: string } = area ? { step: 1, area } : { step: 1 };

  const downloadPdf = async () => {
    if (!signal.data || signal.data.refused || !team) { toast.info("Your team data is still loading. Try again in a moment."); return; }
    toast.loading("Building your executive one-pager…", { id: "one-pager" });
    const sg = signal.data;
    try {
      const [all, progress, fin] = await Promise.all([qc.fetchQuery(scoresQ()), qc.fetchQuery(teamProgressQ).catch(() => null), getMyFinancialImpact().catch(() => null)]);
      const mine = (scores.data ?? []).filter((r) => !r.suppressed);
      const waveName: Record<string, string> = { W0: "Baseline", W1: "Pulse 1", W2: "Pulse 2" };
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
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the one-pager.");
    }
  };

  const first = (fullName || "").split(" ")[0] || "there";
  const s = signal.data && !signal.data.refused ? signal.data : null;
  const s0 = () => s;
  const hasPlan = !!plan;
  const rank: Record<string, number> = { in_progress: 0, accepted: 1, proposed: 2, completed: 3 };
  const planFor = (id?: string) => (plans.data ?? []).filter((p) => p.focus_item === id && p.status !== "removed").sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || String(b.created_at).localeCompare(String(a.created_at)))[0];
  const areaStage = (id?: string) => { const p = planFor(id); return !p ? "none" : p.status === "proposed" ? (p.is_draft ? "draft" : "new") : p.status; };
  const stageInfo: Record<string, { text: string; cls: string }> = {
    none: { text: "No plan yet", cls: "bg-card text-muted-foreground" },
    new: { text: "● New plan to review", cls: "bg-lavender text-lavender-foreground" },
    draft: { text: "● Draft plan", cls: "bg-lavender text-lavender-foreground" },
    accepted: { text: "● Accepted · starting", cls: "bg-sun text-sun-foreground" },
    in_progress: { text: "● Plan in progress", cls: "bg-peach text-peach-foreground" },
    completed: { text: "✓ Plan completed", cls: "bg-mint text-mint-foreground" },
  };
  const cyclePlan = planFor(s0()?.focusItem);
  const st0 = cyclePlan?.status;
  const accepted = !!st0 && ["accepted", "in_progress", "completed"].includes(st0);
  const running = !!st0 && ["in_progress", "completed"].includes(st0);
  const steps = [
    { label: "Understand", to: "/insights", state: "done" },
    { label: "Plan", to: "/builder", state: accepted ? "done" : "now" },
    { label: "Talk", to: "/coach", state: running ? "done" : accepted ? "now" : "next" },
    { label: "Follow up", to: "/followup", state: st0 === "completed" ? "done" : running ? "now" : "next" },
    { label: "Learn", to: "/followup", state: st0 === "completed" ? "now" : "next" },
  ] as const;
  const baseline = (scores.data ?? []).filter((r) => r.wave_id === "W0" && !r.suppressed).sort((x, y) => String(x.item_id).localeCompare(String(y.item_id)));
  const ask = (q: string) => window.dispatchEvent(new CustomEvent("hu:ask", { detail: q }));
  const [q, setQ] = useState("");
  const focusPlan = s ? openPlans.find((p) => p.focus_item === s.focusItem && p.status !== "completed") : undefined;
  const canPlan = s ? approved.has(s.focusItem) : false;
  const allScores = useQuery(scoresQ());
  const [group, setGroup] = useState("all");

  const teamMean = baseline.length ? baseline.reduce((a, r) => a + Number(r.mean_score), 0) / baseline.length : null;
  const coRows = (allScores.data ?? []).filter((r) => r.wave_id === "W0" && !r.suppressed);
  const coMean = coRows.length ? coRows.reduce((a, r) => a + Number(r.mean_score), 0) / coRows.length : null;
  const vsCo = teamMean != null && coMean != null ? teamMean - coMean : null;
  const participation = s?.respondents && team?.headcount ? Math.min(100, Math.round((s.respondents / team.headcount) * 100)) : null;
  const activeCount = openPlans.filter((p) => ["accepted", "in_progress"].includes(p.status)).length;
  const gap = s && s.baseline != null && s.companyAvg != null ? Number(s.baseline) - Number(s.companyAvg) : null;
  const groups = [
    { key: "basic", name: "Basic needs", ids: ["Q01", "Q02"] },
    { key: "individual", name: "Individual", ids: ["Q03", "Q04", "Q05", "Q06"] },
    { key: "teamwork", name: "Teamwork", ids: ["Q07", "Q08", "Q09", "Q10"] },
    { key: "growth", name: "Growth", ids: ["Q11", "Q12"] },
  ];
  const shown = groups.filter((g) => group === "all" || g.key === group);
  const nowStep = steps.find((x) => x.state === "now");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">{greet}</p>
          <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-foreground sm:text-5xl">{first}, here's your team today.</h1>
          {team && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm text-foreground">
              <span className="size-2 rounded-full bg-primary" />
              <b>{team.name}</b><span className="text-muted-foreground">· {team.function} · {team.headcount} people</span>
            </div>
          )}
        </div>
        {s && <Button help="Download a one-page executive snapshot of how your team is doing today." variant="outline" size="lg" className="rounded-full bg-card" onClick={downloadPdf}><Download /> Executive one-pager</Button>}
      </header>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Engagement" help="Average of your team's Q12 baseline scores (1–5), aggregated and excluding managers." value={fmt(teamMean, 2)} unit="/ 5" />
        <Kpi label="vs. company" help="Difference between your team's average and the company average at baseline." value={vsCo == null ? "—" : signed(vsCo)} trend={vsCo == null ? undefined : vsCo >= 0 ? "up" : "down"} />
        <Kpi label="Participation" help="Survey respondents divided by team headcount." value={participation == null ? "—" : `${participation}%`} />
        <Kpi label="Active plans" help="Plans accepted or in progress. Drafts and new plans are listed below." value={String(activeCount)} unit={openPlans.length > activeCount ? `+${openPlans.length - activeCount} open` : undefined} />
      </div>

      {signal.isLoading && <div className="h-64 animate-pulse rounded-3xl bg-muted" />}
      {signal.data?.refused && <PrivacyHidden />}

      {/* Spotlight */}
      {s && (
        <section key={s.focusItem} className="relative overflow-hidden rounded-3xl bg-primary p-7 text-primary-foreground shadow-[var(--shadow-card)] animate-in fade-in duration-500 sm:p-10">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-mint/10" />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 right-40 size-72 rounded-full bg-mint/5" />
          <div className="relative grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-bold text-mint-foreground">
                <Sparkles className="size-3.5" /> {s.focusItem === s.suggestedItem ? "Suggested priority · lowest score" : "Your chosen area"}
              </span>
              <p className="mt-5 text-sm font-semibold tracking-wide text-primary-foreground/80">{s.focusItem}</p>
              <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl">{label(s.focusItem)}</h2>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-primary-foreground/85">
                {s.respondents} respondents · confidence {s.confidence}. {cyclePlan ? `Plan #${planNumber(plans.data, cyclePlan.plan_id) ?? cyclePlan.plan_id} — ${stageInfo[areaStage(s.focusItem)]!.text.replace(/^[●✓] /, "").replace(/^Plan /, "")}.` : "No plan for this area yet — start one in a minute."}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                {focusPlan ? (
                  <Button size="lg" variant="secondary" className="rounded-full" onClick={() => nav({ to: "/builder", search: { plan: focusPlan.plan_id } })}>Open Plan #{planNumber(plans.data, focusPlan.plan_id) ?? focusPlan.plan_id} <ArrowRight /></Button>
                ) : (
                  <Button size="lg" variant="secondary" className="rounded-full" onClick={() => nav({ to: "/builder", search: builderSearch })} disabled={!canPlan}>
                    <Sparkles /> {hasPlan ? "Start another plan" : "Build my action plan"}
                  </Button>
                )}
                {area && area !== s.suggestedItem ? (
                  <button onClick={() => setArea(null)} className="text-sm font-semibold underline-offset-4 hover:underline">← Back to suggested ({s.suggestedItem})</button>
                ) : (
                  <a href="#areas" className="text-sm font-semibold underline-offset-4 hover:underline">Choose another area ↓</a>
                )}
              </div>
              {!canPlan && !focusPlan && <p className="mt-3 text-xs text-primary-foreground/80">No approved activities for this area yet.</p>}
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-card p-4 text-card-foreground">
              <Fig label="Your team" value={fmt(s.baseline, 2)} />
              <Fig label="Company" value={fmt(s.companyAvg, 2)} muted />
              <Fig label="Gap" value={gap == null ? "—" : signed(gap)} tone={gap == null ? undefined : gap >= 0 ? "up" : "down"} />
              <div className="col-span-3 mt-2 space-y-2">
                <Bar label="Team" value={Number(s.baseline)} cls="bg-primary" />
                <Bar label="Company" value={Number(s.companyAvg)} cls="bg-muted-foreground/50" />
              </div>
              <div className="col-span-3 mt-2 flex items-center justify-between rounded-xl bg-muted px-3 py-2 text-sm">
                <span className="text-muted-foreground">Latest pulse</span>
                <span className="font-bold tabular-nums">{fmt(s.current, 2)} <span className={cn(Number(s.delta) >= 0 ? "text-success" : "text-destructive")}>({signed(s.delta)})</span></span>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Q12 vital signs */}
        <section id="areas" className="scroll-mt-24 rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-bold"><HelpLabel help="Choose any Q12 area, not only the suggested priority. You can run more than one plan at the same time.">Q12 vital signs</HelpLabel></h3>
              <p className="text-sm text-muted-foreground">Baseline · aggregated · tap an area to focus on it.</p>
            </div>
            <div className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
              {[{ key: "all", name: "All" }, ...groups].map((g) => (
                <button key={g.key} onClick={() => setGroup(g.key)} className={cn("rounded-full px-3 py-1 text-xs font-semibold transition", group === g.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{g.name}</button>
              ))}
            </div>
          </div>
          {!baseline.length && <div className="mt-4"><Empty>No visible results for this team.</Empty></div>}
          <div className="mt-5 space-y-6">
            {shown.map((g) => {
              const rows = baseline.filter((r) => g.ids.includes(String(r.item_id)));
              if (!rows.length) return null;
              return (
                <div key={g.key}>
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{g.name}</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {rows.map((r) => {
                      const id = String(r.item_id);
                      const sel = id === s?.focusItem;
                      const stg = areaStage(id);
                      const v = Number(r.mean_score);
                      return (
                        <button key={id} onClick={() => { setArea(id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                          className={cn("group rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md", sel ? "border-primary bg-mint ring-1 ring-primary" : "bg-card")}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-muted-foreground">{id}{id === s?.suggestedItem && " · Suggested"}</div>
                              <div className="truncate font-semibold text-foreground">{label(id)}</div>
                            </div>
                            <span className="font-display text-2xl font-bold tabular-nums text-foreground">{fmt(v, 1)}</span>
                          </div>
                          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div className={cn("h-full rounded-full", v < 3.5 ? "bg-peach-foreground" : v < 4 ? "bg-sun-foreground" : "bg-primary")} style={{ width: `${(v / 5) * 100}%` }} />
                          </div>
                          <div className="mt-3 flex items-center gap-2 text-xs">
                            <span className={cn("rounded-full px-2 py-0.5 font-semibold", stageInfo[stg]!.cls)}>{stageInfo[stg]!.text}</span>
                            {stg === "none" && <span className="text-muted-foreground">{approved.has(id) ? "Activities ready" : "No activities yet"}</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="space-y-6">
          {/* Cycle */}
          <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]">
            <h3 className="font-display text-xl font-bold">Your cycle</h3>
            <p className="text-sm text-muted-foreground">{s ? `${s.focusItem} · ${label(s.focusItem)}` : "You lead every step. The AI only helps."}</p>
            <ol key={s?.focusItem ?? "none"} className="mt-5 space-y-1 animate-in fade-in duration-500">
              {steps.map((st, i) => (
                <li key={st.label}>
                  <Link to={st.to} className={cn("flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-muted", st.state === "now" && "bg-mint")}>
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", st.state === "done" ? "bg-primary text-primary-foreground" : st.state === "now" ? "bg-card text-foreground ring-2 ring-primary" : "bg-muted text-muted-foreground")}>{st.state === "done" ? "✓" : i + 1}</span>
                    <span className={cn("flex-1 text-sm font-semibold", st.state === "next" ? "text-muted-foreground" : "text-foreground")}>{st.label}</span>
                    <span className="text-xs font-semibold text-muted-foreground">{st.state === "done" ? "Done" : st.state === "now" ? "Now" : ""}</span>
                  </Link>
                </li>
              ))}
            </ol>
            {nowStep && <Button className="mt-4 w-full rounded-full" onClick={() => nav({ to: nowStep.to })}>Go to {nowStep.label} <ArrowRight /></Button>}
          </section>

          {/* Copilot */}
          <section className="rounded-3xl bg-lavender p-6 text-lavender-foreground">
            <div className="flex items-center gap-2 font-display text-lg font-bold"><Sparkles className="size-4" /> Leadership copilot</div>
            <p className="mt-1 text-sm text-foreground">Ask about your team. Numbers come from the database.</p>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q || EXAMPLES[0]!); setQ(""); }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={EXAMPLES[0]} className="min-w-0 flex-1 rounded-full border bg-card px-4 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring" />
              <Button type="submit" size="icon" className="rounded-full" aria-label="Ask"><Send /></Button>
            </form>
            <div className="mt-3 flex flex-col gap-1.5">
              {EXAMPLES.slice(1, 3).map((e) => (
                <button key={e} onClick={() => ask(e)} className="rounded-xl bg-card px-3 py-2 text-left text-sm text-foreground transition hover:shadow-sm">{e}</button>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Plans */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-xl font-bold">Your plans <span className="text-muted-foreground">· {openPlans.length}</span></h3>
          <Link to="/builder" className="text-sm font-semibold text-primary hover:underline">Open builder →</Link>
        </div>
        {!openPlans.length && <Empty>No plan yet. Build one from your top priority.</Empty>}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {openPlans.map((pl) => {
            const live = [...pl.plan_blocks].filter((pb) => pb.decision !== "removed").sort((x, y) => x.position - y.position);
            const doneN = live.filter((pb) => pl.events.some((e) => e.block_id === (pb.replaced_by_block_id ?? pb.block_id) && e.event_type === "completed")).length;
            const pct = live.length ? Math.round((doneN / live.length) * 100) : 0;
            return (
              <Link key={pl.plan_id} to="/builder" search={{ plan: pl.plan_id }} className="group rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-primary">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">Plan #{planNumber(plans.data, pl.plan_id) ?? pl.plan_id} · {pl.focus_item}</span>
                  <Pill tone={statusTone[pl.status as keyof typeof statusTone]}>{pl.status === "proposed" ? (pl.is_draft ? "draft" : "new") : pl.status.replace("_", " ")}</Pill>
                </div>
                <div className="mt-1 font-display text-lg font-bold text-foreground">{label(pl.focus_item ?? undefined)}</div>
                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground"><span>{doneN} of {live.length} activities</span><span className="font-bold text-foreground tabular-nums">{pct}%</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                <div className="mt-3"><MemberCount planId={pl.plan_id} /></div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Team history */}
      {role === "Manager" && <TeamHistory plans={history.data} label={label} blockName={(id) => blocks?.find((b) => b.block_id === id)?.name ?? id} />}
    </div>
  );
}

/** Date-only strings are shown as local calendar dates, never shifted by time zones. */
const fmtDate = (d: string | null | undefined) => {
  if (!d) return "—";
  const s = String(d);
  return new Date(s.length <= 10 ? `${s}T12:00:00` : s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

type HistoryRow = HistoryPlan & {
  focus_item: string | null;
  plan_blocks: { block_id: string; replaced_by_block_id: string | null; position: number; decision: string }[];
  plan_followups: (HistoryPlan["plan_followups"] & { pulse_score: number | null; did_what_we_said: string | null; made_difference: string | null }) | null;
};

/** "Your team's history": every closed or simulated plan, with a results chart and the most recent plans. */
function TeamHistory({ plans, label, blockName }: { plans: HistoryRow[] | undefined; label: (id?: string) => string | undefined; blockName: (id: string) => string }) {
  const [all, setAll] = useState(false);
  const closed = closedPlans(plans ?? []);
  const sum = summarizeHistory(plans ?? []);
  const shown = all ? closed : closed.slice(0, 6);
  const withResult = closed.filter(visibleResult).slice().reverse();
  const maxAbs = Math.max(0.5, ...withResult.map((p) => Math.abs(Number(p.plan_followups!.delta))));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-bold">Your team's history</h3>
        {sum.total > 0 && (
          <p className="text-sm text-muted-foreground">
            {sum.total} plans closed since {fmtDate(sum.firstDate)} · {sum.up} up · {sum.flat} flat · {sum.down} down · {sum.hidden} without a visible result
          </p>
        )}
      </div>
      {plans && closed.length === 0 && <Empty>No closed plans yet.</Empty>}
      {withResult.length > 0 && (
        <div className="mb-4 rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
          <div className="mb-2 text-sm font-semibold">Follow-up results over time</div>
          <svg viewBox="0 0 600 130" className="h-32 w-full" role="img" aria-label="Follow-up results over time">
            <line x1="0" x2="600" y1={65} y2={65} stroke="var(--border)" />
            {withResult.map((p, i) => {
              const d = Number(p.plan_followups!.delta);
              const dir = changeDirection(d);
              const h = (Math.abs(d) / maxAbs) * 55;
              const w = Math.max(8, (600 / withResult.length) * 0.55);
              const x = (i + 0.5) * (600 / withResult.length) - w / 2;
              const fill = dir === "up" ? "var(--success)" : dir === "down" ? "var(--destructive)" : "var(--muted-foreground)";
              return (
                <rect key={p.plan_id} x={x} width={w} y={d >= 0 ? 65 - h : 65} height={Math.max(2, h)} rx={2} fill={fill}>
                  <title>{`Plan #${planNumber(plans, p.plan_id) ?? p.plan_id} · ${p.focus_item} ${label(p.focus_item ?? undefined) ?? ""} · ${d > 0 ? "+" : ""}${d.toFixed(2)}`}</title>
                </rect>
              );
            })}
          </svg>
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{fmtDate(String(withResult[0]!.closed_at ?? withResult[0]!.created_at))}</span>
            <span>{fmtDate(String(withResult.at(-1)!.closed_at ?? withResult.at(-1)!.created_at))}</span>
          </div>
        </div>
      )}
      <div className="space-y-3">
        {shown.map((p) => {
          const fu = p.plan_followups;
          const visible = visibleResult(p);
          const blocksSeq = [...p.plan_blocks].filter((b) => b.decision !== "removed").sort((a, b) => a.position - b.position).map((b) => blockName(b.replaced_by_block_id ?? b.block_id));
          return (
            <article key={p.plan_id} className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-primary">Plan #{planNumber(plans, p.plan_id) ?? p.plan_id}</span>
                <span className="text-sm font-semibold">{p.focus_item} · {label(p.focus_item ?? undefined)}</span>
                <span className="text-xs text-muted-foreground">Created {fmtDate(p.created_at)} · Closed {fmtDate(p.closed_at)}</span>
                <span className="ml-auto flex gap-1.5">
                  {p.status === "removed" ? (p.decision === "rejected" ? <Pill tone="bad">Rejected</Pill> : <Pill tone="bad">Deleted</Pill>) : <Pill tone="ok">Completed</Pill>}
                  {p.is_simulated && <Pill>Simulated history</Pill>}
                </span>
              </div>
              {blocksSeq.length > 0 && <p className="mt-2 text-sm text-muted-foreground">{blocksSeq.join(" → ")}</p>}
              <p className="mt-2 text-sm">
                {visible
                  ? <>Follow-up result: pulse {fmt(fu!.pulse_score, 2)} · {fu!.n_pulse} answers · change <b className={changeDirection(fu!.delta) === "up" ? "text-success" : changeDirection(fu!.delta) === "down" ? "text-destructive" : ""}>{signed(fu!.delta)}</b></>
                  : <span className="text-muted-foreground">Fewer than 5 answers, result hidden</span>}
              </p>
              {fu?.did_what_we_said && (
                <p className="mt-1 text-xs text-muted-foreground">“{FOLLOW_UP_QUESTIONS[0]}” — <strong>{fu.did_what_we_said}</strong> · “{FOLLOW_UP_QUESTIONS[1]}” — <strong>{fu.made_difference === "unsure" ? "Not sure" : fu.made_difference}</strong></p>
              )}
              <Link to="/followup" search={{ view: "past" }} className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">Open in Follow-up →</Link>
            </article>
          );
        })}
      </div>
      {closed.length > 6 && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all (${closed.length})`}</Button>
      )}
    </section>
  );
}

function Kpi({ label: l, value, unit, help, trend }: { label: string; value: string; unit?: string | undefined; help: string; trend?: "up" | "down" | undefined }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
      <div className="text-xs font-semibold text-muted-foreground"><HelpLabel help={help}>{l}</HelpLabel></div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={cn("font-display text-3xl font-bold tabular-nums text-foreground", trend === "up" && "text-success", trend === "down" && "text-destructive")}>{value}</span>
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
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

function Bar({ label: l, value, cls }: { label: string; value: number; cls: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 text-muted-foreground">{l}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", cls)} style={{ width: `${Math.max(0, Math.min(100, (value / 5) * 100))}%` }} /></div>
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
