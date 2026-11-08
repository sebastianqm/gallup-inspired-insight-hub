import { evidenceLevel, evidenceSd, strengthLookup, type ConnectionStat } from "./evidence.rules";
// Server-only helpers. Imported dynamically from server function handlers.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildSequence,
  bestStrength,
  canStartBlock,
  eligibleBlocks,
  historySentence,
  learnedScore,
  replacementOptions,
  runValidators,
  scoreBlock,
  trialLinksIn,
  type Block,
  type BlockHistoryStat,
  type Edge,
  type TeamContext,
} from "./engine";

export const db = supabaseAdmin;
export const LATEST_WAVE = "W2";
export const BASELINE_WAVE = "W0";

export async function loadCatalog() {
  const [b, e, s, t] = await Promise.all([
    db.from("blocks").select("*"),
    db.from("block_edges").select("*"),
    db.from("sources").select("source_id"),
    db.from("block_trial_links").select("from_block_id, to_block_id"),
  ]);
  if (b.error || e.error || s.error || t.error) throw new Error("Could not load block library");
  return {
    blocks: b.data as unknown as Block[],
    // Catalog links plus the block agent's trial links (valid in plans, at most one per plan).
    edges: [...(e.data as Edge[]), ...((t.data ?? []) as Edge[]).map((x) => ({ ...x, trial: true as const }))],
    sourceIds: (s.data ?? []).map((x) => x.source_id),
  };
}

export async function analyze(teamId: string, focusItem?: string) {
  const [{ data: rows }, { data: team }, { data: all }] = await Promise.all([
    db.from("team_q12_scores").select("*").eq("team_id", teamId),
    db.from("teams").select("*").eq("team_id", teamId).single(),
    db.from("team_q12_scores").select("*").eq("wave_id", BASELINE_WAVE).eq("suppressed", false),
  ]);
  if (!rows?.length || !team) throw new Error("Team not found");
  const base = rows.filter((r) => r.wave_id === BASELINE_WAVE);
  if (base.some((r) => r.suppressed)) {
    return { refused: true as const, reason: "Fewer than 5 responses. Results hidden to protect privacy." };
  }
  // Focus item = lowest team mean at baseline (team members only)
  const lowest = [...base].sort((a, b) => Number(a.mean_score) - Number(b.mean_score) || String(a.item_id).localeCompare(String(b.item_id)))[0]!;
  // Manager may choose another area; default is the lowest item
  const focus = (focusItem && base.find((r) => r.item_id === focusItem)) || lowest;
  const pulses = rows.filter((r) => r.item_id === focus.item_id && r.wave_id !== BASELINE_WAVE && String(r.wave_id).startsWith("W") && !r.suppressed).sort((a, b) => String(b.wave_id).localeCompare(String(a.wave_id)));
  const latest = pulses[0] ?? focus;
  const peers = (all ?? []).filter((r) => r.item_id === focus.item_id);
  const company = peers.length ? Math.round((peers.reduce((s, r) => s + Number(r.mean_score), 0) / peers.length) * 100) / 100 : null;
  const respondents = Number(focus.respondents);
  return {
    refused: false as const,
    focusItem: String(focus.item_id),
    suggestedItem: String(lowest.item_id),
    baseline: Number(focus.mean_score),
    current: Number(latest.mean_score),
    currentWave: String(latest.wave_id),
    delta: Math.round((Number(latest.mean_score) - Number(focus.mean_score)) * 100) / 100,
    companyAvg: company,
    respondents,
    headcount: team.headcount,
    confidence: respondents >= 10 ? "high" : "medium",
  };
}

export const RECOMMENDER_VERSION = "rec-v2";
/** Non-causal sentence for the strongest used connection with at least 3 results. */
function connectionSentence(strengths: { from: string | null; block_id: string; results: number; avg_change: number | null; evidence: string }[], focus: string) {
  const used = strengths.filter((x) => x.from && x.results >= 3 && x.avg_change !== null);
  if (!used.length) return "";
  const x = used.sort((a, b) => b.results - a.results)[0]!;
  const avg = Number(x.avg_change);
  return ` ${x.from} > ${x.block_id} has ${x.results} past ${focus} results with an average change of ${avg >= 0 ? "+" : ""}${avg.toFixed(2)} (${x.evidence.toLowerCase()}; association, not proof).`;
}
/** SD of all comparable Follow-up changes (real and simulated). */
export async function loadEvidenceSd() {
  const { data } = await db.from("plan_followups").select("delta").eq("comparable", true).limit(5000);
  return evidenceSd((data ?? []).map((r) => Number(r.delta)).filter((d) => Number.isFinite(d)));
}
export async function recommendCore(teamId: string, role: string, focusItem?: string) {
  const a = await analyze(teamId, focusItem);
  const calls: unknown[] = [{ module: "analyze", input: { teamId }, output: a }];
  const cat = await loadCatalog();
  // Blocks the team completed in the last 90 days satisfy requires_prior_any rules
  // (a completed event, or a plan block marked completed with a completion date).
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const { data: recentEvents } = await db.from("events").select("block_id, plan_id").eq("event_type", "completed").gte("created_at", since);
  const { data: teamPlans } = await db.from("plans").select("plan_id").eq("team_id", teamId);
  const planIds = new Set((teamPlans ?? []).map((p) => p.plan_id));
  const { data: recentDone } = await db.from("plan_blocks").select("block_id, replaced_by_block_id, plan_id").eq("completion_status", "completed").gte("completed_at", since.slice(0, 10));
  const completedRecent = [...new Set([
    ...(recentEvents ?? []).filter((e) => e.block_id && planIds.has(e.plan_id)).map((e) => e.block_id as string),
    ...(recentDone ?? []).filter((r) => planIds.has(r.plan_id)).map((r) => (r.replaced_by_block_id ?? r.block_id) as string),
  ])];
  // The team's lowest baseline items drive the Basic Needs priority rule.
  const { data: baseRows } = await db.from("team_q12_scores").select("item_id, mean_score").eq("team_id", teamId).eq("wave_id", BASELINE_WAVE).eq("suppressed", false);
  const lowestItems = (baseRows ?? []).sort((x, y) => Number(x.mean_score) - Number(y.mean_score)).slice(0, 3).map((r) => String(r.item_id));
  const ctx: TeamContext = a.refused
    ? { focusItem: "", respondents: 0, headcount: 0, suppressed: true, lowestItems, completedRecent }
    : { focusItem: a.focusItem, respondents: a.respondents, headcount: a.headcount, suppressed: false, lowestItems, completedRecent };
  const eligible = a.refused ? [] : eligibleBlocks(cat.blocks, cat.edges, ctx);
  calls.push({ module: "eligible", output: eligible.map((b) => b.block_id) });
  // Plan history (real + simulated) per block for this focus item; only active library blocks count.
  const { data: histRows } = a.refused
    ? { data: [] as never[] }
    : await db.from("block_learning_stats").select("*").eq("focus_item", a.focusItem);
  const activeIds = new Set(cat.blocks.filter((b) => b.status === "active").map((b) => b.block_id));
  const histById = new Map(
    (histRows ?? []).filter((h) => h.block_id && activeIds.has(h.block_id)).map((h) => [h.block_id!, h as unknown as BlockHistoryStat]),
  );
  const scored = eligible.map((b) => {
    const h = histById.get(b.block_id);
    return scoreBlock(b, ctx.focusItem, cat.sourceIds, learnedScore(h?.avg_change ?? null, h?.outcomes ?? 0));
  });
  // Past connection strength for this focus item, loaded once per request (engagement change only).
  const { data: connRows } = a.refused ? { data: [] as never[] } : await db.from("block_connection_stats").select("from_block_id, to_block_id, focus_item, outcomes, avg_change").eq("focus_item", a.focusItem);
  const conn = strengthLookup((connRows ?? []) as ConnectionStat[], ctx.focusItem);
  const seq = buildSequence(scored, cat.edges, cat.blocks, ctx, conn.strength);
  const sd = await loadEvidenceSd();
  const strengths = seq.map((id, i) => {
    if (i === 0) return { step: 1, block_id: id, from: null, strength: 0, results: 0, avg_change: null, evidence: "Starter" };
    const best = bestStrength(seq.slice(0, i), id, cat.edges, conn.strength);
    const st = best.from ? conn.stat(best.from, id) : null;
    return { step: i + 1, block_id: id, from: best.from, strength: Math.round(best.strength * 1000) / 1000, results: Number(st?.outcomes ?? 0), avg_change: st?.avg_change ?? null, evidence: evidenceLevel(Number(st?.outcomes ?? 0), st?.avg_change ?? null, sd).label };
  });
  calls.push({ module: "recommend", version: RECOMMENDER_VERSION, output: seq, scores: scored, connection_strengths: strengths, evidence_sd: sd });
  const trials = trialLinksIn(seq, cat.edges);
  const trialNote = trials.length ? ` Includes one trial connection suggested by the block agent: ${trials.map((t) => `${t.from} > ${t.to}`).join(", ")}.` : "";
  const rationale = a.refused
    ? ""
    : `${seq.join(" then ")} is associated with the ${ctx.focusItem} need for this team. ${historySentence(seq[0] ?? "", ctx.focusItem, histById.get(seq[0] ?? ""))}${connectionSentence(strengths, ctx.focusItem)}${trialNote}`;
  const validators = runValidators({ seq, role, blocks: cat.blocks, eligible, edges: cat.edges, sourceIds: cat.sourceIds, rationale, ctx });
  (calls[calls.length - 1] as Record<string, unknown>)["explanation"] = rationale;
  return { analysis: a, ctx, eligible, scored, seq, validators, calls, catalog: cat, rationale, history: histById };
}

export async function planSequence(planId: string) {
  const { data } = await db.from("plan_blocks").select("*").eq("plan_id", planId).order("position");
  return (data ?? []).filter((p) => p.decision !== "removed").map((p) => ({ ...p, effective: p.replaced_by_block_id ?? p.block_id }));
}

export async function replaceOptionsFor(planId: string, position: number) {
  const { data: plan } = await db.from("plans").select("team_id, focus_item").eq("plan_id", planId).single();
  if (!plan) throw new Error("Plan not found");
  const a = await analyze(plan.team_id, plan.focus_item ?? undefined);
  if (a.refused) return [];
  const cat = await loadCatalog();
  const ctx: TeamContext = { focusItem: a.focusItem, respondents: a.respondents, headcount: a.headcount, suppressed: false };
  const eligible = eligibleBlocks(cat.blocks, cat.edges, ctx);
  const rows = await planSequence(planId);
  const seq = rows.map((r) => r.effective);
  const idx = rows.findIndex((r) => r.position === position);
  return replacementOptions(seq, idx, eligible, cat.edges, ctx).map((b) => ({ block_id: b.block_id, name: b.name }));
}

/**
 * Closes team pulses whose 7-day window has ended: writes the plan_followups row and one
 * outcomes row per real plan. Individual pulse answers stay server-only; only aggregates are stored.
 */
export async function closeDuePulses(teamId?: string, forcePlanId?: string) {
  const { isPulseClosed } = await import("./lifecycle.rules");
  const today = new Date().toISOString().slice(0, 10);
  let q = db.from("plans").select("plan_id, team_id, focus_item, follow_up_date, source_wave_id, created_at").eq("status", "in_progress").eq("is_simulated", false).not("follow_up_date", "is", null);
  if (teamId) q = q.eq("team_id", teamId);
  const { data: plans, error } = await q;
  if (error) throw new Error(error.message);
  const due = (plans ?? []).filter((p) => p.follow_up_date && p.focus_item && (isPulseClosed(p.follow_up_date, today) || (p.plan_id === forcePlanId && p.follow_up_date <= today)));
  let closed = 0;
  for (const p of due) {
    const { data: existing } = await db.from("plan_followups").select("plan_id").eq("plan_id", p.plan_id).maybeSingle();
    if (existing) continue;
    // Baseline: the survey that started the plan, or the W0 baseline for plans created before source_wave_id existed.
    const baseWave = p.source_wave_id || BASELINE_WAVE;
    const [{ data: sc }, { data: wv }] = await Promise.all([
      db.from("team_q12_scores").select("mean_score, respondents").eq("team_id", p.team_id).eq("item_id", p.focus_item!).eq("wave_id", baseWave).maybeSingle(),
      db.from("survey_waves").select("wave_date").eq("wave_id", baseWave).maybeSingle(),
    ]);
    const baseline = sc ? Number(sc.mean_score) : null;
    const nBase = sc ? Number(sc.respondents) : 0;
    const waveDate = (wv?.wave_date as string | undefined) ?? null;
    const { data: answers } = await db.from("plan_pulse_answers").select("score").eq("plan_id", p.plan_id);
    const nPulse = answers?.length ?? 0;
    const pulse = nPulse ? (answers ?? []).reduce((sum, r) => sum + Number(r.score), 0) / nPulse : null;
    const comparable = nBase >= 5 && nPulse >= 5;
    const delta = comparable && baseline !== null && pulse !== null ? Math.round((pulse - baseline) * 100) / 100 : null;
    const from = waveDate ?? p.created_at.slice(0, 10);
    const windowDays = Math.max(0, Math.round((new Date(`${p.follow_up_date}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000));
    // Extra check: the next regular survey on or after the Follow-up date (NULL when none exists yet).
    const { data: nextWave } = await db.from("survey_waves").select("wave_id").gte("wave_date", p.follow_up_date!).order("wave_date").limit(1).maybeSingle();
    let refScore: number | null = null;
    let refDelta: number | null = null;
    if (nextWave) {
      const { data: ref } = await db.from("team_q12_scores").select("mean_score, respondents").eq("team_id", p.team_id).eq("item_id", p.focus_item!).eq("wave_id", nextWave.wave_id).maybeSingle();
      if (ref && Number(ref.respondents) >= 5) {
        refScore = Number(ref.mean_score);
        refDelta = baseline !== null ? Math.round((refScore - baseline) * 100) / 100 : null;
      }
    }
    const { error: fuErr } = await db.from("plan_followups").insert({
      plan_id: p.plan_id,
      focus_item: p.focus_item!,
      followup_date: p.follow_up_date!,
      pulse_sent_at: p.follow_up_date!,
      pulse_closed_at: new Date().toISOString(),
      reference_wave_id: nextWave?.wave_id ?? null,
      baseline_score: baseline,
      pulse_score: comparable ? pulse : null,
      n_baseline: nBase,
      n_pulse: nPulse,
      delta,
      reference_wave_score: refScore,
      reference_delta: refDelta,
      comparable,
      window_weeks: Math.round(windowDays / 7),
    });
    if (fuErr) throw new Error(fuErr.message);
    const { error: oErr } = await db.from("outcomes").insert({
      plan_id: p.plan_id,
      metric_id: p.focus_item!,
      baseline,
      followup: comparable ? pulse : null,
      delta,
      window_days: windowDays,
      comparable_flag: comparable,
      team_id: p.team_id,
      window_label: `${Math.round(windowDays / 7)} weeks`,
      n_baseline: nBase,
      n_followup: nPulse,
    });
    if (oErr) throw new Error(oErr.message);
    closed += 1;
  }
  return closed;
}

// ---------- AI ----------
type Msg = { role: "system" | "user" | "assistant"; content: string };

type JsonSchema = { name: string; schema: Record<string, unknown> };

export async function llm(messages: Msg[], json?: JsonSchema): Promise<{ text: string; model: string; usage: import("./usage.server").ModelUsage; runId?: string | null }> {
  const endpoint = process.env["AZURE_OPENAI_ENDPOINT"];
  const key = process.env["AZURE_OPENAI_KEY"];
  const dep = process.env["AZURE_OPENAI_DEPLOYMENT"];
  if (endpoint && key && dep) {
    const url = `${endpoint.replace(/\/$/, "")}/openai/deployments/${dep}/chat/completions?api-version=2024-08-01-preview`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ messages, ...(json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (!r.ok) throw new Error(`AI request failed (${r.status})`);
    const j = await r.json();
    return { text: j.choices?.[0]?.message?.content ?? "", model: `azure:${dep}`, usage: { input: j.usage?.prompt_tokens ?? null, output: j.usage?.completion_tokens ?? null, cached: j.usage?.prompt_tokens_details?.cached_tokens ?? null } };
  }
  const model = "openai/gpt-6-astra";
  const apiKey = process.env["LOVABLE_API_KEY"] ?? "";
  const r = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "Lovable-API-Key": apiKey,
      "X-Lovable-AIG-SDK": "fetch",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: messages.map((m) => ({ role: m.role, content: m.content })),
      reasoning: { effort: "low" },
      store: false,
      stream: true,
      ...(json ? { text: { format: { type: "json_schema", name: json.name, schema: json.schema, strict: true } } } : {}),
    }),
  });
  if (r.status === 429) throw new Error("The assistant is busy. Please try again in a moment.");
  if (r.status === 402) throw new Error("AI credits are used up. Add credits in workspace settings.");
  if (!r.ok || !r.body) throw new Error(`AI request failed (${r.status})`);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let text = "";
  let actualModel = model;
  let usage: import("./usage.server").ModelUsage = { input: null, output: null, cached: null };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (!d || d === "[DONE]") continue;
      try {
        const ev = JSON.parse(d);
        if (ev.type === "response.output_text.delta") text += ev.delta ?? "";
        if (ev.type === "response.completed") {
          actualModel = ev.response?.model ?? model;
          usage = { input: ev.response?.usage?.input_tokens ?? null, output: ev.response?.usage?.output_tokens ?? null, cached: ev.response?.usage?.input_tokens_details?.cached_tokens ?? null };
        }
      } catch {
        /* partial line */
      }
    }
  }
  return { text, model: actualModel, usage, runId: r.headers.get("X-Lovable-AIG-Run-ID") };
}

export const SYSTEM_RULES = `System rules: Do not invent interventions; only approved blocks from the library may be used. Do not compute metrics; numbers come from the database only. Never show individual responses or any team below 5 respondents. No medical, legal, or HR disciplinary advice. Use "associated with", never causal wording. Keep answers short and plain.`;

export { replacementOptions };
