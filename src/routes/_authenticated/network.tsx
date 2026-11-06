import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { getNetworkPlans } from "@/lib/network.functions";
import { blocksQ, edgesQ } from "@/lib/queries";
import { DIMENSIONS, dimensionOf, networkAt, timelineMonths, sequenceStages, type Dimension, type NetLink, type NetPlan } from "@/lib/block-network.rules";
import { PageTitle, Pill } from "@/components/hu/kit";
import { Button } from "@/components/ui/button";
import { ConnectionLearning } from '@/components/hu/ConnectionLearning';

const netPlansQ = queryOptions({ queryKey: ["network-plans"], queryFn: async () => (await getNetworkPlans()) as NetPlan[] });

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
    const connected = new Set(links.flatMap(l => [l.from, l.to]));
  const live = view === "circle" ? ids : ids.filter(id => connected.has(id));
  const CW = 230, CH = 46, GAP = 14, COLX = [16, 295, 574];
  const cols = [1, 2, 3].map(st => live.filter(id => stages.get(id) === st).sort((x, y) => dimIdx(x) - dimIdx(y)));
  const flowH = 60 + Math.max(1, ...cols.map(c => c.length)) * (CH + GAP);
  const VH = view === "flow" ? flowH : H;
  const pos = new Map<string, { x: number; y: number; a: number }>();
  if (view === "circle") ordered.forEach((b, i) => { const a = (i / Math.max(ordered.length, 1)) * Math.PI * 2 - Math.PI / 2; pos.set(b.block_id, { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a), a }); });
  else if (view === "force") DIMENSIONS.forEach((_, di) => {
    const grp = live.filter(id => dimIdx(id) === di); const ax = [215, 605, 215, 605][di] ?? 215, ay = [165, 165, 455, 455][di] ?? 165;
    grp.forEach((id, i) => { const ang = (i / Math.max(grp.length, 1)) * Math.PI * 2 - Math.PI / 2; const rr = grp.length === 1 ? 0 : 95; pos.set(id, { x: ax + rr * Math.cos(ang), y: ay + rr * Math.sin(ang) * 0.85, a: ang }); });
  });
  else cols.forEach((col, ci) => col.forEach((id, i) => pos.set(id, { x: COLX[ci]!, y: 50 + i * (CH + GAP), a: 0 })));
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
    <p className="mb-6 max-w-2xl text-muted-foreground">How action blocks connect into plans, and how those connections grow over time. Press play to watch it from the first plan to today.</p>

    <div className="mb-4 inline-flex rounded-xl border bg-card p-1">{([["flow", "Sequence flow"], ["force", "Network"], ["circle", "Circle"]] as const).map(([v, l]) => <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)}>{l}</Button>)}</div>
    {view === "force" && <p className="mb-4 text-sm text-muted-foreground">Blocks grouped by Gallup area. Bigger dots were used more; lines crossing between areas show how plans mix areas.</p>}
    {view === "flow" && <p className="mb-4 text-sm text-muted-foreground">Read left to right: each card sits in the step where managers usually place it. Solid arrows are real "this came next" choices in plans; faint dashed arrows are sequences the library suggests. Only connected blocks are shown.</p>}
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>All areas</Button>
      {DIMENSIONS.map(d => <Button key={d.id} size="sm" variant={filter === d.id ? "default" : "outline"} onClick={() => setFilter(d.id)}><span className="size-2.5 rounded-full" style={{ background: COLOR[d.id] }} />{d.label}</Button>)}
    </div>

    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="rounded-3xl border bg-card p-4">
        <svg viewBox={`0 0 ${W} ${VH}`} className="h-auto w-full" role="img" aria-label={`Block network as of ${fmt(asOf)}`}>
          <defs>{(["arrowOn", "arrowOff"] as const).map(m => <marker key={m} id={m} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={m === "arrowOn" ? "var(--primary)" : "var(--chart-2)"} opacity={m === "arrowOn" ? 1 : 0.5} /></marker>)}</defs>
          {view === "force" && DIMENSIONS.map((d, i) => <g key={d.id}><circle cx={[215, 605, 215, 605][i]} cy={[165, 165, 455, 455][i]} r={135} fill={COLOR[d.id]} opacity={0.06} /><text x={[215, 605, 215, 605][i]} y={[165, 165, 455, 455][i]! + 4} fontSize={13} fontWeight={800} textAnchor="middle" fill={COLOR[d.id]} letterSpacing={0.5}>{d.label.toUpperCase()}</text></g>)}
          {view === "flow" && ["Step 1 · Open", "Step 2 · Build", "Step 3 · Close"].map((t, i) => <text key={t} x={COLX[i]! + 4} y={28} fontSize={13} fontWeight={800} fill="var(--muted-foreground)" letterSpacing={0.5}>{t.toUpperCase()}</text>)}
          {visible.map(l => {
            const a = pos.get(l.from)!, b = pos.get(l.to)!;
            if (view === "flow" && b.x <= a.x) return null;
            const on = dimOn(l.from) || dimOn(l.to);
            const focus = !selected || l.from === selected || l.to === selected;
            const isNew = newOnes.includes(l);
            const w = l.uses > 0 ? 2.5 + (l.uses / maxUse) * 6 : 1.5;
            const d = view === "flow"
              ? `M${a.x + CW},${a.y + CH / 2} C${a.x + CW + 30},${a.y + CH / 2} ${b.x - 30},${b.y + CH / 2} ${b.x - 4},${b.y + CH / 2}`
              : view === "force" ? `M${a.x},${a.y} Q${(a.x + b.x) / 2 + (b.y - a.y) * 0.15},${(a.y + b.y) / 2 - (b.x - a.x) * 0.15} ${b.x},${b.y}` : `M${a.x},${a.y} Q${CX},${CY} ${b.x},${b.y}`;
            return <path key={l.key} d={d} fill="none" markerEnd={view === "flow" ? `url(#${l.uses > 0 ? "arrowOn" : "arrowOff"})` : undefined}
              stroke={l.uses > 0 ? (l.completed > 0 ? "var(--primary)" : "var(--chart-2)") : "var(--chart-2)"}
              strokeWidth={w} strokeDasharray={l.uses === 0 ? "5 5" : undefined}
              opacity={!on || !focus ? 0.07 : l.uses > 0 ? 0.9 : 0.35}
              className={isNew ? "animate-pulse" : undefined} style={{ transition: "opacity .5s, stroke-width .5s" }} />;
          })}
          {(view === "flow" ? live : view === "force" ? live : ids).map(id => {
            const b = blocks.find(x => x.block_id === id)!; const p = pos.get(id); if (!p) return null;
            const d = dimensionOf(b.q12_item); const u = usage.get(id) ?? 0; const on = dimOn(id); const isSel = selected === id;
            const label = b.name.length > (view === "force" ? 22 : 28) ? b.name.slice(0, view === "force" ? 21 : 27) + "…" : b.name;
            const click = () => setSelected(isSel ? null : id);
            if (view === "flow") return <g key={id} className="cursor-pointer" opacity={on ? 1 : 0.25} onClick={click} style={{ transition: "opacity .4s" }}>
              <rect x={p.x} y={p.y} width={CW} height={CH} rx={12} fill={u ? "var(--mint)" : "var(--background)"} stroke={isSel ? "var(--foreground)" : u ? "var(--primary)" : "var(--border)"} strokeWidth={isSel ? 2 : 1} />
              <rect x={p.x} y={p.y + 10} width={4} height={CH - 20} rx={2} fill={COLOR[d]} />
              <text x={p.x + 14} y={p.y + 20} fontSize={13} fontWeight={700} fill="var(--foreground)">{label}</text>
              <text x={p.x + 14} y={p.y + 36} fontSize={11} fill="var(--muted-foreground)">{b.q12_item} · {u ? `used ${u}× in plans` : "suggested by library"}</text>
              <title>{b.name}</title>
            </g>;
            const r = 10 + Math.min(12, u * 2);
            const lx = view === "circle" ? CX + (R + 26) * Math.cos(p.a) : p.x, ly = view === "circle" ? CY + (R + 26) * Math.sin(p.a) : p.y + (Math.sin(p.a) < -0.3 ? -(r + 10) : r + 13);
            const anchor = view === "force" ? "middle" : Math.cos(p.a) > 0.2 ? "start" : Math.cos(p.a) < -0.2 ? "end" : "middle";
            return <g key={id} className="cursor-pointer" opacity={on ? 1 : 0.2} onClick={click}>
              <circle cx={p.x} cy={p.y} r={r} fill={COLOR[d]} stroke={isSel ? "var(--foreground)" : "var(--card)"} strokeWidth={3}><title>{b.name}</title></circle>
              <text x={lx} y={ly} fontSize={12} fontWeight={600} textAnchor={anchor} dominantBaseline="middle" fill="var(--foreground)" stroke="var(--card)" strokeWidth={4} paintOrder="stroke">{label}</text>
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
          <Stat label="Observed links" value={learned.length} tone="bg-mint text-mint-foreground" />
          <Stat label="New this month" value={newOnes.length} tone="bg-lavender text-lavender-foreground" />
          <Stat label="Used in completed plans" value={learned.filter(l => l.completed > 0).length} tone="bg-sun text-sun-foreground" />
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
    <ConnectionLearning names={new Map(blocks.map(b=>[b.block_id,b.name]))}/>
  </div>;
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className={`rounded-2xl p-4 ${tone}`}><div className="text-xs">{label}</div><div className="mt-1 text-2xl font-bold tabular-nums">{value}</div></div>;
}

export type { NetLink };
