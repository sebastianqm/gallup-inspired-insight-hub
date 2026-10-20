// Server-only helpers. Imported dynamically from server function handlers.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildSequence,
  eligibleBlocks,
  replacementOptions,
  runValidators,
  scoreBlock,
  type Block,
  type Edge,
  type TeamContext,
} from "./engine";

export const db = supabaseAdmin;
export const LATEST_WAVE = "W2";
export const BASELINE_WAVE = "W0";

export async function loadCatalog() {
  const [b, e, s] = await Promise.all([
    db.from("blocks").select("*"),
    db.from("block_edges").select("*"),
    db.from("sources").select("source_id"),
  ]);
  if (b.error || e.error || s.error) throw new Error("Could not load block library");
  return {
    blocks: b.data as unknown as Block[],
    edges: e.data as Edge[],
    sourceIds: (s.data ?? []).map((x) => x.source_id),
  };
}

export async function analyze(teamId: string) {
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
  const focus = [...base].sort((a, b) => Number(a.mean_score) - Number(b.mean_score) || String(a.item_id).localeCompare(String(b.item_id)))[0]!;
  const pulses = rows.filter((r) => r.item_id === focus.item_id && r.wave_id !== BASELINE_WAVE && !r.suppressed).sort((a, b) => String(b.wave_id).localeCompare(String(a.wave_id)));
  const latest = pulses[0] ?? focus;
  const peers = (all ?? []).filter((r) => r.item_id === focus.item_id);
  const company = peers.length ? Math.round((peers.reduce((s, r) => s + Number(r.mean_score), 0) / peers.length) * 100) / 100 : null;
  const respondents = Number(focus.respondents);
  return {
    refused: false as const,
    focusItem: String(focus.item_id),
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

export async function recommendCore(teamId: string, role: string) {
  const a = await analyze(teamId);
  const calls: unknown[] = [{ module: "analyze", input: { teamId }, output: a }];
  const cat = await loadCatalog();
  const ctx: TeamContext = a.refused
    ? { focusItem: "", respondents: 0, headcount: 0, suppressed: true }
    : { focusItem: a.focusItem, respondents: a.respondents, headcount: a.headcount, suppressed: false };
  const eligible = a.refused ? [] : eligibleBlocks(cat.blocks, cat.edges, ctx);
  calls.push({ module: "eligible", output: eligible.map((b) => b.block_id) });
  const scored = eligible.map((b) => scoreBlock(b, ctx.focusItem, cat.sourceIds));
  const seq = buildSequence(scored, cat.edges);
  calls.push({ module: "recommend", output: seq, scores: scored });
  const rationale = a.refused ? "" : `${seq.join(" then ")} is associated with the ${ctx.focusItem} need for this team.`;
  const validators = runValidators({ seq, role, blocks: cat.blocks, eligible, edges: cat.edges, sourceIds: cat.sourceIds, rationale, ctx });
  return { analysis: a, ctx, eligible, scored, seq, validators, calls, catalog: cat };
}

export async function planSequence(planId: string) {
  const { data } = await db.from("plan_blocks").select("*").eq("plan_id", planId).order("position");
  return (data ?? []).filter((p) => p.decision !== "removed").map((p) => ({ ...p, effective: p.replaced_by_block_id ?? p.block_id }));
}

export async function replaceOptionsFor(planId: string, position: number) {
  const { data: plan } = await db.from("plans").select("team_id").eq("plan_id", planId).single();
  if (!plan) throw new Error("Plan not found");
  const a = await analyze(plan.team_id);
  if (a.refused) return [];
  const cat = await loadCatalog();
  const eligible = eligibleBlocks(cat.blocks, cat.edges, { focusItem: a.focusItem, respondents: a.respondents, headcount: a.headcount, suppressed: false });
  const rows = await planSequence(planId);
  const seq = rows.map((r) => r.effective);
  const idx = rows.findIndex((r) => r.position === position);
  return replacementOptions(seq, idx, eligible, cat.edges).map((b) => ({ block_id: b.block_id, name: b.name }));
}

// ---------- AI ----------
type Msg = { role: "system" | "user" | "assistant"; content: string };

type JsonSchema = { name: string; schema: Record<string, unknown> };

export async function llm(messages: Msg[], json?: JsonSchema): Promise<{ text: string; model: string }> {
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
    return { text: j.choices?.[0]?.message?.content ?? "", model: `azure:${dep}` };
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
      } catch {
        /* partial line */
      }
    }
  }
  return { text, model };
}

const sqlSchema: JsonSchema = {
  name: "sql_query",
  schema: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"], additionalProperties: false },
};
const routeSchema: JsonSchema = {
  name: "route",
  schema: {
    type: "object",
    properties: { route: { type: "string", enum: ["data", "evidence", "coach"] } },
    required: ["route"],
    additionalProperties: false,
  },
};

export const SYSTEM_RULES = `System rules: Do not invent interventions; only approved blocks from the library may be used. Do not compute metrics; numbers come from the database only. Never show individual responses or any team below 5 respondents. No medical, legal, or HR disciplinary advice. Use "associated with", never causal wording. Keep answers short and plain.`;

const ALLOWED = ["team_q12_scores", "signals", "plans", "plan_blocks", "blocks", "events", "outcomes"];
const SCHEMA_DOC = `Tables (Postgres, all text ids):
team_q12_scores(team_id 'T01'..'T12', wave_id 'W0'|'W1'|'W2' (W0 baseline 2026-02-02 has all 12 items; W1 pulse_1 2026-03-30 and W2 pulse_2 2026-05-11 have only Q04), item_id 'Q01'..'Q12', respondents, mean_score (1-5), favorable_pct, suppressed). "This quarter" for item comparisons means baseline W0.
teams are not queryable; team names: T01 Downtown Store Floor, T02 Uptown Store Floor, T03 Customer Care East, T04 Customer Care West, T05 Merchandising, T06 Distribution Center A, T07 Pricing Analytics, T08 Distribution Center B, T09 E-commerce Ops, T10 Store Systems IT, T11 Loss Prevention, T12 Finance Operations
signals(signal_id, team_id, metric_id, baseline_value, company_value, delta (vs company average), respondents, computed_at, confidence, note)
plans(plan_id, signal_id, team_id, focus_item, block_sequence, recommender_version, status, decision, created_at)
plan_blocks(plan_id, position, block_id, decision, replaced_by_block_id, score_final)
blocks(block_id, name, q12_item, actor, duration_minutes, status)
events(event_id, plan_id, block_id, step, event_type (completed, not_completed, accepted, removed...), event_date, actor_role)
outcomes(team_id, plan_id, metric_id, window_label (6 weeks|12 weeks), baseline, followup, delta (mean score points), n_baseline, n_followup, comparable_flag)
Q12 labels: Q01 Knows what is expected, Q02 Materials and equipment, Q03 Does what they do best, Q04 Recent recognition, Q05 Someone cares, Q06 Encourages development, Q07 Opinions count, Q08 Mission important, Q09 Committed to quality, Q10 Close friend, Q11 Talked about progress, Q12 Learn and grow.`;

export async function dataAgent(message: string, teamId: string) {
  const gen = await llm(
    [
      { role: "system", content: `You write one PostgreSQL SELECT query. Only use: ${ALLOWED.join(", ")}. No semicolons, no CTEs referencing other tables. Default team is '${teamId}'. Exclude rows where suppressed is true. Return JSON with the sql field.\n${SCHEMA_DOC}` },
      { role: "user", content: message },
    ],
    sqlSchema,
  );
  let sql = "";
  try {
    sql = String(JSON.parse(gen.text).sql ?? "").trim().replace(/;+\s*$/, "");
  } catch {
    sql = "";
  }
  const { data, error } = await db.rpc("run_readonly_query", { sql });
  if (error) return { answer: `I could not run that query safely: ${error.message}`, sql, rows: [] as unknown[], model: gen.model, ok: false };
  const rows = (data as unknown[]) ?? [];
  const ans = await llm([
    { role: "system", content: `Answer the manager's question in 1-3 plain sentences using ONLY the numbers in these query results. Do not calculate new numbers. If the result is empty, say no data matched. ${SYSTEM_RULES}` },
    { role: "user", content: `Question: ${message}\nResults JSON: ${JSON.stringify(rows.slice(0, 50))}` },
  ]);
  return { answer: ans.text, sql, rows, model: gen.model, ok: true };
}

export async function evidenceAgent(message: string) {
  const [{ data: sources }, { data: blocks }] = await Promise.all([
    db.from("sources").select("*"),
    db.from("blocks").select("block_id,name,q12_item,objective,evidence_source_ids,status").eq("status", "active"),
  ]);
  const words = message.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
  const hits = (sources ?? []).filter((s) => {
    const txt = `${s.citation} ${s.summary ?? ""}`.toLowerCase();
    return words.some((w) => txt.includes(w)) || message.toUpperCase().includes(s.source_id);
  });
  const mentioned = (blocks ?? []).filter((b) => message.toUpperCase().includes(b.block_id) || words.some((w) => b.name.toLowerCase().includes(w)));
  for (const b of mentioned) for (const id of b.evidence_source_ids ?? []) if (!hits.find((h) => h.source_id === id)) {
    const s = sources?.find((x) => x.source_id === id);
    if (s) hits.push(s);
  }
  const approved = (sources ?? []).map((s) => s.source_id);
  const res = await llm([
    { role: "system", content: `You are the evidence agent. Answer in four short labeled parts: **Insight**, **Evidence**, **Source**, **Explanation**. Cite sources only as [SRC_xxx] using ONLY these retrieved sources. If none support the claim, say "No approved source supports this." Recommendations come from a deterministic score: 0.4 relevance + 0.3 evidence + 0.2 effort + 0.1 learned. ${SYSTEM_RULES}` },
    { role: "user", content: `Question: ${message}\nRetrieved sources: ${JSON.stringify(hits)}\nRelevant blocks: ${JSON.stringify(mentioned)}` },
  ]);
  // Strip any citation outside the approved corpus
  const text = res.text.replace(/\[(SRC_\d+)\]/g, (m, id) => (approved.includes(id) ? m : "[unapproved source removed]"));
  const cited = [...new Set([...text.matchAll(/\[(SRC_\d+)\]/g)].map((m) => m[1]!))];
  return { answer: text, cited, retrieved: hits.map((h) => h.source_id), model: res.model };
}

export const OUT_OF_SCOPE = "That is outside this block.";

export async function coachAgent(message: string, blockId: string) {
  const { data: b } = await db.from("blocks").select("*").eq("block_id", blockId).single();
  if (!b) throw new Error("Block not found");
  const res = await llm([
    { role: "system", content: `You are the Conversation Coach for exactly one approved block: ${b.block_id} ${b.name}. Objective: ${b.objective}. Instructions: ${b.instructions}. Duration ${b.duration_minutes} min. Measurement: ${b.measurement}. Risks: ${b.risk_notes}.
Help the manager prepare and run THIS block: opening lines, questions to ask, what to avoid, how to record it. Use short bullet points.
If the request is not about preparing or running this block, reply starting exactly with "${OUT_OF_SCOPE}" and suggest switching blocks or asking the evidence agent. ${SYSTEM_RULES}` },
    { role: "user", content: message },
  ]);
  return { answer: res.text, model: res.model };
}

const EDIT_BLOCK = /\b(create|make|invent|add|write|design|rename|edit|modify|change)\b.{0,40}\b(block|action|intervention)s?\b/i;

export async function orchestrate(message: string, blockId: string | null) {
  if (EDIT_BLOCK.test(message)) return { route: "refuse" as const, reason: "block edit request" };
  const r = await llm(
    [
      { role: "system", content: `Route the manager message to one agent. "data": questions about scores, items, teams, plans, events, outcomes. "evidence": why something was recommended, research, sources. "coach": help preparing or running an action${blockId ? ` (selected block: ${blockId})` : " (no block selected, so never choose coach)"}. Return JSON with the route field.` },
      { role: "user", content: message },
    ],
    routeSchema,
  );
  let route: "data" | "evidence" | "coach" = "evidence";
  try {
    const v = JSON.parse(r.text).route;
    if (v === "data" || v === "evidence" || v === "coach") route = v;
  } catch {
    /* default */
  }
  if (route === "coach" && !blockId) route = "evidence";
  return { route, reason: "model routing" };
}

export { replacementOptions };
