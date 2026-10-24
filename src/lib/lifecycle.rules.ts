export const DEFAULT_ACTIVE_BLOCK_LIMIT = 20;
export function canManageLimit(role: string) { return role === "hr" || role === "developer"; }
export function planStage(plan: { status: string; is_draft?: boolean }) {
  return plan.status === "proposed" ? plan.is_draft ? "draft" : "new" : plan.status;
}
export function canEditPlan(plan: { status: string }) { return plan.status === "proposed"; }
export function canDeletePlan(plan: { status: string; is_draft?: boolean }) {
  return ["draft", "accepted", "in_progress"].includes(planStage(plan));
}
export function hasRunningArea(plans: { status: string; focus_item: string | null }[], area: string) {
  return plans.some(p => p.status === "in_progress" && p.focus_item === area);
}
export function proposalDecision(reviewed: boolean, matches: string[], active: number, limit = DEFAULT_ACTIVE_BLOCK_LIMIT) {
  return reviewed && matches.length === 0 && active < limit ? "auto_approved" : "pending";
}
export function teamScenario(baseline: number | null, delta: number | null, cycles: number) {
  if (baseline === null || delta === null || cycles < 10) return null;
  return [{ week: "Now", score: baseline }, { week: "6 weeks", score: Math.min(5, Math.max(1, baseline + delta / 2)) }, { week: "12 weeks", score: Math.min(5, Math.max(1, baseline + delta)) }];
}