import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
export const getCheckProgress=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({runId:z.string().uuid()})).handler(async({context,data})=>{
  await (await import('./access.server')).requireAccess(context,'module:tests');
  const r=await context.supabase.from('system_check_steps').select('*').eq('run_id',data.runId).eq('user_id',context.userId).order('position');
  if(r.error)throw new Error(r.error.message);return r.data;
});
export const getBrowserErrors=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const access=await (await import('./access.server')).requireAccess(context,'module:tests');
  if(access.role!=='developer')throw new Error('Developer access required.');
  const r=await context.supabase.from('browser_error_events').select('*').order('created_at',{ascending:false}).limit(100);
  if(r.error)throw new Error(r.error.message);return r.data;
});