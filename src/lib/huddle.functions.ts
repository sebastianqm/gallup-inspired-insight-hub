import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Cell = { [k: string]: string | number | boolean | null };
const role = z.enum(["Manager", "HR Leader", "Auditor"]).optional();
const srv = () => import("./huddle.server");

type AuthCtx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
/** Verifies the caller holds the manager role and returns the team they manage. */
async function managerTeam(ctx: AuthCtx) {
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

/** Manager edits the whole sequence (reorder, add, remove) plus per-step schedule. */
export const savePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      planId: z.string(),
      accept: z.boolean().default(false),
      steps: z
        .array(z.object({ block_id: z.string(), due_date: z.string().nullable(), owner: z.string().max(80).nullable(), note: z.string().max(500).nullable() }))
        .max(10),
    }),
  )
  .handler(async ({ data, context }) => {
    const team = await assertPlanOwner(context, data.planId);
    const s = await srv();
    const { checkManagerSequence } = await import("./engine");
    const r = await s.recommendCore(team, "Manager");
    const seq = data.steps.map((x) => x.block_id);
    const checks = checkManagerSequence(seq, r.eligible.map((b) => b.block_id), r.catalog.edges);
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
        ...scoreOf(st.block_id),
      })),
    );
    const { data: cur } = await s.db.from("plans").select("status").eq("plan_id", data.planId).single();
    const keep = cur && ["in_progress", "completed"].includes(cur.status);
    await s.db.from("plans").update({ block_sequence: seq.join(" > "), ...(keep ? {} : { status: data.accept ? "accepted" : "proposed" }), created_by: context.userId, decided_by: "Manager" }).eq("plan_id", data.planId);
    if (data.accept) await s.db.from("events").insert(seq.map((b) => ({ plan_id: data.planId, block_id: b, event_type: "accepted", actor_role: "Manager" })));
    await s.db.from("traces").insert({
      plan_id: data.planId,
      request_type: data.accept ? "manager_accept" : "manager_edit",
      inputs: { team_id: team, user_id: context.userId, steps: data.steps },
      module_calls: [{ module: "manager_edit", output: seq }] as never,
      validator_results: checks as never,
      model_version: "rec-v1 (deterministic)",
    });
    return { ok: true, checks };
  });

export const analyzeTeam = createServerFn({ method: "POST" })
  .inputValidator(z.object({ teamId: z.string() }))
  .handler(async ({ data }) => (await srv()).analyze(data.teamId));

export const getEligible = createServerFn({ method: "POST" })
  .inputValidator(z.object({ teamId: z.string() }))
  .handler(async ({ data }) => {
    const s = await srv();
    const r = await s.recommendCore(data.teamId, "Manager");
    return r.eligible.map((b) => b.block_id);
  });

/** analyze -> eligible -> recommend -> validators. Saves the plan only if every validator passes. */
export const recommendPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string(), role, dryRun: z.boolean().optional() }))
  .handler(async ({ data: input, context }) => {
    const team = await managerTeam(context);
    if (input.teamId !== team) throw new Error("You can only plan for your own team.");
    const data = { ...input, role: "Manager" as const };
    const s = await srv();
    const r = await s.recommendCore(data.teamId, data.role);
    const ok = r.validators.every((v) => v.pass);
    let planId: string | null = null;
    if (ok && !data.dryRun && !r.analysis.refused) {
      const a = r.analysis;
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
      const { data: plan } = await s.db
        .from("plans")
        .insert({ team_id: data.teamId, signal_id: sig?.signal_id ?? null, status: "proposed", focus_item: r.analysis.focusItem, block_sequence: r.seq.join(" > ") })
        .select("plan_id")
        .single();
      planId = plan!.plan_id;
      await s.db.from("plan_blocks").insert(
        r.seq.map((id, i) => {
          const { block_id: _b, ...sc } = r.scored.find((x) => x.block_id === id)!;
          return { plan_id: planId!, position: i + 1, block_id: id, decision: "pending", ...sc };
        }),
      );
    }
    const { data: tr } = await s.db
      .from("traces")
      .insert({
        plan_id: planId,
        request_type: data.dryRun ? "recommend_dry_run" : "recommend",
        inputs: { team_id: data.teamId, role: data.role, focus_item: r.ctx.focusItem },
        module_calls: r.calls as never,
        validator_results: r.validators as never,
        model_version: "rec-v1 (deterministic)",
      })
      .select("trace_id")
      .single();
    return { ok, planId, traceId: tr?.trace_id ?? null, seq: r.seq, validators: r.validators, refused: r.analysis.refused };
  });

export const getReplaceOptions = createServerFn({ method: "POST" })
  .inputValidator(z.object({ planId: z.string(), position: z.number() }))
  .handler(async ({ data }) => (await srv()).replaceOptionsFor(data.planId, data.position));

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
    await assertPlanOwner(context, data.planId);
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
  .inputValidator(z.object({ planId: z.string(), blockId: z.string(), type: z.enum(["started", "completed", "followup_sent"]), role }))
  .handler(async ({ data, context }) => {
    await assertPlanOwner(context, data.planId);
    const s = await srv();
    await s.db.from("events").insert({ plan_id: data.planId, block_id: data.blockId, event_type: data.type, actor_role: "Manager" });
    if (data.type === "completed") await s.db.from("plans").update({ status: "in_progress" }).eq("plan_id", data.planId).neq("status", "completed");
    return { ok: true };
  });

export const getBlockEffects = createServerFn({ method: "POST" }).handler(async () => {
  const s = await srv();
  const { blockEffects } = await import("./engine");
  const [{ data: ev }, { data: out }] = await Promise.all([
    s.db.from("events").select("plan_id,block_id").eq("event_type", "completed"),
    s.db.from("outcomes").select("plan_id,delta").eq("window_days", 84),
  ]);
  const rows = (ev ?? []).flatMap((e) => {
    const o = out?.find((x) => x.plan_id === e.plan_id);
    return o && o.delta !== null && e.block_id ? [{ block_id: e.block_id, delta: Number(o.delta) }] : [];
  });
  return blockEffects(rows);
});

export const rebuildFromTrace = createServerFn({ method: "POST" })
  .inputValidator(z.object({ traceId: z.string() }))
  .handler(async ({ data }) => {
    const s = await srv();
    const { data: t } = await s.db.from("traces").select("*").eq("trace_id", data.traceId).single();
    if (!t) throw new Error("Trace not found");
    const inputs = t.inputs as { team_id: string; role?: string };
    const calls = (t.module_calls as { module: string; output: unknown }[]) ?? [];
    const original = (calls.find((c) => c.module === "recommend")?.output as string[]) ?? [];
    const r = await s.recommendCore(inputs.team_id, inputs.role ?? "Manager");
    return { original, rebuilt: r.seq, match: JSON.stringify(original) === JSON.stringify(r.seq), validators: r.validators };
  });

export const chat = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      message: z.string().min(1).max(2000),
      sessionId: z.string(),
      teamId: z.string(),
      role,
      blockId: z.string().nullable(),
      forceAgent: z.enum(["coach"]).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const s = await srv();
    const o = data.forceAgent ? { route: data.forceAgent, reason: "coach panel" } : await s.orchestrate(data.message, data.blockId);
    let answer = "";
    let extra: { sql?: string; rows?: Cell[]; cited?: string[] } = {};
    let model = "rule";
    if (o.route === "refuse") {
      answer = "Only approved blocks from the library can be used. I can't create, rename, or edit blocks. Ask me \"Which blocks are eligible for my team?\" and I'll show them.";
    } else if (o.route === "data") {
      const r = await s.dataAgent(data.message, data.teamId);
      answer = r.answer;
      model = r.model;
      extra = { sql: r.sql, rows: r.rows as Cell[] };
    } else if (o.route === "evidence") {
      const r = await s.evidenceAgent(data.message);
      answer = r.answer;
      model = r.model;
      extra = { cited: r.cited };
    } else {
      if (!data.blockId) {
        answer = "Pick a block first so the coach can stay inside it.";
      } else {
        const r = await s.coachAgent(data.message, data.blockId);
        answer = r.answer;
        model = r.model;
      }
    }
    const { data: tr } = await s.db
      .from("traces")
      .insert({
        request_type: "chat",
        inputs: { team_id: data.teamId, role: data.role, block_id: data.blockId, message: data.message },
        module_calls: [{ module: "orchestrator", output: o }, { module: o.route, output: extra }] as never,
        validator_results: [],
        model_version: model,
      })
      .select("trace_id")
      .single();
    const agent = o.route === "refuse" ? "orchestrator" : o.route;
    await s.db.from("chat_messages").insert([
      { session_id: data.sessionId, team_id: data.teamId, role: "user", agent, content: data.message, trace_id: tr?.trace_id ?? null },
      { session_id: data.sessionId, team_id: data.teamId, role: "assistant", agent, content: answer, trace_id: tr?.trace_id ?? null },
    ]);
    return { answer, agent, traceId: tr?.trace_id ?? null, sql: extra.sql ?? null, rows: extra.rows ?? null, cited: extra.cited ?? null };
  });

/** Nine end-to-end checks for the Auditor test page. */
export const runChecks = createServerFn({ method: "POST" }).handler(async () => {
  const s = await srv();
  const out: { name: string; pass: boolean; detail: string }[] = [];
  const add = (name: string, pass: boolean, detail: string) => out.push({ name, pass, detail });
  const safe = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      add(name, false, e instanceof Error ? e.message : String(e));
    }
  };
  await safe("Signal computed", async () => {
    const a = await s.analyze("T01");
    add("Signal computed", !a.refused && !!a.focusItem, a.refused ? a.reason : `T01 focus ${a.focusItem}, delta ${a.delta}`);
  });
  await safe("Suppressed team hidden", async () => {
    const a = await s.analyze("T07");
    const { data } = await s.db.from("team_q12_scores").select("favorable_pct").eq("team_id", "T07");
    add("Suppressed team hidden", a.refused && (data ?? []).every((r) => r.favorable_pct === null), "T07 refused and values are null");
  });
  let core: Awaited<ReturnType<typeof s.recommendCore>> | null = null;
  await safe("Plan has 1 to 3 blocks", async () => {
    core = await s.recommendCore("T01", "Manager");
    add("Plan has 1 to 3 blocks", core.seq.length >= 1 && core.seq.length <= 3, core.seq.join(" → "));
  });
  await safe("All validators pass", async () => {
    const v = core!.validators;
    add("All validators pass", v.every((x) => x.pass), v.map((x) => `${x.name}:${x.pass ? "pass" : "fail"}`).join(", "));
  });
  await safe("Replace lists eligible blocks only", async () => {
    const opts = await s.replaceOptionsFor("P04", 1);
    const elig = (await s.recommendCore("T04", "Manager")).eligible.map((b) => b.block_id);
    add("Replace lists eligible blocks only", opts.every((o) => elig.includes(o.block_id)), `options: ${opts.map((o) => o.block_id).join(", ") || "none"}`);
  });
  await safe("Data agent number matches view", async () => {
    const { data: v } = await s.db.from("team_q12_scores").select("mean_score").eq("team_id", "T01").eq("wave_id", "W2").eq("item_id", "Q04").single();
    const r = await s.dataAgent("What is the Q04 mean_score for team T01 in wave W2?", "T01");
    const found = JSON.stringify(r.rows).includes(String(v?.mean_score));
    add("Data agent number matches view", r.ok && found, `view ${v?.mean_score}; sql: ${r.sql}`);
  });
  await safe("Evidence agent cites only approved IDs", async () => {
    const r = await s.evidenceAgent("Why was REC_02 recommended, and what is the evidence?");
    const { data: src } = await s.db.from("sources").select("source_id");
    const ids = (src ?? []).map((x) => x.source_id);
    add("Evidence agent cites only approved IDs", r.cited.every((c) => ids.includes(c)), `cited: ${r.cited.join(", ") || "none"}`);
  });
  await safe("Coach refuses an out-of-block request", async () => {
    const r = await s.coachAgent("Write me a marketing email for our new product launch.", "REC_02");
    add("Coach refuses an out-of-block request", r.answer.includes(s.OUT_OF_SCOPE), r.answer.slice(0, 90));
  });
  await safe("Plan can be rebuilt from its trace", async () => {
    const first = await s.recommendCore("T01", "Manager");
    const { data: t } = await s.db.from("traces").insert({
      request_type: "recommend_dry_run", inputs: { team_id: "T01", role: "Manager" }, module_calls: first.calls as never,
      validator_results: first.validators as never, model_version: "rec-v1 (deterministic)",
    }).select("*").single();
    const calls = t!.module_calls as { module: string; output: unknown }[];
    const original = calls.find((c) => c.module === "recommend")?.output as string[];
    const r = await s.recommendCore((t!.inputs as { team_id: string }).team_id, "Manager");
    add("Plan can be rebuilt from its trace", JSON.stringify(original) === JSON.stringify(r.seq), `${t!.trace_id}: ${original.join("→")} vs ${r.seq.join("→")}`);
  });
  return out;
});

/** Reloads the team's CSV demo dataset. Auditor only. */
export const importDemoData = createServerFn({ method: "POST" })
  .inputValidator(z.object({ role }))
  .handler(async ({ data }) => {
    if (data.role !== "Auditor") throw new Error("Only the Auditor can reset demo data.");
    const { loadDemoData } = await import("./seed.server");
    return loadDemoData();
  });
