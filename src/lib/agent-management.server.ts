import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { configurationSchema, promptSchema, agentSchema, defaultConfiguration, validateCapabilities, assertNoSecrets, checksum, ensureOwned, visibleEvents, type AgentConfiguration } from './agent-management.rules';
import { builtinCatalog } from './agent-builtin-catalog.server';
import type { Json } from '@/integrations/supabase/types';

export type AgentRow = Awaited<ReturnType<typeof listAgents>>[number];
export async function listAgents() {
  const { data, error } = await db.from('ai_agents').select('*').order('name');
  if (error) throw new Error('Could not load agent registry.');
  return data ?? [];
}
export async function agentRecord(id: string) {
  const { data, error } = await db.from('ai_agents').select('*').eq('id', id).single();
  if (error || !data) throw new Error('Agent not found.');
  return data;
}
export async function audit(actor: string, id: string | null, action: string, detail: Json = {}) {
  const { error } = await db.from('ai_agent_audit').insert({ actor_id: actor, agent_id: id, action, detail: detail as never });
  if (error) throw new Error('Audit could not be recorded.');
}
export async function adminChange(actor: string, id: string | null, action: string, payload: unknown) {
  assertNoSecrets(payload);
  const { data, error } = await db.rpc('ai_agent_admin_change', { p_actor: actor, p_agent: id ?? '', p_action: action, p_data: payload as Json });
  if (error) throw new Error('Agent change could not be saved. Check its identifier and values.');
  return data as { agentId: string; versionId?: string };
}
export async function createAgent(actor: string, input: unknown) {
  const draft = agentSchema.parse(input);
  // PostgreSQL accepts SQL NULL for creation; the generated argument type is non-nullable.
  const { data, error } = await db.rpc('ai_agent_admin_change', { p_actor: actor, p_agent: '00000000-0000-0000-0000-000000000000', p_action: 'create', p_data: draft });
  if (error) throw new Error('Could not create agent. The identifier must be unique.');
  const result = data as { agentId: string };
  await saveVersion(actor,result.agentId,'configuration',defaultConfiguration,'Initial testing configuration');
  await saveVersion(actor,result.agentId,'prompt',{system:'You are a HuddleUp assistant. Use only supplied approved context. Never invent engagement results or evidence. Never identify individual survey respondents. No medical, legal or disciplinary advice.',developer:'',templates:''},'Initial draft');
  return result;
}
export async function saveVersion(actor: string,id: string,kind: 'prompt'|'configuration',input: unknown,notes: string) {
  const content = kind === 'prompt' ? promptSchema.parse(input) : validateCapabilities(configurationSchema.parse(input));
  assertNoSecrets(content);
  return adminChange(actor,id,kind,{content,notes,checksum:await checksum(JSON.stringify(content))});
}
export async function appendEvent(actor: string,id: string,kind: string,payload: Record<string,Json|undefined>,opts: {conversationId?:string;executionId?:string;versionId?:string;key?:string}={}) {
  assertNoSecrets(payload);
  const { data, error } = await db.from('ai_agent_events').insert({agent_id:id,owner_id:actor,kind,payload:payload as never,conversation_id:opts.conversationId ?? null,execution_id:opts.executionId ?? null,version_id:opts.versionId ?? null,idempotency_key:opts.key ?? crypto.randomUUID()}).select().single();
  if(error) throw new Error('Could not persist the agent event.');
  return data;
}
export async function details(actor: string,id: string) {
  const agent=await agentRecord(id);
  const [versions, ownEvents, publication,conversations,memory,jobs,changes] = await Promise.all([
    db.from('ai_agent_versions').select('*').eq('agent_id',id).order('version',{ascending:false}),
    db.from('ai_agent_events').select('*').eq('agent_id',id).eq('owner_id',actor).order('id').limit(10001),
    db.from('ai_agent_events').select('id,version_id,payload,created_at').eq('agent_id',id).eq('kind','publish').order('id',{ascending:false}).limit(1000),
    db.from('ai_agent_conversations').select('*').eq('agent_id',id).eq('owner_id',actor).order('created_at',{ascending:false}).limit(1001),
    db.from('ai_agent_memory').select('*').eq('agent_id',id).eq('owner_id',actor).order('created_at',{ascending:false}).limit(1001),
    db.from('ai_agent_jobs').select('*').eq('agent_id',id).eq('owner_id',actor).order('created_at',{ascending:false}).limit(100),
    db.from('ai_agent_audit').select('*').eq('agent_id',id).order('id',{ascending:false}).limit(200),
  ]);
  if ([versions,ownEvents,publication,conversations,memory,jobs,changes].some(r=>r.error)) throw new Error('Could not load agent details.');
  if((ownEvents.data?.length ?? 0)>10000 || (memory.data?.length ?? 0)>1000 || (conversations.data?.length ?? 0)>1000) throw new Error('History exceeds the bounded console limit. Use a narrower export scope.');
  const events = visibleEvents((ownEvents.data ?? []).map(e=>({...e,payload:e.payload as Record<string,Json>}))).map(e=>({...e,payload:e.payload as Record<string,Json>}));
  const removed=new Set(events.filter(e=>['memory_invalidated','memory_redacted'].includes(e.kind)).map(e=>String(e.payload['memoryId'])));
  return {agent,versions:versions.data ?? [],publications:publication.data ?? [],events,conversations:conversations.data ?? [],memory:(memory.data ?? []).map(m=>removed.has(m.id)?{...m,content:'[Invalidated or redacted]',confidence:'invalidated'}:m),jobs:jobs.data ?? [],audit:changes.data ?? []};
}
export async function initializeBuiltins(actor:string) {
  for(const item of builtinCatalog) {
    const existing=await db.from('ai_agents').select('id').eq('identifier',`huddleup-${item.key}`).maybeSingle();
    if(existing.error) throw new Error('Could not verify the production agent registry.');
    if(existing.data) continue;
    const created=await adminChange(actor,'00000000-0000-0000-0000-000000000000','create',{identifier:`huddleup-${item.key}`,name:item.name,description:'Production template snapshot. Sandbox changes do not change live manager agents.',responsibilities:item.key,builtinKey:item.key});
    await saveVersion(actor,created.agentId,'prompt',{system:item.system,developer:'',templates:''},'Snapshot of current production template; safety logic remains in production code');
    await saveVersion(actor,created.agentId,'configuration',item.key==='orchestrator'?{...defaultConfiguration,provider:'anthropic',model:'anthropic/claude-haiku-4-5'}:defaultConfiguration,'Current gateway model snapshot, testing only');
  }
}
export async function cloneAgent(actor:string,id:string,identifier:string) {
  const d=await details(actor,id);
  const out=await createAgent(actor,{identifier,name:`${d.agent.name} copy`,description:d.agent.description,responsibilities:d.agent.responsibilities,retentionDays:d.agent.retention_days});
  for(const kind of ['prompt','configuration'] as const) {const v=d.versions.find(v=>v.kind===kind);if(v) await saveVersion(actor,out.agentId,kind,v.content,'Cloned as a testing draft');}
  await audit(actor,out.agentId,'clone',{sourceAgentId:id});return out;
}
export async function memoryAction(actor:string,id:string,action:'add'|'invalidate'|'redact'|'rebuild'|'retention',input:{sourceEventId?:number|undefined;content?:string|undefined;memoryId?:string|undefined;days?:number|undefined}) {
  await agentRecord(id);
  if(action==='add') {
    const e=await db.from('ai_agent_events').select('*').eq('id',input.sourceEventId ?? 0).eq('agent_id',id).eq('owner_id',actor).single();
    if(e.error || !e.data) throw new Error('Select one of your own history events as the memory source.');
    assertNoSecrets(input.content);
    const {error}=await db.from('ai_agent_memory').insert({agent_id:id,owner_id:actor,source_event_id:e.data.id,conversation_id:e.data.conversation_id,content:input.content ?? '',confidence:'unverified'});
    if(error) throw new Error('Could not save memory.');
  } else if(action==='invalidate' || action==='redact') {
    const m=await db.from('ai_agent_memory').select('*').eq('id',input.memoryId ?? '').eq('agent_id',id).single();
    if(m.error || !m.data) throw new Error('Memory not found.');ensureOwned(m.data.owner_id,actor);
    await appendEvent(actor,id,action==='redact'?'memory_redacted':'memory_invalidated',{memoryId:m.data.id});
    if(action==='redact') { const r=await db.from('ai_agent_memory').update({content:'[Redacted]'}).eq('id',m.data.id).eq('owner_id',actor);if(r.error) throw new Error('Could not redact memory.'); }
  } else if(action==='rebuild') {
    const {error}=await db.rpc('ai_agent_rebuild_memory_index',{p_actor:actor});if(error) throw new Error('Index rebuild failed.');
  } else {
    const days=input.days ?? 90;
    const d=await details(actor,id);const cutoff=Date.now()-days*86400000;
    for(const e of d.events.filter(e=>['user_message','assistant_message'].includes(e.kind)&&!e.payload['redacted']&&new Date(e.created_at).getTime()<cutoff)) await appendEvent(actor,id,'redaction',{eventId:e.id,reason:'retention'});
    for(const m of d.memory.filter(m=>m.confidence!=='invalidated'&&new Date(m.created_at).getTime()<cutoff)) await memoryAction(actor,id,'redact',{memoryId:m.id});
  }
  await audit(actor,id,`memory_${action}`,{memoryId:input.memoryId ?? null,sourceEventId:input.sourceEventId ?? null});
}
export async function redactEvent(actor:string,id:string,eventId:number) {
  const e=await db.from('ai_agent_events').select('*').eq('id',eventId).eq('agent_id',id).single();
  if(e.error || !e.data) throw new Error('Event not found.');ensureOwned(e.data.owner_id,actor);
  if(!['user_message','assistant_message','execution_completed'].includes(e.data.kind))throw new Error('This event cannot be redacted.');
  await appendEvent(actor,id,'redaction',{eventId,reason:'developer_requested'});await audit(actor,id,'history_redacted',{eventId});
}
export type CredentialState={id:string;label:string;configured:boolean;provider?:string;accountType?:string;managed?:boolean};
export async function overview(actor:string,credentials:CredentialState[]) {
  const [agents,usage,changes,sources]=await Promise.all([listAgents(),db.from('agent_usage').select('agent,status,input_tokens,output_tokens,cost,currency,provider,model,created_at').gte('created_at',new Date(Date.now()-30*86400000).toISOString()).limit(1000),db.from('ai_agent_audit').select('*').order('id',{ascending:false}).limit(100),db.from('sources').select('source_id,citation').limit(100)]);
  const events=await db.from('ai_agent_events').select('agent_id,kind,payload,created_at').eq('owner_id',actor).in('kind',['execution_completed','execution_failed']).limit(10000);
  const versions=await db.from('ai_agent_versions').select('id,agent_id,kind,version,content').order('version',{ascending:false});
  if(usage.error||changes.error||sources.error||events.error||versions.error)throw new Error('Could not read overview.');
  return {agents,usage:usage.data ?? [],audit:changes.data ?? [],events:events.data ?? [],versions:versions.data ?? [],credentials,sources:sources.data ?? [],backup:{inventoryVerified:false,restoreVerified:false,documentedFrequency:'Daily',storageIncluded:false}};
}
