import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Activity, ArrowRight, ArrowUpRight, Clock3, MessageSquare } from "lucide-react";

type Call = { module?: string; route?: string; latency_ms?: number; provider?: string };
const AGENTS = [
  { id: "data", label: "Data agent", sub: "Read-only SQL", y: 60 },
  { id: "evidence", label: "Evidence + Explainer", sub: "Approved sources", y: 150 },
  { id: "coach", label: "Conversation Coach", sub: "Block-bounded", y: 240 },
  { id: "refuse", label: "Safe refusal", sub: "Out of scope", y: 330 },
];

/** Live map of how the Orchestrator routed recent questions, from recorded traces. */
export function AgentRouteMap({ userId, userName }: { userId?: string; userName?: string } = {}) {
  const { data } = useQuery({ queryKey: ["route-map", userId ?? "all"], refetchInterval: userId ? 4000 : 10000, queryFn: async () => { let q = supabase.from("traces").select("*").eq("request_type", "chat_route").order("created_at", { ascending: false }).limit(50); if (userId) q = q.eq("inputs->>user_id", userId); const r = await q; if (r.error) throw new Error(r.error.message); return r.data; } });
  const routed = (data ?? []).filter(t => t.request_type === "chat_route").map(t => {
    const calls = (Array.isArray(t.module_calls) ? t.module_calls : []) as Call[];
    const o = calls.find(c => c.module === "orchestrator");
    return { id: t.trace_id, at: t.created_at, route: o?.route ?? "unknown", ms: o?.latency_ms ?? null, msg: String((t.inputs as { message?: string })?.message ?? "") };
  });
  const count = (r: string) => routed.filter(x => x.route === r).length;
  const lat = routed.map(r => r.ms).filter((n): n is number => typeof n === "number");
  const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null;
  const last = routed[0];
  const fresh = last && Date.now() - new Date(last.at).getTime() < 120000;
  const max = Math.max(1, ...AGENTS.map(a => count(a.id)));

  return <section className="mb-8 rounded-3xl border bg-card p-6">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div><h2 className="font-display text-xl font-bold">{userName ? `Live agent map · ${userName}` : "Live system map"}</h2><p className="text-sm text-muted-foreground">{routed.length ? `How the Orchestrator routed the last ${routed.length} questions. Updates every ${userId ? 4 : 10} seconds.` : "Every question goes to the Orchestrator, which only picks the right agent. Recent routing history is visible to people with Trace detail access."}</p></div>
      <div className="text-sm text-muted-foreground">Avg routing time <b className="text-foreground tabular-nums">{avg === null ? "—" : `${avg} ms`}</b></div>
    </div>
    <svg viewBox="0 0 760 390" className="h-auto w-full" role="img" aria-label="Orchestrator routing map">
      <style>{`.flow{stroke-dasharray:6 8;animation:flow 1.2s linear infinite}@keyframes flow{to{stroke-dashoffset:-28}}`}</style>
      <Node x={20} y={165} w={140} title="Manager question" sub="Chat or Coach" />
      <line x1={160} y1={195} x2={260} y2={195} stroke="var(--primary)" strokeWidth={3} className="flow" />
      <Node x={260} y={155} w={170} title="Orchestrator" sub="Routes only · trace_id" strong />
      {AGENTS.map(a => {
        const n = count(a.id); const hot = !!fresh && last?.route === a.id;
        return <g key={a.id}>
          <path d={`M430,195 C500,195 500,${a.y + 30} 560,${a.y + 30}`} fill="none" stroke={n ? (a.id === "refuse" ? "var(--chart-5)" : "var(--primary)") : "var(--border)"} strokeWidth={n ? 2 + (n / max) * 6 : 1.5} opacity={n ? 0.8 : 0.5} className={hot ? "flow" : undefined} />
          <Node x={560} y={a.y} w={180} title={a.label} sub={`${a.sub} · ${n} routed`} strong={hot} />
        </g>;
      })}
    </svg>
    {last && <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
      <span className="text-muted-foreground">{fresh ? "● Live now:" : "Latest:"}</span><span className="text-xs text-muted-foreground">{new Date(last.at).toLocaleTimeString()}</span><span className="max-w-md truncate">"{last.msg}"</span><span>→ <b>{AGENTS.find(a => a.id === last.route)?.label ?? last.route}</b></span>
      <Link to="/audit" search={{ q: last.id }} className="ml-auto font-semibold text-primary underline-offset-2 hover:underline">Open trace</Link>
    </div>}
  </section>;
}

function Node({ x, y, w, title, sub, strong }: { x: number; y: number; w: number; title: string; sub: string; strong?: boolean }) {
  return <g>
    <rect x={x} y={y} width={w} height={60} rx={16} fill={strong ? "var(--mint)" : "var(--background)"} stroke={strong ? "var(--primary)" : "var(--border)"} strokeWidth={strong ? 2 : 1} />
    <text x={x + 14} y={y + 26} fontSize={14} fontWeight={700} fill="var(--foreground)">{title}</text>
    <text x={x + 14} y={y + 45} fontSize={11} fill="var(--muted-foreground)">{sub}</text>
  </g>;
}

/** Compact "Live now" ticker: the latest routed question and which agent took it. */
export function LiveNowStrip({ userId }: { userId?: string }) {
  const { data } = useQuery({ queryKey: ["live-now", userId ?? "all"], refetchInterval: 4000, queryFn: async () => { let q = supabase.from("traces").select("trace_id, created_at, inputs, module_calls").eq("request_type", "chat_route").order("created_at", { ascending: false }).limit(1); if (userId) q = q.eq("inputs->>user_id", userId); const r = await q; if (r.error) throw new Error(r.error.message); return r.data; } });
  const t = data?.[0];
  if (!t) return <div className="mb-4 rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">No agent activity yet.</div>;
  const o = ((Array.isArray(t.module_calls) ? t.module_calls : []) as Call[]).find(c => c.module === "orchestrator");
  const fresh = Date.now() - new Date(t.created_at).getTime() < 120000;
  const msg = String((t.inputs as { message?: string })?.message ?? "");
  return <section aria-label="Recent agent activity" className="mb-5 border-y border-border py-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-display text-sm font-bold">
        <Activity className="size-4 text-primary" />{fresh ? "Live activity" : "Most recent conversation"}
        {fresh && <span className="size-2 animate-pulse rounded-full bg-success motion-reduce:animate-none" aria-label="Recent activity" />}
      </h2>
      <time dateTime={t.created_at} className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="size-3.5" />{new Date(t.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
    </div>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mint text-mint-foreground"><MessageSquare className="size-4" /></span>
        <p className="min-w-0 break-words pt-1.5 text-base font-semibold leading-relaxed">{msg.split("\n\n(Please answer")[0]}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3 pl-12 sm:pl-0">
        <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
        <div><p className="text-[11px] text-muted-foreground">Assigned to</p><p className="text-sm font-semibold">{AGENTS.find(a => a.id === o?.route)?.label ?? o?.route ?? "—"}</p></div>
        <Link to="/audit" search={{ q: t.trace_id }} aria-label="Open activity trace" title="Open activity trace" className="ml-2 grid size-8 place-items-center rounded-lg text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ArrowUpRight className="size-4" /></Link>
      </div>
    </div>
  </section>;
}
