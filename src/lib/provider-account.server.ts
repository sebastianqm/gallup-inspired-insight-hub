import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { audit } from './agent-management.server';
import { assertAccountProvider, safeAccount, providerAccountSchema, agentsUsingAccount } from './provider-account.rules';
import type { AgentConfiguration } from './agent-management.rules';
function vaultKey() {
  const secret = process.env['AI_PROVIDER_VAULT_SECRET'];
  if (!secret) throw new Error('Provider account encryption is not configured.');
  return createHash('sha256').update(secret).digest();
}
export function encryptProviderKey(value:string, scope:string) {
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',vaultKey(),iv);
  cipher.setAAD(Buffer.from(scope));
  const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64');
}
export function decryptProviderKey(value:string, scope:string) {
  const bytes=Buffer.from(value,'base64'), decipher=createDecipheriv('aes-256-gcm',vaultKey(),bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(scope));decipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');
}
export async function listProviderAccounts() {
  const {data,error}=await db.from('ai_provider_accounts').select('id,provider,label,account_type,enabled').order('created_at');
  if(error)throw new Error('Could not load provider accounts.');
  return (data ?? []).map(safeAccount);
}
export async function saveProviderAccount(actor:string,input:unknown) {
  const v=providerAccountSchema.parse(input);
  const id=v.id ?? crypto.randomUUID();
  if(v.id) {
    const {data,error}=await db.from('ai_provider_accounts').select('id,provider').eq('id',id).single();
    if(error||!data)throw new Error('Account not found.');
    if(data.provider!==v.provider)throw new Error('Create a separate account to change provider.');
  } else if(!v.apiKey) throw new Error('A new account requires an API key.');
  const metadata={provider:v.provider,label:v.label,account_type:v.accountType,updated_by:actor,updated_at:new Date().toISOString()};
  const encrypted=v.apiKey ? {credential_ciphertext:encryptProviderKey(v.apiKey,`${id}:${v.provider}`)} : {};
  const r=v.id ? await db.from('ai_provider_accounts').update({...metadata,...encrypted}).eq('id',id) : await db.from('ai_provider_accounts').insert({id,...metadata,...encrypted,created_by:actor,credential_ciphertext:encrypted.credential_ciphertext ?? ''});
  if(r.error)throw new Error('Could not save provider account.');
  await audit(actor,null,v.id?'provider_account_updated':'provider_account_created',{accountId:id,provider:v.provider,accountType:v.accountType,credentialReplaced:!!v.apiKey});
  return {saved:true};
}
export async function setProviderAccountEnabled(actor:string,id:string,enabled:boolean) {
  const {data,error}=await db.from('ai_provider_accounts').update({enabled,updated_by:actor,updated_at:new Date().toISOString()}).eq('id',id).select('id').single();
  if(error||!data)throw new Error('Account not found.');
  await audit(actor,null,'provider_account_status',{accountId:id,enabled});return {saved:true};
}
export async function resolveProviderCredential(config:AgentConfiguration) {
  if(config.credential.startsWith('account:')) {
    const id=config.credential.slice(8);
    const {data,error}=await db.from('ai_provider_accounts').select('provider,enabled,credential_ciphertext').eq('id',id).single();
    if(error||!data)throw new Error('Provider account unavailable. Imported accounts must be reconnected locally.');
    assertAccountProvider(config.provider,data.provider,data.enabled);
    return decryptProviderKey(data.credential_ciphertext,`${id}:${data.provider}`);
  }
  const name=config.credential==='lovable'?'LOVABLE_API_KEY':config.provider==='openai'?'OPENAI_API_KEY':config.provider==='anthropic'?'ANTHROPIC_API_KEY':'GOOGLE_API_KEY';
  const value=process.env[name];if(!value)throw new Error('Selected provider credential is not configured.');return value;
}export async function deleteProviderAccount(actor:string,id:string) {
  const {data:row,error}=await db.from('ai_provider_accounts').select('id,provider,label').eq('id',id).single();
  if(error||!row)throw new Error('Account not found.');
  const pubs=await db.from('ai_agent_events').select('agent_id,version_id').eq('kind','publish').order('id',{ascending:false}).limit(5000);
  if(pubs.error)throw new Error('Could not verify which agents use this account.');
  const latest=new Map<string,string>();for(const p of pubs.data ?? []) if(p.version_id&&!latest.has(p.agent_id)) latest.set(p.agent_id,p.version_id);
  const ids=[...latest.values()];
  const [versions,agents]=ids.length?await Promise.all([db.from('ai_agent_versions').select('id,agent_id,content').in('id',ids),db.from('ai_agents').select('id,name').in('id',[...latest.keys()])]):[{data:[],error:null},{data:[],error:null}];
  if(versions.error||agents.error)throw new Error('Could not verify which agents use this account.');
  const names=new Map((agents.data ?? []).map(a=>[a.id,a.name]));
  const inUse=agentsUsingAccount(id,(versions.data ?? []).map(v=>({agentName:names.get(v.agent_id) ?? 'Agent',credential:(v.content as {credential?:unknown}|null)?.credential})));
  if(inUse.length)throw new Error(`This account is used by the published configuration of: ${inUse.join(', ')}. Publish another credential first.`);
  const del=await db.from('ai_provider_accounts').delete().eq('id',id);
  if(del.error)throw new Error('Could not delete provider account.');
  await audit(actor,null,'provider_account_deleted',{accountId:id,provider:row.provider,label:row.label});
  return {deleted:true};
}
