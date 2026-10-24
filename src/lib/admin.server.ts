import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import type { z } from "zod";
import type { userSettingsSchema } from "./admin.functions";
type Settings = z.infer<typeof userSettingsSchema>;
function checked<T extends { error: { message: string } | null }>(r: T): T { if (r.error) throw new Error(r.error.message); return r; }
async function users() {
  const list = [];
  for (let page = 1; page <= 100; page++) {
    const result = checked(await db.auth.admin.listUsers({ page, perPage: 100 }));
    list.push(...result.data.users);
    if (result.data.users.length < 100) break;
  }
  const [profiles, roles, states, access] = await Promise.all([db.from("profiles").select("*"), db.from("user_roles").select("user_id,role"), db.from("user_admin_state").select("*"), db.from("user_access").select("*")]);
  for (const r of [profiles, roles, states, access]) checked(r);
  return list.map(u => {
    const p = profiles.data?.find(p => p.id === u.id); const state = states.data?.find(s => s.user_id === u.id);
    return { id: u.id, email: u.email ?? "", fullName: p?.full_name ?? "", teamId: p?.team_id ?? "", role: roles.data?.some(r => r.user_id === u.id && r.role === "developer") ? "developer" as const : roles.data?.some(r => r.user_id === u.id && r.role === "hr") ? "hr" as const : "manager" as const,
      enabled: state?.enabled ?? true, createdAt: u.created_at, updatedAt: state?.updated_at ?? u.updated_at ?? u.created_at, lastSignIn: u.last_sign_in_at ?? null, lastSeen: state?.last_seen_at ?? null,
      access: Object.fromEntries((access.data ?? []).filter(g => g.user_id === u.id).map(g => [g.resource, g.allowed])) };
  });
}
export async function overview() {
  const [accounts, teams, audit, usage] = await Promise.all([users(), db.from("teams").select("team_id,name"), db.from("admin_audit").select("*").order("created_at", { ascending: false }).limit(200), db.from("agent_usage").select("*").gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(2000)]);
  checked(teams); checked(audit); checked(usage);
  return { users: accounts, teams: teams.data ?? [], audit: audit.data ?? [], usage: usage.data ?? [] };
}
async function audit(actor: string, target: string | null, label: string, action: string, changes: Record<string, unknown>, status = "completed") {
  return checked(await db.from("admin_audit").insert({ actor_id: actor, target_id: target, target_label: label, action, changes: changes as never, status }).select("id").single()).data?.id;
}
async function settings(actor: string, userId: string, s: Settings) {
  checked(await db.rpc("admin_update_user_settings", { p_actor: actor, p_target: userId, p_label: s.email, p_name: s.fullName, p_team: s.teamId, p_role: s.role, p_enabled: s.enabled, p_access: s.access }));
}
export async function saveUser(actor: string, s: Settings) {
  if (!s.userId) {
    if (!s.password) throw new Error("A password of at least 12 characters is required for a new account.");
    const operation = await audit(actor, null, s.email, "user_create", { full_name: s.fullName, role: s.role, team_id: s.teamId, access: s.access }, "pending");
    let createdId: string | undefined;
    try {
      const created = checked(await db.auth.admin.createUser({ email: s.email, password: s.password, user_metadata: { full_name: s.fullName, team_id: s.teamId } }));
      createdId = created.data.user?.id;
      if (!createdId) throw new Error("Account creation returned no user.");
      await settings(actor, createdId, s);
      if (operation) checked(await db.from("admin_audit").update({ target_id: createdId, status: "completed", completed_at: new Date().toISOString() }).eq("id", operation));
      return { ok: true, userId: createdId };
    } catch (e) {
      if (createdId) await db.auth.admin.deleteUser(createdId);
      if (operation) await db.from("admin_audit").update({ target_id: createdId ?? null, status: "failed", completed_at: new Date().toISOString() }).eq("id", operation);
      throw e;
    }
  }
  const current = checked(await db.auth.admin.getUserById(s.userId)).data.user;
  if (!current) throw new Error("User not found.");
  await settings(actor, s.userId, s);
  const changedEmail = current.email !== s.email;
  if (changedEmail || s.password) {
    const operation = await audit(actor, s.userId, s.email, "credentials_updated", { ...(changedEmail ? { email: { before: current.email, after: s.email } } : {}), ...(s.password ? { password: "reset (value not recorded)" } : {}) }, "pending");
    const result = await db.auth.admin.updateUserById(s.userId, { ...(changedEmail ? { email: s.email } : {}), ...(s.password ? { password: s.password } : {}) });
    if (operation) checked(await db.from("admin_audit").update({ status: result.error ? "failed" : "completed", completed_at: new Date().toISOString() }).eq("id", operation));
    if (result.error) throw new Error("Settings saved, but email/password update failed. Check the audit history and retry.");
  }
  return { ok: true, userId: s.userId };
}
export async function deleteUser(actor: string, userId: string, confirmation: string) {
  if (actor === userId) throw new Error("You cannot delete your own account.");
  const account = (await users()).find(u => u.id === userId);
  if (!account || account.email !== confirmation) throw new Error("Enter the exact account email to confirm deletion.");
  // Serializes last-developer protection and disables the account before revoking its Auth record.
  await settings(actor, userId, { ...account, userId, fullName: account.fullName, email: account.email, enabled: false });
  const operation = await audit(actor, userId, account.email, "user_deleted", { snapshot: account }, "pending");
  const result = await db.auth.admin.deleteUser(userId);
  if (operation) checked(await db.from("admin_audit").update({ status: result.error ? "failed" : "completed", completed_at: new Date().toISOString() }).eq("id", operation));
  if (result.error) throw new Error("The account is disabled, but deletion failed. Its history is retained; retry deletion.");
  checked(await db.from("user_admin_state").update({ enabled: false, deleted_at: new Date().toISOString() }).eq("user_id", userId));
  return { ok: true };
}
export async function recordActivity(userId: string, data: { sessionId: string; module: string; kind: string }) {
  const now = new Date().toISOString();
  // A heartbeat must never overwrite an administrator's disabled-account setting.
  checked(await db.from("user_admin_state").upsert({ user_id: userId, last_seen_at: now }, { onConflict: "user_id", ignoreDuplicates: true }));
  checked(await db.from("user_admin_state").update({ last_seen_at: now }).eq("user_id", userId));
  if (data.kind !== "heartbeat") checked(await db.from("journey_events").insert({ user_id: userId, session_id: `${userId}:${data.sessionId}`, module: data.module, kind: data.kind }));
  return { ok: true };
}
export async function journeys() {
  const [accounts, events, usage] = await Promise.all([users(), db.from("journey_events").select("*").order("created_at", { ascending: false }).limit(500), db.from("agent_usage").select("*").order("created_at", { ascending: false }).limit(1000)]);
  checked(events); checked(usage);
  return { users: accounts, events: events.data ?? [], usage: usage.data ?? [] };
}