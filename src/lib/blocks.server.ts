import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import type { AuthContext } from "./access.server";
import type { BlockInput, proposalSchema } from "./blocks.functions";
import type { z } from "zod";

type Proposal = z.infer<typeof proposalSchema>;
function checked<T extends { error: { message: string } | null }>(r: T): T { if (r.error) throw new Error(r.error.message); return r; }

async function actorLabel(ctx: AuthContext, role: string) {
  const { data } = await ctx.supabase.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  return `${data?.full_name ?? "Unknown"} (${role})`;
}
async function record(blockId: string, ctx: AuthContext, role: string, action: string, changes: Record<string, unknown>) {
  checked(await db.from("block_history").insert({ block_id: blockId, actor_id: ctx.userId, actor_label: await actorLabel(ctx, role), action, changes: changes as never }));
}
const EDITABLE = ["name", "q12_item", "actor", "objective", "instructions", "duration_minutes", "cadence", "measurement", "risk_notes", "engagement_need"] as const;

export async function overview() {
  const [blocks, history, teams, planBlocks, plans, outcomes] = await Promise.all([
    db.from("blocks").select("*").order("block_id"),
    db.from("block_history").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("teams").select("team_id,name,manager_name,function"),
    db.from("plan_blocks").select("block_id, decision, plan_id"),
    db.from("plans").select("plan_id, team_id, status"),
    db.from("outcomes").select("plan_id, team_id, delta"),
  ]);
  for (const r of [blocks, history, teams, planBlocks, plans, outcomes]) checked(r);
  const planById = new Map((plans.data ?? []).map(p => [p.plan_id, p]));
  const stats: Record<string, { proposed: number; accepted: number; teams: { team_id: string; plans: number; accepted: number }[]; avgDelta: number | null }> = {};
  for (const b of blocks.data ?? []) stats[b.block_id] = { proposed: 0, accepted: 0, teams: [], avgDelta: null };
  const perBlockTeam = new Map<string, Map<string, { plans: number; accepted: number }>>();
  for (const pb of planBlocks.data ?? []) {
    const plan = planById.get(pb.plan_id);
    if (!plan || !stats[pb.block_id]) continue;
    stats[pb.block_id].proposed++;
    const accepted = plan.status === "accepted" || plan.status === "completed";
    if (accepted) stats[pb.block_id].accepted++;
    let teamMap = perBlockTeam.get(pb.block_id);
    if (!teamMap) perBlockTeam.set(pb.block_id, teamMap = new Map());
    const t = teamMap.get(plan.team_id) ?? { plans: 0, accepted: 0 };
    t.plans++; if (accepted) t.accepted++;
    teamMap.set(plan.team_id, t);
  }
  const deltaByPlan = new Map<string, number[]>();
  for (const o of outcomes.data ?? []) {
    if (o.delta === null || !o.plan_id) continue;
    const list = deltaByPlan.get(o.plan_id) ?? [];
    list.push(Number(o.delta));
    deltaByPlan.set(o.plan_id, list);
  }
  for (const [blockId, teamMap] of perBlockTeam) {
    const s = stats[blockId]!;
    s.teams = [...teamMap.entries()].map(([team_id, t]) => ({ team_id, ...t })).sort((a, b) => b.plans - a.plans);
    const deltas = [...teamMap.keys()].flatMap(() => {
      const planIds = (planBlocks.data ?? []).filter(pb => pb.block_id === blockId).map(pb => pb.plan_id);
      return planIds.flatMap(pid => deltaByPlan.get(pid) ?? []);
    });
    s.avgDelta = deltas.length ? Math.round((deltas.reduce((a, d) => a + d, 0) / deltas.length) * 100) / 100 : null;
  }
  return { blocks: blocks.data ?? [], history: history.data ?? [], teams: teams.data ?? [], stats };
}

export async function saveBlock(ctx: AuthContext, input: BlockInput, isNew: boolean) {
  const existing = checked(await db.from("blocks").select("*").eq("block_id", input.block_id).maybeSingle()).data;
  if (isNew) {
    if (existing) throw new Error(`Block ${input.block_id} already exists.`);
    checked(await db.from("blocks").insert({ ...input, status: "draft", origin: "manual", created_by: ctx.userId, updated_by: ctx.userId } as never));
    await record(input.block_id, ctx, "hr/dev", "created", { origin: "manual", after: input });
    return { ok: true, block_id: input.block_id };
  }
  if (!existing) throw new Error(`Block ${input.block_id} not found.`);
  const changes: Record<string, { before: unknown; after: unknown }> = {};
  for (const key of EDITABLE) {
    if ((existing as Record<string, unknown>)[key] !== input[key]) changes[key] = { before: (existing as Record<string, unknown>)[key], after: input[key] };
  }
  if (!Object.keys(changes).length) return { ok: true, block_id: input.block_id };
  checked(await db.from("blocks").update({ ...input, updated_by: ctx.userId, updated_at: new Date().toISOString() } as never).eq("block_id", input.block_id));
  await record(input.block_id, ctx, "hr/dev", "edited", changes);
  return { ok: true, block_id: input.block_id };
}

export async function setStatus(ctx: AuthContext, blockId: string, action: "approve" | "suspend" | "activate") {
  const block = checked(await db.from("blocks").select("block_id,status").eq("block_id", blockId).maybeSingle()).data;
  if (!block) throw new Error(`Block ${blockId} not found.`);
  const next = action === "suspend" ? "suspended" : "active";
  if (block.status === next) return { ok: true };
  if (action === "suspend" && block.status !== "active") throw new Error("Only an active block can be suspended.");
  checked(await db.from("blocks").update({ status: next, updated_by: ctx.userId, updated_at: new Date().toISOString() } as never).eq("block_id", blockId));
  // Approved/activated blocks must sit on the Action Graph or the engine can never pick them; link them to the follow-up step.
  if (next === "active" && blockId !== "FUP_01") {
    await db.from("block_edges").upsert({ from_block_id: blockId, to_block_id: "FUP_01" } as never, { onConflict: "from_block_id,to_block_id", ignoreDuplicates: true });
  }
  await record(blockId, ctx, "hr/dev", action === "approve" ? "approved" : action === "suspend" ? "suspended" : "activated", { status: { before: block.status, after: next } });
  return { ok: true };
}

export async function deleteBlock(ctx: AuthContext, blockId: string, confirmation: string) {
  const block = checked(await db.from("blocks").select("block_id,name").eq("block_id", blockId).maybeSingle()).data;
  if (!block) throw new Error(`Block ${blockId} not found.`);
  if (confirmation !== blockId) throw new Error("Enter the exact block id to confirm deletion.");
  const usedInPlans = checked(await db.from("plan_blocks").select("plan_id", { count: "exact", head: true }).or(`block_id.eq.${blockId},replaced_by_block_id.eq.${blockId}`)).count ?? 0;
  const usedInEvents = checked(await db.from("events").select("event_id", { count: "exact", head: true }).eq("block_id", blockId)).count ?? 0;
  if (usedInPlans || usedInEvents) throw new Error(`${blockId} is used in ${usedInPlans} plan(s) and ${usedInEvents} event(s). Suspend it instead so team history stays intact.`);
  checked(await db.from("block_edges").delete().or(`from_block_id.eq.${blockId},to_block_id.eq.${blockId}`));
  checked(await db.from("blocks").delete().eq("block_id", blockId));
  await record(blockId, ctx, "hr/dev", "deleted", { snapshot: block });
  return { ok: true };
}

export async function importBlocks(ctx: AuthContext, rows: BlockInput[]) {
  const ids = rows.map(r => r.block_id);
  if (new Set(ids).size !== ids.length) throw new Error("The CSV contains duplicate block ids.");
  const existing = checked(await db.from("blocks").select("block_id").in("block_id", ids)).data ?? [];
  if (existing.length) throw new Error(`These ids already exist: ${existing.map(b => b.block_id).join(", ")}`);
  const label = await actorLabel(ctx, "hr/dev");
  checked(await db.from("blocks").insert(rows.map(r => ({ ...r, status: "draft", origin: "bulk", created_by: ctx.userId, updated_by: ctx.userId })) as never));
  checked(await db.from("block_history").insert(rows.map(r => ({ block_id: r.block_id, actor_id: ctx.userId, actor_label: label, action: "imported", changes: { origin: "bulk", after: r } })) as never));
  return { ok: true, imported: rows.length };
}

export async function propose(ctx: AuthContext, input: Proposal) {
  const profile = checked(await ctx.supabase.from("profiles").select("full_name,team_id").eq("id", ctx.userId).maybeSingle()).data;
  const blockId = `MGR_${input.q12_item.replace(/[^A-Z0-9]/gi, "").toUpperCase()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  checked(await db.from("blocks").insert({ ...input, block_id: blockId, status: "draft", origin: "manual", created_by: ctx.userId, updated_by: ctx.userId } as never));
  checked(await db.from("block_history").insert({ block_id: blockId, actor_id: ctx.userId, actor_label: `${profile?.full_name ?? "Manager"} (manager · ${profile?.team_id ?? "?"})`, action: "proposed", changes: { origin: "manual", after: input } } as never));
  return { ok: true, block_id: blockId };
}
