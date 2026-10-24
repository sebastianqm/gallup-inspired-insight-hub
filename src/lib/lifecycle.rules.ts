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
export const START_AFTER_HOURS = 24;
/** An accepted plan starts for the whole team after 24h, or earlier as soon as any team member views it. */
export function shouldStartPlan(plan: { status: string; accepted_at: string | null }, now: Date, memberViewed: boolean) {
  if (plan.status !== "accepted") return false;
  if (memberViewed) return true;
  if (!plan.accepted_at) return false;
  return now.getTime() - new Date(plan.accepted_at).getTime() >= START_AFTER_HOURS * 3600_000;
}
/** Per-member progress over the plan's live blocks (0..1). */
export function memberProgress(completedBlocks: string[], liveBlocks: string[]) {
  if (!liveBlocks.length) return 0;
  return liveBlocks.filter(b => completedBlocks.includes(b)).length / liveBlocks.length;
}
