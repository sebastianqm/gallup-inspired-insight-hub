import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { blocksQ, edgesQ } from "@/lib/queries";
import { DIMENSIONS, dimensionOf, networkAt, timelineMonths, sequenceStages, forceLayout, type Dimension, type NetLink, type NetPlan } from "@/lib/block-network.rules";
import { PageTitle, Pill } from "@/components/hu/kit";
import { Button } from "@/components/ui/button";

const netPlansQ = queryOptions({
  queryKey: ["network-plans"],
  queryFn: async () => {
    const r = await supabase.from("plans").select("created_at, status, plan_blocks(block_id, position)");
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []).map(p => ({ created_at: p.created_at, status: p.status, blocks: p.plan_blocks ?? [] })) as NetPlan[];
  },
});

export const Route = createFileRoute("/_authenticated/network")({
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(blocksQ), context.queryClient.ensureQueryData(edgesQ), context.queryClient.ensureQueryData(netPlansQ)]),
  head: () => ({ meta: [{ title: "Block Network time-lapse — HuddleUp" }, { name: "description", content: "Watch how action-block connections grow and fade over time as plans are built and completed." }, { property: "og:title", content: "Block Network time-lapse — HuddleUp" }, { property: "og:description", content: "An interactive map of how action blocks connect into plans over time." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: NetworkPage,
});

const COLOR: Record<Dimension, string> = { basic: "var(--chart-1)", individual: "var(--chart-2)", teamwork: "var(--chart-3)", growth: "var(--chart-5)" };
const W = 820, H = 620, CX = W / 2, CY = H / 2, R = 245;
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

function NetworkPage() {
  const { data: blocks } = useSuspenseQuery(blocksQ);
  const { data: edges } = useSuspenseQuery(edgesQ);
  const { data: plans } = useSuspenseQuery(netPlansQ);
  const [today] = useState(() => new Date().toISOString());
  const steps = useMemo(() => timelineMonths(plans, today), [plans, today]);
  const [idx, setIdx] = useState(steps.length - 1);
  const [playing, setPlaying] = useState(false);
  const [filter, setFilter] = useState<Dimension | "all">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"flow" | "force" | "circle">("flow");

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setIdx(i => { if (i >= steps.length - 1) { setPlaying(false); return i; } return i + 1; }), 900);
    return () => clearInterval(t);
  }, [playing, steps.length]);

  const asOf = steps[Math.min(idx, steps.length - 1)] ?? today;
  const prevAsOf = idx > 0 ? steps[idx - 1] ?? null : null;
  const links = useMemo(() => networkAt(edges, plans, asOf), [edges, plans, asOf]);
  const prevKeys = useMemo(() => new Set(prevAsOf ? networkAt(edges, plans, prevAsOf).filter(l => l.uses > 0).map(l => l.key) : []), [edges, plans, prevAsOf]);

  const shown = blocks.filter(b => !b.block_id.startsWith("FUP_")).filter(b => b.status === "active" || links.some(l => l.uses > 0 && (l.from === b.block_id || l.to === b.block_id)));
  const ordered = [...shown].sort((a, b) => DIMENSIONS.findIndex(d => d.id === dimensionOf(a.q12_item)) - DIMENSIONS.findIndex(d => d.id === dimensionOf(b.q12_item)) || a.q12_item.localeCompare(b.q12_item));
  const dimIdx = (id: string) => { const b = blocks.find(x => x.block_id === id); return b ? DIMENSIONS.findIndex(d => d.id === dimensionOf(b.q12_item)) : 0; };
  const ids = ordered.map(b => b.block_id);
  const stages = useMemo(() => sequenceStages(ids, links, plans, asOf), [ids.join(), links, plans, asOf]);
  const force = useMemo(() => forceLayout(ids, dimIdx, links.map(l => ({ from: l.from, to: l.to, w: l.uses || 0.5 })), W, H), [ids.join(), links]);
  const pos = new Map<string, { x: number; y: number; a: number }>();
  if (view === "circle") ordered.forEach((b, i) => { const a = (i / Math.max(ordered.length, 1)) * Math.PI * 2 - Math.PI / 2; pos.set(b.block_id, { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a), a }); });
  else if (view === "force") ids.forEach(id => { const q = force.get(id)!; pos.set(id, { ...q, a: Math.atan2(q.y - CY, q.x - CX) }); });
  else for (let st = 1; st <= 4; st++) { const col = ids.filter(id => stages.get(id) === st); col.forEach((id, i) => pos.set(id, { x: 70 + (st - 1) * 205, y: 70 + (i + 0.5) * ((H - 80) / Math.max(col.length, 1)), a: 0 })); }
  const usage = new Map<string, number>();
  links.forEach(l => { usage.set(l.from, (usage.get(l.from) ?? 0) + l.uses); usage.set(l.to, (usage.get(l.to) ?? 0) + l.uses); });
  const visible = links.filter(l => pos.has(l.from) && pos.has(l.to));
  const learned = visible.filter(l => l.uses > 0);
  const newOnes = learned.filter(l => !prevKeys.has(l.key));
  const maxUse = Math.max(1, ...learned.map(l => l.uses));
  const dimOn = (id: string) => { const b = blocks.find(x => x.block_id === id); return filter === "all" || (b && dimensionOf(b.q12_item) === filter); };
  const sel = blocks.find(b => b.block_id === selected);
  const selLinks = visible.filter(l => l.uses > 0 && (l.from === selected || l.to === selected)).sort((a, b) => b.uses - a.uses);
  const name = (id: string) => blocks.find(b => b.block_id === id)?.name ?? id;

  return <div>
    <PageTitle title="Block Network" right={<Pill tone="ok">{fmt(asOf)}</Pill>} />
    <p className="mb-6 max-w-2xl text-muted-foreground">Each dot is an action block. Lines show which blocks managers chained together in real plans. Watch connections appear and grow as more plans are built and completed.</p>

    <div className="mb-4 inline-flex rounded-xl border bg-card p-1">{([["flow", "Sequence flow"], ["force", "Network"], ["circle", "Circle"]] as const).map(([v, l]) => <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)}>{l}</Button>)}</div>
    {view === "flow" && <p className="mb-4 text-sm text-muted-foreground">Left to right: where each block usually sits in a plan. Arrows show which block came right after another. Dashed arrows go backwards.</p>}
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>All areas</Button>
      {DIMENSIONS.map(d => <Button key={d.id} size="sm" variant={filter === d.id ? "default" : "outline"} onClick={() => setFilter(d.id)}><span className="size-2.5 rounded-full" style={{ background: COLOR[d.id] }} />{d.label}</Button>)}
    </div>

    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="rounded-3xl border bg-card p-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Block network as of ${fmt(asOf)}`}>
          <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--muted-foreground)" /></marker></defs>
          {view === "flow" && ["1 · Open", "2 · Build", "3 · Deepen", "4 · Extend"].map((t, i) => <text key={t} x={70 + i * 205} y={28} fontSize={12} fontWeight={700} fill="var(--muted-foreground)">{t}</text>)}
          {visible.map(l => {
            const a = pos.get(l.from)!, b = pos.get(l.to)!;
            const on = dimOn(l.from) || dimOn(l.to);
            const focus = !selected || l.from === selected || l.to === selected;
            const isNew = newOnes.includes(l);
            const w = l.uses > 0 ? 1.5 + (l.uses / maxUse) * 7 : 1;
            const fwd = b.x > a.x + 10; const d = view === "flow" ? `M${a.x},${a.y} C${a.x + 100},${a.y} ${b.x - 100},${b.y} ${b.x},${b.y}` : view === "force" ? `M${a.x},${a.y} L${b.x},${b.y}` : `M${a.x},${a.y} Q${CX},${CY} ${b.x},${b.y}`;
            return <path key={l.key} d={d} fill="none" markerEnd={view === "flow" && l.uses > 0 ? "url(#arrow)" : undefined}
              stroke={l.uses > 0 ? (l.completed > 0 ? "var(--primary)" : "var(--chart-2)") : "var(--border)"}
              strokeWidth={w} strokeDasharray={l.uses === 0 || (view === "flow" && !fwd) ? "4 5" : undefined}
              opacity={!on || !focus ? 0.08 : l.uses > 0 ? 0.75 : 0.5}
              className={isNew ? "animate-pulse" : undefined} style={{ transition: "stroke-width .6s, opacity .6s" }} />;
          })}
          {ordered.map(b => {
            const p = pos.get(b.block_id)!; const d = dimensionOf(b.q12_item); const u = usage.get(b.block_id) ?? 0;
            const r = 9 + Math.min(14, u * 2); const on = dimOn(b.block_id);
            const lx = view === "circle" ? CX + (R + 28) * Math.cos(p.a) : p.x + r + 6, ly = view === "circle" ? CY + (R + 28) * Math.sin(p.a) : p.y;
            return <g key={b.block_id} className="cursor-pointer" opacity={on ? 1 : 0.2} onClick={() => setSelected(selected === b.block_id ? null : b.block_id)}>
              <circle cx={p.x} cy={p.y} r={r} fill={COLOR[d]} stroke={selected === b.block_id ? "var(--foreground)" : "var(--card)"} strokeWidth={3} style={{ transition: "r .6s" }}><title>{b.name} · {b.q12_item} · used in {u} sequence links</title></circle>
              <text x={lx} y={ly} fontSize={11} textAnchor={view !== "circle" ? "start" : Math.cos(p.a) > 0.2 ? "start" : Math.cos(p.a) < -0.2 ? "end" : "middle"} dominantBaseline="middle" fill="var(--muted-foreground)">{b.name.length > (view === "flow" ? 26 : 22) ? b.name.slice(0, view === "flow" ? 25 : 21) + "…" : b.name}</text>
            </g>;
          })}
        </svg>
        <div className="mt-2 flex items-center gap-3 px-2">
          <Button size="icon" variant="outline" aria-label={playing ? "Pause" : "Play time-lapse"} onClick={() => { if (!playing && idx >= steps.length - 1) setIdx(0); setPlaying(p => !p); }}>{playing ? <Pause /> : <Play />}</Button>
          <span className="w-14 text-xs text-muted-foreground">{fmt(steps[0] ?? today)}</span>
          <input type="range" aria-label="Date" min={0} max={steps.length - 1} value={idx} onChange={e => { setPlaying(false); setIdx(Number(e.target.value)); }} className="flex-1 accent-primary" />
          <span className="w-14 text-right text-xs text-muted-foreground">Today</span>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Learned links" value={learned.length} tone="bg-mint text-mint-foreground" />
          <Stat label="New this month" value={newOnes.length} tone="bg-lavender text-lavender-foreground" />
          <Stat label="Proven by completion" value={learned.filter(l => l.completed > 0).length} tone="bg-sun text-sun-foreground" />
          <Stat label="Library suggestions" value={visible.filter(l => l.design && l.uses === 0).length} tone="bg-peach text-peach-foreground" />
        </div>
        <div className="rounded-2xl border bg-card p-5 text-sm">
          {sel ? <>
            <div className="text-xs font-semibold uppercase text-muted-foreground">{DIMENSIONS.find(d => d.id === dimensionOf(sel.q12_item))?.label} · {sel.q12_item}</div>
            <h3 className="mt-1 font-display text-lg font-bold">{sel.name}</h3>
            {sel.objective && <p className="mt-2 text-muted-foreground">{sel.objective}</p>}
            <h4 className="mt-4 font-semibold">Strongest connections</h4>
            {selLinks.length === 0 ? <p className="mt-1 text-muted-foreground">Not chained in any plan yet on this date.</p> :
              <ul className="mt-2 space-y-2">{selLinks.slice(0, 6).map(l => <li key={l.key} className="flex justify-between gap-2"><span>{l.from === selected ? "→ " + name(l.to) : name(l.from) + " →"}</span><span className="shrink-0 tabular-nums text-muted-foreground">{l.uses}× · {l.completed} done</span></li>)}</ul>}
          </> : <>
            <h3 className="font-display text-lg font-bold">How to read it</h3>
            <ul className="mt-2 space-y-2 text-muted-foreground">
              <li><b className="text-foreground">Thicker line</b> = the pair was used in more plans.</li>
              <li><b className="text-foreground">Green line</b> = at least one plan with this pair was completed.</li>
              <li><b className="text-foreground">Dashed line</b> = a library-designed sequence nobody has used yet.</li>
              <li><b className="text-foreground">Pulsing</b> = a connection that appeared this month.</li>
              <li>Click a block to see its strongest connections.</li>
            </ul>
          </>}
        </div>
      </aside>
    </div>
  </div>;
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className={`rounded-2xl p-4 ${tone}`}><div className="text-xs">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{value}</div></div>;
}

export type { NetLink };
