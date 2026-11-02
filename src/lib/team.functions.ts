import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { memberProgress, shouldStartPlan } from "./lifecycle.rules";

export type MemberRow = { employeeId: string; name: string | null; role: string; viewedAt: string | null; completed: number; progress: number; tenure: string; workMode: string | null; employment: string | null; steps: { blockId: string; name: string; minutes: number | null; doneAt: string | null }[] };
type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
const OPEN = ["accepted", "in_progress", "completed"];
const live = (p: { plan_blocks: { block_id: string; replaced_by_block_id: string | null; decision: string; position: number }[] }) =>
  [...p.plan_blocks].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position).map(b => b.replaced_by_block_id ?? b.block_id);

async function employeeSelf(ctx: Ctx) {
  await (await import("./access.server")).requireAccess(ctx, "module:myplan");
  const { data: p } = await ctx.supabase.from("profiles").select("team_id,employee_id").eq("id", ctx.userId).maybeSingle();
  if (!p?.team_id || !p.employee_id) throw new Error("This account is not linked to a team member.");
  return { team: p.team_id, employeeId: p.employee_id };
}

/** Team member view: opening it counts as a view and starts accepted plans for the whole team. */
export const getMyTeamPlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const me = await employeeSelf(context);
  const { db } = await import("./huddle.server");
  await db.rpc("start_due_plans");
  const { data: plans, error } = await db.from("plans").select("plan_id,status,focus_item,accepted_at,created_at,plan_blocks(block_id,replaced_by_block_id,decision,position,due_date,note)").eq("team_id", me.team).in("status", OPEN).order("created_at");
  if (error) throw new Error(error.message);
  const { data: allPlans } = await db.from("plans").select("plan_id,created_at").eq("team_id", me.team);
  const { planNumber } = await import("./utils");
  const now = new Date();
  for (const p of plans ?? []) {
    if (p.status === "completed") continue;
    await db.from("plan_member_activity").upsert({ plan_id: p.plan_id, employee_id: me.employeeId, user_id: context.userId, kind: "viewed", block_id: "" }, { onConflict: "plan_id,employee_id,kind,block_id", ignoreDuplicates: true });
    if (shouldStartPlan(p, now, true)) {
      await db.from("plans").update({ status: "in_progress" }).eq("plan_id", p.plan_id).eq("status", "accepted");
      await db.from("events").insert({ plan_id: p.plan_id, event_type: "started", actor_role: "Employee" });
      p.status = "in_progress";
    }
  }
  const ids = (plans ?? []).map(p => p.plan_id);
  const [{ data: mine }, { data: blocks }] = await Promise.all([
    db.from("plan_member_activity").select("plan_id,block_id").eq("employee_id", me.employeeId).eq("kind", "completed").in("plan_id", ids.length ? ids : [""]),
    db.from("blocks").select("block_id,name,objective,instructions,duration_minutes,q12_item"),
  ]);
  return (plans ?? []).map((p) => {
    const seq = live(p);
    const done = (mine ?? []).filter(m => m.plan_id === p.plan_id).map(m => m.block_id);
    return {
      planId: p.plan_id, number: planNumber(allPlans ?? [], p.plan_id), status: p.status, focus: p.focus_item,
      progress: memberProgress(done, seq),
      steps: seq.map(id => { const b = blocks?.find(x => x.block_id === id); const pb = p.plan_blocks.find(x => (x.replaced_by_block_id ?? x.block_id) === id); return { blockId: id, name: b?.name ?? id, objective: b?.objective ?? null, instructions: b?.instructions ?? null, minutes: b?.duration_minutes ?? null, due: pb?.due_date ?? null, done: done.includes(id) }; }),
    };
  });
});

export const markMyActivity = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), blockId: z.string(), done: z.boolean() }))
  .handler(async ({ context, data }) => {
    const me = await employeeSelf(context);
    const { db } = await import("./huddle.server");
    const { data: p } = await db.from("plans").select("team_id,status,plan_blocks(block_id,replaced_by_block_id,decision,position)").eq("plan_id", data.planId).single();
    if (!p || p.team_id !== me.team) throw new Error("That plan is not for your team.");
    if (p.status !== "in_progress" && p.status !== "accepted") throw new Error("Only active plans can record activity.");
    if (!live(p).includes(data.blockId)) throw new Error("This activity is not in that plan.");
    if (p.status === "accepted") await db.from("plans").update({ status: "in_progress" }).eq("plan_id", data.planId).eq("status", "accepted");
    const key = { plan_id: data.planId, employee_id: me.employeeId, kind: "completed", block_id: data.blockId };
    const r = data.done
      ? await db.from("plan_member_activity").upsert({ ...key, user_id: context.userId }, { onConflict: "plan_id,employee_id,kind,block_id", ignoreDuplicates: true })
      : await db.from("plan_member_activity").delete().match(key);
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

/** Manager view: who is in each plan, who has seen it and individual/team activity progress. */
export const getTeamPlanProgress = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireAccess(context, "module:followup");
  const [{ data: ok }, { data: prof }] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "manager" }),
    context.supabase.from("profiles").select("team_id").eq("id", context.userId).maybeSingle(),
  ]);
  if (!ok || !prof?.team_id) throw new Error("Only managers can see team progress.");
  const team = prof.team_id;
  const { db } = await import("./huddle.server");
  await db.rpc("start_due_plans");
  const [{ data: members }, { data: plans }, { data: accounts }] = await Promise.all([
    db.from("employees").select("employee_id,role,tenure_band,work_mode,employment_type").eq("team_id", team).eq("is_manager", false).is("termination_date", null).order("employee_id"),
    db.from("plans").select("plan_id,status,accepted_at,plan_blocks(block_id,replaced_by_block_id,decision,position)").eq("team_id", team).in("status", OPEN),
    db.from("profiles").select("employee_id,full_name").eq("team_id", team).not("employee_id", "is", null),
  ]);
  const ids = (plans ?? []).map(p => p.plan_id);
  const { data: act } = await db.from("plan_member_activity").select("plan_id,employee_id,kind,block_id,created_at").in("plan_id", ids.length ? ids : [""]);
  const { data: blockRows } = await db.from("blocks").select("block_id,name,duration_minutes");
  const result: Record<string, unknown> = {};
  for (const p of plans ?? []) {
    const seq = live(p);
    const rows = (members ?? []).map(m => {
      const mine = (act ?? []).filter(a => a.plan_id === p.plan_id && a.employee_id === m.employee_id);
      const done = mine.filter(a => a.kind === "completed").map(a => a.block_id);
      return {
        employeeId: m.employee_id, name: accounts?.find(a => a.employee_id === m.employee_id)?.full_name ?? null, role: m.role ?? "Team member",
        viewedAt: mine.find(a => a.kind === "viewed")?.created_at ?? null, completed: done.length, progress: memberProgress(done, seq),
        tenure: m.tenure_band, workMode: m.work_mode, employment: m.employment_type,
        steps: seq.map(id => ({ blockId: id, name: blockRows?.find(b => b.block_id === id)?.name ?? id, minutes: blockRows?.find(b => b.block_id === id)?.duration_minutes ?? null, doneAt: mine.find(a => a.kind === "completed" && a.block_id === id)?.created_at ?? null })),
      };
    });
    const startsAt = p.status === "accepted" && p.accepted_at ? new Date(new Date(p.accepted_at).getTime() + 24 * 3600_000).toISOString() : null;
    result[p.plan_id] = {
      members: rows.length, viewed: rows.filter(r => r.viewedAt).length, total: seq.length, startsAt,
      teamProgress: rows.length ? rows.reduce((s, r) => s + r.progress, 0) / rows.length : 0, rows,
    };
  }
  return { teamSize: members?.length ?? 0, plans: result as Record<string, { members: number; viewed: number; total: number; startsAt: string | null; teamProgress: number; rows: MemberRow[] }> };
});
