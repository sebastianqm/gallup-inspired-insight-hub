// Pure rules for the guided plan creation flow in the Action Plan Builder. No I/O.
import { planStage } from "./lifecycle.rules";

export const WIZARD_STEPS = [
  { n: 1, id: "focus", label: "Focus area" },
  { n: 2, id: "recommendation", label: "Recommendation" },
  { n: 3, id: "adjust", label: "Adjust" },
  { n: 4, id: "schedule", label: "Schedule" },
  { n: 5, id: "review", label: "Review and accept" },
] as const;

/** Where the flow starts: no plan -> step 1, a new recommendation -> step 2, a draft -> step 3. Other stages are read-only (null). */
export function entryStep(plan: { status: string; is_draft?: boolean } | null | undefined): number | null {
  if (!plan) return 1;
  const stage = planStage(plan);
  if (stage === "new") return 2;
  if (stage === "draft") return 3;
  return null;
}

/** Step 3 (Adjust) can advance only when every hard plan check passes. Returns the name of what blocks it. */
export function adjustBlocker(checks: { name: string; hard: boolean; pass: boolean }[], needsReason: boolean, reason: string) {
  const failing = checks.find((c) => c.hard && !c.pass);
  if (failing) return failing.name;
  if (needsReason && !reason.trim()) return "5-block exception reason";
  return null;
}

/** Step 4 (Schedule) can advance only when every step has a due date. */
export function scheduleBlocker(steps: { due_date?: string | null }[]) {
  if (!steps.length) return "Add at least one block";
  return steps.some((s) => !s.due_date) ? "Every step needs a due date" : null;
}

/** A step bar entry is clickable only when it is already finished (or current); later steps cannot be skipped. */
export function canJumpTo(target: number, maxReached: number) {
  return target <= maxReached;
}
