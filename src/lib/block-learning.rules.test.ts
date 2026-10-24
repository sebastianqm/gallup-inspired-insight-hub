import { describe, it, expect } from "vitest";
import { learnedDecision, sameLearningVersion, type BlockFeedback } from "./block-learning.rules";
const proposal = { q12_item: "Q04", name: "Recognition", actor: "Manager", objective: "Recognize work", instructions: "Discuss a specific contribution", duration_minutes: 15, cadence: "Weekly", measurement: null, risk_notes: null, engagement_need: null };
const approved: BlockFeedback = { id: "approval", block_id: "A", decision: "approve", proposal };
const rejected: BlockFeedback = { id: "rejection", block_id: "B", decision: "reject", proposal };
describe("Learned HR/Dev block decisions", () => {
  it("approves an equivalent proposal after explicit approval", () => expect(learnedDecision(true, "Q04", ["approval"], [approved], 19, 20, false)).toBe("auto_approved"));
  it("rejects an equivalent proposal after explicit rejection", () => expect(learnedDecision(true, "Q04", ["rejection"], [rejected], 20, 20, false)).toBe("auto_rejected"));
  it("keeps conflicting feedback pending for a human", () => expect(learnedDecision(true, "Q04", ["approval", "rejection"], [approved, rejected], 19, 20, false)).toBeNull());
  it("never bypasses the default 20-block capacity", () => expect(learnedDecision(true, "Q04", ["approval"], [approved], 20, 20, false)).toBe("pending"));
  it("does not reactivate manually inactive similarities", () => expect(learnedDecision(true, "Q04", ["approval"], [approved], 19, 20, true)).toBe("pending"));
  it("does not learn from a failed AI review", () => expect(learnedDecision(false, "Q04", ["approval"], [approved], 19, 20, false)).toBeNull());
  it("requires valid feedback from the same Q12 area", () => { expect(learnedDecision(true, "Q02", ["approval"], [approved], 19, 20, false)).toBeNull(); expect(learnedDecision(true, "Q04", ["invented"], [approved], 19, 20, false)).toBeNull(); });
  it("invalidates feedback after material edits", () => { expect(sameLearningVersion(proposal, { ...proposal, instructions: "A different activity" })).toBe(false); expect(sameLearningVersion(proposal, { ...proposal })).toBe(true); });
});