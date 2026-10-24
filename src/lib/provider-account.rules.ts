import { z } from 'zod';
export const providerAccountSchema = z.object({
  id: z.string().uuid().optional(), provider: z.enum(['openai','anthropic','google']),
  label: z.string().trim().min(1).max(120), accountType: z.enum(['personal','business']),
  apiKey: z.string().trim().min(1).max(4096).optional(),
}).strict();
export function assertAccountProvider(expected: string, actual: string, enabled: boolean) {
  if (!enabled) throw new Error('This provider account is disabled.');
  if (expected !== actual) throw new Error('Account does not match the selected provider.');
}
export function safeAccount(row: { id:string; provider:string; label:string; account_type:string; enabled:boolean }) {
  return { id: `account:${row.id}`, provider: row.provider, label: `${row.label} · ${row.account_type === 'business' ? 'Business' : 'Personal'}`, configured: row.enabled, accountType: row.account_type, managed: true };
}