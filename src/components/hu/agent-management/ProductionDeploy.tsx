import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Rocket, LifeBuoy } from 'lucide-react';
import { toast } from 'sonner';
import * as api from '@/lib/agent-management.functions';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/hu/kit';
import { HelpLabel } from '@/components/hu/Hint';

export function ProductionDeploy({ agentId }: { agentId: string }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(api.getProductionStatus), deploy = useServerFn(api.deployAgentToProduction), restore = useServerFn(api.restoreBuiltinBackup);
  const q = useQuery({ queryKey: ['agent-production', 'coach'], queryFn: () => statusFn() });
  const done = async (msg: string) => { toast.success(msg); await qc.invalidateQueries({ queryKey: ['agent-production'] }); await qc.invalidateQueries({ queryKey: ['agent-management'] }); };
  const dep = useMutation({ mutationFn: () => deploy({ data: { agentId } }), onSuccess: () => done('Deployed to managers'), onError: (e) => toast.error(e.message) });
  const back = useMutation({ mutationFn: () => restore({ data: { agentId } }), onSuccess: () => done('Built-in backup restored for managers'), onError: (e) => toast.error(e.message) });
  const s = q.data;
  const fallbacks = s?.history.filter((h) => h.action === 'fallback').length ?? 0;
  const live = s?.mode === 'custom' && s.agentId === agentId;
  return (
    <section className="mb-6 rounded-2xl bg-mint p-5 text-mint-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <HelpLabel help="What managers use today in Conversation Coach. If the deployed version fails, the built-in backup answers automatically.">Live for managers</HelpLabel>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {!s ? <Pill tone="soft">Loading…</Pill> : live ? <Pill tone="ok">Deployed · prompt v{s.versions.prompt} · config v{s.versions.config}</Pill> : <Pill tone="lavender">Built-in backup</Pill>}
            {fallbacks > 0 && <Pill tone="bad">{fallbacks} automatic fallbacks</Pill>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={dep.isPending} onClick={() => { if (confirm('Deploy the published prompt and configuration to all managers?')) dep.mutate(); }}><Rocket />{dep.isPending ? 'Deploying…' : 'Deploy published to managers'}</Button>
          <Button size="sm" variant="outline" disabled={back.isPending || s?.mode === 'builtin'} onClick={() => { if (confirm('Restore the built-in backup for all managers now?')) back.mutate(); }}><LifeBuoy />{back.isPending ? 'Restoring…' : 'Restore built-in backup'}</Button>
        </div>
      </div>
      {!!s?.history.length && <ul className="mt-4 space-y-1 text-xs">{s.history.slice(0, 5).map((h) => <li key={h.id}>{new Date(h.created_at).toLocaleString()} · {h.action === 'deploy' ? 'Deployed' : h.action === 'rollback' ? 'Backup restored' : `Automatic fallback (${String((h.detail as Record<string, unknown>)?.['reason'] ?? '')})`}</li>)}</ul>}
    </section>
  );
}
