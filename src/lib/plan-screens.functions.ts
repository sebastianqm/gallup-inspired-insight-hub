import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { HR_ACTIONS, canReviewPlan, validateEscalation, visibleFollowup, escalationSummaries, aggregateMemberProgress } from "./plan-screens.rules";
import type { AuthContext } from "./access.server";
import { readAllRows } from "./pagination";
import { canRejectRecommendation } from "./lifecycle.rules";

async function manager(ctx: AuthContext, module: "builder" | "followup") {
  const state = await (await import("./access.server")).requireAccess(ctx, `module:${module}`);
  const { data } = await ctx.supabase.from("profiles").select("team_id").eq("id",ctx.userId).maybeSingle();
  if (state.role !== "manager" || !data?.team_id) throw new Error("Manager access required.");
  return data.team_id;
}
async function owned(ctx: AuthContext, planId: string, module: "builder" | "followup") {
  const team = await manager(ctx,module);
  const { db } = await import("./huddle.server");
  const r = await db.from("plans").select("*").eq("plan_id",planId).eq("team_id",team).single();
  if (r.error || !r.data) throw new Error("Plan not found for your team.");
  return r.data;
}
export const getPlanLinks = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await manager(context,"builder");
  return (await (await import("./huddle.server")).loadCatalog()).edges;
});
export const rejectRecommendation = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({planId:z.string()})).handler(async ({context,data}) => {
    const p = await owned(context,data.planId,"builder");
    if (!canRejectRecommendation(p)) throw new Error("Only a new recommendation can be rejected.");
    const { db } = await import("./huddle.server");
    const r = await db.from("plans").update({status:"removed",decision:"rejected",decided_by:"Manager"}).eq("plan_id",p.plan_id).eq("status","proposed").select("plan_id").single();
    if (r.error) throw new Error(r.error.message);
    const rec = await db.from("plan_recommendations").update({manager_action:"rejected",in_final_plan:false}).eq("plan_id",p.plan_id);
    if(rec.error) throw new Error(rec.error.message);
    if(p.source_wave_id) {
      const review = await db.from("team_period_reviews").insert({team_id:p.team_id,wave_id:p.source_wave_id,plan_id:p.plan_id,action:"plan_rejected",reviewed_on:new Date().toISOString().slice(0,10),chosen_focus:p.focus_item});
      if(review.error) throw new Error(review.error.message);
    }
    return {ok:true};
  });
export const recordNoPlan = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({note:z.string().trim().min(1).max(1000)})).handler(async ({context,data}) => {
    const team = await manager(context,"builder");
    const {db,analyze} = await import("./huddle.server");
    const analysis = await analyze(team);
    if(analysis.refused) throw new Error("Team results are hidden.");
    const r = await db.from("team_period_reviews").insert({team_id:team,wave_id:analysis.currentWave,action:"no_plan",note:data.note,reviewed_on:new Date().toISOString().slice(0,10),suggested_focus:analysis.focusItem});
    if(r.error) throw new Error(r.error.message);
    return {ok:true};
  });
export const getManagerPlanHistory = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const team = await manager(context,"followup");
  const {db,closeDuePulses} = await import("./huddle.server");
  await closeDuePulses(team);
  const rows = await readAllRows((from,to)=>db.from("plans").select("*,plan_blocks(*),outcomes(*),events(*),plan_followups(*)").eq("team_id",team).order("created_at",{ascending:false}).order("plan_id").range(from,to));
  return rows.map(p=>({...p,plan_followups:visibleFollowup(p.plan_followups),outcomes:p.outcomes.map(o=>o.comparable_flag && Number(o.n_baseline)>=5 && Number(o.n_followup)>=5 ? o : {...o,baseline:null,followup:null,delta:null,comparable_flag:false})}));
});
export const getTeamLearningStats = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const team = await manager(context,"followup");
  const {db} = await import("./huddle.server");
  const plans = await readAllRows((from,to)=>db.from("plans").select("focus_item").eq("team_id",team).order("plan_id").range(from,to));
  const focus = [...new Set((plans??[]).flatMap(p=>p.focus_item?[p.focus_item]:[]))];
  if(!focus.length) return [];
  const rows = await readAllRows((from,to)=>db.from("block_learning_stats").select("block_id,focus_item,times_recommended,times_accepted,completion_rate,outcomes,avg_change").in("focus_item",focus).order("focus_item").order("block_id").range(from,to));
  const {loadEvidenceSd} = await import("./huddle.server");
  const {evidenceLevel,evidencePill} = await import("./evidence.rules");
  const sd = await loadEvidenceSd();
  return rows.map(r=>{const e=evidenceLevel(Number(r.outcomes??0),r.avg_change===null?null:Number(r.avg_change),sd);return {...r,evidence_level:e.level,evidence_pill:evidencePill(e)};});
});
export const getManagerEscalations = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const team = await manager(context,"followup");
  const {db} = await import("./huddle.server");
  const rows = await readAllRows((from,to)=>db.from("hr_plan_actions").select("id,plan_id,block_id,action,detail,created_at").eq("team_id",team).in("action",["escalation_received","escalation_resolved","escalation_declined"]).order("created_at").order("id").range(from,to));
  return escalationSummaries(rows);
});
export const sendBarrierToHR = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({planId:z.string(),item:z.string().trim().min(1).max(1000)})).handler(async ({context,data}) => {
    const p = await owned(context,data.planId,"followup");
    if(!canReviewPlan(p) || !["accepted","in_progress"].includes(p.status)) throw new Error("This plan is read-only.");
    const {db} = await import("./huddle.server");
    const {data:blocks} = await db.from("plan_blocks").select("block_id,replaced_by_block_id,decision").eq("plan_id",p.plan_id);
    if(!blocks?.some(b=>b.decision!=="removed" && (b.replaced_by_block_id??b.block_id)==="RES_03")) throw new Error("This plan has no RES_03 step.");
    validateEscalation("escalation_received",data.item);
    const r = await db.from("hr_plan_actions").insert({plan_id:p.plan_id,team_id:p.team_id,block_id:"RES_03",action:"escalation_received",detail:data.item,actor_label:"Manager",actor_id:context.userId});
    if(r.error) throw new Error(r.error.message);
    return {ok:true};
  });

export const getHRTeamPlans = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  await (await import("./access.server")).requireAccess(context,"module:hrplans");
  const {db} = await import("./huddle.server");
  const [teams,plans,blocks,activity,actions,connections] = await Promise.all([
    readAllRows((from,to)=>db.from("teams").select("team_id,name,headcount").order("team_id").range(from,to)),
    readAllRows((from,to)=>db.from("plans").select("plan_id,team_id,status,focus_item,created_at,closed_at,decision,is_simulated,plan_blocks(block_id,replaced_by_block_id,position,decision,completion_status,units_done,units_planned),plan_followups(*)").order("created_at",{ascending:false}).order("plan_id").range(from,to)),
    readAllRows((from,to)=>db.from("blocks").select("block_id,name").order("block_id").range(from,to)),
    readAllRows((from,to)=>db.from("plan_member_activity").select("plan_id,employee_id,kind,block_id").order("id").range(from,to)),
    readAllRows((from,to)=>db.from("hr_plan_actions").select("id,plan_id,team_id,block_id,action,detail,actor_label,created_at").order("created_at").order("id").range(from,to)),
    readAllRows((from,to)=>db.from("block_connection_stats").select("from_block_id,to_block_id,focus_item,catalog_link,times_used,both_completed,outcomes,avg_change").order("avg_change",{ascending:false,nullsFirst:false}).order("from_block_id").order("to_block_id").order("focus_item").range(from,to)),
  ]);
  const suggested = await readAllRows((from,to)=>db.from("block_connection_events").select("from_block_id,to_block_id,is_simulated").eq("kind","suggested").order("id").range(from,to));
  const realPairs = new Set(suggested.filter(e=>!e.is_simulated).map(e=>`${e.from_block_id}>${e.to_block_id}`));
  const simPairs = new Set(suggested.filter(e=>e.is_simulated).map(e=>`${e.from_block_id}>${e.to_block_id}`));
  const progress = aggregateMemberProgress(activity);
  const {loadEvidenceSd} = await import("./huddle.server");
  const {evidenceLevel,evidencePill} = await import("./evidence.rules");
  const sd = await loadEvidenceSd();
  const rated = connections.map(c=>{const e=evidenceLevel(Number(c.outcomes??0),c.avg_change===null?null:Number(c.avg_change),sd);const pair=`${c.from_block_id}>${c.to_block_id}`;return {...c,evidence_level:e.level,evidence_pill:evidencePill(e),simulated_trial:!c.catalog_link&&simPairs.has(pair)&&!realPairs.has(pair)};});
  return {teams,actions:actions.filter(a=>!a.action.startsWith("escalation_")),escalations:escalationSummaries(actions).map(a=>({...a,isSimulated:plans.find(p=>p.plan_id===a.plan_id)?.is_simulated??false})),connections:rated,plans:plans.map(p=>{
    const steps = p.plan_blocks.filter(b=>b.decision!=="removed").sort((a,b)=>a.position-b.position).map(b=>({...b,name:blocks.find(x=>x.block_id===(b.replaced_by_block_id??b.block_id))?.name??b.block_id}));
    return {...p,plan_blocks:steps,plan_followups:visibleFollowup(p.plan_followups),memberProgress:progress(p.plan_id)};
  })};
});
export const recordHRPlanAction = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({planId:z.string(),action:z.enum([...HR_ACTIONS,"escalation_resolved","escalation_declined"]),detail:z.string().max(1000).default(""),escalationId:z.string().uuid().optional()})).handler(async ({context,data})=>{
    const state = await (await import("./access.server")).requireAccess(context,"module:hrplans");
    const {db} = await import("./huddle.server");
    const {data:p,error} = await db.from("plans").select("plan_id,team_id,is_simulated").eq("plan_id",data.planId).single();
    if(error || !p || p.is_simulated) throw new Error("Simulated history is read-only.");
    validateEscalation(data.action,data.detail);
    let detail=data.detail; let block: string|null=null;
    if(data.action.startsWith("escalation_")) {
      if(!data.escalationId) throw new Error("Choose an escalation.");
      const {data:e} = await db.from("hr_plan_actions").select("id,plan_id,detail").eq("id",data.escalationId).eq("action","escalation_received").single();
      if(!e || e.plan_id!==p.plan_id) throw new Error("Escalation not found.");
      detail=JSON.stringify({escalation_id:e.id,item:e.detail,reason:data.detail}); block="RES_03";
    }
    const r=await db.from("hr_plan_actions").insert({plan_id:p.plan_id,team_id:p.team_id,block_id:block,action:data.action,detail,actor_id:context.userId,actor_label:state.role==="hr"?"HR":"Developer"}).select("id").single();
    if(r.error) throw new Error(r.error.message);
    if(data.action==="nudge_sent" || data.action.startsWith("escalation_")) {
      const {data:managers}=await db.from("profiles").select("id").eq("team_id",p.team_id);
      const {data:roles}=await db.from("user_roles").select("user_id").eq("role","manager");
      const ids=(managers??[]).filter(m=>roles?.some(r=>r.user_id===m.id));
      if(ids.length) {
        const n=await db.from("notifications").insert(ids.map(m=>({user_id:m.id,event_key:`hr-action:${r.data.id}`,category:"plan",title:data.action==="nudge_sent"?"HR progress reminder":"HR reviewed your barrier",body:data.detail||"Please review your team's plan.",module:"builder",entity_id:p.plan_id})));
        if(n.error) throw new Error(n.error.message);
      }
    }
    return {ok:true};
  });