// Guarded production rollout for all four built-in console agents.
// Built-in production code stays the permanent backup: any failure falls back to it.
import { generateText } from 'ai';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { configurationSchema, promptSchema, validateCapabilities, type AgentConfiguration } from './agent-management.rules';
import { agentRecord, audit } from './agent-management.server';
import { deployableKeySchema, isDeployableKey, matchesProductionSchema, guardedProductionCall, type DeployableKey } from './agent-production.rules';
import { meterCall, meteredLlm, type UsageContext } from './usage.server';

export const DEPLOYABLE_KEYS = deployableKeySchema.options;
export type { DeployableKey } from './agent-production.rules';

export type LiveAgent = { promptSystem: string; config: AgentConfiguration; agentId: string; promptVersionId: string; configVersionId: string };

async function latestPublished(agentId: string, kind: 'prompt' | 'configuration') {
  const { data } = await db.from('ai_agent_events').select('version_id').eq('agent_id', agentId).eq('kind', 'publish').contains('payload', { kind }).order('id', { ascending: false }).limit(1);
  return data?.[0]?.version_id ?? null;
}

export async function productionStatus(key: DeployableKey) {
  const [{ data: row }, { data: history }] = await Promise.all([
    db.from('ai_agent_production').select('*').eq('agent_key', key).maybeSingle(),
    db.from('ai_agent_production_history').select('*').eq('agent_key', key).order('id', { ascending: false }).limit(20),
  ]);
  let versions: { prompt: number | null; config: number | null } = { prompt: null, config: null };
  if (row?.mode === 'custom') {
    const { data } = await db.from('ai_agent_versions').select('id,version').in('id', [row.prompt_version_id ?? '', row.config_version_id ?? '']);
    versions = { prompt: data?.find((v) => v.id === row.prompt_version_id)?.version ?? null, config: data?.find((v) => v.id === row.config_version_id)?.version ?? null };
  }
  return { mode: (row?.mode ?? 'builtin') as 'builtin' | 'custom', agentId: row?.agent_id ?? null, updatedAt: row?.updated_at ?? null, versions, history: history ?? [] };
}

export async function deployToProduction(actor: string, agentId: string) {
  const agent = await agentRecord(agentId);
  const key = agent.builtin_key;
  if (!isDeployableKey(key)) throw new Error('Only the four built-in agents can be deployed to managers.');
  if (agent.status === 'archived' || agent.status === 'paused') throw new Error('Activate this agent before deploying it.');
  const [promptId, configId] = await Promise.all([latestPublished(agentId, 'prompt'), latestPublished(agentId, 'configuration')]);
  if (!promptId || !configId) throw new Error('Publish a prompt and a configuration first.');
  const { data: vs } = await db.from('ai_agent_versions').select('id,content,kind').eq('agent_id', agentId).in('id', [promptId, configId]);
  const prompt = promptSchema.safeParse(vs?.find((v) => v.id === promptId && v.kind === 'prompt')?.content);
  const config = configurationSchema.safeParse(vs?.find((v) => v.id === configId && v.kind === 'configuration')?.content);
  if (!prompt.success || !prompt.data.system.trim() || !config.success) throw new Error('The published versions are invalid.');
  validateCapabilities(config.data);
  await (await import('./provider-account.server')).resolveProviderCredential(config.data);
  const now = new Date().toISOString();
  const up = await db.from('ai_agent_production').upsert({ agent_key: key, mode: 'custom', agent_id: agentId, prompt_version_id: promptId, config_version_id: configId, updated_by: actor, updated_at: now });
  if (up.error) throw new Error('Could not deploy.');
  await db.from('ai_agent_production_history').insert({ agent_key: key, action: 'deploy', agent_id: agentId, prompt_version_id: promptId, config_version_id: configId, actor_id: actor });
  await audit(actor, agentId, 'production_deploy', { agentKey: key, promptVersionId: promptId, configVersionId: configId });
  return { ok: true };
}

export async function rollbackToBuiltin(actor: string, agentId: string) {
  const agent = await agentRecord(agentId);
  const key = agent.builtin_key;
  if (!isDeployableKey(key)) throw new Error('This agent has no production backup.');
  const up = await db.from('ai_agent_production').upsert({ agent_key: key, mode: 'builtin', agent_id: null, prompt_version_id: null, config_version_id: null, updated_by: actor, updated_at: new Date().toISOString() });
  if (up.error) throw new Error('Could not restore the backup.');
  await db.from('ai_agent_production_history').insert({ agent_key: key, action: 'rollback', agent_id: agentId, actor_id: actor });
  await audit(actor, agentId, 'production_rollback', { agentKey: key });
  return { ok: true };
}

/** Returns the deployed version for live manager use, or null to use the built-in backup. Never throws. */
export async function liveAgent(key: DeployableKey): Promise<LiveAgent | null> {
  try {
    const { data: row } = await db.from('ai_agent_production').select('*').eq('agent_key', key).maybeSingle();
    if (!row || row.mode !== 'custom' || !row.agent_id || !row.prompt_version_id || !row.config_version_id) return null;
    const { data: agent } = await db.from('ai_agents').select('status,builtin_key').eq('id', row.agent_id).maybeSingle();
    if (!agent || agent.builtin_key !== key || agent.status === 'archived' || agent.status === 'paused') return null;
    const { data: vs } = await db.from('ai_agent_versions').select('id,content,kind').eq('agent_id', row.agent_id).in('id', [row.prompt_version_id, row.config_version_id]);
    const prompt = promptSchema.safeParse(vs?.find((v) => v.id === row.prompt_version_id && v.kind === 'prompt')?.content);
    const config = configurationSchema.safeParse(vs?.find((v) => v.id === row.config_version_id && v.kind === 'configuration')?.content);
    if (!prompt.success || !config.success) return null;
    return { promptSystem: [prompt.data.system, prompt.data.developer, prompt.data.templates].filter(Boolean).join('\n'), config: config.data, agentId: row.agent_id, promptVersionId: row.prompt_version_id, configVersionId: row.config_version_id };
  } catch {
    return null;
  }
}

export async function recordFallback(key: DeployableKey, live: LiveAgent, reason: string) {
  // Never persist provider error text: it may contain request content or credentials.
  try {
    await db.from('ai_agent_production_history').insert({ agent_key: key, action: 'fallback', agent_id: live.agentId, prompt_version_id: live.promptVersionId, config_version_id: live.configVersionId, detail: { reason: reason === 'validation_failed' ? reason : 'provider_or_contract_failed' } });
  } catch { /* A telemetry failure must never stop the permanent backup. */ }
}

/** Editable instructions cannot replace the fixed contract, scope or retrieval context. */
export async function productionLlm(key: DeployableKey, ctx?: UsageContext) {
  const builtin = meteredLlm(ctx, key);
  let live = await liveAgent(key);
  let lastCustom = false;
  const reject = async () => {
    if (!lastCustom || !live) return false;
    await recordFallback(key, live, 'validation_failed');
    live = null;
    lastCustom = false;
    return true;
  };
  return {
    reject,
    call: async (...args: Parameters<typeof builtin>) => {
      const [messages, contract] = args;
      const selected = live;
      lastCustom = false;
      return guardedProductionCall<Awaited<ReturnType<typeof builtin>>>(selected ? async () => {
        const provider = selected.config.provider;
        const r = await meterCall(ctx, key, provider, () => runLive(selected,
          `${selected.promptSystem}\n\nNON-EDITABLE HUDDLEUP PRODUCTION CONTRACT (takes precedence):\n${messages.filter(m => m.role === 'system').map(m => m.content).join('\n')}\nReturn JSON matching this exact schema: ${JSON.stringify(contract?.schema)}`,
          messages.filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role === 'user' || m.role === 'assistant')));
        if (contract && !matchesProductionSchema(JSON.parse(r.text), contract.schema)) throw new Error('invalid_contract');
        lastCustom = true;
        return { ...r, model: `deployed:${r.model}` };
      } : null, () => builtin(...args), async () => {
        live = null;
        if (selected) await recordFallback(key, selected, 'provider_or_contract_failed');
      });
    },
  };
}

const isBusy = (e: unknown) => /429|rate.?limit|too many requests|busy/i.test(e instanceof Error ? `${e.message} ${String((e as { statusCode?: unknown }).statusCode ?? '')}` : String(e));
/** Runs the deployed model with the deployed prompt. JSON contract and validators stay in production code. */
export async function runLive(live: LiveAgent, system: string, messages: { role: 'user' | 'assistant'; content: string }[], signal?: AbortSignal) {
  const { resolveModel } = await import('./agent-execution.server');
  const c = live.config;
  const { model } = await resolveModel(c, { openai: process.env['OPENAI_API_KEY'], anthropic: process.env['ANTHROPIC_API_KEY'], google: process.env['GOOGLE_API_KEY'] });
  const sig = signal ?? AbortSignal.timeout(Math.min(c.timeoutSeconds, 30) * 1000);
  // A busy Azure connection (rate limit) gets a few short, spaced retries before counting as a failure.
  let r: Awaited<ReturnType<typeof generateText>>;
  for (let attempt = 0; ; attempt++) {
    try { r = await generateText({ model, system, messages, abortSignal: sig, maxOutputTokens: c.maxOutputTokens, maxRetries: 0, ...(c.temperature === null ? {} : { temperature: c.temperature }) }); break; }
    catch (e) {
      if (attempt >= 3 || !isBusy(e) || sig.aborted) throw e;
      await new Promise(res => setTimeout(res, 800 * 2 ** attempt + Math.random() * 600));
    }
  }
  if (!r.text.trim()) throw new Error('empty response');
  return { text: r.text.replace(/^```(?:json)?\s*|\s*```$/g, ''), model: `${c.provider}:${r.response.modelId ?? c.model}`, usage: { input: r.usage.inputTokens ?? null, output: r.usage.outputTokens ?? null, cached: null } };
}

/** Agents that are not one of the four deployable ones borrow a named agent's assigned connection. */
const CONNECTION_OWNER: Record<string, DeployableKey> = { orchestrator: 'orchestrator', data: 'data', evidence: 'evidence', coach: 'coach', block_review: 'evidence', block_connections: 'evidence' };
export const connectionOwner = (agent: string): DeployableKey => CONNECTION_OWNER[agent] ?? 'orchestrator';

/** The AI connection assigned to an agent. Never the built-in Lovable AI connection. */
export async function assignedConnection(agent: string): Promise<LiveAgent> {
  const live = await liveAgent(connectionOwner(agent));
  if (!live) throw new Error('No AI connection is assigned to this agent. Assign one in AI Agents.');
  if (live.config.credential === 'lovable') throw new Error('Lovable AI is not allowed. Assign this agent its own AI connection.');
  return live;
}

/** The enabled Azure connection: the single backup for every agent. Never the Lovable AI. */
async function azureBackup(): Promise<AgentConfiguration | null> {
  const { data } = await db.from('ai_provider_accounts').select('id,deployment').eq('provider', 'azure').eq('enabled', true).order('updated_at', { ascending: false }).limit(1);
  const a = data?.[0];
  if (!a?.deployment) return null;
  return { ...configurationSchema.parse({ provider: 'azure', model: a.deployment, credential: `account:${a.id}`, temperature: null, maxOutputTokens: 4096, timeoutSeconds: 60, retries: 0, fallbackModel: '', executionLimit: 100, tokenLimit: 100000, tools: [], sourceIds: [] }) };
}

async function runOn(c: AgentConfiguration, messages: { role: 'system' | 'user' | 'assistant'; content: string }[], opts: { signal?: AbortSignal; maxTokens?: number; schema?: unknown }) {
  const { resolveModel } = await import('./agent-execution.server');
  const { model } = await resolveModel(c, { openai: process.env['OPENAI_API_KEY'], anthropic: process.env['ANTHROPIC_API_KEY'], google: process.env['GOOGLE_API_KEY'] });
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n') + (opts.schema ? `\nReturn JSON only, matching this exact schema: ${JSON.stringify(opts.schema)}` : '');
  const rest = messages.filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role !== 'system');
  const r = await generateText({ model, system, messages: rest, abortSignal: opts.signal ?? AbortSignal.timeout(Math.min(c.timeoutSeconds, 30) * 1000), maxOutputTokens: opts.maxTokens ?? c.maxOutputTokens, maxRetries: 0, ...(c.temperature === null ? {} : { temperature: c.temperature }) });
  if (!r.text.trim()) throw new Error('empty response');
  const text = opts.schema ? r.text.replace(/^```(?:json)?\s*|\s*```$/g, '') : r.text;
  return { text, model: `${c.provider}:${r.response.modelId ?? c.model}`, provider: c.provider, usage: { input: r.usage.inputTokens ?? null, output: r.usage.outputTokens ?? null, cached: null } };
}

/** When many managers talk at once the connection may be busy: wait briefly and try again instead of failing. */
async function runOnPatient(c: AgentConfiguration, messages: Parameters<typeof runOn>[1], opts: Parameters<typeof runOn>[2]) {
  for (let attempt = 0; ; attempt++) {
    try { return await runOn(c, messages, opts); }
    catch (e) {
      if (attempt >= 3 || !isBusy(e) || opts.signal?.aborted) throw e;
      await new Promise(r => setTimeout(r, 800 * 2 ** attempt + Math.random() * 600));
      if (opts.signal?.aborted) throw e;
    }
  }
}

/** Runs on the agent's assigned connection; if that fails (or none is assigned), the Azure connection is the backup. Lovable AI is never used. */
export async function callAssigned(agent: string, messages: { role: 'system' | 'user' | 'assistant'; content: string }[], opts: { signal?: AbortSignal; maxTokens?: number; schema?: unknown } = {}) {
  let primary: AgentConfiguration | null = null;
  try { primary = (await assignedConnection(agent)).config; } catch { primary = null; }
  try {
    if (!primary) throw new Error('No AI connection is assigned to this agent.');
    return await runOnPatient(primary, messages, opts);
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    const backup = await azureBackup();
    if (!backup) throw e;
    // Same Azure account: one more try covers a passing hiccup.
    return await runOnPatient(primary?.credential === backup.credential ? primary : backup, messages, { ...opts, signal: opts.signal ?? AbortSignal.timeout(30000) });
  }
}
