import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canEditPlan, canDeletePlan, hasRunningArea } from "./lifecycle.rules";

const role = z.enum(["Manager", "Developer", "HR", "Employee"]).optional();
const srv = () => import("./huddle.server");

type AuthCtx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
/** Verifies the caller holds the manager role and returns the team they manage. */
async function managerTeam(ctx: AuthCtx) {
  await (await import("./access.server")).readAccess(ctx);
  const [{ data: ok }, { data: p }] = await Promise.all([
    ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "manager" }),
    ctx.supabase.from("profiles").select("team_id").eq("id", ctx.userId).maybeSingle(),
  ]);
  if (!ok || !p?.team_id) throw new Error("Only managers can change a plan.");
  return p.team_id;
}
async function assertPlanOwner(ctx: AuthCtx, planId: string) {
  const team = await managerTeam(ctx);
  const s = await srv();
  const { data: plan } = await s.db.from("plans").select("team_id").eq("plan_id", planId).single();
  if (!plan || plan.team_id !== team) throw new Error("You can only change plans for your own team.");
  return team;
}

async function assertEditable(planId: string) {
  const s = await srv();
  const { data: p } = await s.db.from("plans").select("status,is_simulated,plan_blocks(block_id)").eq("plan_id", planId).single();
  if (!p || p.is_simulated || p.plan_blocks.some(b=>b.block_id.startsWith("FUP_")) || !canEditPlan(p)) throw new Error("Only drafts and new plans can be edited.");
}
export const deletePlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    const team = await assertPlanOwner(context, data.planId);
    const s = await srv();
    const { data: p } = await s.db.from("plans").select("*").eq("plan_id", data.planId).single();
    if (!p || p.is_simulated || !canDeletePlan(p)) throw new Error("Only drafts, accepted and in-progress plans can be deleted.");
    const { error } = await s.db.from("plans").update({ status: "removed" }).eq("plan_id", data.planId).eq("status", p.status);
    if (error) throw new Error(error.message);
    await s.db.from("events").insert({ plan_id: data.planId, event_type: "removed", actor_role: "Manager" });
    await s.db.from("traces").insert({ plan_id: data.planId, request_type: "manager_delete", inputs: { team_id: team, user_id: context.userId, previous_status: p.status }, module_calls: [], validator_results: [], model_version: "deterministic" });
    return { ok: true };
  });

/** Manager edits the whole sequence (reorder, add, remove) plus per-step schedule. */
export const savePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      planId: z.string(),
      accept: z.boolean().default(false),
      sizeException: z.boolean().default(false),
      sizeExceptionReason: z.string().max(500).optional(),
      steps: z
        .array(z.object({ block_id: z.string(), due_date: z.string().nullable(), owner: z.string().max(80).nullable(), note: z.string().max(500).nullable() }))
        .max(5),
    }),
  )
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    const team = await assertPlanOwner(context, data.planId);
    await assertEditable(data.planId);
    const s = await srv();
    const { checkManagerSequence } = await import("./engine");
    const { followUpDate, unitsPlanned } = await import("./lifecycle.rules");
    const { data: pl } = await s.db.from("plans").select("focus_item, recommended_sequence").eq("plan_id", data.planId).single();
    const r = await s.recommendCore(team, "Manager", pl?.focus_item ?? undefined);
    const seq = data.steps.map((x) => x.block_id);
    if (seq.length === 5 && (!data.sizeException || !data.sizeExceptionReason?.trim())) {
      throw new Error("A 5-block plan needs the exception marked with a written reason.");
    }
    const checks = checkManagerSequence(seq, r.eligible.map((b) => b.block_id), r.catalog.edges, r.catalog.blocks, r.ctx, { sizeException: data.sizeException });
    const failed = checks.filter((c) => c.hard && !c.pass);
    if (failed.length) throw new Error(failed.map((c) => c.detail).join("; "));
    const scoreOf = (id: string) => {
      const f = r.scored.find((x) => x.block_id === id);
      if (!f) return {};
      const { block_id: _b, ...sc } = f;
      return sc;
    };
    await s.db.from("plan_blocks").delete().eq("plan_id", data.planId);
    await s.db.from("plan_blocks").insert(
      data.steps.map((st, i) => ({
        plan_id: data.planId,
        position: i + 1,
        block_id: st.block_id,
        decision: data.accept ? "accepted" : "pending",
        due_date: st.due_date || null,
        owner: st.owner || null,
        note: st.note || null,
        units_planned: unitsPlanned(st.block_id),
        ...scoreOf(st.block_id),
      })),
    );
    // Fixed Follow-up system step: last block due date + measurement window (default 6 weeks, or a longer block window).
    const planBlocks = r.catalog.blocks.filter((b) => seq.includes(b.block_id));
    const followUp = seq.length ? followUpDate(data.steps, planBlocks) : null;
    // Compare with the agent's recommendation: accepted (no change) or changed, with a one-line summary.
    const recommended = (pl?.recommended_sequence ?? "").split(" > ").filter(Boolean);
    const removed = recommended.filter((id) => !seq.includes(id));
    const added = seq.filter((id) => !recommended.includes(id));
    const sameOrder = recommended.length === seq.length && recommended.every((id, i) => seq[i] === id);
    const decision = recommended.length === 0 ? null : sameOrder ? "accepted" : "changed";
    const summary = recommended.length === 0
      ? null
      : sameOrder
        ? "Kept the recommended sequence."
        : [
            removed.length ? `Removed ${removed.join(", ")}` : null,
            added.length ? `added ${added.join(", ")}` : null,
            !removed.length && !added.length ? "reordered the steps" : null,
          ].filter(Boolean).join("; ") + ".";
    const { error: saveError } = await s.db.from("plans").update({
      block_sequence: seq.join(" > "),
      status: data.accept ? "accepted" : "proposed",
      is_draft: !data.accept,
      decided_by: "Manager",
      follow_up_date: followUp,
      size_exception: seq.length > 3,
      size_exception_reason: seq.length > 3 ? data.sizeExceptionReason?.trim() ?? null : null,
      ...(decision ? { decision } : {}),
      ...(summary ? { manager_change_summary: summary } : {}),
    }).eq("plan_id", data.planId);
    if (saveError) throw new Error(saveError.message);
    // Keep the agent's ranked list in sync with the manager's final plan.
    if (recommended.length) {
      if (removed.length) await s.db.from("plan_recommendations").update({ in_final_plan: false, manager_action: "removed_or_replaced" }).eq("plan_id", data.planId).in("block_id", removed);
      if (seq.length) await s.db.from("plan_recommendations").update({ in_final_plan: true, manager_action: "kept" }).eq("plan_id", data.planId).in("block_id", seq);
    }
    if (data.accept) await s.db.from("events").insert(seq.map((b) => ({ plan_id: data.planId, block_id: b, event_type: "accepted", actor_role: "Manager" })));
    await s.db.from("traces").insert({
      plan_id: data.planId,
      request_type: data.accept ? "manager_accept" : "manager_edit",
      inputs: { team_id: team, user_id: context.userId, steps: data.steps },
      module_calls: [{ module: "manager_edit", output: seq }] as never,
      validator_results: checks as never,
      model_version: "rec-v2 (deterministic)",
    });
    return { ok: true, checks };
  });

export const analyzeTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string(), focusItem: z.string().optional() }))
  .handler(async ({ data, context }) => {
    const { requireAccess } = await import("./access.server");
    const state = await (await import("./access.server")).readAccess(context);
    const allowed = ["home", "insights", "builder", "followup", "tests"].some(m => {
      const key = `module:${m}`;
      return state.role === "developer" ? m === "tests" && state.access[key] !== false : state.access[key] !== false;
    });
    if (!allowed) throw new Error("No access to engagement analysis.");
    if (state.role === "manager" && await managerTeam(context) !== data.teamId) throw new Error("You can only analyze your own team.");
    return (await srv()).analyze(data.teamId, data.focusItem);
  });

export const getEligible = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string(), focusItem: z.string().optional() }))
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    if (await managerTeam(context) !== data.teamId) throw new Error("You can only plan for your own team.");
    const s = await srv();
    const { canStartBlock } = await import("./engine");
    const r = await s.recommendCore(data.teamId, "Manager", data.focusItem);
    // All active blocks the team may use; canStart marks the ones that may open a plan.
    return r.eligible.map((b) => ({ block_id: b.block_id, canStart: canStartBlock(b, r.ctx) }));
  });

/** analyze -> eligible -> recommend -> validators. Saves the plan only if every validator passes. */
export const recommendPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string(), role, dryRun: z.boolean().optional(), focusItem: z.string().optional() }))
  .handler(async ({ data: input, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    const team = await managerTeam(context);
    if (input.teamId !== team) throw new Error("You can only plan for your own team.");
    const data = { ...input, role: "Manager" as const };
    const s = await srv();
    const r = await s.recommendCore(data.teamId, data.role, data.focusItem);
    const ok = r.validators.every((v) => v.pass);
    let planId: string | null = null;
    if (ok && !data.dryRun && !r.analysis.refused) {
      const a = r.analysis;
      const { data: existing } = await s.db.from("plans").select("status,focus_item").eq("team_id", team);
      if (hasRunningArea(existing ?? [], a.focusItem)) throw new Error("This area already has a plan in progress. Open that plan instead.");
      const { data: sig } = await s.db
        .from("signals")
        .insert({
          team_id: data.teamId,
          metric_id: a.focusItem,
          baseline_value: a.baseline,
          current_value: a.current,
          company_value: a.companyAvg,
          delta: a.delta,
          respondents: a.respondents,
          segment_definition: "Team members only, baseline vs latest pulse",
          confidence: a.confidence,
        })
        .select("signal_id")
        .single();
      const { followUpDate } = await import("./lifecycle.rules");
      const planBlocks = r.catalog.blocks.filter((b) => r.seq.includes(b.block_id));
      const { data: plan, error: planError } = await s.db
        .from("plans")
        .insert({ team_id: data.teamId, recommender_version: s.RECOMMENDER_VERSION, signal_id: sig?.signal_id ?? null, status: "proposed", focus_item: r.analysis.focusItem, block_sequence: r.seq.join(" > "), follow_up_date: r.seq.length ? followUpDate([], planBlocks) : null })
        .select("plan_id")
        .single();
      if (!plan) throw new Error(planError?.message ?? "Could not create a plan.");
      planId = plan.plan_id;
      const { unitsPlanned } = await import("./lifecycle.rules");
      await s.db.from("plan_blocks").insert(
        r.seq.map((id, i) => {
          const scored = r.scored.find((x) => x.block_id === id);
          if (!scored) throw new Error("Block score not found.");
          const { block_id: _b, ...sc } = scored;
          return { plan_id: plan.plan_id, position: i + 1, block_id: id, decision: "pending", units_planned: unitsPlanned(id), ...sc };
        }),
      );
      // Record what the agent recommended: survey period, sequence and explanation.
      // plan_recommendations holds one row per RECOMMENDED block only (rank 1..n);
      // the full ranked list stays in the trace, so times_recommended counts real recommendations.
      await s.db.from("plans").update({
        source_wave_id: a.currentWave,
        recommended_sequence: r.seq.join(" > "),
        recommendation_explanation: r.rationale,
      }).eq("plan_id", plan.plan_id);
      if (r.seq.length) {
        const { error: recError } = await s.db.from("plan_recommendations").insert(
          r.seq.map((id, i) => {
            const sc = r.scored.find((x) => x.block_id === id);
            if (!sc) throw new Error("Block score not found.");
            return {
              plan_id: plan.plan_id,
              rank: i + 1,
              block_id: id,
              score_relevance: sc.score_relevance,
              score_evidence: sc.score_evidence,
              score_effort: sc.score_effort,
              score_learned: sc.score_learned,
              score_final: sc.score_final,
              in_final_plan: true,
            };
          }),
        );
        if (recError) throw new Error(recError.message);
      }
    }
    const { data: tr } = await s.db
      .from("traces")
      .insert({
        plan_id: planId,
        request_type: data.dryRun ? "recommend_dry_run" : "recommend",
        inputs: { team_id: data.teamId, role: data.role, focus_item: r.ctx.focusItem },
        module_calls: r.calls as never,
        validator_results: r.validators as never,
        model_version: "rec-v2 (deterministic)",
      })
      .select("trace_id")
      .single();
    return { ok, planId, traceId: tr?.trace_id ?? null, seq: r.seq, validators: r.validators, refused: r.analysis.refused };
  });

export const getReplaceOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), position: z.number() }))
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    await assertPlanOwner(context, data.planId);
    await assertEditable(data.planId);
    return (await srv()).replaceOptionsFor(data.planId, data.position);
  });

export const decideBlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      planId: z.string(),
      position: z.number(),
      decision: z.enum(["accepted", "replaced", "removed"]),
      replacementId: z.string().optional(),
      role,
    }),
  )
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    await assertPlanOwner(context, data.planId);
    await assertEditable(data.planId);
    const s = await srv();
    const { data: pb } = await s.db.from("plan_blocks").select("*").eq("plan_id", data.planId).eq("position", data.position).single();
    if (!pb) throw new Error("Plan block not found");
    const patch: { decision: string; replaced_by_block_id?: string | null } = { decision: data.decision };
    if (data.decision === "replaced") {
      const opts = await s.replaceOptionsFor(data.planId, data.position);
      if (!opts.some((o) => o.block_id === data.replacementId)) throw new Error("That block is not an eligible replacement.");
      patch.replaced_by_block_id = data.replacementId ?? null;
    }
    await s.db.from("plan_blocks").update(patch).eq("plan_id", data.planId).eq("position", data.position);
    await s.db.from("events").insert({ plan_id: data.planId, block_id: data.replacementId ?? pb.block_id, event_type: data.decision, actor_role: "Manager" });
    const { data: all } = await s.db.from("plan_blocks").select("decision").eq("plan_id", data.planId);
    if (all?.every((x) => x.decision !== "pending")) await s.db.from("plans").update({ status: "accepted" }).eq("plan_id", data.planId);
    return { ok: true };
  });

export const logEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), blockId: z.string(), type: z.enum(["started", "completed", "followup_sent"]), outcome: z.enum(["completed", "partial", "not_done"]).optional(), unitsDone: z.number().int().min(0).optional(), role }))
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:followup");
    await assertPlanOwner(context, data.planId);
    const s = await srv();
    const { data: plan } = await s.db.from("plans").select("status,is_simulated").eq("plan_id", data.planId).single();
    if (!plan || plan.is_simulated || !["accepted", "in_progress"].includes(plan.status)) throw new Error("Only accepted and in-progress plans can record activity.");
    const { data: blocks } = await s.db.from("plan_blocks").select("block_id,replaced_by_block_id,decision").eq("plan_id", data.planId);
    const live = (blocks ?? []).filter(b => b.decision !== "removed").map(b => b.replaced_by_block_id ?? b.block_id);
    if(live.some(id=>id.startsWith("FUP_"))) throw new Error("Historical plans containing Follow-up blocks are read-only.");
    // FOLLOWUP is the fixed system Follow-up step: it is never a plan block and never counts toward completion.
    const isFollowUpStep = data.blockId === "FOLLOWUP" && data.type === "followup_sent";
    if (!isFollowUpStep && !live.includes(data.blockId)) throw new Error("This block is not in that plan.");
    const { error: startedError } = await s.db.from("plans").update({ status: "in_progress" }).eq("plan_id", data.planId);
    if (startedError) throw new Error(startedError.message);
    if (isFollowUpStep) {
      // block_id stays NULL (no blocks row named FOLLOWUP); the step is identified by event_code.
      const { error: eventError } = await s.db.from("events").insert({ plan_id: data.planId, block_id: null, event_type: "followup_sent", event_code: "FOLLOWUP", actor_role: "Manager" });
      if (eventError) throw new Error(eventError.message);
      return { ok: true };
    }
    // Block result: completed, partly done or not done. The plan stays in progress until the Follow-up is answered.
    const result = data.outcome ?? "completed";
    const eventType = result === "completed" ? "completed" : "not_completed";
    const { error: eventError } = await s.db.from("events").insert({ plan_id: data.planId, block_id: data.blockId, event_type: eventType, event_code: result === "completed" ? null : result, actor_role: "Manager" });
    if (eventError) throw new Error(eventError.message);
    const { data: blk } = await s.db.from("blocks").select("measurement").eq("block_id", data.blockId).maybeSingle();
    const { unitsPlanned, unitsDoneFor } = await import("./lifecycle.rules");
    const planned = unitsPlanned(data.blockId);
    const { error: pbError } = await s.db.from("plan_blocks").update({
      completion_status: result,
      units_planned: planned,
      units_done: unitsDoneFor(result, planned, data.unitsDone ?? null),
      completion_measure: blk?.measurement ?? null,
      completed_at: result === "completed" ? new Date().toISOString().slice(0, 10) : null,
    }).eq("plan_id", data.planId).or(`block_id.eq.${data.blockId},replaced_by_block_id.eq.${data.blockId}`);
    if (pbError) throw new Error(pbError.message);
    return { ok: true };
  });

/** Manager answers the two Follow-up questions: the plan closes and connection learning runs. */
export const answerFollowup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ planId: z.string(), didWhatWeSaid: z.enum(["yes", "partly", "no"]), madeDifference: z.enum(["yes", "unsure", "no"]) }))
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:followup");
    await assertPlanOwner(context, data.planId);
    const s = await srv();
    const { data: plan } = await s.db.from("plans").select("status, team_id,is_simulated").eq("plan_id", data.planId).single();
    if (!plan || plan.is_simulated || plan.status !== "in_progress") throw new Error("Only in-progress plans can be closed with the Follow-up.");
    const { data: fu } = await s.db.from("plan_followups").select("plan_id").eq("plan_id", data.planId).maybeSingle();
    if (!fu) throw new Error("The follow-up pulse is still open. It closes 7 days after the Follow-up date.");
    const { data: pbs } = await s.db.from("plan_blocks").select("decision,completion_status").eq("plan_id", data.planId);
    const missing = (pbs ?? []).filter(b => b.decision !== "removed" && !b.completion_status).length;
    if (missing) throw new Error(`Record a result for every block first (${missing} missing).`);
    const { data: teamRow } = await s.db.from("teams").select("manager_id").eq("team_id", plan.team_id).single();
    const { error: fuError } = await s.db.from("plan_followups").update({ did_what_we_said: data.didWhatWeSaid, made_difference: data.madeDifference, answered_at: new Date().toISOString(), answered_by: teamRow?.manager_id ?? null }).eq("plan_id", data.planId);
    if (fuError) throw new Error(fuError.message);
    const { error } = await s.db.from("plans").update({ status: "completed", closed_at: new Date().toISOString() }).eq("plan_id", data.planId);
    if (error) throw new Error(error.message);
    const learning = await (await import('./block-connections.server')).processConnectionLearning(data.planId, context.userId);
    return { ok: true, learning };
  });

/** Block associations from the learning stats view (real + simulated history, all window lengths). */
export const getBlockEffects = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireAccess(context, "module:followup");
  const s = await srv();
  const { data, error } = await s.db.from("block_learning_stats").select("block_id, outcomes, avg_change");
  const sd = await s.loadEvidenceSd();
  const { evidenceLevel } = await import("./evidence.rules");
  if (error) throw new Error(error.message);
  const byId = new Map<string, { cycles: number; weighted: number }>();
  for (const r of data ?? []) {
    if (!r.block_id) continue;
    const cur = byId.get(r.block_id) ?? { cycles: 0, weighted: 0 };
    const n = Number(r.outcomes ?? 0);
    cur.cycles += n;
    if (r.avg_change !== null && n > 0) cur.weighted += Number(r.avg_change) * n;
    byId.set(r.block_id, cur);
  }
  return [...byId.entries()]
    .map(([block_id, v]) => ({
      block_id,
      cycles: v.cycles,
      mean_delta: Math.round((v.cycles ? v.weighted / v.cycles : 0) * 100) / 100,
      reportable: v.cycles >= 3,
      evidence: evidenceLevel(v.cycles, v.cycles ? v.weighted / v.cycles : null, sd).label,
    }))
    .sort((a, b) => a.block_id.localeCompare(b.block_id));
});

export const rebuildFromTrace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ traceId: z.string() }))
  .handler(async ({ data, context }) => {
    await (await import("./access.server")).requireAccess(context, "module:audit");
    const s = await srv();
    const { data: t } = await s.db.from("traces").select("*").eq("trace_id", data.traceId).single();
    if (!t) throw new Error("Trace not found");
    const inputs = t.inputs as { team_id: string; role?: string; focus_item?: string };
    const calls = (t.module_calls as { module: string; output: unknown }[]) ?? [];
    const original = (calls.find((c) => c.module === "recommend")?.output as string[]) ?? [];
    // A trace is only compared with the recommender version that produced it.
    const version = String(t.model_version ?? "").split(" ")[0] || "rec-v1";
    if (version !== s.RECOMMENDER_VERSION) return { original, rebuilt: [] as string[], match: null, skipped: `Made by ${version}; the current recommender is ${s.RECOMMENDER_VERSION}, so it is not compared.`, validators: [] };
    const r = await s.recommendCore(inputs.team_id, inputs.role ?? "Manager", inputs.focus_item);
    return { original, rebuilt: r.seq, match: JSON.stringify(original) === JSON.stringify(r.seq), skipped: null, validators: r.validators };
  });

export const chat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      message: z.string().max(2000),
      sessionId: z.string().min(1).max(100),
      teamId: z.string().optional(),
      role,
      blockId: z.string().nullable(),
      forceAgent: z.enum(["coach", "evidence_plan"]).optional(),
      timeZone: z.string().max(64).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const team = await managerTeam(context);
    const { requireAccess } = await import("./access.server");
    if (data.forceAgent === "coach") await requireAccess(context, "module:coach");
    if (data.forceAgent === "evidence_plan") await requireAccess(context, "module:builder");
    // Bind histories to the authenticated identity, not a browser-supplied session alone.
    const sessionId = `${context.userId}:${data.sessionId}`;
    const { handleChat } = await import("./agents.server");
    const r = await handleChat({ message: data.message, sessionId, teamId: team, role: "Manager", blockId: data.blockId, userId: context.userId, timeZone: data.timeZone ?? null, ...(data.forceAgent ? { forceAgent: data.forceAgent } : {}) }, async agent => { await requireAccess(context, `agent:${agent}`); });
    return { json: JSON.stringify(r) };
  });

export const endCoachSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.string().min(1).max(100) }))
  .handler(async ({ data, context }) => {
    const team = await managerTeam(context);
    await (await import("./access.server")).requireAccess(context, "module:coach");
    const s = await srv();
    await s.db.from("coach_sessions").update({ status: "closed", close_reason: "ended_by_user", closed_at: new Date().toISOString() }).eq("session_id", `${context.userId}:${data.sessionId}`).eq("team_id", team).eq("status", "open");
    return { ok: true };
  });

export const coachDraftNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.string().min(1).max(100), blockId: z.string() }))
  .handler(async ({ data, context }) => {
    await managerTeam(context);
    const { requireAccess } = await import("./access.server");
    await requireAccess(context, "module:coach");
    await requireAccess(context, "agent:coach");
    const { draftFollowupNote } = await import("./agents.server");
    const sessionId = `${context.userId}:${data.sessionId}`;
    return { note: await draftFollowupNote(sessionId, data.blockId, { userId: context.userId, sessionId }) };
  });

/** Manager saves the record: note on the plan step + completed event. The coach never writes these. */
export const saveBlockRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ blockId: z.string(), note: z.string().max(1000) }))
  .handler(async ({ data, context }) => {
    const team = await managerTeam(context);
    await (await import("./access.server")).requireAccess(context, "module:coach");
    const s = await srv();
    const { data: candidates } = await s.db.from("plans").select("plan_id, plan_blocks(position, block_id, replaced_by_block_id)").eq("team_id", team).in("status", ["accepted", "in_progress"]).order("created_at", { ascending: false });
    const plan = candidates?.find(p => p.plan_blocks.some(b => (b.replaced_by_block_id ?? b.block_id) === data.blockId));
    if (!plan) throw new Error("Your team has no plan yet.");
    const pb = plan.plan_blocks.find((p) => (p.replaced_by_block_id ?? p.block_id) === data.blockId);
    if (!pb) throw new Error("That block is not in your current plan.");
    const { error: progressError } = await s.db.from("plans").update({ status: "in_progress" }).eq("plan_id", plan.plan_id);
    if (progressError) throw new Error(progressError.message);
    // The plan stays in progress until the manager answers the Follow-up questions.
    await s.db.from("plan_blocks").update({ note: data.note, completion_status: "completed", completed_at: new Date().toISOString().slice(0, 10) }).eq("plan_id", plan.plan_id).eq("position", pb.position);
    await s.db.from("events").insert({ plan_id: plan.plan_id, block_id: data.blockId, event_type: "completed", actor_role: "manager" });
    return { ok: true };
  });

/** Agent test suite for the System Checks page. Managers or developers. */
export const runAgentChecks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ suite: z.enum(["orchestrator", "data", "evidence", "coach"]),runId:z.string().uuid().optional() }))
  .handler(async ({ data, context }) => {
    const { requireAccess } = await import("./access.server");
    await requireAccess(context, "module:tests");
    // Routing suites can dispatch any agent: verify every agent before running them.
    for (const agent of data.suite === "orchestrator" ? ["orchestrator", "data", "evidence", "coach"] : [data.suite, ...(data.suite === "coach" ? ["orchestrator"] : [])]) await requireAccess(context, `agent:${agent}`);
    const [{ data: m }, { data: d }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "manager" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "developer" }),
    ]);
    if (!m && !d) throw new Error("Only managers or developers can run checks.");
    const { agentChecks } = await import("./agent-checks.server");
    const progress=data.runId?(await import('./checks.server')).progressWriter(data.runId,context.userId,data.suite):undefined;
    return agentChecks(data.suite, context.userId,progress);
  });

/** Nine end-to-end checks for the Auditor test page. */
export const runChecks = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({runId:z.string().uuid().optional()}).optional()).handler(async ({ context,data }) => {
  await (await import("./access.server")).requireAccess(context, "module:tests");
  const s = await srv();
  const progress=data?.runId?(await import('./checks.server')).progressWriter(data.runId,context.userId,'engine'):undefined;
  const {checkDescription}=await import('./checks.rules');
  const out: { name: string; pass: boolean; detail: string }[] = [];
  const add = (name: string, pass: boolean, detail: string) => out.push({ name, pass, detail });
  const safe = async (name: string, fn: () => Promise<void>) => {
    const position=out.length;
    await progress?.({phase:'running',position,name,description:checkDescription('engine',name)});
    try {
      await fn();
    } catch (e) {
      add(name, false, e instanceof Error ? e.message : String(e));
    }
    const result=out[position];
    if(result)await progress?.({phase:'finished',position,name,description:checkDescription('engine',name),pass:result.pass,detail:result.detail});
  };
  await safe("Block learning: completion, history and privacy", async () => {
    const checked = await s.db.rpc('block_learning_acceptance_checks');
    if(checked.error) throw new Error(checked.error.message);
    const results = checked.data as Record<string,boolean>;
    add('Block learning: completion, history and privacy',Object.values(results).every(Boolean),JSON.stringify(results));
  });
  await safe("Simulated history follows library rules", async () => {
    const cat=await s.loadCatalog();
    const { readAllRows } = await import("./pagination");
    const plans=await readAllRows((from,to)=>s.db.from("plans").select("plan_id,focus_item,size_exception,created_at,plan_blocks(block_id,replaced_by_block_id,position,decision)").eq("is_simulated",true).order("plan_id").range(from,to));
    const events=await readAllRows((from,to)=>s.db.from("block_connection_events").select("kind,from_block_id,to_block_id,created_at").in("kind",["suggested","removed"]).order("id").range(from,to));
    const {historicalSequenceValid}=await import("./plan-screens.rules");
    const invalid=(plans??[]).filter(p=>!historicalSequenceValid(p,cat.blocks,cat.edges,events??[]));
    add("Simulated history follows library rules",invalid.length===0,`${plans?.length??0} simulated plans checked; ${invalid.length} invalid. ${invalid.map(p=>p.plan_id).join(", ")}${!plans?.length ? " No simulated plans installed — structural data acceptance unverified." : ""}`);
  });
  await safe("Simulated history has no side effects and counts in learning", async () => {
    const { readAllRows } = await import("./pagination");
    const plans=await readAllRows((from,to)=>s.db.from("plans").select("plan_id").eq("is_simulated",true).order("plan_id").range(from,to));
    const ids=(plans??[]).map(p=>p.plan_id);
    const simEvents=await readAllRows((from,to)=>s.db.from("block_connection_events").select("id,kind,from_block_id,to_block_id,created_at").eq("is_simulated",true).order("id").range(from,to));
    const [simJobs,trial,connStats,realJobs]=await Promise.all([
      s.db.from("block_learning_jobs").select("id,status").eq("is_simulated",true),
      s.db.from("block_trial_links").select("from_block_id,to_block_id"),
      s.db.from("block_connection_stats").select("from_block_id,to_block_id"),
      s.db.from("block_learning_jobs").select("id").in("plan_id",ids.length?ids:[""]).eq("is_simulated",false),
    ]);
    for(const r of [simJobs,trial,connStats,realJobs]) if(r.error) throw new Error(r.error.message);
    const openSim=(simJobs.data??[]).filter(j=>j.status==="pending"||j.status==="running").length;
    const {trialLinksAt}=await import("./plan-screens.rules");
    const cat=await s.loadCatalog();
    const expectedTrial=trialLinksAt(simEvents??[],cat.edges.filter(e=>!e.trial),new Date(Date.now()+1000).toISOString());
    const key=(e:{from_block_id:string|null;to_block_id:string|null})=>`${e.from_block_id}>${e.to_block_id}`;
    const trialSet=new Set((trial.data??[]).map(key));
    const missingTrial=expectedTrial.filter(e=>!trialSet.has(key(e))).length;
    const simIds=[...ids,...(simJobs.data??[]).map(j=>j.id),...(simEvents??[]).map(e=>e.id)];
    const [jobs,notifications,stats,portfolio]=await Promise.all([
      Promise.resolve(realJobs),
      s.db.from("notifications").select("id").in("entity_id",simIds.length?simIds:[""]),
      s.db.from("block_learning_stats").select("simulated_plans"),
      s.db.rpc("block_portfolio_metrics"),
    ]);
    for(const r of [jobs,notifications,stats,portfolio]) if(r.error) throw new Error(r.error.message);
    const metricAudit=await s.db.rpc("history_metrics_audit");
    if(metricAudit.error) throw new Error(metricAudit.error.message);
    const audit=metricAudit.data as {portfolio_counts_history:boolean;learning_counts_history:boolean};
    const pass=!jobs.data?.length&&!notifications.data?.length&&!openSim&&!missingTrial&&audit.portfolio_counts_history&&audit.learning_counts_history;
    add("Simulated history has no side effects and counts in learning",pass,`${ids.length} simulated plans; real jobs on simulated plans ${jobs.data?.length??0}; simulated jobs ${simJobs.data?.length??0} (${openSim} pending/running); simulated connection events ${simEvents?.length??0}, ${expectedTrial.length} trial links expected, ${missingTrial} missing from trial links; connection stats rows ${connStats.data?.length??0}; notifications ${notifications.data?.length??0}; ${JSON.stringify(audit)}${!ids.length?"; no simulated rows to validate actual historical inclusion":""}`);
  });
  await safe("Simulated pulses match their answers", async () => {
    const { readAllRows } = await import("./pagination");
    const { pulseAnswerAudit } = await import("./plan-screens.rules");
    const fus=await readAllRows((from,to)=>s.db.from("plan_followups").select("plan_id,followup_date,n_pulse,pulse_score,comparable,plans!inner(team_id)").eq("is_simulated",true).order("plan_id").range(from,to));
    const answers=await readAllRows((from,to)=>s.db.from("plan_pulse_answers").select("plan_id,employee_id,score,answered_at").eq("is_simulated",true).order("plan_id").order("employee_id").range(from,to));
    const members=await readAllRows((from,to)=>s.db.from("employees").select("employee_id,team_id,hire_date,termination_date").order("employee_id").range(from,to));
    const bad:string[]=[]; let total=0;
    for(const f of fus??[]){
      const team=(f.plans as unknown as {team_id:string}).team_id;
      const a=(answers??[]).filter(x=>x.plan_id===f.plan_id); total+=a.length;
      const r=pulseAnswerAudit(f,a,(members??[]).filter(m=>m.team_id===team));
      if(!r.pass) bad.push(`${f.plan_id} (answers ${r.answers}/${r.expected}, outside team ${r.outsideTeam}, outside window ${r.outsideWindow}, average ${r.meanOk?"ok":"off"})`);
    }
    add("Simulated pulses match their answers",bad.length===0,`${fus?.length??0} simulated Follow-ups, ${total} answers checked; ${bad.length} mismatched. ${bad.slice(0,10).join("; ")}${!fus?.length?" No simulated Follow-ups installed yet.":""}`);
  });
  await safe("Every closed plan has one Follow-up and one outcome", async () => {
    const { readAllRows } = await import("./pagination");
    const { closureAudit } = await import("./plan-screens.rules");
    const rows=await readAllRows((from,to)=>s.db.from("plans").select("plan_id,closed_at,plan_followups(plan_id),outcomes(outcome_id)").eq("status","completed").order("plan_id").range(from,to));
    const {closed,older,invalid}=closureAudit(rows);
    add("Every closed plan has one Follow-up and one outcome",invalid.length===0,`${closed.length} closed plans; ${invalid.length} violations: ${invalid.map(p=>p.plan_id).join(", ") || "none"}. ${older.length} older plans closed before the Follow-up step, not changed: ${older.map(p=>p.plan_id).join(", ") || "none"}.`);
  });
  await safe("Signal computed", async () => {
    const a = await s.analyze("T01");
    add("Signal computed", !a.refused && !!a.focusItem, a.refused ? a.reason : `T01 focus ${a.focusItem}, delta ${a.delta}`);
  });
  await safe("Suppressed team hidden", async () => {
    const a = await s.analyze("T07");
    const { data } = await s.db.from("team_q12_scores").select("favorable_pct").eq("team_id", "T07");
    add("Suppressed team hidden", a.refused && (data ?? []).every((r) => r.favorable_pct === null), "T07 refused and values are null");
  });
  await safe("Every Q12 area has an approved, linked activity", async () => {
    const cat = await s.loadCatalog();
    const { data: items } = await s.db.from("q12_items").select("item_id").order("item_id");
    const missing = (items ?? [])
      .map((i) => String(i.item_id))
      .filter((it) => !cat.blocks.some((b) => b.status === "active" && b.q12_item === it));
    add(
      "Every Q12 area has an approved, linked activity",
      missing.length === 0,
      missing.length ? `no approved active activity: ${missing.join(", ")}` : "all 12 areas have an approved active block",
    );
  });
  await safe("Follow-up is a fixed plan step, not a block", async () => {
    const cat = await s.loadCatalog();
    const fupActive = cat.blocks.filter((b) => b.block_id.startsWith("FUP") && b.status === "active").map((b) => b.block_id);
    const fupEdges = cat.edges.filter((e) => e.from_block_id.startsWith("FUP") || e.to_block_id.startsWith("FUP")).length;
    add("Follow-up is a fixed plan step, not a block", fupActive.length === 0 && fupEdges === 0, fupActive.length || fupEdges ? `active FUP blocks: ${fupActive.join(", ") || "none"}; FUP edges: ${fupEdges}` : "no active FUP blocks and no FUP edges; every plan ends with the system Follow-up step");
  });
  await safe("Plan rules: next-edge reachability", async () => {
    const cat = await s.loadCatalog();
    const { reachable } = await import("./engine");
    const r = await s.recommendCore("T01", "Manager");
    const bad = r.seq.filter((id, i) => i > 0 && !reachable(cat.edges, r.seq.slice(0, i), id));
    add("Plan rules: next-edge reachability", bad.length === 0, bad.length ? `unreachable: ${bad.join(", ")}` : `sequence ${r.seq.join(" → ")} follows the Action Graph`);
  });
  await safe("Plan rules: requires_prior_any", async () => {
    const cat = await s.loadCatalog();
    const { checkManagerSequence } = await import("./engine");
    const blocks = cat.blocks;
    const elig = blocks.filter((b) => b.status === "active").map((b) => b.block_id);
    const alone = checkManagerSequence(["PRG_01"], elig, cat.edges, blocks).find((c) => c.name === "requires_prior");
    const withPrior = checkManagerSequence(["CLR_04", "PRG_01"], elig, cat.edges, blocks).find((c) => c.name === "requires_prior");
    const ok = alone?.pass === false && withPrior?.pass === true;
    add("Plan rules: requires_prior_any", ok, ok ? "PRG_01 needs CLR_04, DEV_01 or GRO_03 earlier in the plan or completed in the last 90 days" : `alone=${alone?.pass}, with prior=${withPrior?.pass}`);
  });
  await safe("Plan rules: requires_in_plan_any", async () => {
    const cat = await s.loadCatalog();
    const { checkManagerSequence } = await import("./engine");
    const elig = cat.blocks.filter((b) => b.status === "active").map((b) => b.block_id);
    const alone = checkManagerSequence(["GRO_02"], elig, cat.edges, cat.blocks).find((c) => c.name === "requires_in_plan");
    const paired = checkManagerSequence(["GRO_02", "PRG_01"], elig, cat.edges, cat.blocks).find((c) => c.name === "requires_in_plan");
    const ok = alone?.pass === false && paired?.pass === true;
    add("Plan rules: requires_in_plan_any", ok, ok ? "GRO_02 must be paired with PRG_01 or PRG_02 in the same plan" : `alone=${alone?.pass}, paired=${paired?.pass}`);
  });
  await safe("Plan rules: optional blocks are add-ons", async () => {
    const cat = await s.loadCatalog();
    const { checkManagerSequence, buildSequence, scoreBlock, eligibleBlocks } = await import("./engine");
    const elig = cat.blocks.filter((b) => b.status === "active").map((b) => b.block_id);
    const firstCheck = checkManagerSequence(["REC_03"], elig, cat.edges, cat.blocks).find((c) => c.name === "optional_first");
    const ctx = { focusItem: "Q04", respondents: 11, headcount: 11, suppressed: false };
    const eligible = eligibleBlocks(cat.blocks, cat.edges, ctx);
    const seq = buildSequence(eligible.map((b) => scoreBlock(b, "Q04", cat.sourceIds)), cat.edges, cat.blocks, ctx);
    const ok = firstCheck?.pass === false && seq.length > 0 && seq[0] !== "REC_03";
    add("Plan rules: optional blocks are add-ons", ok, ok ? `REC_03 cannot start a plan; recommended Q04 sequence starts with ${seq[0] ?? "none"}` : `first=${firstCheck?.pass}, seq=${seq.join("→")}`);
  });
  await safe("Plan rules: Basic Needs first", async () => {
    const cat = await s.loadCatalog();
    const { buildSequence, scoreBlock, eligibleBlocks } = await import("./engine");
    const ctx = { focusItem: "Q02", respondents: 11, headcount: 11, suppressed: false, lowestItems: ["Q02", "Q05", "Q09"] };
    const eligible = eligibleBlocks(cat.blocks, cat.edges, ctx);
    const seq = buildSequence(eligible.map((b) => scoreBlock(b, "Q02", cat.sourceIds)), cat.edges, cat.blocks, ctx);
    const first = cat.blocks.find((b) => b.block_id === seq[0]);
    const ok = seq.length > 0 && (first?.q12_item === "Q01" || first?.q12_item === "Q02");
    add("Plan rules: Basic Needs first", ok, ok ? `with Q02 among the lowest items, the sequence starts with ${seq[0]} (Basic Needs)` : `sequence: ${seq.join("→") || "empty"}`);
  });
  let core: Awaited<ReturnType<typeof s.recommendCore>> | null = null;
  await safe("Plan has 1 to 3 blocks", async () => {
    core = await s.recommendCore("T01", "Manager");
    add("Plan has 1 to 3 blocks", core.seq.length >= 1 && core.seq.length <= 3, core.seq.join(" → "));
  });
  await safe("All validators pass", async () => {
    if (!core) throw new Error("Recommendation check did not complete.");
    const v = core.validators;
    add("All validators pass", v.every((x) => x.pass), v.map((x) => `${x.name}:${x.pass ? "pass" : "fail"}`).join(", "));
  });
  await safe("Replace lists eligible blocks only", async () => {
    const opts = await s.replaceOptionsFor("P04", 1);
    const elig = (await s.recommendCore("T04", "Manager")).eligible.map((b) => b.block_id);
    add("Replace lists eligible blocks only", opts.every((o) => elig.includes(o.block_id)), `options: ${opts.map((o) => o.block_id).join(", ") || "none"}`);
  });
  await safe("Plan can be rebuilt from its trace", async () => {
    const first = await s.recommendCore("T01", "Manager");
    // A dry-run trace stays in memory: diagnostics never alter application history.
    const t = { inputs: { team_id: "T01" }, module_calls: first.calls };
    const calls = t.module_calls as { module: string; output: unknown }[];
    const original = calls.find((c) => c.module === "recommend")?.output as string[];
    const r = await s.recommendCore((t.inputs as { team_id: string }).team_id, "Manager");
    add("Plan can be rebuilt from its trace", JSON.stringify(original) === JSON.stringify(r.seq), `Read-only dry-run trace: ${original.join("→")} vs ${r.seq.join("→")}`);
  });
  // Financial impact checks F1–F5 (financial-checks.server.ts)
  const { financialCheckDefs } = await import("./financial-checks.server");
  for (const c of financialCheckDefs()) {
    await safe(c.name, async () => {
      const [pass, detail] = await c.run();
      add(c.name, pass, detail);
    });
  }
  return out;
});

/** Reloads the team's CSV demo dataset. Auditor only. */
export const importDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ role }))
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireDeveloper(context);
    const { loadDemoData } = await import("./seed.server");
    return loadDemoData();
  });
