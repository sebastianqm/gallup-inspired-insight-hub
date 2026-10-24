export type LearningProposal = { q12_item: string; name: string; actor: string | null; objective: string | null; instructions: string | null; duration_minutes: number | null; cadence: string | null; measurement: string | null; risk_notes: string | null; engagement_need: string | null };
export type BlockFeedback = { id: string; block_id: string; decision: "approve" | "reject"; proposal: LearningProposal };
const fields = ["q12_item", "name", "actor", "objective", "instructions", "duration_minutes", "cadence", "measurement", "risk_notes", "engagement_need"] as const;
export function learningSnapshot(input: LearningProposal): LearningProposal {
  return Object.fromEntries(fields.map(key => [key, input[key] ?? null])) as LearningProposal;
}
export function sameLearningVersion(a: LearningProposal, b: LearningProposal) {
  return fields.every(key => (a[key] ?? null) === (b[key] ?? null));
}
export function learnedDecision(reviewed: boolean, area: string, equivalentIds: string[], feedback: BlockFeedback[], active: number, limit: number, blockedSimilarity: boolean) {
  if (!reviewed || !equivalentIds.length) return null;
  const selected = feedback.filter(f => equivalentIds.includes(f.id));
  if (selected.length !== new Set(equivalentIds).size || selected.some(f => f.proposal.q12_item !== area)) return null;
  const decisions = new Set(selected.map(f => f.decision));
  if (decisions.size !== 1) return null;
  if (decisions.has("reject")) return "auto_rejected";
  return !blockedSimilarity && active < limit ? "auto_approved" : "pending";
}