import { z } from 'zod';
/** Azure endpoints must be HTTPS hosts on Azure-owned domains (prevents sending keys elsewhere). */
export function isAllowedAzureEndpoint(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && /(^|\.)(openai\.azure\.com|services\.ai\.azure\.com|cognitiveservices\.azure\.com|azure-api\.net|models\.ai\.azure\.com|inference\.ai\.azure\.com)$/i.test(u.hostname) && !u.username && !u.password;
  } catch { return false; }
}
export const providerAccountSchema = z.object({
  id: z.string().uuid().optional(), provider: z.enum(['openai','anthropic','google','azure']),
  label: z.string().trim().min(1).max(120), accountType: z.enum(['personal','business']),
  apiKey: z.string().trim().min(1).max(4096).optional(),
  endpoint: z.string().trim().max(500).optional(),
  deployment: z.string().trim().regex(/^[A-Za-z0-9._-]{1,120}$/, 'Deployment names use letters, numbers, dots, dashes or underscores.').optional(),
  apiVersion: z.string().trim().regex(/^(v1|\d{4}-\d{2}-\d{2}(-preview)?)$/, 'Use v1 or a date like 2024-10-21.').optional(),
}).strict().superRefine((v, ctx) => {
  if (v.provider !== 'azure') return;
  if (!v.endpoint || !isAllowedAzureEndpoint(v.endpoint)) ctx.addIssue({ code: 'custom', path: ['endpoint'], message: 'Enter the https Azure endpoint from your sandbox guide (…azure.com).' });
  if (!v.deployment) ctx.addIssue({ code: 'custom', path: ['deployment'], message: 'Enter the deployment (model) name assigned to your group.' });
});
/** Builds the OpenAI-compatible base URL and query for an Azure OpenAI / AI Foundry resource. */
export function azureTarget(endpoint: string, deployment: string, apiVersion?: string | null) {
  const base = endpoint.trim().replace(/\/+$/, '');
  const version = apiVersion && apiVersion !== 'v1' ? apiVersion : null;
  if (/\/openai\/deployments\/[^/]+$/i.test(base) || /\/openai\/v1$/i.test(base) || /\/models$/i.test(base)) return { baseURL: base, query: version ? { 'api-version': version } : {} };
  if (version) return { baseURL: `${base}/openai/deployments/${encodeURIComponent(deployment)}`, query: { 'api-version': version } };
  return { baseURL: `${base}/openai/v1`, query: {} as Record<string, string> };
}
export function assertAccountProvider(expected: string, actual: string, enabled: boolean) {
  if (!enabled) throw new Error('This provider account is disabled.');
  if (expected !== actual) throw new Error('Account does not match the selected provider.');
}
export function safeAccount(row: { id:string; provider:string; label:string; account_type:string; enabled:boolean; endpoint?:string|null; deployment?:string|null; api_version?:string|null; last_test_ok?:boolean|null; last_test_at?:string|null }) {
  return { id: `account:${row.id}`, provider: row.provider, label: `${row.label} · ${row.account_type === 'business' ? 'Business' : 'Personal'}`, configured: row.enabled, accountType: row.account_type, managed: true,
    endpoint: row.endpoint ?? null, deployment: row.deployment ?? null, apiVersion: row.api_version ?? null, lastTestOk: row.last_test_ok ?? null, lastTestAt: row.last_test_at ?? null };
}/** Built-in connections come from project settings and cannot be edited or deleted in the app. */
export function visibleConnections<T extends { id: string; configured: boolean; managed?: boolean }>(items: T[]) {
  return items.filter(c => c.managed || c.id === 'lovable' || c.configured);
}
/** Names of agents whose currently published configuration still uses the account. */
export function agentsUsingAccount(accountId: string, published: { agentName: string; credential: unknown }[]) {
  return published.filter(p => p.credential === `account:${accountId}`).map(p => p.agentName);
}
