import { describe, expect, it } from "vitest";
import { canReviewPlan, visibleFollowup, validateEscalation, simulatedSequenceValid } from "./plan-screens.rules";
describe("Prompt 3 screen safeguards", () => {
  it("history and closed plans are read-only", () => { expect(canReviewPlan({status:"in_progress",is_simulated:true})).toBe(false); expect(canReviewPlan({status:"completed"})).toBe(false); expect(canReviewPlan({status:"removed"})).toBe(false); expect(canReviewPlan({status:"in_progress"})).toBe(true); });
  it("fewer than five pulse answers never expose scores", () => { const f = {comparable:true,n_baseline:10,n_pulse:4,baseline_score:3,pulse_score:4,delta:1,reference_wave_score:3.8,reference_delta:0.8}; expect(visibleFollowup(f)?.pulse_score).toBeNull(); expect(visibleFollowup({...f,n_pulse:5})?.pulse_score).toBe(4); });
  it("declining an escalation requires a reason", () => { expect(() => validateEscalation("escalation_declined"," ")).toThrow(); expect(() => validateEscalation("escalation_declined","Not within HR scope")).not.toThrow(); });
  const blocks = Array.from({length:5},(_,i)=>({block_id:`B${i}`,q12_item:"Q01",status:"active"}));
  const edges = blocks.slice(1).map((b,i)=>({from_block_id:`B${i}`,to_block_id:b.block_id}));
  const plan = (n:number, exception=false) => ({focus_item:"Q01",size_exception:exception,plan_blocks:blocks.slice(0,n).map((b,i)=>({...b,replaced_by_block_id:null,position:i+1,decision:"accepted"}))});
  it("simulated plans have 1–3 blocks or exactly 5 with an exception, never 4",()=> { expect(simulatedSequenceValid(plan(3),blocks,edges)).toBe(true); expect(simulatedSequenceValid(plan(4,true),blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(5),blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(5,true),blocks,edges)).toBe(true); });
  it("simulated starters match focus and later blocks need a connection",()=> { expect(simulatedSequenceValid({...plan(2),focus_item:"Q02"},blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(2),blocks,[])).toBe(false); });
  it("simulated sequences exclude retired and duplicate blocks",()=> { expect(simulatedSequenceValid(plan(2),blocks.map(b=>({...b,status:"suspended"})),edges)).toBe(false); const p=plan(2); p.plan_blocks[1]={...p.plan_blocks[0],position:2}; expect(simulatedSequenceValid(p,blocks,edges)).toBe(false); });
});