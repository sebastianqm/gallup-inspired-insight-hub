import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readAllRows } from "./pagination";
import { teamRanPlan } from "./plan-screens.rules";
import { memberProgress, shouldStartPlan } from "./lifecycle.rules";

export type MemberRow = { employeeId: string; name: string | null; role: string; viewedAt: string | null; completed: number; progress: number; tenure: string; workMode: string | null; employment: string | null; steps: { blockId: string; name: string; minutes: number | null; doneAt: string | null }[] };
type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
const OPEN = ["accepted", "in_progress", "completed", "removed"];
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
  const { db, closeDuePulses } = await import("./huddle.server");
  const { isPulseOpen, pulseWindow } = await import("./lifecycle.rules");
  await db.rpc("start_due_plans");
  await closeDuePulses(me.team);
  const plans = (await readAllRows((from,to)=>db.from("plans").select("plan_id,status,focus_item,accepted_at,created_at,follow_up_date,is_simulated,plan_blocks(block_id,replaced_by_block_id,decision,position,due_date,note)").eq("team_id", me.team).in("status", OPEN).order("created_at").order("plan_id").range(from,to))).filter(teamRanPlan);
  const allPlans = await readAllRows((from,to)=>db.from("plans").select("plan_id,created_at,is_simulated").eq("team_id", me.team).order("plan_id").range(from,to));
  const { planNumber } = await import("./utils");
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  for (const p of plans ?? []) {
    if (p.status === "completed" || p.status === "removed" || p.is_simulated || live(p).some(id=>id.startsWith("FUP_"))) continue;
    await db.from("plan_member_activity").upsert({ plan_id: p.plan_id, employee_id: me.employeeId, user_id: context.userId, kind: "viewed", block_id: "" }, { onConflict: "plan_id,employee_id,kind,block_id", ignoreDuplicates: true });
    if (shouldStartPlan(p, now, true)) {
      await db.from("plans").update({ status: "in_progress" }).eq("plan_id", p.plan_id).eq("status", "accepted");
      await db.from("events").insert({ plan_id: p.plan_id, event_type: "started", actor_role: "Employee" });
      p.status = "in_progress";
    }
  }
  const ids = (plans ?? []).map(p => p.plan_id);
  const [mine, blocks, myPulses] = await Promise.all([
    readAllRows((from,to)=>db.from("plan_member_activity").select("plan_id,block_id").eq("employee_id", me.employeeId).eq("kind", "completed").in("plan_id", ids.length ? ids : [""]).order("id").range(from,to)),
    readAllRows((from,to)=>db.from("blocks").select("block_id,name,objective,instructions,duration_minutes,q12_item").order("block_id").range(from,to)),
    // Only whether THIS member answered — individual scores never leave the server.
    readAllRows((from,to)=>db.from("plan_pulse_answers").select("plan_id").eq("employee_id", me.employeeId).in("plan_id", ids.length ? ids : [""]).order("plan_id").range(from,to)),
  ]);
  const {data:items} = await db.from("q12_items").select("item_id,short_label");
  const answeredPulse = new Set((myPulses ?? []).map(x => x.plan_id));
  const { data: closedFu } = await db.from("plan_followups").select("plan_id").in("plan_id", ids.length ? ids : [""]);
  const pulseClosed = new Set((closedFu ?? []).map(x => x.plan_id));
  return (plans ?? []).map((p) => {
    const seq = live(p);
    const done = (mine ?? []).filter(m => m.plan_id === p.plan_id).map(m => m.block_id);
    const pulse = p.status === "in_progress" && p.follow_up_date
      ? { opens: p.follow_up_date, closes: pulseWindow(p.follow_up_date).closes, open: !pulseClosed.has(p.plan_id) && isPulseOpen(p.follow_up_date, today), answered: answeredPulse.has(p.plan_id) }
      : null;
    return {
      pulseQuestion: items?.find(i=>i.item_id===p.focus_item)?.short_label ?? p.focus_item, readOnly: p.is_simulated || ["completed","removed"].includes(p.status) || live(p).some(id=>id.startsWith("FUP_")), isSimulated: p.is_simulated, createdAt: p.created_at, planId: p.plan_id, number: planNumber(allPlans ?? [], p.plan_id) ?? 0, status: p.status, focus: p.focus_item,
      progress: memberProgress(done, seq),
      pulse,
      steps: seq.map(id => { const b = blocks?.find(x => x.block_id === id); const pb = p.plan_blocks.find(x => (x.replaced_by_block_id ?? x.block_id) === id); return { blockId: id, name: b?.name ?? id, objective: b?.objective ?? null, instructions: b?.instructions ?? null, minutes: b?.duration_minutes ?? null, due: pb?.due_date ?? null, done: done.includes(id) }; }),
    };
  });
});

/** Team member answers the Follow-up pulse: one question (the plan's focus item), 1 to 5, one answer per person. */
export const answerPulse = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), score: z.number().int().min(1).max(5) }))
  .handler(async ({ context, data }) => {
    const me = await employeeSelf(context);
    const { db } = await import("./huddle.server");
    const { isPulseOpen } = await import("./lifecycle.rules");
    const { data: p } = await db.from("plans").select("team_id,status,follow_up_date,is_simulated").eq("plan_id", data.planId).single();
    if (!p || p.team_id !== me.team) throw new Error("That plan is not for your team.");
    const today = new Date().toISOString().slice(0, 10);
    if (p.is_simulated || p.status !== "in_progress" || !p.follow_up_date || !isPulseOpen(p.follow_up_date, today)) throw new Error("This pulse is not open.");
    const { data: closedFu } = await db.from("plan_followups").select("plan_id").eq("plan_id", data.planId).maybeSingle();
    if (closedFu) throw new Error("Your manager already closed this pulse.");
    const r = await db.from("plan_pulse_answers").insert({ plan_id: data.planId, employee_id: me.employeeId, score: data.score });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const markMyActivity = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), blockId: z.string(), done: z.boolean() }))
  .handler(async ({ context, data }) => {
    const me = await employeeSelf(context);
    const { db } = await import("./huddle.server");
    const { data: p } = await db.from("plans").select("team_id,status,is_simulated,plan_blocks(block_id,replaced_by_block_id,decision,position)").eq("plan_id", data.planId).single();
    if (!p || p.team_id !== me.team) throw new Error("That plan is not for your team.");
    if (p.is_simulated || (p.status !== "in_progress" && p.status !== "accepted")) throw new Error("Only active plans can record activity.");
    if (live(p).some(id=>id.startsWith("FUP_"))) throw new Error("Historical plans are read-only.");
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
  const { db, closeDuePulses } = await import("./huddle.server");
  await db.rpc("start_due_plans");
  await closeDuePulses(team);
  const [members, plans, accounts] = await Promise.all([
    readAllRows((from,to)=>db.from("employees").select("employee_id,role,tenure_band,work_mode,employment_type").eq("team_id", team).eq("is_manager", false).is("termination_date", null).order("employee_id").range(from,to)),
    readAllRows((from,to)=>db.from("plans").select("plan_id,status,accepted_at,plan_blocks(block_id,replaced_by_block_id,decision,position)").eq("team_id", team).in("status", OPEN).order("plan_id").range(from,to)),
    readAllRows((from,to)=>db.from("profiles").select("employee_id,full_name").eq("team_id", team).not("employee_id", "is", null).order("id").range(from,to)),
  ]);
  const ids = (plans ?? []).map(p => p.plan_id);
  const act = await readAllRows((from,to)=>db.from("plan_member_activity").select("plan_id,employee_id,kind,block_id,created_at").in("plan_id", ids.length ? ids : [""]).order("id").range(from,to));
  const blockRows = await readAllRows((from,to)=>db.from("blocks").select("block_id,name,duration_minutes").order("block_id").range(from,to));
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
