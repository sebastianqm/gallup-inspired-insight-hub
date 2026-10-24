import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import type { AuthContext } from "./access.server";
import { hasAccess, type AccessMap, type ManagedRole } from "./access.rules";
import { availableBlock } from "./maturity.rules";
export async function listNotifications(ctx:AuthContext,state:{role:ManagedRole;access:AccessMap;enabled:boolean}) {
  const reconciledPerformance=await db.rpc("reconcile_block_performance");
  if(reconciledPerformance.error) throw new Error("Could not update performance selection");
  const [blocks,settings,history]=await Promise.all([
    db.from("blocks").select("block_id,name,status,maturity,trial_ends_at,created_by"),
    db.from("library_settings").select("max_active_blocks").eq("id",true).maybeSingle(),
    db.from("block_history").select("id,created_at").eq("action","capacity_reconciled").order("created_at",{ascending:false}).limit(1),
  ]);
  if(blocks.error||settings.error||history.error) throw new Error("Could not load notifications");
  const now=Date.now(), limit=settings.data?.max_active_blocks??20;
  const active=(blocks.data??[]).filter(b=>availableBlock(b,now)).length;
  const alerts:{user_id:string;event_key:string;category:string;title:string;body:string;module:string;entity_id?:string}[]=[];
  if(active>limit) alerts.push({user_id:ctx.userId,event_key:`capacity:${active}:${limit}`,category:"capacity",title:"Active-block limit exceeded",body:`${active} active / ${limit} maximum. HR / Dev must choose the active selection; approved trials also use a slot.`,module:state.role==="manager"?"builder":"library"});
  const reconciled=history.data?.[0];
  if(reconciled) alerts.push({user_id:ctx.userId,event_key:`reconciled:${reconciled.id}`,category:"capacity",title:"Active library brought within its limit",body:`Automatic selection respects the ${limit}-block limit. The top 15 measured performers are protected; HR / Dev can adjust remaining slots for trials.`,module:state.role==="manager"?"builder":"library"});
  for(const b of blocks.data??[]) {
    if(b.maturity!=="trial"||!b.trial_ends_at) continue;
    if(state.role==="manager"&&b.created_by!==ctx.userId) continue;
    const days=Math.ceil((Date.parse(b.trial_ends_at)-now)/86400000);
    if(days>7) continue;
    alerts.push({user_id:ctx.userId,event_key:`trial:${b.block_id}:${b.trial_ends_at}:${days<=0?"ended":"soon"}`,category:"trial",title:days<=0?"Trial ready for a decision":"Block trial ending soon",body:`${b.name} · ${days<=0?"Trial ended. No longer available for new plans; HR / Dev must decide whether to activate or pause it.":`${days} days remaining. Review observations before deciding.`}`,module:state.role==="manager"?"builder":"library",entity_id:b.block_id});
  }
  if(alerts.length) {const r=await db.from("notifications").upsert(alerts,{onConflict:"user_id,event_key",ignoreDuplicates:true});if(r.error)throw new Error("Could not update alerts");}
  const result=await ctx.supabase.from("notifications").select("*").eq("user_id",ctx.userId).order("created_at",{ascending:false}).limit(100);
  if(result.error)throw new Error("Could not load notifications");
  return (result.data??[]).filter(n=>hasAccess(state.role,`module:${n.module}`,state.access,state.enabled) || (state.role!=="manager"&&["data","plan","insight"].includes(n.category)) || (state.role==="manager"&&n.category==="block"&&hasAccess(state.role,"module:builder",state.access,state.enabled)));
}