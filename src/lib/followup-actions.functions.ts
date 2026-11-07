import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
type Live = { block_id: string; replaced_by_block_id: string | null; decision: string; position: number; completion_status?: string | null };
const live = (rows: Live[]) => [...rows].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position);

/** Manager of the team that owns the plan; returns team and plan facts. */
async function managerPlan(ctx: Ctx, planId: string) {
  await (await import("./access.server")).requireAccess(ctx, "module:followup");
  const [{ data: ok }, { data: prof }] = await Promise.all([
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "manager" }),
    ctx.supabase.from("profiles").select("team_id,full_name").eq("id", ctx.userId).maybeSingle(),
  ]);
  if (!ok || !prof?.team_id) throw new Error("Only managers can do this.");
  const { db } = await import("./huddle.server");
  const { data: plan } = await db.from("plans").select("plan_id,team_id,status,is_simulated,follow_up_date,focus_item,plan_blocks(block_id,replaced_by_block_id,decision,position,completion_status)").eq("plan_id", planId).single();
  if (!plan || plan.team_id !== prof.team_id) throw new Error("You can only act on your own team's plans.");
  if (plan.is_simulated || live(plan.plan_blocks).some(b => b.block_id.startsWith("FUP_"))) throw new Error("Historical plans are read-only.");
  return { db, plan, team: prof.team_id, managerName: prof.full_name ?? "Your manager" };
}

async function employeeSelf(ctx: Ctx) {
  await (await import("./access.server")).requireAccess(ctx, "module:myplan");
  const { data: p } = await ctx.supabase.from("profiles").select("team_id,employee_id,full_name").eq("id", ctx.userId).maybeSingle();
  if (!p?.team_id || !p.employee_id) throw new Error("This account is not linked to a team member.");
  return { team: p.team_id, employeeId: p.employee_id, name: p.full_name };
}

async function notify(db: Awaited<ReturnType<typeof managerPlan>>["db"], rows: { user_id: string; key: string; title: string; body: string; module: string; entity: string }[]) {
  if (!rows.length) return;
  await db.from("notifications").upsert(rows.map(r => ({ user_id: r.user_id, event_key: r.key, category: "plan", title: r.title, body: r.body, module: r.module, entity_id: r.entity })), { onConflict: "user_id,event_key", ignoreDuplicates: true });
}

/** Accounts linked to team members (optionally a subset of employee IDs). */
async function memberAccounts(db: Awaited<ReturnType<typeof managerPlan>>["db"], team: string, ids?: string[]) {
  let q = db.from("profiles").select("id,employee_id").eq("team_id", team).not("employee_id", "is", null);
  if (ids?.length) q = q.in("employee_id", ids);
  const { data } = await q;
  return (data ?? []) as { id: string; employee_id: string }[];
}

/** Opens the team pulse today once every block has a result; notifies members. */
export const sendPulseNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string() }))
  .handler(async ({ context, data }) => {
    const { db, plan, team } = await managerPlan(context, data.planId);
    const { canSendPulseNow } = await import("./lifecycle.rules");
    const { data: fu } = await db.from("plan_followups").select("plan_id").eq("plan_id", plan.plan_id).maybeSingle();
    const results = live(plan.plan_blocks).map(b => b.completion_status ?? null);
    if (!canSendPulseNow({ status: plan.status, blockResults: results, hasFollowup: !!fu })) throw new Error("Record a result for every block before sending the pulse.");
    const today = new Date().toISOString().slice(0, 10);
    if (!plan.follow_up_date || plan.follow_up_date > today) {
      const { error } = await db.from("plans").update({ follow_up_date: today }).eq("plan_id", plan.plan_id);
      if (error) throw new Error(error.message);
    }
    await db.from("events").insert({ plan_id: plan.plan_id, block_id: null, event_type: "followup_sent", event_code: "FOLLOWUP", actor_role: "Manager" });
    const accts = await memberAccounts(db, team);
    await notify(db, accts.map(a => ({ user_id: a.id, key: `pulse:${plan.plan_id}`, title: "Team pulse is open", body: "Your manager asks one quick question about the team plan. It takes 10 seconds.", module: "myplan", entity: plan.plan_id })));
    return { ok: true, opened: today, notified: accts.length };
  });

/** Closes the open pulse now (instead of waiting 7 days) and stores only the aggregate result. */
export const closePulseNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string() }))
  .handler(async ({ context, data }) => {
    const { plan, team } = await managerPlan(context, data.planId);
    const today = new Date().toISOString().slice(0, 10);
    if (plan.status !== "in_progress" || !plan.follow_up_date || plan.follow_up_date > today) throw new Error("The pulse is not open yet.");
    const { closeDuePulses } = await import("./huddle.server");
    await closeDuePulses(team, plan.plan_id);
    return { ok: true };
  });

/** Pulse answer count only (never individual scores). */
export const getPulseCount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string() }))
  .handler(async ({ context, data }) => {
    const { db, plan } = await managerPlan(context, data.planId);
    const { count } = await db.from("plan_pulse_answers").select("plan_id", { count: "exact", head: true }).eq("plan_id", plan.plan_id);
    return { answers: count ?? 0 };
  });

/** Sends a reminder to selected members (or everyone with pending activities). */
export const sendReminder = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), employeeIds: z.array(z.string()).min(1).max(200), note: z.string().max(500).optional() }))
  .handler(async ({ context, data }) => {
    const { db, plan, team, managerName } = await managerPlan(context, data.planId);
    if (!["accepted", "in_progress"].includes(plan.status)) throw new Error("Reminders are only for active plans.");
    const { data: emps } = await db.from("employees").select("employee_id").eq("team_id", team).in("employee_id", data.employeeIds).is("termination_date", null);
    const ids = (emps ?? []).map(e => e.employee_id);
    if (!ids.length) throw new Error("No active team members selected.");
    const body = data.note?.trim() || "Friendly reminder: please check our team plan and mark the activities you've done.";
    const { error } = await db.from("plan_member_messages").insert(ids.map(id => ({ plan_id: plan.plan_id, employee_id: id, team_id: team, sender_role: "manager", sender_id: context.userId, kind: "reminder", body })));
    if (error) throw new Error(error.message);
    const accts = await memberAccounts(db, team, ids);
    const stamp = Date.now();
    await notify(db, accts.map(a => ({ user_id: a.id, key: `reminder:${plan.plan_id}:${stamp}`, title: `Reminder from ${managerName}`, body, module: "myplan", entity: plan.plan_id })));
    return { ok: true, sent: ids.length, notified: accts.length };
  });

const threadSel = "id,sender_role,kind,body,created_at";

/** Manager reads the permanent 1:1 thread with one member for a plan. */
export const getMemberThread = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), employeeId: z.string() }))
  .handler(async ({ context, data }) => {
    const { db, plan } = await managerPlan(context, data.planId).catch(async (e) => { throw e; });
    const { data: rows, error } = await db.from("plan_member_messages").select(threadSel).eq("plan_id", plan.plan_id).eq("employee_id", data.employeeId).order("created_at");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Manager writes in the 1:1 thread; the member gets a notification. */
export const postManagerMessage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), employeeId: z.string(), body: z.string().trim().min(1).max(2000) }))
  .handler(async ({ context, data }) => {
    const { db, plan, team, managerName } = await managerPlan(context, data.planId);
    const { data: emp } = await db.from("employees").select("employee_id").eq("employee_id", data.employeeId).eq("team_id", team).maybeSingle();
    if (!emp) throw new Error("That person is not on your team.");
    const { error } = await db.from("plan_member_messages").insert({ plan_id: plan.plan_id, employee_id: data.employeeId, team_id: team, sender_role: "manager", sender_id: context.userId, body: data.body });
    if (error) throw new Error(error.message);
    const accts = await memberAccounts(db, team, [data.employeeId]);
    await notify(db, accts.map(a => ({ user_id: a.id, key: `msg:${plan.plan_id}:${Date.now()}`, title: `Message from ${managerName}`, body: data.body.slice(0, 140), module: "myplan", entity: plan.plan_id })));
    return { ok: true };
  });

/** Team member reads their own thread with the manager for a plan. */
export const getMyThread = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string() }))
  .handler(async ({ context, data }) => {
    const me = await employeeSelf(context);
    const { db } = await import("./huddle.server");
    const { data: rows, error } = await db.from("plan_member_messages").select(threadSel).eq("plan_id", data.planId).eq("employee_id", me.employeeId).eq("team_id", me.team).order("created_at");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Team member replies; the team's manager gets a notification. Closed plans stay readable but locked. */
export const postMyMessage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), body: z.string().trim().min(1).max(2000) }))
  .handler(async ({ context, data }) => {
    const me = await employeeSelf(context);
    const { db } = await import("./huddle.server");
    const { data: p } = await db.from("plans").select("team_id,status,is_simulated").eq("plan_id", data.planId).single();
    if (!p || p.team_id !== me.team) throw new Error("That plan is not for your team.");
    if (p.is_simulated || !["accepted", "in_progress"].includes(p.status)) throw new Error("This plan is closed; the conversation is read-only.");
    const { error } = await db.from("plan_member_messages").insert({ plan_id: data.planId, employee_id: me.employeeId, team_id: me.team, sender_role: "employee", sender_id: context.userId, body: data.body });
    if (error) throw new Error(error.message);
    const { data: mgrs } = await db.from("profiles").select("id").eq("team_id", me.team).is("employee_id", null);
    const { data: roles } = await db.from("user_roles").select("user_id").eq("role", "manager").in("user_id", (mgrs ?? []).map(m => m.id).concat([""]));
    await notify(db, (roles ?? []).map(r => ({ user_id: r.user_id, key: `reply:${data.planId}:${me.employeeId}:${Date.now()}`, title: `Reply from ${me.name ?? "a team member"}`, body: data.body.slice(0, 140), module: "followup", entity: data.planId })));
    return { ok: true };
  });
