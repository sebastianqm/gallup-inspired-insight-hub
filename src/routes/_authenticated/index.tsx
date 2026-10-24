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
import { analyzeTeam, recommendPlan } from "@/lib/huddle.functions";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { blocksQ, itemsQ, plansQ, scoresQ, sourcesQ, teamsQ } from "@/lib/queries";
import { HelpLabel } from "@/components/hu/Hint";
import { Button } from "@/components/ui/button";
import { Empty, Meter, PageTitle, Panel, Pill, PrivacyHidden, fmt, signed } from "@/components/hu/kit";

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
  const { teamId, fullName } = useApp();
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
  const team = teams?.find((t) => t.team_id === teamId);
  const openPlans = (plans.data ?? []).filter((p) => !["removed", "completed"].includes(p.status));
  const plan = openPlans[0];
  const approved = new Set((blocks ?? []).filter((b) => availableBlock(b,Date.now()) && b.q12_item !== "any").map((b) => b.q12_item));
  const label = (id?: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  const rec = useMutation({
    mutationFn: () => recommendPlan({ data: { teamId, ...(area ? { focusItem: area } : {}) } }),
    onSuccess: (r) => {
      if (!r.ok) {
        const failed = r.validators.filter((v) => !v.pass).map((v) => v.name).join(", ");
        toast.error(`Plan not saved. Validator failed: ${failed}`);
        return;
      }
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      toast.success("Recommended plan ready for your review.");
      nav({ to: "/builder", search: r.planId ? { plan: r.planId } : {} });
    },
    onError: (e) => toast.error(e.message),
  });

  const downloadPdf = async () => {
    if (!signal.data || signal.data.refused || !team) return;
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
        focus: { id: sg.focusItem, label: label(sg.focusItem) ?? sg.focusItem, suggested: sg.focusItem === sg.suggestedItem, trend: mine.filter((r) => r.item_id === sg.focusItem).sort((x, y) => String(x.wave_id).localeCompare(String(y.wave_id))).map((r) => ({ wave: waveName[String(r.wave_id)] ?? String(r.wave_id), value: Number(r.mean_score) })) },
        plans: (plans.data ?? []).filter((p) => p.status !== "removed").sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map((p) => {
          const pr = progress?.plans[p.plan_id];
          return { number: planNumber(plans.data, p.plan_id), area: p.focus_item ?? "", areaLabel: label(p.focus_item ?? undefined) ?? "", status: p.status === "proposed" ? (p.is_draft ? "draft" : "new") : p.status, progress: pr ? pr.teamProgress : null, members: pr?.members ?? null, viewed: pr?.viewed ?? null, blocks: [] };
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

  return (
    <div className="space-y-6">
      <PageTitle
        title={`Hi, ${first} 👋`}
        sub={team ? `${team.name} · ${team.function} · ${team.headcount} people. HuddleUp helps you go from results to a conversation and a plan, always with your approval.` : ""}
        right={s && <Button help="Download a one-page executive snapshot of how your team is doing today: Q12 profile vs. company, focus trend and plan progress." variant="outline" className="rounded-full" onClick={downloadPdf}><Download /> One-pager</Button>}
      />

      {signal.isLoading && <div className="h-36 animate-pulse rounded-2xl bg-muted" />}
      {signal.data?.refused && <PrivacyHidden />}
      {s && (
        <Panel tone="mint" className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            {s.focusItem === s.suggestedItem ? <Pill tone="bad">Suggested priority · lowest score</Pill> : <Pill tone="lavender">Your chosen area</Pill>}
            <h2 className="mt-3 text-2xl font-bold text-foreground">{s.focusItem} · {label(s.focusItem)}</h2>
            <p className="mt-1 text-sm text-foreground/75">
              Team mean {fmt(s.baseline, 2)} at baseline vs. company {fmt(s.companyAvg, 2)}. Latest pulse {fmt(s.current, 2)} ({signed(s.delta)}). {s.respondents} respondents · confidence {s.confidence}.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            {focusPlan ? (
              <Button size="lg" className="rounded-full" onClick={() => nav({ to: "/builder", search: { plan: focusPlan.plan_id } })}>Open this plan <ArrowRight /></Button>
            ) : (
              <Button size="lg" className="rounded-full" onClick={() => rec.mutate()} disabled={rec.isPending || !canPlan}>
                <Sparkles /> {rec.isPending ? "Building plan…" : hasPlan ? "Start another plan" : "Build my action plan"}
              </Button>
            )}
            {!canPlan && <span className="text-xs text-foreground/70">No approved blocks for this area yet.</span>}
            {area && area !== s.suggestedItem ? (
              <button onClick={() => setArea(null)} className="text-sm font-semibold text-foreground/80 hover:underline">← Back to suggested ({s.suggestedItem})</button>
            ) : (
              <a href="#areas" className="text-sm font-semibold text-foreground/80 hover:underline">Choose another area ↓</a>
            )}
          </div>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold">Your engagement cycle</h3>
            {s && <span key={s.focusItem} className={cn("animate-in fade-in rounded-full px-3 py-1 text-xs font-semibold", stageInfo[areaStage(s.focusItem)]!.cls)}>{s.focusItem} · {label(s.focusItem)} — {stageInfo[areaStage(s.focusItem)]!.text.replace(/^[●✓] /, "")}</span>}
          </div>
          <p className="text-sm text-muted-foreground">{s ? (cyclePlan ? `Showing where Plan #${planNumber(plans.data, cyclePlan.plan_id)} for this area stands.` : "No plan for this area yet. Start with Plan.") : "You lead every step. The AI only helps."}</p>
          <div key={s?.focusItem ?? "none"} className="mt-5 grid grid-cols-2 gap-2 animate-in fade-in slide-in-from-bottom-1 duration-500 sm:grid-cols-5">
            {steps.map((st, i) => (
              <Link
                key={st.label}
                to={st.to}
                className={cn(
                  "rounded-2xl border p-3 transition hover:-translate-y-0.5",
                  st.state === "done" && "border-transparent bg-mint",
                  st.state === "now" && "border-transparent bg-lavender ring-2 ring-lavender-foreground/30",
                )}
              >
                <span className="text-xs text-muted-foreground">Step {i + 1}</span>
                <div className="font-semibold">{st.label}</div>
                <span className="text-xs">{st.state === "done" ? "✓ done" : st.state === "now" ? "● now" : "next"}</span>
              </Link>
            ))}
          </div>
        </Panel>
        <Panel tone="lavender">
          <div className="flex items-center gap-2 font-bold text-foreground"><Sparkles className="size-4" /> Leadership copilot</div>
          <p className="mt-1 text-xs text-foreground/70">Ask about your team's results. Numbers come from the database.</p>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q || EXAMPLES[0]!); setQ(""); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={EXAMPLES[0]} className="min-w-0 flex-1 rounded-full border bg-card px-4 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring" />
            <Button type="submit" size="icon" className="rounded-full" aria-label="Ask"><Send /></Button>
          </form>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {EXAMPLES.slice(1, 3).map((e) => (
              <button key={e} onClick={() => ask(e)} className="rounded-full bg-card px-3 py-1 text-left text-xs text-foreground transition hover:bg-mint">{e}</button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Panel className="scroll-mt-24 lg:col-span-3">
          <div id="areas" className="mb-1 flex items-center justify-between">
            <h3 className="text-lg font-bold"><HelpLabel help="Choose any Q12 area, not only the suggested priority. An area already in progress opens its existing plan.">Pick an area to work on</HelpLabel></h3>
            <Pill help="Initial survey results aggregated across team members, excluding managers; groups below 5 respondents are hidden.">Baseline · aggregated</Pill>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">Tap any Q12 item to focus on it. You can run more than one plan at the same time.</p>
          {!baseline.length && <Empty>No visible results for this team.</Empty>}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {baseline.map((r) => {
              const low = r.item_id === s?.focusItem;
              const id = String(r.item_id);
              const has = approved.has(id);
              const stg = areaStage(id);
              return (
                <button
                  key={id}
                  onClick={() => { setArea(id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  className={cn("rounded-xl p-3 text-left transition hover:-translate-y-0.5 hover:ring-2 hover:ring-ring/30", low ? "bg-peach/60 ring-2 ring-peach-foreground/30" : "bg-muted/60")}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate"><b>{r.item_id}</b> · {label(String(r.item_id))}</span>
                    <span className="font-bold tabular-nums">{fmt(r.mean_score, 1)}</span>
                  </div>
                  <div className="mt-2"><Meter value={(Number(r.mean_score) / 5) * 100} tone={low ? "peach" : "primary"} /></div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={cn("rounded-full px-2 py-0.5 font-semibold", stageInfo[stg]!.cls)}>{stageInfo[stg]!.text}</span>
                    {id === s?.suggestedItem && <span className="rounded-full bg-card px-2 py-0.5 font-semibold text-foreground">Suggested</span>}
                    {stg === "none" && <span className="text-muted-foreground">{has ? "Blocks available" : "No approved blocks yet"}</span>}
                    {low && <span className="ml-auto font-semibold text-foreground">Selected</span>}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Q12 questions stay as they are. HuddleUp doesn't add questions, it helps you act on them.</p>
        </Panel>
        <Panel className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Your plans</h3>
            <Pill>{openPlans.length}</Pill>
          </div>
          {!openPlans.length && <div className="mt-3"><Empty>No plan yet. Build one from your top priority.</Empty></div>}
          <div className="mt-4 space-y-4">
            {openPlans.map((pl) => (
              <Link key={pl.plan_id} to="/builder" search={{ plan: pl.plan_id }} className="block rounded-2xl border p-3 transition hover:-translate-y-0.5 hover:bg-mint/30">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">Plan #{planNumber(plans.data, pl.plan_id)} · {pl.focus_item} · {label(pl.focus_item ?? undefined)}</span>
                  <Pill tone={statusTone[pl.status as keyof typeof statusTone]}>{pl.status.replace("_", " ")}</Pill>
                </div>
                <div className="mt-2"><MemberCount planId={pl.plan_id} /></div>
                <ol className="mt-2 space-y-1.5">
                  {[...pl.plan_blocks].filter((pb) => pb.decision !== "removed").sort((x, y) => x.position - y.position).map((pb) => {
                    const id = pb.replaced_by_block_id ?? pb.block_id;
                    const bk = blocks?.find((x) => x.block_id === id);
                    const done = pl.events.some((e) => e.block_id === id && e.event_type === "completed");
                    return (
                      <li key={pb.position} className="flex items-center gap-2.5 rounded-xl bg-muted/60 px-2.5 py-2">
                        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold", done ? "bg-mint text-mint-foreground" : "bg-primary text-primary-foreground")}>{done ? "✓" : pb.position}</span>
                        <span className="min-w-0 flex-1 truncate text-sm">{bk?.name}</span>
                        <span className="text-xs text-muted-foreground">{bk?.duration_minutes} min</span>
                      </li>
                    );
                  })}
                </ol>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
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
