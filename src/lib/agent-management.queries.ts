import { queryOptions } from '@tanstack/react-query';
import { getAgentsOverview,getAgentDetails } from './agent-management.functions';
export const agentsQ=queryOptions({queryKey:['agent-management'],queryFn:()=>getAgentsOverview(),staleTime:10000});
export const agentDetailsQ=(agentId:string)=>queryOptions({queryKey:['agent-details',agentId],queryFn:()=>getAgentDetails({data:{agentId}}),staleTime:5000});
