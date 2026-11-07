import { describe, expect, it } from "vitest";
import { canReviewPlan, visibleFollowup, validateEscalation, simulatedSequenceValid, teamRanPlan, closureAudit, escalationSummaries, aggregateMemberProgress } from "./plan-screens.rules";
describe("Prompt 3 screen safeguards", () => {
  it("history and closed plans are read-only", () => { expect(canReviewPlan({status:"in_progress",is_simulated:true})).toBe(false); expect(canReviewPlan({status:"completed"})).toBe(false); expect(canReviewPlan({status:"removed"})).toBe(false); expect(canReviewPlan({status:"in_progress"})).toBe(true); });
  it("fewer than five pulse answers never expose scores", () => { const f = {comparable:true,n_baseline:10,n_pulse:4,baseline_score:3,pulse_score:4,delta:1,reference_wave_score:3.8,reference_delta:0.8}; expect(visibleFollowup(f)?.pulse_score).toBeNull(); expect(visibleFollowup({...f,n_pulse:5})?.pulse_score).toBe(4); });
  it("declining an escalation requires a reason", () => { expect(() => validateEscalation("escalation_declined"," ")).toThrow(); expect(() => validateEscalation("escalation_declined","Not within HR scope")).not.toThrow(); });
  const blocks = Array.from({length:5},(_,i)=>({block_id:`B${i}`,q12_item:"Q01",status:"active",name:`Block ${i}`,duration_minutes:10,evidence_source_ids:[],eligibility_rules:{},exclusion_rules:{}}));
  const edges = blocks.slice(1).map((b,i)=>({from_block_id:`B${i}`,to_block_id:b.block_id}));
  const plan = (n:number, exception=false) => ({focus_item:"Q01",size_exception:exception,plan_blocks:blocks.slice(0,n).map((b,i)=>({...b,replaced_by_block_id:null,position:i+1,decision:"accepted"}))});
  it("simulated plans have 1–3 blocks or exactly 5 with an exception, never 4",()=> { expect(simulatedSequenceValid(plan(3),blocks,edges)).toBe(true); expect(simulatedSequenceValid(plan(4,true),blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(5),blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(5,true),blocks,edges)).toBe(true); });
  it("simulated starters match focus and later blocks need a connection",()=> { expect(simulatedSequenceValid({...plan(2),focus_item:"Q02"},blocks,edges)).toBe(false); expect(simulatedSequenceValid(plan(2),blocks,[])).toBe(false); });
  it("simulated sequences exclude retired and duplicate blocks",()=> { expect(simulatedSequenceValid(plan(2),blocks.map(b=>({...b,status:"suspended"})),edges)).toBe(false); const p=plan(2); const first=p.plan_blocks[0]; if(!first) throw new Error("Fixture missing"); p.plan_blocks[1]={...first,position:2}; expect(simulatedSequenceValid(p,blocks,edges)).toBe(false); });
});
describe("Prompt 3B history safeguards", () => {
  it("checks only completed plans closed through Follow-up",()=>{
    const rows=[{plan_id:"old",closed_at:null,plan_followups:null,outcomes:[]},{plan_id:"new",closed_at:"2026-11-07",plan_followups:{},outcomes:[{}]}];
    expect(closureAudit(rows).invalid).toHaveLength(0); expect(closureAudit(rows).older.map(p=>p.plan_id)).toEqual(["old"]);
    expect(closureAudit([{...rows[1],plan_id:"bad",closed_at:"2026-11-07",plan_followups:null,outcomes:[]}]).invalid).toHaveLength(1);
  });
  it("allows transitive catalog and trial connections",()=>{
    const blocks=["A","B","C"].map(block_id=>({block_id,name:block_id,q12_item:"Q01",status:"active",duration_minutes:10,evidence_source_ids:[],eligibility_rules:{},exclusion_rules:{}}));
    const p={focus_item:"Q01",size_exception:false,plan_blocks:["A","C"].map((block_id,i)=>({block_id,position:i+1,decision:"accepted",replaced_by_block_id:null}))};
    expect(simulatedSequenceValid(p,blocks,[{from_block_id:"A",to_block_id:"B"},{from_block_id:"B",to_block_id:"C",trial:true}])).toBe(true);
    expect(simulatedSequenceValid(p,blocks,[])).toBe(false);
  });
  it("uses starter eligibility rather than Q12 label alone",()=>{
    const b={block_id:"A",name:"A",q12_item:"any",status:"active",duration_minutes:10,evidence_source_ids:[],eligibility_rules:{focus_item:"Q07"},exclusion_rules:{}};
    const p={focus_item:"Q07",size_exception:false,plan_blocks:[{block_id:"A",position:1,decision:"accepted",replaced_by_block_id:null}]};
    expect(simulatedSequenceValid(p,[b],[])).toBe(true);
    expect(simulatedSequenceValid(p,[{...b,eligibility_rules:{optional:true}}],[])).toBe(false);
    expect(simulatedSequenceValid({...p,focus_item:"Q11"},[b],[])).toBe(false);
  });
  const received={id:"e1",plan_id:"p1",action:"escalation_received",detail:"Repair equipment",created_at:"2026-11-01"};
  it("pairs HR responses with the item and plain reason/date",()=>{
    const response={id:"r1",plan_id:"p1",action:"escalation_resolved",detail:JSON.stringify({escalation_id:"e1",item:"Repair equipment",reason:"Replacement approved"}),created_at:"2026-11-02"};
    expect(escalationSummaries([received,response])[0]).toMatchObject({item:"Repair equipment",status:"Resolved",reason:"Replacement approved",answeredAt:"2026-11-02"});
    expect(escalationSummaries([received,{...response,action:"escalation_declined"}])[0]?.status).toBe("Declined");
  });
  it("unanswered items wait for HR without matching other plans",()=>{
    expect(escalationSummaries([received])[0]).toMatchObject({status:"Waiting for HR",reason:null,answeredAt:null});
  });
  it("employees never see rejected recommendations or deleted drafts",()=>{
    expect(teamRanPlan({status:"removed",accepted_at:null})).toBe(false);
    expect(teamRanPlan({status:"removed",accepted_at:"2026-11-01"})).toBe(true);
    expect(teamRanPlan({status:"completed",accepted_at:null})).toBe(true);
    expect(teamRanPlan({status:"proposed",accepted_at:null})).toBe(false);
  });
  it("member progress counts every plan beyond 1000 rows without duplicate inflation",()=>{
    const rows=Array.from({length:1205},(_,i)=>({plan_id:i<1000?"first":"last",employee_id:`E${i}`,kind:"completed",block_id:"A"}));
    const last=rows[1204]; if (!last) throw new Error("Fixture missing"); rows.push({...last});
    expect(aggregateMemberProgress(rows)("last").completed).toBe(205);
  });
});
