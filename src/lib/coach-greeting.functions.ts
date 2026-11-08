import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const coachGreeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.string().min(1).max(100), blockId: z.string().max(100).nullable(), language: z.string().max(20), localHour: z.number().int().min(0).max(23), timeZone: z.string().max(64).optional(), kind: z.enum(["initial", "welcome_back"]) }))
  .handler(async ({ data, context }) => {
    const { requireAccess } = await import("./access.server");
    await requireAccess(context, "module:coach");
    await requireAccess(context, "agent:coach");
    const [{ data: manager }, { data: profile }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "manager" }),
      context.supabase.from("profiles").select("team_id").eq("id", context.userId).maybeSingle(),
    ]);
    if (!manager || !profile?.team_id) throw new Error("Coach greetings are available to managers.");
    const { generateCoachGreeting } = await import("./coach-greeting.server");
    return generateCoachGreeting({ ...data, sessionId: `${context.userId}:${data.sessionId}`, userId: context.userId, teamId: profile.team_id });
  });
export const analystGreeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.string().min(1).max(100), language: z.string().max(20), localHour: z.number().int().min(0).max(23), kind: z.enum(["initial", "welcome_back"]) }))
  .handler(async ({ data, context }) => {
    const { requireAccess } = await import("./access.server");
    await requireAccess(context, "agent:orchestrator");
    const [{ data: manager }, { data: profile }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "manager" }),
      context.supabase.from("profiles").select("team_id").eq("id", context.userId).maybeSingle(),
    ]);
    if (!manager || !profile?.team_id) throw new Error("Analyst greetings are available to managers.");
    const { generateAnalystGreeting } = await import("./analyst-greeting.server");
    return generateAnalystGreeting({ ...data, sessionId: `${context.userId}:${data.sessionId}`, userId: context.userId, teamId: profile.team_id });
  });
