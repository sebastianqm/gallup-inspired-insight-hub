import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, Bot, Cloud, Database, BookOpen, MessageCircle, RotateCcw, Shuffle, Check } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import * as api from '@/lib/agent-management.functions';
import { modelCatalog } from '@/lib/agent-management.rules';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pill } from '@/components/hu/kit';
import { Hint } from '@/components/hu/Hint';
import { CoachPortrait } from '@/components/hu/CoachPortrait';

type Overview = Awaited<ReturnType<typeof api.getAgentsOverview>>;
type Credential = Overview['credentials'][number];
type Provider = 'openai' | 'anthropic' | 'google' | 'azure';
const icons: Record<string, typeof Bot> = { orchestrator: Shuffle, data: Database, evidence: BookOpen, coach: MessageCircle };
const providerName: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', azure: 'Azure AI Foundry', lovable_gateway: 'Built-in AI' };
const chartColors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const field = (c: Credential, k: 'provider' | 'deployment') => (c as Record<string, unknown>)[k] as string | null | undefined;
function credentialProvider(c: Credential): Provider | null {
  if (c.id === 'lovable') return null;
  if (c.id.endsWith('-primary')) return c.id.replace('-primary', '') as Provider;
  return (field(c, 'provider') as Provider) ?? null;
}

export function AgentsHome({ data, onOpenConnections }: { data: Overview; onOpenConnections: () => void }) {
  const qc = useQueryClient();
  const load = useServerFn(api.getLiveAgentsOverview), switchFn = useServerFn(api.quickSwitchAgent), restoreFn = useServerFn(api.restoreBuiltinBackup), registerFn = useServerFn(api.registerBuiltinAgents);
  const live = useQuery({ queryKey: ['agent-live', 7], queryFn: () => load({ data: { days: 7 } }), refetchInterval: 15000 });
  const [target, setTarget] = useState<{ agentId: string; name: string } | null>(null);
  const [connection, setConnection] = useState(''), [provider, setProvider] = useState<Provider>('openai'), [model, setModel] = useState(''), [busy, setBusy] = useState(false);
  const usable = data.credentials.filter(c => c.configured);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['agent-management'] }); await qc.invalidateQueries({ queryKey: ['agent-live'] }); await qc.invalidateQueries({ queryKey: ['agent-production'] }); };

  function pickConnection(id: string) {
    setConnection(id);
    const c = data.credentials.find(x => x.id === id); if (!c) return;
    const p = credentialProvider(c) ?? (provider === 'azure' ? 'openai' : provider);
    setProvider(p);
    setModel(p === 'azure' ? field(c, 'deployment') ?? '' : modelCatalog[p][0]);
  }
  function open(agentId: string, name: string) {
    setTarget({ agentId, name });
    const first = usable.find(c => credentialProvider(c) === 'azure') ?? usable[0];
    if (first) pickConnection(first.id);
  }
  async function confirmSwitch() {
    if (!target || !connection || !model.trim()) return;
    setBusy(true);
    try {
      const r = await switchFn({ data: { agentId: target.agentId, provider, model: model.trim(), credential: connection as 'lovable' } });
      toast.success(r.deployed ? `${target.name} now uses ${providerName[provider]} for managers` : `${target.name} switched`);
      setTarget(null); await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not switch'); }
    finally { setBusy(false); }
  }
  async function restore(agentId: string, name: string) {
    setBusy(true);
    try { await restoreFn({ data: { agentId } }); toast.success(`${name} is back on the built-in default`); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not restore'); } finally { setBusy(false); }
  }

  const agents = live.data?.agents ?? [];
  const tokenChart = agents.map(a => ({ name: a.name.replace(/ ?(agent|\+ ?Explainer)/gi, ''), Input: a.usage.input, Output: a.usage.output }));
  const providerMix = Object.entries(agents.reduce<Record<string, number>>((m, a) => { const k = a.mode === 'deployed' ? providerName[a.provider ?? ''] ?? a.provider ?? 'Other' : 'Built-in default'; m[k] = (m[k] ?? 0) + 1; return m; }, {})).map(([name, value]) => ({ name, value }));
  const ordered = ['orchestrator', 'data', 'evidence', 'coach'];

  return <div className="space-y-10">
    <section aria-label="How the agents work together">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="font-display text-xl font-bold">Your 4 agents</h2><p className="text-sm text-muted-foreground">Every question goes to the Orchestrator, which routes it to one specialist. Choose which AI each one uses.</p></div>
        {!agents.length && !live.isPending && <Button variant="outline" size="sm" onClick={async () => { await registerFn(); await refresh(); }}>Set up agents</Button>}
      </div>
      {live.isPending && <p role="status" className="text-sm text-muted-foreground">Loading agents…</p>}
      <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_3fr]">
        {ordered.slice(0, 1).map(k => card(k))}
        <div className="hidden items-center lg:flex"><ArrowRight className="size-6 text-muted-foreground" aria-hidden /></div>
        <div className="grid gap-3 sm:grid-cols-3">{ordered.slice(1).map(k => card(k))}</div>
      </div>
    </section>

    <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="rounded-2xl border bg-card p-5"><h3 className="font-display text-lg font-bold">Tokens used · last 7 days</h3><p className="mb-3 text-xs text-muted-foreground">Real manager traffic. Console tests are not counted.</p>
        <div className="h-64">{tokenChart.length ? <ResponsiveContainer><BarChart data={tokenChart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 12 }} /><YAxis tick={{ fontSize: 12 }} width={48} /><Tooltip /><Legend /><Bar dataKey="Input" stackId="t" fill={chartColors[0]} radius={[0, 0, 0, 0]} /><Bar dataKey="Output" stackId="t" fill={chartColors[1]} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="text-sm text-muted-foreground">No usage yet.</p>}</div>
      </div>
      <div className="rounded-2xl border bg-card p-5"><h3 className="font-display text-lg font-bold">Who powers the agents</h3><p className="mb-3 text-xs text-muted-foreground">Provider in live use per agent.</p>
        <div className="h-64">{providerMix.length ? <ResponsiveContainer><PieChart><Pie data={providerMix} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={3}>{providerMix.map((_, i) => <Cell key={i} fill={chartColors[i % chartColors.length]} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer> : null}</div>
      </div>
    </section>

    <section className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-display text-lg font-bold">Connections ready to use</h3><p className="text-xs text-muted-foreground">Add your class Azure resource, a company OpenAI key, or any other account.</p></div><Button size="sm" onClick={onOpenConnections}><Cloud />Manage connections</Button></div>
      <div className="mt-4 flex flex-wrap gap-2">{usable.map(c => <Pill key={c.id} tone="ok">{c.label}</Pill>)}</div>
    </section>

    <Dialog open={!!target} onOpenChange={o => { if (!o) setTarget(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Change AI for {target?.name}</DialogTitle><DialogDescription>Saves, publishes and puts it live for managers in one step. If it fails, the built-in default answers automatically.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div><div className="mb-2 text-sm font-semibold">1 · Connection</div><div className="grid gap-2">{usable.map(c => <button type="button" key={c.id} onClick={() => pickConnection(c.id)} className={`flex items-center justify-between rounded-xl border p-3 text-left text-sm transition ${connection === c.id ? 'border-primary bg-mint text-mint-foreground' : 'hover:bg-muted'}`}><span className="font-semibold">{c.label}</span>{connection === c.id && <Check className="size-4" />}</button>)}</div>
            {!usable.length && <p className="text-sm text-muted-foreground">No connections yet. <button className="underline" onClick={() => { setTarget(null); onOpenConnections(); }}>Add one</button>.</p>}</div>
          {connection === 'lovable' && <label className="block text-sm font-semibold">2 · Model family<select aria-label="Model family" className="mt-1 w-full rounded-lg border bg-background p-2" value={provider} onChange={e => { const p = e.target.value as Provider; setProvider(p); if (p !== 'azure') setModel(modelCatalog[p][0]); }}>{(['openai', 'anthropic', 'google'] as const).map(p => <option key={p} value={p}>{providerName[p]}</option>)}</select></label>}
          <label className="block text-sm font-semibold">{connection === 'lovable' ? '3' : '2'} · {provider === 'azure' ? 'Deployment name' : 'Model'}
            {provider === 'azure' ? <Input aria-label="Deployment name" className="mt-1" value={model} onChange={e => setModel(e.target.value)} /> : <select aria-label="Model" className="mt-1 w-full rounded-lg border bg-background p-2" value={model} onChange={e => setModel(e.target.value)}>{modelCatalog[provider].map(m => <option key={m}>{m}</option>)}</select>}
          </label>
          <Button className="w-full" disabled={busy || !connection || !model.trim()} onClick={() => void confirmSwitch()}>{busy ? 'Switching…' : 'Use this AI now'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;

  function card(key: string) {
    const a = agents.find(x => x.key === key); if (!a) return null;
    const rec = data.agents.find(x => x.builtin_key === key);
    const Icon = icons[key] ?? Bot;
    const deployed = a.mode === 'deployed';
    return <article key={key} className={`flex flex-col rounded-2xl p-5 ${key === 'orchestrator' ? 'bg-primary text-primary-foreground' : 'border bg-card'}`}>
      <div className="flex items-center gap-2">{key === 'coach' ? <CoachPortrait className="size-5" label={false} /> : <Icon className="size-5" />}<div><h3 className="font-display text-base font-bold leading-tight">{a.name}</h3>{key === 'coach' && <span className="text-xs text-muted-foreground">AI coach</span>}</div></div>
      <div className="mt-3 text-xs opacity-80">Using now</div>
      <div className="text-sm font-semibold">{deployed ? `${providerName[a.provider ?? ''] ?? a.provider}` : 'Built-in default'}</div>
      <div className="break-words text-xs opacity-80">{deployed ? a.model : 'Original production setup'}</div>
      {a.unavailableDeployment && <div className="mt-1 text-xs text-destructive">Chosen AI unavailable · default answering</div>}
      <div className="mt-3 text-2xl font-bold tabular-nums">{a.usage.total.toLocaleString()}<span className="ml-1 text-xs font-normal opacity-80">tokens · 7d</span></div>
      <div className="text-xs opacity-80">{a.usage.calls} calls · {a.usage.failed} failed</div>
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Button size="sm" variant={key === 'orchestrator' ? 'secondary' : 'default'} disabled={!rec || busy} onClick={() => rec && open(rec.id, a.name)}><Shuffle />Change AI</Button>
        {deployed && rec && <Hint text="Go back to the original built-in setup"><Button size="sm" variant="ghost" aria-label={`Restore default for ${a.name}`} disabled={busy} onClick={() => void restore(rec.id, a.name)}><RotateCcw /></Button></Hint>}
      </div>
    </article>;
  }
}
