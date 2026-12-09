// Pure rules for the guided plan creation flow in the Action Plan Builder. No I/O.
import { planStage } from "./lifecycle.rules";

export const WIZARD_STEPS = [
  { n: 1, id: "focus", label: "Focus area" },
  { n: 2, id: "recommendation", label: "Recommendation" },
  { n: 3, id: "adjust", label: "Adjust" },
  { n: 4, id: "schedule", label: "Schedule" },
  { n: 5, id: "review", label: "Review and accept" },
] as const;

/** Manager-facing text always uses action names, never internal block identifiers or graph jargon. */
export function friendlyActionText(text: string, actions: { block_id: string; name: string }[], areas: { item_id: string; short_label: string }[] = []) {
  let out = actions.reduce((value, action) => value.replaceAll(action.block_id, action.name), text);
  out = areas.reduce((value, area) => value.replaceAll(area.item_id, area.short_label), out);
  out = out.replace(/\b[A-Z]{2,6}_\d{2}\b/g, "this action");
  return out
    .replace(/Action Graph/g, "recommended order")
    .replace(/is associated with the/g, "was chosen for the")
    .replace(/need for this team/g, "area for this team")
    .replace(/History:/g, "Earlier results:")
    .replace(/not reachable from an earlier step/g, "needs another action before it")
    .replace(/not eligible/g, "not available")
    .replace(/\bblocks\b/gi, "actions")
    .replace(/\bblock\b/gi, "action")
    .replace(/prior-action/g, "earlier action")
    .replace(/in-plan/g, "in the plan");
}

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
  if (needsReason && !reason.trim()) return "5-action exception reason";
  return null;
}

/** Step 4 (Schedule) can advance only when every step has a due date. */
export function scheduleBlocker(steps: { due_date?: string | null }[]) {
  if (!steps.length) return "Add at least one action";
  return steps.some((s) => !s.due_date) ? "Every step needs a due date" : null;
}

/** A step bar entry is clickable only when it is already finished (or current); later steps cannot be skipped. */
export function canJumpTo(target: number, maxReached: number) {
  return target <= maxReached;
}
