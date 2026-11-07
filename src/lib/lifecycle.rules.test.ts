import { describe, expect, it } from "vitest";
import { DEFAULT_ACTIVE_BLOCK_LIMIT, canManageLimit, canEditPlan, canDeletePlan, canRejectRecommendation, hasRunningArea, proposalDecision, teamScenario } from "./lifecycle.rules";
describe("Library and plan lifecycle", () => {
  it("a new recommendation can be rejected but not deleted", () => { const p={status:"proposed",is_draft:false}; expect(canRejectRecommendation(p)).toBe(true); expect(canDeletePlan(p)).toBe(false); });
  it("drafts remain deletable rather than rejectable", () => { const p={status:"proposed",is_draft:true}; expect(canDeletePlan(p)).toBe(true); expect(canRejectRecommendation(p)).toBe(false); });
  it("removed plans remain read-only", () => { const p={status:"removed"}; expect(canRejectRecommendation(p)).toBe(false); expect(canDeletePlan(p)).toBe(false); expect(canEditPlan(p)).toBe(false); });
  it("defaults to 20 active blocks", () => expect(DEFAULT_ACTIVE_BLOCK_LIMIT).toBe(20));
  it("only HR and Dev control capacity", () => { expect(canManageLimit("hr")).toBe(true); expect(canManageLimit("developer")).toBe(true); expect(canManageLimit("manager")).toBe(false); });
  it("only drafts and new plans are editable", () => { expect(canEditPlan({status:"proposed"})).toBe(true); for (const status of ["accepted","in_progress","completed","removed"]) expect(canEditPlan({status})).toBe(false); });
  it("only drafts accepted and in-progress plans are deletable", () => { expect(canDeletePlan({status:"proposed",is_draft:true})).toBe(true); for (const status of ["accepted","in_progress"]) expect(canDeletePlan({status})).toBe(true); for (const status of ["proposed","completed","removed"]) expect(canDeletePlan({status})).toBe(false); });
  it("does not recommend an area already in progress", () => { expect(hasRunningArea([{status:"in_progress",focus_item:"Q04"}],"Q04")).toBe(true); expect(hasRunningArea([{status:"completed",focus_item:"Q04"}],"Q04")).toBe(false); });
  it("automatically approves only reviewed unique proposals below capacity", () => { expect(proposalDecision(true,[],19)).toBe("auto_approved"); expect(proposalDecision(true,[],20)).toBe("pending"); expect(proposalDecision(true,["REC_01"],19)).toBe("pending"); expect(proposalDecision(false,[],19)).toBe("pending"); });
  it("does not manufacture projections with insufficient observations", () => { expect(teamScenario(3,0.4,9)).toBe(null); expect(teamScenario(3,0.4,10)?.[2]?.score).toBe(3.4); expect(teamScenario(4.9,0.4,10)?.[2]?.score).toBe(5); });
});