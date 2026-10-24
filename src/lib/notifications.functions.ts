import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const getNotifications = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const state = await (await import("./access.server")).readAccess(context);
  return (await import("./notifications.server")).listNotifications(context,state);
});
export const markNotificationsRead = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({ids:z.array(z.string().uuid()).max(100)})).handler(async ({context,data})=>{
  await (await import("./access.server")).readAccess(context);
  const r=await context.supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("user_id",context.userId).in("id",data.ids);
  if(r.error) throw new Error("Could not mark notifications read");
  return {ok:true};
});