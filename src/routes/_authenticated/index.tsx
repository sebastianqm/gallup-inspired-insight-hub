import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam, recommendPlan } from "@/lib/huddle.functions";
import { blocksQ, itemsQ, plansQ, scoresQ, sourcesQ, teamsQ } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Empty, Label, PageTitle, Panel, Pill, PrivacyHidden, Stat, fmt, signed } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/_authenticated/")({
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
  const { teamId, role } = useApp();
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
    mutationFn: () => recommendPlan({ data: { teamId, role } }),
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

  return (
    <div>
      <PageTitle
        title={`${team?.name ?? "Team"} overview`}
        sub={team ? `${team.function} · Manager ${team.manager_name} · ${team.headcount} people` : ""}
        right={
          <div className="flex gap-2">
            {plan && <Button variant="outline" onClick={downloadPdf}><Download /> Download plan one-pager</Button>}
            {role === "Manager" && (
              <Button onClick={() => rec.mutate()} disabled={rec.isPending || signal.data?.refused}>
                <Sparkles /> {rec.isPending ? "Building plan…" : "Get recommended plan"}
              </Button>
            )}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-5">
        <Panel tint className="lg:col-span-2">
          <Label>Top signal</Label>
          {signal.isLoading && <div className="mt-4 h-24 animate-pulse rounded-lg bg-muted" />}
          {signal.data?.refused && <div className="mt-3"><PrivacyHidden /></div>}
          {signal.data && !signal.data.refused && (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-primary">{signal.data.focusItem}</span>
                <span className="font-semibold">{label(signal.data.focusItem)}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Lowest Q12 item for the team at baseline. Mean score 1–5, team members only.</p>
              <div className="mt-5 grid grid-cols-3 gap-3">
                <Stat label="Baseline" value={fmt(signal.data.baseline, 2)} />
                <Stat label="Latest pulse" value={fmt(signal.data.current, 2)} />
                <Stat label="Delta" value={signed(signal.data.delta)} tone={signal.data.delta > 0 ? "up" : signal.data.delta < 0 ? "down" : "flat"} />
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                Confidence <Pill>{signal.data.confidence}</Pill> · {signal.data.respondents} respondents · company avg {fmt(signal.data.companyAvg, 2)}
              </div>
            </>
          )}
        </Panel>
        <Panel className="lg:col-span-3">
          <div className="flex items-center justify-between">
            <Label>Current plan</Label>
            {plan && <Pill tone={statusTone[plan.status as keyof typeof statusTone]}>{plan.status.replace("_", " ")}</Pill>}
          </div>
          {!plan && <div className="mt-3"><Empty>No plan yet. Use “Get recommended plan” to start.</Empty></div>}
          {plan && (
            <ol className="mt-3 space-y-2">
              {[...plan.plan_blocks].sort((a, b) => a.position - b.position).map((pb) => {
                const id = pb.replaced_by_block_id ?? pb.block_id;
                const b = blocks?.find((x) => x.block_id === id);
                const done = plan.events.some((e) => e.block_id === id && e.event_type === "completed");
                return (
                  <li key={pb.position} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5">
                    <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{pb.position}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{b?.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">{id} · {b?.actor} · {b?.duration_minutes} min</div>
                    </div>
                    <Pill tone={pb.decision === "removed" ? "bad" : pb.decision === "pending" ? "soft" : "navy"}>{pb.decision}</Pill>
                    {done && <Pill tone="ok">completed</Pill>}
                  </li>
                );
              })}
            </ol>
          )}
          {plan && (
            <Link to="/builder" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              Open in Block Sequence Builder <ArrowRight className="size-4" />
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
