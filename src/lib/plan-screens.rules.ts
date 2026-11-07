import { canStartBlock, reachable, type Block, type Edge } from "./engine";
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
export function simulatedSequenceValid(p: { focus_item: string | null; size_exception: boolean; plan_blocks: { block_id: string; replaced_by_block_id: string | null; position: number; decision: string }[] }, blocks: Block[], edges: Edge[]) {
  const seq = [...p.plan_blocks].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position).map(b => b.replaced_by_block_id ?? b.block_id);
  return ((seq.length >= 1 && seq.length <= 3) || (seq.length === 5 && p.size_exception)) && new Set(seq).size === seq.length &&
    seq.every((id, i) => {
      const b = blocks.find(b => b.block_id === id);
      return b?.status === "active" && (i === 0 ? canStartBlock(b, { focusItem: p.focus_item ?? "", respondents: 5, headcount: 5, suppressed: false }) : reachable(edges, seq.slice(0, i), id));
    });
}

export function teamRanPlan(p: { status: string; accepted_at: string | null }) {
  return ["accepted", "in_progress", "completed"].includes(p.status) || (p.status === "removed" && p.accepted_at !== null);
}
export function closureAudit<T extends { plan_id: string; closed_at: string | null; plan_followups: unknown; outcomes: unknown[] }>(plans: T[]) {
  const closed = plans.filter(p => p.closed_at !== null);
  return { closed, older: plans.filter(p => p.closed_at === null), invalid: closed.filter(p => !p.plan_followups || p.outcomes.length !== 1) };
}
type EscalationAction = { id: string; plan_id: string; action: string; detail: string | null; created_at: string };
function escalationDetail(detail: string | null): { escalation_id?: string | undefined; item: string; reason: string } {
  try {
    const value: unknown = JSON.parse(detail ?? "");
    if (value && typeof value === "object") {
      const v = value as Record<string, unknown>;
      return { escalation_id: typeof v["escalation_id"] === "string" ? v["escalation_id"] : undefined, item: typeof v["item"] === "string" ? v["item"] : "", reason: typeof v["reason"] === "string" ? v["reason"] : "" };
    }
  } catch { /* Legacy received items are plain text. */ }
  return { item: detail ?? "", reason: detail ?? "" };
}
/** Pair each received barrier with its latest answer; encoded details never reach presentation. */
export function escalationSummaries<T extends EscalationAction>(actions: T[]) {
  return actions.filter(a => a.action === "escalation_received").map(a => {
    const answer = actions.filter(r => r.plan_id === a.plan_id && ["escalation_resolved", "escalation_declined"].includes(r.action) && escalationDetail(r.detail).escalation_id === a.id).sort((a,b) => b.created_at.localeCompare(a.created_at))[0];
    const { detail: _detail, ...identity } = a;
    return { ...identity, item: escalationDetail(a.detail).item, status: answer ? answer.action === "escalation_resolved" ? "Resolved" : "Declined" : "Waiting for HR", reason: answer ? escalationDetail(answer.detail).reason : null, answeredAt: answer?.created_at ?? null };
  });
}
export function aggregateMemberProgress(rows: { plan_id: string; employee_id: string; kind: string; block_id: string }[]) {
  const counts = new Map<string, { viewed: Set<string>; completed: Set<string> }>();
  for (const r of rows) {
    const c = counts.get(r.plan_id) ?? { viewed: new Set<string>(), completed: new Set<string>() };
    if (r.kind === "viewed") c.viewed.add(r.employee_id);
    if (r.kind === "completed") c.completed.add(`${r.employee_id}:${r.block_id}`);
    counts.set(r.plan_id, c);
  }
  return (planId: string) => ({ viewed: counts.get(planId)?.viewed.size ?? 0, completed: counts.get(planId)?.completed.size ?? 0 });
}