import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AGENTS, MODULES } from "./access.rules";
const resources = new Set([...MODULES.map(m => `module:${m.id}`), ...AGENTS.map(a => `agent:${a}`)]);
export const userSettingsSchema = z.object({
  userId: z.string().uuid().optional(), fullName: z.string().trim().min(1).max(100), email: z.string().email().max(254),
  teamId: z.string().min(1).max(50), role: z.enum(["manager", "developer", "hr"]), enabled: z.boolean(),
  access: z.record(z.boolean()).refine(a => Object.keys(a).every(k => resources.has(k)), "Unknown access resource"),
  password: z.string().min(12).max(100).optional(),
});
export const getMyAccess = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => (await import("./access.server")).readAccess(context));
export const getAdminOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireDeveloper(context);
  return (await import("./admin.server")).overview();
});
export const manageUser = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(userSettingsSchema).handler(async ({ context, data }) => {
  await (await import("./access.server")).requireDeveloper(context);
  return (await import("./admin.server")).saveUser(context.userId, data);
});
export const deleteManagedUser = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ userId: z.string().uuid(), confirmation: z.string().email() })).handler(async ({ context, data }) => {
  await (await import("./access.server")).requireDeveloper(context);
  return (await import("./admin.server")).deleteUser(context.userId, data.userId, data.confirmation);
});
export const getJourneyOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireDeveloper(context);
  return (await import("./admin.server")).journeys();
});
export const recordJourney = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ sessionId: z.string().min(1).max(100), module: z.enum(["home", "insights", "builder", "coach", "followup", "tests", "audit", "admin", "journey", "library", "financial", "myplan", "agents", "customize", "preview", "hrplans", "org", "network"]), kind: z.enum(["module_view", "heartbeat", "chat_open", "chat_close", "sign_out"]) })).handler(async ({ context, data }) => {
  await (await import("./access.server")).requireAccess(context, `module:${data.module}`);
  return (await import("./admin.server")).recordActivity(context.userId, data);
});