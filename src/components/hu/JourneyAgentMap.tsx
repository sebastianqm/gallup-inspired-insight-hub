import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pill } from "@/components/hu/kit";
import { coachPortrait } from "@/lib/coach-portrait";
import { analystPortrait } from "@/lib/analyst-portrait";
import { ArrowRight, Database, Layers, MessageCircle, Pause, Play, Users as UsersIcon, Workflow } from "lucide-react";

export type UsageRow = { id: string; agent: string; status: string; created_at: string; input_tokens: number | null; output_tokens: number | null; latency_ms: number | null; provider: string; model: string | null; trace_id: string | null; user_id: string; cost: number | null; error?: string | null };
type Agent = { id: string; icon: string; label: string; sub: string; x: number; y: number };
export const MAP_AGENTS: Agent[] = [
  { id: "orchestrator", icon: "🧭", label: "Orchestrator", sub: "Routes only", x: 40, y: 50 },
  { id: "data", icon: "📊", label: "Data agent", sub: "Read-only SQL", x: 80, y: 15 },
  { id: "evidence", icon: "📚", label: "Evidence + Explainer", sub: "Approved sources", x: 80, y: 50 },
  { id: "coach", icon: "💬", label: "Coach", sub: "Block-bounded", x: 80, y: 85 },
];
const LIVE_MS = 120000;
const tokens = (u: UsageRow) => (u.input_tokens ?? 0) + (u.output_tokens ?? 0);

function stats(rows: UsageRow[]) {
  const last = rows[0];
  const running = rows.some(r => r.status === "running" && Date.now() - new Date(r.created_at).getTime() < 300000);
  const live = !!last && Date.now() - new Date(last.created_at).getTime() < LIVE_MS;
  const lat = rows.map(r => r.latency_ms).filter((n): n is number => typeof n === "number");
  return { last, running, live, calls: rows.length, tokens: rows.reduce((a, r) => a + tokens(r), 0), avg: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null, failed: rows.filter(r => r.status === "failed").length, failing: rows.find(r => r.status !== "running")?.status === "failed" ? rows.find(r => r.status !== "running") ?? null : null };
}

const ICONS: Record<string, typeof Database> = { orchestrator: Workflow, data: Database, evidence: Layers, coach: MessageCircle };
const NODE_Y: Record<string, number> = { data: 110, evidence: 360, coach: 610 };
const EDGE_LABEL: Record<string, string> = { data: "Query running", evidence: "Finding sources", coach: "Coaching" };
const ago = (iso: string) => { const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000); return s < 20 ? "Now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(iso).toLocaleTimeString(); };
const word = (s: ReturnType<typeof stats>, id: string) => s.running ? (id === "orchestrator" ? "Routing" : id === "coach" ? "Working" : "Running") : s.live ? "Just active" : "Idle";

/** Live agent map: glowing animated connections, status cards, live activity feed, hover preview and click-to-open detail. */
export function JourneyAgentMap({ usage, names, online = 0, selectedManager }: { usage: UsageRow[]; names: Record<string, string>; online?: number; selectedManager?: { department: string | null } }) {
  const [open, setOpen] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<UsageRow[]>(usage);
  const rows = paused ? frozen : usage;
  const by = (id: string) => rows.filter(u => u.agent === id);
  const openAgent = MAP_AGENTS.find(a => a.id === open);
  const openRows = open ? by(open) : [];
  const orch = stats(by("orchestrator"));
  const anyLive = MAP_AGENTS.some(a => stats(by(a.id)).live);
  const feed = rows.slice(0, 4);
  const focus = MAP_AGENTS.slice(1).map(a => ({ a, s: stats(by(a.id)) })).sort((x, y) => Number(y.s.running || y.s.live) - Number(x.s.running || x.s.live) || y.s.calls - x.s.calls)[0];
  // Identity comes from the selected manager, never the signed-in developer's team or role.
  const portraitFor = (id: string, active: boolean) => {
    if (!selectedManager || !active) return null;
    return id === "coach" ? coachPortrait(selectedManager.department, "Manager")
      : id === "data" ? analystPortrait(selectedManager.department, "Manager") : null;
  };
  const agentIcon = (id: string, active: boolean, small = false) => {
    const portrait = portraitFor(id, active);
    const Icon = ICONS[id] ?? Workflow;
    return portrait ? <img src={portrait.src} alt={portrait.alt} title={portrait.alt} width={32} height={32} className={`${small ? "size-6" : "size-8"} shrink-0 rounded-full border-2 border-primary object-cover`} />
      : <Icon className={small ? "size-4" : "size-7"} strokeWidth={1.6} />;
  };

  const card = (a: Agent, s: ReturnType<typeof stats>, dark = false) => {
    const Icon = ICONS[a.id] ?? Workflow;
    const active = s.running || s.live;
    return <HoverCard key={a.id} openDelay={100}>
      <HoverCardTrigger asChild>
        <button onClick={() => setOpen(a.id)} aria-label={`${a.label} details`} className={`w-full rounded-2xl border-2 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${dark ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary bg-card shadow-[0_0_24px_-6px_var(--primary)]" : "border-border bg-card"}`}>
          <div className="flex items-start gap-3">
            <div className={`flex items-center border-r pr-3 ${dark ? "border-primary-foreground/30" : ""}`}>{agentIcon(a.id, active)}</div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><b className="font-display text-base">{a.label}</b>{s.failing ? <span title={s.failing.error ?? "Reason not recorded"} className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">Failing now</span> : s.failed > 0 && <span title="It failed before, and later calls worked." className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-mint-foreground">Recovered</span>}</div>
              <div className="flex items-center gap-1.5 text-sm"><span className={`size-2 rounded-full ${active ? "animate-pulse bg-success" : "bg-muted-foreground/50"}`} />{word(s, a.id)}</div>
              {!dark && <div className="text-xs opacity-70">{a.sub}</div>}
              {s.failing && <div className={`mt-1 text-xs font-medium ${dark ? "" : "text-destructive"}`}>{s.failing.error ?? "Reason not recorded (older failure)."}</div>}
            </div>
          </div>
          <div className={`mt-3 border-t pt-2 text-sm ${dark ? "border-primary-foreground/30" : ""}`}>{s.calls} calls</div>
        </button>
      </HoverCardTrigger>
      <HoverCardContent side="left" align="center" sideOffset={12} className="z-50 w-72">
        <div className="mb-2 flex items-center justify-between"><b>{a.label}</b><Pill tone={active ? "ok" : "soft"}>{word(s, a.id)}</Pill></div>
        {s.last ? <div className="space-y-1 text-sm">
          <div className="rounded-lg bg-muted p-2"><div className="text-xs text-muted-foreground">Last action · {ago(s.last.created_at)}</div><div>{s.last.status} · {names[s.last.user_id] ?? "User"}</div><div className="text-xs text-muted-foreground">{s.last.provider}{s.last.model ? ` / ${s.last.model}` : ""}</div></div>
          <div className="flex justify-between"><span>Calls</span><b>{s.calls}</b></div>
          <div className="flex justify-between"><span>Tokens</span><b>{s.tokens.toLocaleString()}</b></div>
          <div className="flex justify-between"><span>Avg time</span><b>{s.avg === null ? "—" : `${s.avg} ms`}</b></div>
          <div className="pt-1 text-xs text-muted-foreground">Click for full detail</div>
        </div> : <p className="text-sm text-muted-foreground">No activity in this selection yet.</p>}
      </HoverCardContent>
    </HoverCard>;
  };

  return <section className="mb-8">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="font-display text-3xl font-bold">Agent map</h2><p className="text-muted-foreground">See every agent connection as it happens.</p></div>
      <div className="flex items-center gap-2">
        <span className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold ${paused ? "bg-muted text-muted-foreground" : "bg-mint text-mint-foreground"}`}><span className={`size-2 rounded-full ${paused ? "bg-muted-foreground" : "animate-pulse bg-success"}`} />{paused ? "Paused" : "Live"}</span>
        <button onClick={() => { setFrozen(usage); setPaused(p => !p); }} aria-label={paused ? "Resume live updates" : "Pause live updates"} className="rounded-xl border bg-card p-2 hover:bg-muted">{paused ? <Play className="size-4" /> : <Pause className="size-4" />}</button>
      </div>
    </div>
    <div className="grid gap-4 2xl:grid-cols-[1fr_320px]">
      <div className="overflow-x-auto rounded-3xl border bg-card [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:18px_18px]">
        <div className="relative min-w-[760px]" style={{ aspectRatio: "1000 / 720" }}>
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 720" aria-hidden>
            <defs><filter id="jglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
            <style>{`.jflow{stroke-dasharray:6 8;animation:jf 1.2s linear infinite}@keyframes jf{to{stroke-dashoffset:-28}}`}</style>
            {(() => { const live = orch.live || anyLive; const d = "M190,360 L330,360"; return <g>
              <path id="je-users" d={d} fill="none" stroke={live ? "var(--primary)" : "var(--border)"} strokeWidth={2.5} />
              {live && !paused && <circle r={6} fill="var(--success)" filter="url(#jglow)"><animateMotion dur="1.6s" repeatCount="indefinite"><mpath href="#je-users" /></animateMotion></circle>}
              <circle cx={190} cy={360} r={5} fill="var(--primary)" /><circle cx={330} cy={360} r={5} fill="var(--card)" stroke="var(--primary)" strokeWidth={2} />
              {live && <g><rect x={222} y={322} width={76} height={24} rx={12} fill="var(--mint)" /><text x={260} y={338} textAnchor="middle" fontSize={13} fill="var(--mint-foreground)">Routing</text></g>}
            </g>; })()}
            {MAP_AGENTS.slice(1).map(a => { const s = stats(by(a.id)); const y = NODE_Y[a.id] ?? 360; const live = s.live || s.running; const d = `M560,360 C640,360 640,${y} 720,${y}`; return <g key={a.id}>
              <path id={`je-${a.id}`} d={d} fill="none" stroke={live ? "var(--primary)" : s.calls ? "var(--muted-foreground)" : "var(--border)"} strokeOpacity={live ? 1 : 0.5} strokeWidth={live ? 3 : 2} className={live && !paused ? "jflow" : undefined} />
              {live && !paused && <circle r={6} fill="var(--success)" filter="url(#jglow)"><animateMotion dur="1.8s" repeatCount="indefinite"><mpath href={`#je-${a.id}`} /></animateMotion></circle>}
              <circle cx={560} cy={360} r={5} fill="var(--card)" stroke="var(--primary)" strokeWidth={2} />
              <circle cx={720} cy={y} r={5} fill={live ? "var(--primary)" : "var(--muted-foreground)"} />
              {live && a.id !== "evidence" && <g><rect x={570} y={(360 + y) / 2 - 34} width={124} height={24} rx={12} fill="var(--mint)" /><text x={632} y={(360 + y) / 2 - 18} textAnchor="middle" fontSize={13} fill="var(--mint-foreground)">{EDGE_LABEL[a.id]}</text></g>}
              {live && a.id === "evidence" && <g><rect x={578} y={330} width={110} height={22} rx={11} fill="var(--mint)" /><text x={633} y={345} textAnchor="middle" fontSize={12} fill="var(--mint-foreground)">{EDGE_LABEL[a.id]}</text></g>}
            </g>; })}
          </svg>
          <div className="absolute" style={{ left: "2%", top: "50%", width: "17%", transform: "translateY(-50%)" }}>
            <div className="rounded-2xl border-2 bg-card p-4 shadow-sm"><div className="flex items-center gap-3"><UsersIcon className="size-7" strokeWidth={1.6} /><div className="border-l pl-3"><b className="font-display">Users</b><div className="text-sm text-muted-foreground">{online} online</div></div></div></div>
          </div>
          <div className="absolute" style={{ left: "33%", top: "50%", width: "23%", transform: "translateY(-50%)" }}>{card(MAP_AGENTS[0]!, orch, true)}</div>
          {MAP_AGENTS.slice(1).map(a => <div key={a.id} className="absolute" style={{ left: "72%", zIndex: 1, top: `${((NODE_Y[a.id] ?? 360) / 720) * 100}%`, width: "25%", transform: "translateY(-50%)" }}>{card(a, stats(by(a.id)))}</div>)}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t bg-card/80 px-5 py-3 text-sm">
          <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-success" />Running</span>
          <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-muted-foreground/50" />Idle</span>
          <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-peach-foreground" />Needs attention</span>
          <span className="flex items-center gap-2"><svg width="30" height="8"><line x1="0" y1="4" x2="30" y2="4" stroke="var(--primary)" strokeWidth="3" strokeDasharray="6 5" /></svg>Live connection</span>
          <span className="ml-auto italic text-muted-foreground">Connections light up as calls run · hover for preview, click for detail</span>
        </div>
      </div>
      <aside className="rounded-3xl border bg-card p-5">
        <h3 className="mb-3 flex items-center gap-2 font-display text-xl font-bold"><span className={`size-2.5 rounded-full ${paused ? "bg-muted-foreground" : "animate-pulse bg-success"}`} />Live activity</h3>
        <ul className="divide-y">{feed.length === 0 ? <li className="py-3 text-sm text-muted-foreground">No activity yet.</li> : feed.map(r => { const a = MAP_AGENTS.find(x => x.id === r.agent); const Icon = ICONS[r.agent] ?? Workflow; return <li key={r.id}><button onClick={() => setOpen(r.agent)} className="flex w-full items-start gap-3 py-3 text-left hover:opacity-80">
          <span className="rounded-xl bg-mint p-2 text-mint-foreground">{agentIcon(r.agent, stats(by(r.agent)).running || stats(by(r.agent)).live, true)}</span>
          <span className="min-w-0"><span className="block text-xs text-muted-foreground">{ago(r.created_at)}</span><b className="block">{a?.label ?? r.agent}</b><span className="block truncate text-sm text-muted-foreground">{r.status === "failed" ? "Call failed" : r.status === "running" ? "Working…" : "Answered"} · {names[r.user_id] ?? "User"}</span></span>
        </button></li>; })}</ul>
        {focus && (() => { const Icon = ICONS[focus.a.id] ?? Workflow; const active = focus.s.running || focus.s.live; return <div className="mt-3 border-t pt-4">
          <div className="flex items-center gap-3">{agentIcon(focus.a.id, active)}<b className="font-display text-lg">{focus.a.label}</b><span className={`ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-mint text-mint-foreground" : "bg-muted text-muted-foreground"}`}><span className={`size-2 rounded-full ${active ? "bg-success" : "bg-muted-foreground"}`} />{word(focus.s, focus.a.id)}</span></div>
          <p className="mt-2 pl-9 text-sm text-muted-foreground">{focus.a.sub}<br />{focus.s.calls} calls in this selection</p>
          <button onClick={() => setOpen(focus.a.id)} className="mt-4 flex w-full items-center justify-between rounded-xl border-2 border-primary px-4 py-2.5 font-semibold text-primary hover:bg-mint">View details <ArrowRight className="size-4" /></button>
        </div>; })()}
      </aside>
    </div>
    <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle className="flex items-center gap-2">{openAgent && agentIcon(openAgent.id, stats(openRows).running || stats(openRows).live)}{openAgent?.label}</DialogTitle><DialogDescription>{openAgent?.sub} · live activity for this selection</DialogDescription></DialogHeader>
        {(() => { const s = stats(openRows); return <div className="grid grid-cols-4 gap-2 text-center">{[["Calls", s.calls], ["Tokens", s.tokens.toLocaleString()], ["Avg time", s.avg === null ? "—" : `${s.avg} ms`], ["Failed", s.failed]].map(([l, v]) => <div key={l} className="rounded-xl bg-muted p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="text-lg font-bold">{v}</div></div>)}</div>; })()}
        <div className="max-h-80 space-y-1 overflow-y-auto">{openRows.length === 0 ? <p className="text-sm text-muted-foreground">No calls yet.</p> : openRows.slice(0, 30).map(r => <div key={r.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm"><span className="w-20 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleTimeString()}</span><span className="font-semibold">{names[r.user_id] ?? "User"}</span><Pill tone={r.status === "failed" ? "bad" : r.status === "running" ? "ok" : "soft"}>{r.status}</Pill><span className="text-xs">{r.provider}{r.model ? ` / ${r.model}` : ""}</span><span className="ml-auto tabular-nums">{tokens(r).toLocaleString()} tok</span>{r.trace_id && <Link to="/audit" search={{ q: r.trace_id }} className="text-primary underline">Trace</Link>}</div>)}</div>
      </DialogContent>
    </Dialog>
  </section>;
}
