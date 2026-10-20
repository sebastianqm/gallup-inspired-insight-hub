import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Sparkles, ArrowRight, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXAMPLES } from "@/components/hu/ChatPanel";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam, recommendPlan } from "@/lib/huddle.functions";
import { blocksQ, itemsQ, plansQ, scoresQ, sourcesQ, teamsQ } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Empty, Meter, PageTitle, Panel, Pill, PrivacyHidden, fmt, signed } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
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
  return role === "HR Leader" ? <HrHome /> : <ManagerHome />;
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
  const signal = useQuery({ queryKey: ["analyze", teamId], queryFn: () => analyzeTeam({ data: { teamId } }) });
  const plans = useQuery(plansQ(teamId));
  const team = teams?.find((t) => t.team_id === teamId);
  const plan = plans.data?.[0];
  const label = (id?: string) => items?.find((i) => i.item_id === id)?.short_label ?? id;

  const rec = useMutation({
    mutationFn: () => recommendPlan({ data: { teamId } }),
    onSuccess: (r) => {
      if (!r.ok) {
        const failed = r.validators.filter((v) => !v.pass).map((v) => v.name).join(", ");
        toast.error(`Plan not saved. Validator failed: ${failed}`);
        return;
      }
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      toast.success("Recommended plan ready for your review.");
      nav({ to: "/builder" });
    },
    onError: (e) => toast.error(e.message),
  });

  const downloadPdf = async () => {
    if (!plan || !signal.data || signal.data.refused) return;
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();
    const s = signal.data;
    let y = 20;
    const line = (t: string, size = 11, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      for (const l of doc.splitTextToSize(t, 175)) { doc.text(l, 18, y); y += size * 0.5; }
      y += 2;
    };
    line("HuddleUp plan one-pager", 18, true);
    line(`${team?.name} · Manager ${team?.manager_name} · Plan ${plan.plan_id}`, 10);
    y += 4;
    line("Signal", 13, true);
    line(`${s.focusItem} ${label(s.focusItem)}: team mean ${fmt(s.baseline, 2)} at baseline (company average ${fmt(s.companyAvg, 2)}), ${fmt(s.current, 2)} at latest pulse, change ${signed(s.delta)}. Confidence ${s.confidence}.`);
    line("Accepted blocks", 13, true);
    const accepted = plan.plan_blocks.filter((p) => p.decision === "accepted" || p.decision === "replaced").sort((a, b) => a.position - b.position);
    if (!accepted.length) line("No blocks accepted yet.");
    const cited = new Set<string>();
    for (const pb of accepted) {
      const b = blocks?.find((x) => x.block_id === (pb.replaced_by_block_id ?? pb.block_id));
      b?.evidence_source_ids.forEach((i) => cited.add(i));
      line(`${pb.position}. ${b?.block_id} ${b?.name} — ${b?.actor}, ${b?.duration_minutes} min, ${b?.cadence}. Measure: ${b?.measurement}`);
    }
    line("Sources", 13, true);
    if (!cited.size) line("No sources cited by accepted blocks.");
    for (const id of cited) {
      const src = sources?.find((x) => x.source_id === id);
      line(`[${id}] ${src?.citation} ${src?.url ?? ""}`, 9);
    }
    line("Next follow-up", 13, true);
    const next = new Date(plan.created_at);
    next.setDate(next.getDate() + 42);
    line(`Follow-up pulse due ${next.toISOString().slice(0, 10)} (6 weeks after plan start).`);
    y = 285;
    line("Synthetic demo data. Not Gallup data. Results are associations, not proof of cause.", 8);
    doc.save(`huddleup-${plan.plan_id}.pdf`);
  };

  const first = (fullName || "").split(" ")[0] || "there";
  const s = signal.data && !signal.data.refused ? signal.data : null;
  const hasPlan = !!plan;
  const accepted = plan && ["accepted", "in_progress", "completed"].includes(plan.status);
  const running = plan && ["in_progress", "completed"].includes(plan.status);
  const steps = [
    { label: "Understand", to: "/insights", state: "done" },
    { label: "Plan", to: "/builder", state: accepted ? "done" : "now" },
    { label: "Talk", to: "/coach", state: running ? "done" : accepted ? "now" : "next" },
    { label: "Follow up", to: "/followup", state: plan?.status === "completed" ? "done" : running ? "now" : "next" },
    { label: "Learn", to: "/followup", state: plan?.status === "completed" ? "now" : "next" },
  ] as const;
  const baseline = (scores.data ?? []).filter((r) => r.wave_id === "W0" && !r.suppressed).sort((x, y) => String(x.item_id).localeCompare(String(y.item_id)));
  const ask = (q: string) => window.dispatchEvent(new CustomEvent("hu:ask", { detail: q }));
  const [q, setQ] = useState("");

  return (
    <div className="space-y-6">
      <PageTitle
        title={`Hi, ${first} 👋`}
        sub={team ? `${team.name} · ${team.function} · ${team.headcount} people. HuddleUp helps you go from results to a conversation and a plan, always with your approval.` : ""}
        right={plan && <Button variant="outline" className="rounded-full" onClick={downloadPdf}><Download /> One-pager</Button>}
      />

      {signal.isLoading && <div className="h-36 animate-pulse rounded-2xl bg-muted" />}
      {signal.data?.refused && <PrivacyHidden />}
      {s && (
        <Panel tone="mint" className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <Pill tone="bad">Your team's #1 priority</Pill>
            <h2 className="mt-3 text-2xl font-bold text-foreground">{s.focusItem} · {label(s.focusItem)}</h2>
            <p className="mt-1 text-sm text-foreground/75">
              Team mean {fmt(s.baseline, 2)} at baseline vs. company {fmt(s.companyAvg, 2)}. Latest pulse {fmt(s.current, 2)} ({signed(s.delta)}). {s.respondents} respondents · confidence {s.confidence}.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            {hasPlan ? (
              <Button size="lg" className="rounded-full" onClick={() => nav({ to: "/builder" })}>Open my plan <ArrowRight /></Button>
            ) : (
              <Button size="lg" className="rounded-full" onClick={() => rec.mutate()} disabled={rec.isPending}>
                <Sparkles /> {rec.isPending ? "Building plan…" : "Build my action plan"}
              </Button>
            )}
            <Link to="/insights" className="text-sm font-semibold text-foreground/80 hover:underline">Explore why →</Link>
          </div>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <h3 className="text-lg font-bold">Your engagement cycle</h3>
          <p className="text-sm text-muted-foreground">You lead every step. The AI only helps.</p>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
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
        <Panel className="lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-bold">Team Q12 results</h3>
            <Pill>Baseline · aggregated</Pill>
          </div>
          {!baseline.length && <Empty>No visible results for this team.</Empty>}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {baseline.map((r) => {
              const low = r.item_id === s?.focusItem;
              return (
                <div key={r.item_id} className={cn("rounded-xl p-3", low ? "bg-peach/60" : "bg-muted/60")}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate"><b>{r.item_id}</b> · {label(String(r.item_id))}</span>
                    <span className="font-bold tabular-nums">{fmt(r.mean_score, 1)}</span>
                  </div>
                  <div className="mt-2"><Meter value={(Number(r.mean_score) / 5) * 100} tone={low ? "peach" : "primary"} /></div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Q12 questions stay as they are. HuddleUp doesn't add questions, it helps you act on them.</p>
        </Panel>
        <Panel className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Current plan</h3>
            {plan && <Pill tone={statusTone[plan.status as keyof typeof statusTone]}>{plan.status.replace("_", " ")}</Pill>}
          </div>
          {!plan && <div className="mt-3"><Empty>No plan yet. Build one from your top priority.</Empty></div>}
          {plan && (
            <ol className="mt-4 space-y-2">
              {[...plan.plan_blocks].sort((a, b) => a.position - b.position).map((pb) => {
                const id = pb.replaced_by_block_id ?? pb.block_id;
                const b = blocks?.find((x) => x.block_id === id);
                const done = plan.events.some((e) => e.block_id === id && e.event_type === "completed");
                return (
                  <li key={pb.position} className="flex items-center gap-3 rounded-xl bg-muted/60 px-3 py-2.5">
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", done ? "bg-mint text-mint-foreground" : "bg-primary text-primary-foreground")}>{done ? "✓" : pb.position}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{b?.name}</div>
                      <div className="text-xs text-muted-foreground">{b?.actor} · {b?.duration_minutes} min</div>
                    </div>
                    {pb.decision === "removed" && <Pill tone="bad">removed</Pill>}
                  </li>
                );
              })}
            </ol>
          )}
          {plan && (
            <Link to="/builder" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              Edit in the plan builder <ArrowRight className="size-4" />
            </Link>
          )}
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
