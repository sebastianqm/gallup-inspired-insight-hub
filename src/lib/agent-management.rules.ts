import { z } from 'zod';

export const modelCatalog = {
  openai: ['openai/gpt-6-astra', 'openai/chat-latest'],
  anthropic: ['anthropic/claude-sonnet-5', 'anthropic/claude-haiku-4-5'],
  google: ['google/gemini-3.8-flash'],
  azure: [] as string[],
} as const;
export const defaultModelFor = (p: 'openai'|'anthropic'|'google') => modelCatalog[p][0];
export const configurationSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'google', 'azure']), model: z.string().min(1).max(120),
  credential: z.union([z.enum(['lovable', 'openai-primary', 'anthropic-primary', 'google-primary']), z.string().regex(/^account:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)]),
  temperature: z.number().min(0).max(1).nullable().default(null),
  maxOutputTokens: z.number().int().min(512).max(16000).default(4096),
  timeoutSeconds: z.number().int().min(10).max(300).default(120),
  retries: z.literal(0).default(0), fallbackModel: z.literal('').default(''),
  executionLimit: z.number().int().min(1).max(10000).default(100),
  tokenLimit: z.number().int().min(4096).max(10000000).default(100000),
  tools: z.array(z.enum(['approved_sources'])).max(1).default([]),
  sourceIds: z.array(z.string().regex(/^SRC_[A-Za-z0-9_]+$/)).max(50).default([]),
}).strict();
export type AgentConfiguration = z.infer<typeof configurationSchema>;
export const defaultConfiguration: AgentConfiguration = { provider: 'openai', model: 'openai/gpt-6-astra', credential: 'lovable', temperature: null, maxOutputTokens: 4096, timeoutSeconds: 120, retries: 0, fallbackModel: '', executionLimit: 100, tokenLimit: 100000, tools: [], sourceIds: [] };
export const promptSchema = z.object({ system: z.string().min(1).max(30000), developer: z.string().max(10000).default(''), templates: z.string().max(10000).default('') }).strict();
export const agentSchema = z.object({ identifier: z.string().regex(/^[a-z][a-z0-9_-]{2,63}$/), name: z.string().trim().min(1).max(120), description: z.string().max(2000).default(''), responsibilities: z.string().max(3000).default(''), retentionDays: z.number().int().min(1).max(3650).default(90) }).strict();
export function validateCapabilities(config: AgentConfiguration) {
  if (config.provider === 'azure') {
    if (!config.credential.startsWith('account:')) throw new Error('Azure needs a saved Azure connection.');
    if (!/^[A-Za-z0-9._-]{1,120}$/.test(config.model)) throw new Error('Use the Azure deployment name as the model.');
    return config;
  }
  const models: readonly string[] = modelCatalog[config.provider];
  if (!models.includes(config.model)) throw new Error('Choose a supported model for this provider.');
  if (config.credential !== 'lovable' && !config.credential.startsWith('account:') && config.credential !== `${config.provider}-primary`) throw new Error('Credential does not match the selected provider.');
  if (config.provider === 'openai' && config.temperature !== null) throw new Error('Temperature is not supported by this OpenAI configuration.');
  return config;
}
export function ensureOwned(owner: string, actor: string) { if (owner !== actor) throw new Error('History belongs to another user.'); }
export function assertNoSecrets(value: unknown) {
  const text = JSON.stringify(value);
  if (/(?:sk-(?:ant-)?[a-zA-Z0-9_-]{16,}|AIza[\w-]{20,}|Bearer\s+[\w.-]+|eyJ[\w-]{12,}\.[\w-]+\.[\w-]+)/i.test(text)) throw new Error('Potential credential detected. Remove secrets before saving or exporting.');
  const walk = (v: unknown): void => { if (!v || typeof v !== 'object') return; for (const [k, item] of Object.entries(v)) { if (/^(api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret|authorization)$/i.test(k)) throw new Error('Secret fields are not permitted.'); walk(item); } };
  walk(value);
}
export function validateArchivePath(path: string) {
  if (!path.startsWith('agent-export/') || path.includes('..') || path.includes('\\') || path.includes('\0') || path.startsWith('/')) throw new Error('Unsafe archive path.');
}
export type HistoricalEvent = { id: number; kind: string; payload: Record<string, unknown>; conversation_id?: string | null; execution_id?: string | null; created_at: string };
export function visibleEvents<T extends HistoricalEvent>(events: T[]) {
  const redacted = new Set(events.filter(e => e.kind === 'redaction').map(e => Number(e.payload['eventId'])));
  return events.map(e => redacted.has(e.id) ? { ...e, payload: { redacted: true } } : e);
}
export function promptDiff(previous: string, next: string) {
  const before = previous.split('\n'); const after = next.split('\n');
  return Array.from({ length: Math.max(before.length, after.length) }, (_, i) => ({ before: before[i] ?? '', after: after[i] ?? '', changed: before[i] !== after[i] }));
}
export async function checksum(text: string | Uint8Array) {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : Uint8Array.from(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}
export const packageSchema = z.object({ schemaVersion: z.literal(1), agent: agentSchema, configurations: z.array(z.object({ version: z.number().int().positive(), content: configurationSchema, notes: z.string() })).min(1).max(100), prompts: z.array(z.object({ version: z.number().int().positive(), content: promptSchema, notes: z.string() })).min(1).max(100), conversations: z.array(z.object({ id: z.string().uuid(), title: z.string(), created_at: z.string() })).max(1000), events: z.array(z.object({ id: z.number(), kind: z.string(), conversation_id: z.string().uuid().nullable(), execution_id: z.string().uuid().nullable(), version_id: z.string().uuid().nullable(), payload: z.record(z.string(),z.unknown()), created_at: z.string() })).max(10000), memory: z.array(z.object({ id: z.string().uuid(), conversation_id: z.string().uuid().nullable(), source_event_id: z.number(), kind: z.string(), content: z.string(), confidence: z.string(), created_at: z.string() })).max(1000), versionMap: z.record(z.string(), z.object({ kind: z.enum(['prompt','configuration']), version: z.number() })), exportedAt: z.string(), ownerId: z.string().uuid() }).strict();
export type AgentPackage = z.infer<typeof packageSchema>;
export function validateRelationships(pkg: AgentPackage) {
  const conversations = new Set(pkg.conversations.map(c => c.id)); const events = new Set(pkg.events.map(e => e.id));
  for (const e of pkg.events) { if (e.conversation_id && !conversations.has(e.conversation_id)) throw new Error('Missing conversation relationship.'); if (e.version_id && !pkg.versionMap[e.version_id]) throw new Error('Missing prompt/configuration relationship.'); }
  for (const m of pkg.memory) { if (!events.has(m.source_event_id)) throw new Error('Missing memory source.'); if (m.conversation_id && !conversations.has(m.conversation_id)) throw new Error('Missing memory conversation.'); }
  assertNoSecrets(pkg); return pkg;
}