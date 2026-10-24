export const DEFAULT_TRIAL_DAYS = 84;
export type MatureBlock = { block_id: string; status: string; maturity?: string; trial_ends_at?: string | null };
export function availableBlock(b: MatureBlock, now: number) {
  return b.status === "active" && (b.maturity !== "trial" || (b.trial_ends_at != null && Date.parse(b.trial_ends_at) > now));
}
export function maturityLabel(b: MatureBlock, now: number) {
  if (b.maturity === "trial" && !availableBlock(b, now)) return "Ready for decision";
  return ({ established: "Established · active", trial: "Trial · active", ready: "Ready for decision", inactive: "Inactive", draft: "Draft" } as Record<string, string>)[b.maturity ?? "draft"] ?? "Draft";
}
export function rankPortfolio<T extends { block_id: string; observations: number; avg_delta: number | null }>(rows: T[]) {
  return [...rows].sort((a, b) => (b.avg_delta ?? -Infinity) - (a.avg_delta ?? -Infinity) || b.observations - a.observations || a.block_id.localeCompare(b.block_id));
}
export function selectionWithinLimit(ids: string[], limit = 20) { return new Set(ids).size === ids.length && ids.length <= limit; }