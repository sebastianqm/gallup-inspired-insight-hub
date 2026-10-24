import {supabaseAdmin as db} from '@/integrations/supabase/client.server';
import type {CheckProgress} from './checks.rules';
export function progressWriter(runId:string,userId:string,suite:string) {
  return async (p:CheckProgress)=>{
    const r=p.phase==='running'
      ?await db.from('system_check_steps').insert({run_id:runId,user_id:userId,suite,position:p.position,name:p.name,description:p.description,status:'running'})
      :await db.from('system_check_steps').update({status:p.pass?'passed':'failed',detail:p.detail??'',finished_at:new Date().toISOString()}).eq('run_id',runId).eq('user_id',userId).eq('position',p.position);
    if(r.error) throw new Error(`Check progress could not be stored: ${r.error.message}`);
  };
}