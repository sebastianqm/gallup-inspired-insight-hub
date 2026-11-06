import {createFileRoute} from '@tanstack/react-router';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/block-learning')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const result=await(await import('@/lib/block-connections.server')).processConnectionLearning();
  return Response.json({processed:result.processed,status:'status' in result?result.status:'idle'});
}}}});