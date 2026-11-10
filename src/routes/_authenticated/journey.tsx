import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Activity, Users, Coins, Zap, CheckCircle2, XCircle, CircleDot, Clock } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from "recharts";
import { journeyQ } from "@/lib/admin.queries";
import { teamsQ } from "@/lib/queries";
import { MODULES } from "@/lib/access.rules";
import { PageTitle, Pill, Empty } from "@/components/hu/kit";
import { useLiveUpdates } from "@/components/hu/LiveUpdates";
import { LiveNowStrip } from "@/components/hu/AgentRouteMap";
import { JourneyAgentMap, MAP_AGENTS, type UsageRow } from "@/components/hu/JourneyAgentMap";

export const Route = createFileRoute("/_authenticated/journey")({ loader: ({ context }) => context.queryClient.ensureQueryData(journeyQ), head: () => ({ meta: [{ title: "Live user journeys — HuddleUp" }, { name: "description", content: "Live user flows, agent activity and token consumption for developers." }, { property: "og:title", content: "Live user journeys — HuddleUp" }, { property: "og:description", content: "Follow HuddleUp user activity and agent consumption in real time." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }), component: Journey });

const ONLINE_MS = 90000;
const modLabel = (m: string) => MODULES.find(x => x.id === m)?.label ?? m;

function Journey() {
  const { data } = useSuspenseQuery(journeyQ); useLiveUpdates("journey-overview");
  const [who, setWho] = useState("all");
  const { data: teams } = useQuery(teamsQ);
  const selectedUser = data.users.find(user => user.id === who);
  const selectedManager = selectedUser?.role === "manager" ? {
    department: teams?.find(team => team.team_id === selectedUser.teamId)?.department ?? null,
  } : undefined;
  const names = Object.fromEntries(data.users.map(u => [u.id, u.fullName]));
  const activeIds = new Set([...data.events.map(e => e.user_id), ...data.usage.map(u => u.user_id)]);
  const people = data.users.filter(u => activeIds.has(u.id));
  const online = (id: string) => { const u = data.users.find(x => x.id === id); return !!u?.lastSeen && Date.now() - new Date(u.lastSeen).getTime() < ONLINE_MS; };
  const pick = <T extends { user_id: string }>(rows: T[]) => who === "all" ? rows : rows.filter(r => r.user_id === who);
  const events = pick(data.events);
  const usage = pick(data.usage) as unknown as UsageRow[];
  const totalTokens = usage.reduce((a, u) => a + (u.input_tokens ?? 0) + (u.output_tokens ?? 0), 0);
  const credits = usage.reduce((a, u) => a + (u.cost === null ? 0 : Number(u.cost)), 0);
  const onlineCount = people.filter(p => online(p.id)).length;

  const byAgent = MAP_AGENTS.map(a => { const r = usage.filter(u => u.agent === a.id); return { name: a.label, calls: r.length, tokens: r.reduce((s, u) => s + (u.input_tokens ?? 0) + (u.output_tokens ?? 0), 0) }; });
  const byModule = Object.entries(events.filter(e => e.kind === "module_view").reduce<Record<string, number>>((a, e) => { a[e.module] = (a[e.module] ?? 0) + 1; return a; }, {})).map(([m, n]) => ({ name: modLabel(m), visits: n })).sort((a, b) => b.visits - a.visits).slice(0, 8);
  const hours = Array.from({ length: 24 }, (_, i) => { const end = Date.now() - (23 - i) * 3600000; const start = end - 3600000; const inH = (t: string) => { const x = new Date(t).getTime(); return x > start && x <= end; }; return { hour: new Date(end).getHours() + ":00", actions: events.filter(e => inH(e.created_at)).length, calls: usage.filter(u => inH(u.created_at)).length }; });

  const cards = [
    { label: "Online now", value: who === "all" ? `${onlineCount} / ${people.length}` : online(who) ? "Online" : "Offline", icon: <Users className="size-4" />, tone: "bg-mint text-mint-foreground" },
    { label: "Agent calls", value: usage.length.toLocaleString(), icon: <Zap className="size-4" />, tone: "bg-lavender text-lavender-foreground" },
    { label: "Tokens", value: totalTokens.toLocaleString(), icon: <Activity className="size-4" />, tone: "bg-peach text-peach-foreground" },
    { label: "Est. credits", value: `🪙 ${credits.toFixed(3)}`, icon: <Coins className="size-4" />, tone: "bg-sun text-sun-foreground" },
  ];

  return <div>
    <PageTitle title="User journeys" right={<Pill tone="ok"><Activity className="size-3" /> Live</Pill>} />
    <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Who">
      <button onClick={() => setWho("all")} className={`rounded-full border px-4 py-2 text-sm font-semibold ${who === "all" ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>Everyone ({people.length})</button>
      {people.map(p => <button key={p.id} onClick={() => setWho(p.id)} className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${who === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}><span className={`size-2 rounded-full ${online(p.id) ? "bg-success" : "bg-muted-foreground/40"}`} />{p.fullName}<span className="text-xs opacity-70">{p.role}</span></button>)}
    </div>
    <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(c => <div key={c.label} className={`rounded-2xl p-4 ${c.tone}`}><div className="flex items-center gap-2 text-sm">{c.icon}{c.label}</div><div className="mt-2 text-2xl font-bold">{c.value}</div></div>)}</div>
    <LiveNowStrip {...(who === "all" ? {} : { userId: who })} />
    <JourneyAgentMap usage={usage} names={names} {...(selectedManager ? { selectedManager } : {})} online={who === "all" ? onlineCount : online(who) ? 1 : 0} />
    <div className="mb-8 grid gap-6 lg:grid-cols-2">
      <section className="rounded-3xl border bg-card p-5"><h2 className="mb-3 font-display text-lg font-bold">Activity · last 24 hours</h2>
        <ResponsiveContainer width="100%" height={220}><AreaChart data={hours}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="hour" fontSize={11} interval={3} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Area type="monotone" dataKey="actions" name="Page visits & actions" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.25} /><Area type="monotone" dataKey="calls" name="Agent calls" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.25} /></AreaChart></ResponsiveContainer>
      </section>
      <section className="rounded-3xl border bg-card p-5"><h2 className="mb-3 font-display text-lg font-bold">Calls by agent</h2>
        <ResponsiveContainer width="100%" height={220}><BarChart data={byAgent}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Bar dataKey="calls" name="Calls" fill="var(--chart-1)" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
      </section>
      <section className="rounded-3xl border bg-card p-5"><h2 className="mb-3 font-display text-lg font-bold">Most visited pages</h2>
        {byModule.length === 0 ? <Empty>No visits yet.</Empty> : <ResponsiveContainer width="100%" height={220}><BarChart data={byModule} layout="vertical"><XAxis type="number" fontSize={11} allowDecimals={false} /><YAxis type="category" dataKey="name" width={100} fontSize={11} /><Tooltip /><Bar dataKey="visits" name="Visits" fill="var(--chart-3)" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>}
      </section>
      <section className="rounded-3xl border bg-card p-5"><h2 className="mb-3 font-display text-lg font-bold">Latest activity</h2>
        {events.length === 0 ? <Empty>Activity appears when someone opens a page or uses an agent.</Empty> : <div className="max-h-56 space-y-2 overflow-y-auto">{events.slice(0, 25).map(e => <div key={e.id} className="flex items-center gap-3 text-sm">{e.status === "failed" ? <XCircle className="size-4 text-destructive" /> : e.status === "running" ? <CircleDot className="size-4 text-primary" /> : <CheckCircle2 className="size-4 text-success" />}<span className="min-w-0 flex-1 truncate">{who === "all" && <b>{names[e.user_id] ?? "User"} · </b>}{e.kind.replaceAll("_", " ")} · {e.agent ?? modLabel(e.module)}</span><span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" />{new Date(e.created_at).toLocaleTimeString()}</span></div>)}</div>}
      </section>
    </div>
  </div>;
}
