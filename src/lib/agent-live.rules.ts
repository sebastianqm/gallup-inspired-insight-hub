export type TokenRow = { agent: string; input_tokens: number | null; output_tokens: number | null; cached_tokens: number | null; status: string; created_at: string; model: string | null };
export function summarizeAgentTokens(rows: TokenRow[], key: string) {
  const selected = rows.filter(r => r.agent === key);
  return {
    calls: selected.length,
    input: selected.reduce((n,r) => n + (r.input_tokens ?? 0),0),
    output: selected.reduce((n,r) => n + (r.output_tokens ?? 0),0),
    cached: selected.reduce((n,r) => n + (r.cached_tokens ?? 0),0),
    total: selected.reduce((n,r) => n + (r.input_tokens ?? 0) + (r.output_tokens ?? 0),0),
    unreported: selected.filter(r => r.input_tokens === null || r.output_tokens === null).length,
    failed: selected.filter(r => r.status === 'failed').length,
    lastModel: [...selected].reverse().find(r => r.status === 'completed' && r.model)?.model ?? null,
  };
}
export function effectiveAgentMode(configured: 'builtin' | 'custom', hasLiveVersion: boolean) {
  return { mode: configured === 'custom' && hasLiveVersion ? 'deployed' as const : 'default' as const, unavailableDeployment: configured === 'custom' && !hasLiveVersion };
}