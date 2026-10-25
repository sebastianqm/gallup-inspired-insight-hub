import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { DEPLOYABLE_KEYS, liveAgent, productionStatus } from './agent-production.server';
import { effectiveAgentMode, summarizeAgentTokens, type TokenRow } from './agent-live.rules';

const names = {orchestrator:'Orchestrator',data:'Data Agent',evidence:'Evidence + Explainer',coach:'Conversation Coach'};
/** Aggregate explicit production metadata only; no user IDs or conversations cross the boundary. */
export async function liveAgentsOverview(days: number) {
  const now = new Date();
  const since = new Date(now.getTime()-days*86400000).toISOString();
  const rows: TokenRow[] = [];
  for (let offset=0;;offset+=1000) {
    const result = await db.from('agent_usage').select('agent,input_tokens,output_tokens,cached_tokens,status,created_at,model').gte('created_at',since).lte('created_at',now.toISOString()).in('agent',[...DEPLOYABLE_KEYS]).order('created_at').order('id').range(offset,offset+999);
    if(result.error) throw new Error('Could not read agent token consumption.');
    rows.push(...(result.data ?? []));
    if((result.data?.length ?? 0)<1000) break;
  }
  const agents = await Promise.all(DEPLOYABLE_KEYS.map(async key=>{
    const [status,live] = await Promise.all([productionStatus(key),liveAgent(key)]);
    return { key, name:names[key],agentId:live?.agentId ?? status.agentId,...effectiveAgentMode(status.mode,!!live),
      promptVersion:live ? status.versions.prompt : null,configVersion:live ? status.versions.config : null,
      provider:live?.config.provider ?? null,model:live?.config.model ?? null,updatedAt:status.updatedAt,
      usage:summarizeAgentTokens(rows,key),
    };
  }));
  return { agents,days,since,updatedAt:now.toISOString() };
}