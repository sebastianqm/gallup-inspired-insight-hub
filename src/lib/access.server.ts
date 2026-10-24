import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hasAccess, type AccessMap, type ManagedRole } from "./access.rules";
export type AuthContext = { supabase: SupabaseClient<Database>; userId: string };
export async function readAccess(ctx: AuthContext) {
  const [roles, state, grants] = await Promise.all([
    ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId),
    ctx.supabase.from("user_admin_state").select("enabled").eq("user_id", ctx.userId).maybeSingle(),
    ctx.supabase.from("user_access").select("resource,allowed").eq("user_id", ctx.userId),
  ]);
  if (roles.error || state.error || grants.error) throw new Error("Could not verify account access.");
  const role: ManagedRole | null = roles.data.some(r => r.role === "developer") ? "developer" : roles.data.some(r => r.role === "hr") ? "hr" : roles.data.some(r => r.role === "manager") ? "manager" : roles.data.some(r => r.role === "employee") ? "employee" : null;
  if (!role || state.data?.enabled === false) throw new Error("This account is disabled or has no access.");
  return { role, enabled: state.data?.enabled ?? true, access: Object.fromEntries(grants.data.map(g => [g.resource, g.allowed])) as AccessMap };
}
export async function requireAccess(ctx: AuthContext, resource: string) {
  const state = await readAccess(ctx);
  if (!hasAccess(state.role, resource, state.access, state.enabled)) throw new Error("You do not have access to this module or agent.");
  return state;
}
export async function requireDeveloper(ctx: AuthContext) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "developer" });
  if (error || !data) throw new Error("Developer access required.");
  return requireAccess(ctx, "module:admin");
}
/** Block library management is restricted to HR and developer roles; managers may only propose drafts. */
export async function requireLibraryManager(ctx: AuthContext) {
  const [dev, hr] = await Promise.all([
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "developer" }),
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "hr" }),
  ]);
  if (dev.error || hr.error || (!dev.data && !hr.data)) throw new Error("Block library management requires an HR or developer role.");
  return requireAccess(ctx, "module:library");
}