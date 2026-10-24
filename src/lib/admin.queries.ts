import { queryOptions } from "@tanstack/react-query";
import { getAdminOverview, getJourneyOverview } from "./admin.functions";
export const adminQ = queryOptions({ queryKey: ["admin-overview"], queryFn: () => getAdminOverview(), refetchInterval: 15000 });
export const journeyQ = queryOptions({ queryKey: ["journey-overview"], queryFn: () => getJourneyOverview(), refetchInterval: 10000 });