export const HR_ACTIONS = ["plan_reviewed", "progress_checked", "nudge_sent", "followup_reviewed", "support_offered"] as const;
export function canReviewPlan(p: { status: string; is_simulated?: boolean }) {
  return !p.is_simulated && !["completed", "removed"].includes(p.status);
}
export function visibleFollowup<T extends { comparable: boolean; n_baseline: number | null; n_pulse: number | null; baseline_score: number | null; pulse_score: number | null; delta: number | null; reference_wave_score: number | null; reference_delta: number | null }>(f: T | null) {
  if (!f) return null;
  const safe = f.comparable && Number(f.n_baseline ?? 0) >= 5 && Number(f.n_pulse ?? 0) >= 5;
  return safe ? f : { ...f, comparable: false, baseline_score: null, pulse_score: null, delta: null, reference_wave_score: null, reference_delta: null };
}
export function validateEscalation(action: string, detail: string) {
  if ((action === "escalation_received" || action === "escalation_declined") && !detail.trim()) throw new Error("An item or reason is required.");
}
export function simulatedSequenceValid(p: { focus_item: string | null; size_exception: boolean; plan_blocks: { block_id: string; replaced_by_block_id: string | null; position: number; decision: string }[] }, blocks: { block_id: string; q12_item: string; status: string }[], edges: { from_block_id: string; to_block_id: string }[]) {
  const seq = [...p.plan_blocks].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position).map(b => b.replaced_by_block_id ?? b.block_id);
  return ((seq.length >= 1 && seq.length <= 3) || (seq.length === 5 && p.size_exception)) && new Set(seq).size === seq.length &&
    blocks.find(b => b.block_id === seq[0])?.q12_item === p.focus_item && seq.every((id, i) => blocks.some(b => b.block_id === id && b.status === "active") && (i === 0 || seq.slice(0, i).some(prior => edges.some(e => e.from_block_id === prior && e.to_block_id === id))));
}