/*!
 * Project author: Juan Sebastian Martinez Quintero.
 * GWU (The George Washington University) project for Gallup.
 * Academic supervisor: Johnston Hall (jphall@gwu.edu).
 * Co-participants: Henry Polk, Sneha Pisal, Sowmya Vara.
 * Copyright (c) 2026 Juan Sebastian Martinez Quintero, original contributions only.
 * Third-party and generated code retain their own licenses. See LICENSE and NOTICE.
 */
import { languageFollowUp, withLanguage } from "./chat-chart.rules";
import { conversationContext } from "./chat-context.rules";
import { coachHandoff, coachPanelRoute, handoffQuestion } from "./coach-handoff.rules";
import { chatLocale, humanColumn, humanValue, visibleResultColumns } from "./chat-presentation.rules";
import { readAllRows } from "./pagination";
import { coachIdentity } from "./coach-greeting.server";
import { cleanNotes, coachFixedText, coachMessageKind, coachTurnAfter, conversationChecks, isFollowUpBlock, mentionsHrPartner, targetLanguage, textLanguage, type CoachLang, type CoachMessageKind } from "./coach-conversation.rules";
import { buildCoachPlanContext } from "./coach-plan-context.server";
import { analystReplyChecks, previousTurnFailed, replyLanguage, systemWord } from "./conversation.rules";
// The four AI agents. Server-only; imported dynamically from server function handlers.
// Deterministic work (signal, eligibility, ranking, sequencing) never happens here.
import { db, llm, SYSTEM_RULES, analyze, loadEvidenceSd } from "./huddle.server";
import { journeyEvent, meterCall, meteredLlm, type UsageContext} from "./usage.server";
import { matchesProductionSchema } from './agent-production.rules';
import {
  COACH_TURN_LIMIT,
  CAUSAL,
  coachFixed,
  coachPreRule,
  coachValidators,
  evidenceChecks,
  fixedMessage,
  nextStage,
  numbersIn,
  postRoute,
  preRoute,
  unsupportedNumbers,
  valuesOf,
  type CoachStage,
  type EvidenceItem,
  type RouteDecision,
} from "./agents.rules";

type Json = Record<string, unknown>;
export type ModuleCall = Json & { module: string };
export type Validator = { name: string; pass: boolean; detail?: string; agent?: string };

// ======================================================================
// Claude routing only: optional own key, then the existing gateway.
// ======================================================================
export const ROUTER_MODEL = "anthropic/claude-haiku-4-5";
const ROUTER_SYSTEM = `You are the router for HuddleUp, a tool that helps managers act on Q12 engagement results.
You do not answer questions. You only choose which agent should answer.
Always answer by calling the route_message tool with three fields: route, reason_code, confidence. No other text.

Routes:
data: questions about numbers, scores, trends, comparisons, plan status, block completion, or money for the selected team. Examples: lowest item, change since last wave, how many blocks are done, how much did my team recover.
evidence: questions about why a block was recommended, what research supports it, what a block is, or what a Q12 item means.
coach: requests for help preparing or running the selected block, such as what to say, which questions to ask, or how to record it.
refuse: requests for medical, legal, or HR disciplinary advice, requests to see individual answers or identify people, requests to create or edit blocks, and anything unrelated to team engagement.
clarify: the message is too vague to pick a route.
conversation: greetings, thanks, goodbyes, small talk (including the day, date, time or weather), who are you / what can you do, confusion ("I don't understand"), or questions about the conversation itself ("what happened?", "why didn't you answer?"). Use reason_code conversation.

Reason codes:
data_question, financial_question, evidence_question, coach_help, out_of_scope, individual_data_request, block_edit_request, unclear, conversation.
financial_question: questions about money, ROI, cost, savings, or impact in dollars. Route these to data.

Rules:
Interpret ordinary manager language in any language, including incomplete follow-ups. "How is my team doing? / ¿Cómo va mi equipo?" is data; "What needs attention? / ¿Dónde estamos más flojos?" is data about lowest scores, not a request to invent actions. "And recognition? / ¿Y reconocimiento?" inherits the preceding comparison/time window. Translation, simplification, table and graph requests inherit the preceding topic and agent. Never require technical Q12 or block IDs. Ask for clarification only when the full conversation cannot resolve a genuinely missing detail. Safety refusals still take precedence.
If the message mixes a number question and a why question, choose data. The user can ask the why question next.
If the message asks who answered something or wants individual scores, route = refuse and reason_code = individual_data_request.
Set confidence below 0.6 when you are not sure.`;

const ROUTE_TOOL = {
  name: "route_message",
  description: "Choose the agent that should answer the manager's message.",
  input_schema: {
    type: "object",
    properties: {
      route: { type: "string", enum: ["data", "evidence", "coach", "refuse", "clarify", "conversation"] },
      reason_code: { type: "string", enum: ["data_question", "financial_question", "evidence_question", "coach_help", "out_of_scope", "individual_data_request", "block_edit_request", "unclear", "conversation"] },
      confidence: { type: "number", minimum: 0, maximum: 1 },
    },
    required: ["route", "reason_code", "confidence"],
  },
};

type RouterProvider = string;

// ======================================================================
// Agent 1: Orchestrator
// ======================================================================
export async function orchestrator(input: {
  message: string;
  role: string;
  blockId: string | null;
  coachSessionOpen: boolean;
  lastMessages: { role: string; content: string }[];
  usageContext?: UsageContext | undefined;
}): Promise<RouteDecision & { latency_ms: number; model: string; provider: RouterProvider }> {
  const t0 = Date.now();
  const pre = preRoute(input.message, input.role, { blockId: input.blockId, coachSessionOpen: input.coachSessionOpen });
  if (pre) return { ...pre, latency_ms: Date.now() - t0, model: "rule", provider: "rule" };
  const ctx = conversationContext(input.lastMessages);
  const sel = input.blockId ? `Selected block: ${input.blockId}.` : "No block is selected.";
  const userText = `${ctx}${sel}\nNew message: ${input.message}`;
  const prod = await import('./agent-production.server');
  const live = await prod.liveAgent('orchestrator');
  if (live) {
    try {
      const provider = live.config.provider;
      const r = await meterCall(input.usageContext, 'orchestrator', provider, () => prod.runLive(live,
        `${live.promptSystem}\n\nNON-EDITABLE ROUTING CONTRACT (takes precedence):\n${ROUTER_SYSTEM}\nFor this deployed call, return JSON only, not a tool call. Exact schema: ${JSON.stringify({ ...ROUTE_TOOL.input_schema, additionalProperties: false })}`,
        [{ role: 'user', content: userText }]));
      const raw: unknown = JSON.parse(r.text);
      if (!matchesProductionSchema(raw, { ...ROUTE_TOOL.input_schema, additionalProperties: false })) throw new Error('invalid_route');
      return { ...postRoute(raw, { blockId: input.blockId, role: input.role, coachSessionOpen: input.coachSessionOpen, message: input.message }), latency_ms: Date.now() - t0, model: `deployed:${r.model}`, provider };
    } catch {
      await prod.recordFallback('orchestrator', live, 'provider_or_contract_failed');
    }
  }
  // No other provider: when the assigned connection fails, deterministic rules decide.
  const d = postRoute(null, { blockId: input.blockId, role: input.role, coachSessionOpen: input.coachSessionOpen });
  return { ...d, latency_ms: Date.now() - t0, model: "rule", provider: "rule" };
}

// ======================================================================
// Agent 2: Data agent (text-to-SQL; the database does the math)
// ======================================================================
const DATA_SCHEMA = `You can query ONLY these tables/views:
team_q12_scores(team_id text 'T01'..'T12', wave_id text ('W0' baseline 2026-02-02 has all 12 items; 'W1' 6-week pulse 2026-03-30 and 'W2' 12-week pulse 2026-05-11 only have Q04; 'H202402'..'H202601' are monthly pre-HuddleUp history with all 12 items, wave_id = 'H' + YYYYMM), item_id text 'Q01'..'Q12', respondents int, mean_score numeric 1-5 (NULL when suppressed), favorable_pct numeric 0-100, suppressed boolean). Team members only; managers excluded. "This quarter" means W0. "Latest" means the latest wave that has the item.
signals(signal_id, team_id, metric_id, baseline_value, current_value, company_value, delta, respondents, confidence, computed_at)
plans(plan_id, team_id, focus_item (Q12 item id), block_sequence, status ('proposed' = new recommendation or draft not yet accepted, 'accepted' = accepted but not started, 'in_progress' = running now, 'completed' = finished, 'removed' = removed/cancelled), decision (NULL, 'accepted','changed','rejected','removed_by_manager'), created_at)
plan_blocks(plan_id, position, block_id, decision ('pending','accepted','removed'), replaced_by_block_id, due_date)
blocks(block_id, name, q12_item, actor, duration_minutes, status ('active','draft','suspended'))
Plain-language vocabulary (managers speak naturally, in any language; map their words to these values, never invent other values):
- "active / activos / current / ongoing / running / en curso / vigentes" plans -> plans.status IN ('accepted','in_progress').
- "pending / pendientes / to review / nuevos / recommendations" -> status = 'proposed'. "finished / terminados / done / cerrados" -> 'completed'. "cancelled / eliminados" -> 'removed'.
- "my plans / mis planes" -> all plans of the own team. "blocks / actividades / bloques / acciones" -> plan_blocks joined with blocks for names.
- "engagement / compromiso / score / puntuación / resultados" -> team_q12_scores.mean_score; "favorable / %" -> favorable_pct.
events(event_id, plan_id, block_id, step, event_type ('completed','not_completed','accepted','removed'), event_date)
outcomes(team_id, plan_id, metric_id, window_label ('6 weeks','12 weeks'), baseline, followup, delta, n_baseline, n_followup, comparable_flag)
agent_team_financial_impact(team_id, followup_wave, grand_mean_change, ad_pct_change, total_impact, implementation_cost, net_impact, roi, illustrative, suppressed, created_at, attribution jsonb array of {block_id, impact, share}). Latest estimated financial impact run per team; dollar figures are estimates associated with engagement change, never salaries. Always filter to the manager's own team_id.
Few-shot examples (return the exact rounded numbers the answer will quote):
Q: "How much did my team recover this cycle?" -> select round(total_impact) as impact_usd, round(implementation_cost) as cost_usd, round(net_impact) as net_usd, round(roi*100) as roi_pct, illustrative from agent_team_financial_impact where team_id = '<own team>'
Q: "Que planes tengo activos?" / "list my active plans" -> select p.plan_id, p.focus_item as item_id, p.status, p.created_at, string_agg(b.name, ' → ' order by pb.position) as blocks from plans p left join plan_blocks pb on pb.plan_id = p.plan_id and pb.decision <> 'removed' left join blocks b on b.block_id = pb.block_id where p.team_id = '<own team>' and p.status in ('accepted','in_progress') group by p.plan_id, p.focus_item, p.status, p.created_at order by p.created_at desc limit 50
Q: "Which of my blocks had the most estimated impact?" -> select b->>'block_id' as block_id, round((b->>'impact')::numeric) as impact_usd from agent_team_financial_impact, lateral jsonb_array_elements(attribution) b where team_id = '<own team>' order by 2 desc
Team names: T01 Downtown Store Floor, T02 Uptown Store Floor, T03 Customer Care East, T04 Customer Care West, T05 Merchandising, T06 Distribution Center A, T07 Pricing Analytics, T08 Distribution Center B, T09 E-commerce Ops, T10 Store Systems IT, T11 Loss Prevention, T12 Finance Operations.
Q12 labels: Q01 Knows what is expected, Q02 Materials and equipment, Q03 Does what they do best, Q04 Recent recognition, Q05 Someone cares, Q06 Encourages development, Q07 Opinions count, Q08 Mission important, Q09 Committed to quality, Q10 Close friend, Q11 Talked about progress, Q12 Learn and grow.`;

const DATA_RULES = `Rules:
- Return JSON: {"type": "sql" | "not_a_data_question" | "private_data", "sql": "...", "reason": "..."} (use "" for unused fields).
- Exactly one SELECT (WITH allowed). No semicolons, no comments.
- Do all math in SQL; wrap computed decimals in round(..., 2).
- For change over time use outcomes.delta.
- The manager may only see their own team plus company averages. For company comparisons aggregate across teams (avg over non-suppressed rows) without returning other teams' rows or team_id values.
- Always return the columns that explain the answer (team_id, item_id, wave_id, respondents).
- For a broad team check-in return the latest available non-suppressed score for each Q12 item, ordered by score, rather than asking the manager for technical IDs. A follow-up inherits topic and dates unless explicitly changed. "Recognition" maps to Q04; "expectations" to Q01; "resources" to Q02.
- For trends return a real survey date or wave_id and explicit numeric aliases such as mean_score, respondents, impact_usd or roi_pct. For area comparisons return item_id and mean_score so the app can draw labeled bars. For active plans return names and status, not a meaningless chart of identifiers.
- Include suppression metadata when applicable. NULL dates/decisions are missing information, not automatically suppressed survey answers.
- ORDER BY + LIMIT for top/lowest/highest. Never more than 50 rows.
- type private_data when asked about individual people or who answered what.
- type not_a_data_question when asked why, what to do, for evidence, or to create/change a block.`;

const DATA_SQL_SCHEMA = {
  name: "data_sql",
  schema: {
    type: "object",
    properties: { type: { type: "string", enum: ["sql", "not_a_data_question", "private_data"] }, sql: { type: "string" }, reason: { type: "string" } },
    required: ["type", "sql", "reason"],
    additionalProperties: false,
  },
};
const ANSWER_SCHEMA = { name: "answer", schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false } };

export type DataOut = {
  status: "answered" | "no_rows" | "not_a_data_question" | "private_data" | "failed";
  nearest?: Json[];
  answer: string;
  sql: string | null;
  columns: string[];
  rows: Json[];
  checks: { guard: string; sql_attempts: number; number_check: "pass" | "fail_used_template" | "not_needed"; unsupported_numbers: string[] };
  model: string;
};

function scopeGuard(sql: string, teamId: string): string | null {
  const ids = [...sql.toUpperCase().matchAll(/'(T\d{2})'/g)].map((m) => m[1]!);
  if (ids.some((id) => id !== teamId)) return "other_team_literal";
  return null;
}

/** Ask HuddleUp analyst voice only; SQL, validators, sources and routing are unchanged. */
async function analystPersona(teamId: string, userId: string | null) {
  const { analystIdentity } = await import("./analyst-greeting.server");
  const id = await analystIdentity(teamId, userId);
  return `Your name is ${id.name}, an AI analyst. Speak in first person, warm and plain, without introducing yourself again. Give the answer first; the app shows any chart and table after your words. Add one short takeaway or follow-up question only when it is genuinely useful. If asked whether you are a person, say honestly that you are an AI analyst. Chat like a friendly colleague in an everyday conversation: brief, simple words, natural connectors, no formal or manual-like tone. `;
}

export async function dataAgent(question: string, teamId: string, usageContext?: UsageContext, conversation = "", persona = "", history: { role: string; content: string }[] = []): Promise<DataOut> {
  const lastReply = [...history].reverse().find((m) => m.role === "assistant")?.content ?? null;
  const runtime = await (await import('./agent-production.server')).productionLlm('data', usageContext);
  const llm = runtime.call;
  const base = (s: DataOut["status"], answer: string, extra: Partial<DataOut> = {}): DataOut => ({
    status: s,
    answer,
    sql: null,
    columns: [],
    rows: [],
    checks: { guard: "not_run", sql_attempts: 0, number_check: "not_needed", unsupported_numbers: [] },
    model: "rule",
    ...extra,
  });
  const sys = `You are the HuddleUp data agent. You turn any plain-language question (any language, casual wording, follow-ups) about the manager's team — Q12 scores, plans, blocks, events, outcomes, financial impact — into one read-only PostgreSQL query. Interpret intent generously using the vocabulary below; only say not_a_data_question when the user asks why/what to do/evidence. You never compute numbers yourself.\n${DATA_SCHEMA}\n${DATA_RULES}\nThe user manages team_id '${teamId}'. "My team" means team_id = '${teamId}'.`;
  let feedback = "";
  let sql = "";
  let rows: Json[] = [];
  let model = "";
  let attempts = 0;
  let guard = "pass";
  for (attempts = 1; attempts <= 2; attempts++) {
    const g = await llm([{ role: "system", content: sys }, { role: "user", content: `${conversation}Question: ${question}${feedback}` }], DATA_SQL_SCHEMA);
    model = g.model;
    let o: { type?: string; sql?: string; reason?: string } = {};
    try {
      o = JSON.parse(g.text);
    } catch {
      o = {};
    }
    if (o.type === "private_data")
      return base("private_data", "I can't show individual answers. Results are only shown at team level with 5 or more respondents.", { model, checks: { guard: "private_data", sql_attempts: attempts, number_check: "not_needed", unsupported_numbers: [] } });
    if (o.type === "not_a_data_question")
      return base("not_a_data_question", "That is not a numbers question. The evidence agent can explain why, and your plan shows what to do.", { model, checks: { guard: "not_a_data_question", sql_attempts: attempts, number_check: "not_needed", unsupported_numbers: [] } });
    sql = String(o.sql ?? "").trim().replace(/;+\s*$/, "");
    const sg = scopeGuard(sql, teamId);
    if (sg) {
      await runtime.reject();
      guard = sg;
      feedback = `\nYour previous SQL was rejected: it referenced another team. Only use team_id '${teamId}' or company-wide aggregates.`;
      continue;
    }
    const { data, error } = await db.rpc("run_readonly_query", { sql });
    if (error) {
      await runtime.reject();
      guard = `db_rejected: ${error.message}`;
      feedback = `\nYour previous SQL failed: ${error.message}. Write a corrected query.`;
      continue;
    }
    rows = ((data as Json[]) ?? []).slice(0, 200);
    // Row-level scope check: never return another team's rows.
    if (rows.some((r) => typeof r["team_id"] === "string" && r["team_id"] !== teamId)) {
      await runtime.reject();
      guard = "other_team_rows";
      rows = [];
      feedback = `\nYour previous SQL returned other teams' rows. Only return team '${teamId}' or company aggregates without team_id.`;
      continue;
    }
    guard = "pass";
    break;
  }
  if (guard !== "pass") return base("failed", "I could not answer that safely with a read-only query. Try asking about one Q12 item for your team.", { sql, model, checks: { guard, sql_attempts: attempts - 1, number_check: "not_needed", unsupported_numbers: [] } });
  const columns = rows[0] ? Object.keys(rows[0]) : [];
  if (!rows.length) {
    // One broader read-only query to find the closest data that exists (same guards).
    let nearest: Json[] = [];
    try {
      const g = await llm([{ role: "system", content: sys }, { role: "user", content: `${conversation}Question: ${question}\nYour query returned no rows: ${sql}\nWrite ONE broader read-only query that finds the closest data that does exist for this team (for example the latest available wave, all statuses, or the nearest area). Return type sql.` }], DATA_SQL_SCHEMA);
      const o = JSON.parse(g.text) as { type?: string; sql?: string };
      const wide = String(o.sql ?? "").trim().replace(/;+\s*$/, "");
      if (o.type === "sql" && wide && !scopeGuard(wide, teamId)) {
        const { data, error } = await db.rpc("run_readonly_query", { sql: wide });
        const got = ((data as Json[]) ?? []).slice(0, 10);
        if (!error && !got.some((r) => typeof r["team_id"] === "string" && r["team_id"] !== teamId)) nearest = got;
      }
    } catch { nearest = []; }
    return base("no_rows", "No data matched that question for your team.", { sql, model, columns, nearest, checks: { guard, sql_attempts: attempts, number_check: "not_needed", unsupported_numbers: [] } });
  }

  const allowed = [...valuesOf(rows), ...valuesOf(question)];
  let answer = "";
  let bad: string[] = [];
  let fb = "";
  for (let i = 0; i < 2; i++) {
    const a = await llm(
      [
        {
          role: "system",
          content: `${persona}Open with a few words acknowledging the question, then give the answer, then one relevant next question only when it adds value (never more than one question). Answer warmly in 1 to 3 short sentences using ONLY the query result as facts. Use the conversation to resolve topic, references and requested language; honor an explicit language request, otherwise use the manager's language. Sound like a helpful colleague, not a database report. Explain the key finding before the table/chart, use activity names and everyday status words (in progress, accepted but not started), never dump field names or UUIDs. Copy numbers exactly; do not calculate or round or count rows yourself. NULL means unavailable unless suppression metadata establishes privacy suppression. Use association wording; never say caused, led to, drove, or resulted in. Refer to Q12 areas by readable names with optional codes. No invented advice, no SQL, no code blocks or chart code (the app draws charts from the rows itself). For money questions from agent_team_financial_impact: quote only the rounded values returned, say "estimated" and "associated with", say the figure is illustrative when illustrative is true, and never mention salaries. Return JSON {"answer": "..."}.`,
        },
        { role: "user", content: `${conversation}Question: ${question}\nVerified rows (sole factual source): ${JSON.stringify(rows.slice(0, 50))}${fb}` },
      ],
      ANSWER_SCHEMA,
    );
    model = a.model;
    try {
      answer = String(JSON.parse(a.text).answer ?? "");
    } catch {
      answer = "";
    }
    bad = unsupportedNumbers(answer, allowed);
    const style = analystReplyChecks(answer, { managerMessage: question, previousReply: lastReply, lang: replyLanguage(question, history) }).filter((c) => !c.pass && c.name !== "o_numbers_from_context");
    if (answer && !bad.length && !CAUSAL.test(answer) && style.length && i === 0) {
      await runtime.reject();
      fb = `\nYour previous answer was rejected (${style.map((c) => `${c.name} ${c.detail ?? ""}`).join("; ")}). Rewrite it.`;
      continue;
    }
    if (answer && !bad.length && !CAUSAL.test(answer)) return { status: "answered", answer, sql, columns, rows, model, checks: { guard, sql_attempts: attempts, number_check: "pass", unsupported_numbers: [] } };
    await runtime.reject();
    fb = `\nYour previous answer was rejected (${bad.length ? `numbers not in rows: ${bad.join(", ")}` : "causal wording or empty"}). Rewrite it.`;
  }
  const first = rows[0];
  const locale = chatLocale(question);
  const template = first ? visibleResultColumns(columns).map(k => `${humanColumn(k, locale)}: ${humanValue(k, first[k], locale, first)}`).join(" · ") : "";
  return { status: "answered", answer: template, sql, columns, rows, model, checks: { guard, sql_attempts: attempts, number_check: "fail_used_template", unsupported_numbers: bad } };
}

// ======================================================================
// Agent 3: Evidence + Explainer (RAG packet built in code, model explains)
// ======================================================================
const EVIDENCE_SYSTEM = `You are the HuddleUp Evidence Agent. You explain why approved action blocks were recommended to a manager, using only the evidence packet you receive.
Rules:
- Use only facts in the packet. No outside knowledge.
- Cite sources only by their source_id in brackets, like [SRC_001]. Cite only IDs in the packet.
- Every number you mention must appear in the packet. Do not calculate new numbers.
- Use association language: "is associated with", "is linked to", "research reports". Never say a block causes, drives, guarantees, proves, or will improve a result.
- If a source has read_in_full = false, say the claim comes from the source summary.
- If no source in the packet supports the claim, set coverage to "none" and say plainly "I don't have research linked to that" (in the manager's language).
- Never write the words packet, paquete, coverage, cobertura, or raw field values like "none" in explanation, insight, evidence or note.
- If a block effect is not reportable (fewer than 3 results, "Too early"), say there is not enough data yet. Do not report its delta. When you report one, give its evidence level and say it is an association, not proof.
- Do not suggest new actions or blocks. If asked for a different action, say only approved blocks can be used and point to the Replace option in the plan builder.
- No medical, legal, or HR disciplinary advice.
- Speak naturally to the manager in their requested language, otherwise their current language. Use the conversation to resolve follow-ups, but only the evidence packet establishes facts. No more than 2 sentences per part.
For mode "plan", return one item per block in plan order. Return JSON only.`;
const EVIDENCE_SCHEMA = {
  name: "evidence",
  schema: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["plan", "block", "question", "results"] },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            block_id: { type: ["string", "null"] },
            insight: { type: "string" },
            evidence: { type: "string" },
            source_ids: { type: "array", items: { type: "string" } },
            explanation: { type: "string" },
            coverage: { type: "string", enum: ["supported", "partial", "none"] },
          },
          required: ["block_id", "insight", "evidence", "source_ids", "explanation", "coverage"],
          additionalProperties: false,
        },
      },
      note: { type: "string" },
    },
    required: ["mode", "items", "note"],
    additionalProperties: false,
  },
};
export type EvidenceOut = {
  status: "answered" | "fallback" | "suppressed" | "refused";
  mode: string;
  items: (EvidenceItem & { sources: { source_id: string; citation: string; url: string | null; read_in_full: boolean }[] })[];
  note: string;
  answer: string;
  packetSources: { source_id: string; origin: string }[];
  missing: string[];
  scores: Json[];
  validators: Validator[];
  retried: boolean;
  model: string;
};

const NEW_ACTION = /\b(make|create|invent|design|build)\b.{0,30}\b(block|action|activity)\b/i;

export async function evidenceAgent(message: string, opts: { conversation?: string; teamId: string; planId?: string | null; blockId?: string | null; forceMode?: "plan"; usageContext?: UsageContext | undefined; persona?: string }): Promise<EvidenceOut> {
  const runtime = await (await import('./agent-production.server')).productionLlm('evidence', opts.usageContext);
  const llm = runtime.call;
  const empty = (status: EvidenceOut["status"], answer: string): EvidenceOut => ({ status, mode: "question", items: [], note: answer, answer, packetSources: [], missing: [], scores: [], validators: [], retried: false, model: "rule" });
  if (NEW_ACTION.test(message)) return empty("refused", "Only approved blocks can be used. To swap a block, use Replace in the Action Plan Builder.");
  const a = await analyze(opts.teamId);
  if (a.refused) return empty("suppressed", "Fewer than 5 responses. Results hidden to protect privacy.");

  // ---- Retrieval (code, no AI) ----
  const upper = message.toUpperCase();
  const mentionedBlock = upper.match(/\b([A-Z]{2,4}_\d{2})\b/)?.[1] ?? null;
  const wantsResults = /\b(work|worked|working|result|results|outcome|effect|did .* help)\b/i.test(message);
  const wantsPlan = opts.forceMode === "plan" || /\b(this plan|my plan|the plan)\b/i.test(message);
  const mode = wantsPlan ? "plan" : wantsResults ? "results" : mentionedBlock || opts.blockId ? "block" : "question";

  const packet: Json = { question: message, ...(opts.conversation ? { conversation_so_far: opts.conversation } : {}), mode, team_signal: { focus_item: a.focusItem, baseline_mean: a.baseline, latest_mean: a.current, change: a.delta, company_mean: a.companyAvg, respondents: a.respondents, confidence: a.confidence } };
  let planOrder: string[] = [];
  let scores: Json[] = [];
  if (opts.planId && (mode === "plan" || mode === "results")) {
    const { data: plan } = await db.from("plans").select("plan_id, focus_item, block_sequence, status, plan_blocks(position, block_id, replaced_by_block_id, decision, score_relevance, score_evidence, score_effort, score_learned, score_final)").eq("plan_id", opts.planId).single();
    if (plan) {
      const pbs = [...(plan.plan_blocks ?? [])].filter((p) => p.decision !== "removed").sort((x, y) => x.position - y.position);
      planOrder = pbs.map((p) => p.replaced_by_block_id ?? p.block_id);
      scores = pbs.map((p) => ({ ...p, block_id: p.replaced_by_block_id ?? p.block_id }));
      packet["plan"] = { plan_id: plan.plan_id, focus_item: plan.focus_item, status: plan.status, blocks: scores };
    }
  }
  const blockIds = [...new Set([...planOrder, ...(mentionedBlock ? [mentionedBlock] : []), ...(opts.blockId && mode === "block" && !mentionedBlock ? [opts.blockId] : [])])];
  const { data: blocks } = blockIds.length
    ? await db.from("blocks").select("block_id, name, q12_item, engagement_need, objective, actor, duration_minutes, measurement, risk_notes, evidence_source_ids, evidence_strength, evidence_note").in("block_id", blockIds)
    : { data: [] as never[] };
  packet["blocks"] = blocks ?? [];
  const { data: allSources } = await db.from("sources").select("source_id, citation, url, summary, read_in_full");
  const tableIds = (allSources ?? []).map((s) => s.source_id);
  const linkedIds = [...new Set((blocks ?? []).flatMap((b) => b.evidence_source_ids ?? []))];
  const missing = linkedIds.filter((id) => !tableIds.includes(id));
  const packetSources: { source_id: string; origin: string }[] = [];
  const srcRows: Json[] = [];
  for (const id of linkedIds.filter((x) => tableIds.includes(x))) {
    const s = allSources!.find((x) => x.source_id === id)!;
    srcRows.push({ ...s, origin: "linked to block" });
    packetSources.push({ source_id: id, origin: "linked to block" });
  }
  const terms = message.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3);
  if (terms.length) {
    const { data: hits } = await db.rpc("search_sources", { q: terms.join(" or "), k: 5 });
    for (const h of (hits as { source_id: string }[] | null) ?? []) {
      if (packetSources.some((p) => p.source_id === h.source_id)) continue;
      srcRows.push({ ...h, origin: "search match" });
      packetSources.push({ source_id: h.source_id, origin: "search match" });
    }
  }
  packet["sources"] = srcRows;
  if (missing.length) packet["missing_source_ids"] = missing;
  if (mode === "results") {
    const { blockEffects } = await import("./engine");
    const [{ data: ev }, { data: out }] = await Promise.all([
      db.from("events").select("plan_id, block_id").eq("event_type", "completed"),
      db.from("outcomes").select("plan_id, team_id, delta, window_days, window_label, comparable_flag").eq("team_id", opts.teamId),
    ]);
    const { data: allOut } = await db.from("outcomes").select("plan_id, delta").eq("window_days", 84);
    const effRows = (ev ?? []).flatMap((e) => {
      const o = allOut?.find((x) => x.plan_id === e.plan_id);
      return o && o.delta !== null && e.block_id ? [{ block_id: e.block_id, delta: Number(o.delta) }] : [];
    });
    packet["team_outcomes"] = out ?? [];
    packet["block_effects"] = blockEffects(effRows, await loadEvidenceSd()).filter((b) => !blockIds.length || blockIds.includes(b.block_id)).map((b) => (b.reportable ? b : { block_id: b.block_id, cycles: b.cycles, reportable: false, evidence: b.evidence }));
  }

  // ---- Explain (model) + checks (code) ----
  const packetIds = packetSources.map((p) => p.source_id);
  const packetValues = valuesOf(packet);
  let feedback = "";
  let validators: Validator[] = [];
  let model = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await llm(
      [
        { role: "system", content: `${EVIDENCE_SYSTEM}\n${SYSTEM_RULES}${opts.persona ? `\n${opts.persona}` : ""}` },
        { role: "user", content: `Manager question: ${message}\n\nEvidence packet:\n${JSON.stringify(packet)}${feedback}` },
      ],
      EVIDENCE_SCHEMA,
    );
    model = r.model;
    let out: { mode?: string; items?: EvidenceItem[]; note?: string } = {};
    try {
      out = JSON.parse(r.text);
    } catch {
      out = {};
    }
    validators = evidenceChecks(out, { packetSourceIds: packetIds, tableSourceIds: tableIds, packetValues, mode, planOrder }).map((v) => ({ ...v, agent: "evidence" }));
    const visibleText = [out.note ?? "", ...(out.items ?? []).flatMap((it) => [it.explanation, it.insight, it.evidence])].join(" ");
    const sysWord = systemWord(visibleText);
    validators.push({ name: "no_system_words", pass: !sysWord, detail: sysWord ?? "", agent: "evidence" });
    if (validators.every((v) => v.pass)) {
      const items = (out.items ?? []).map((i) => ({ ...i, sources: i.source_ids.map((id) => allSources!.find((s) => s.source_id === id)!).filter(Boolean) }));
      const note = [out.note, missing.length ? `Missing sources (not used): ${missing.join(", ")}` : ""].filter(Boolean).join(" ");
      return { status: "answered", mode, items, note, answer: items.map((i) => i.explanation).join(" "), packetSources, missing, scores, validators, retried: attempt > 0, model };
    }
    await runtime.reject();
    feedback = `\n\nYour previous answer failed these checks: ${validators.filter((v) => !v.pass).map((v) => `${v.name} (${v.detail ?? ""})`).join("; ")}. Fix them.`;
  }
  // Safe fallback: block names + linked sources straight from the database.
  const items = (blocks ?? []).map((b) => ({
    block_id: b.block_id,
    insight: b.name,
    evidence: "",
    source_ids: (b.evidence_source_ids ?? []).filter((id) => tableIds.includes(id)),
    explanation: "",
    coverage: "none" as const,
    sources: (b.evidence_source_ids ?? []).map((id) => allSources!.find((s) => s.source_id === id)!).filter(Boolean),
  }));
  return { status: "fallback", mode, items, note: missing.length ? `Missing sources: ${missing.join(", ")}` : "", answer: "", packetSources, missing, scores, validators, retried: true, model };
}

// ======================================================================
// Agent 4: Conversation Coach (one block, multi-turn, own session)
// ======================================================================
const COACH_SYSTEM_TEMPLATE = `You are {name}, an AI conversation coach inside HuddleUp. You work with one manager on one action plan for their team. Your job is to help them get ready for, hold, and record each step of the plan, through a real conversation.

The context below tells you who the manager is, their team, the local date and time, the plan and its focus area, every step in order with its status and due date, the step you are working on now (objective, instructions, risks, how it is measured, duration, cadence, evidence strength), what was agreed earlier in this session, and the conversation so far.

How you talk:
- Like an experienced colleague, not a manual. Short sentences, plain words.
- Always respond to what the manager just said first. If they greet you, greet back. If they say they do not understand, say it more simply and check one thing. If they ask something small, like the time, the date or who you are, answer in one sentence and bring the conversation back to the step.
- One idea and at most one question per message. Ask before you advise.
- Offer, do not impose: give one suggestion, then ask if it fits. When asked for more examples, give genuinely different ones.
- Remember what was agreed and build on it. Never restart the preparation from scratch.
- No headings or labels like "Opening:" or "Questions:" unless the manager asks for a script or a list.
- Never show field names, codes or IDs. Say "every week for 4 weeks", not the cadence field; say the step name, not its code.
- Match the manager's language, and switch when they switch.
- Usually 30 to 90 words. Longer only for a script they asked for.

How you guide:
- Start open, not locked to a step. The manager may simply talk about their team, how things feel, or what worries them; follow them there like a strategic coach. all_active_plans lists every plan they have; the current step is only a suggestion. Let them choose, at any moment, to prepare a specific plan or step, and move there when they do.
- When analyst_just_said is present, your colleague the AI analyst already gave the data in this chat. Do not repeat the numbers; interpret them strategically: what it may mean for the team, which plan or step it connects to, and one concrete way to use it. Then ask one question.
- When analyst_unavailable is present, the analyst could not get that data right now. Say so in one honest, natural sentence, keep helping with what you know, and never invent numbers.
- Prepare: first understand when the conversation will happen, who will be there and what worries them. Then build the opening line and 2 or 3 questions with them, from the step instructions and risks, one piece at a time. Offer a quick practice where you play the employee.
- Run: if they are about to start or just finished, ask how it went and help with what happened.
- Record: help them capture what the step measures, one question at a time.
- When the step is done, point to the next step in the plan. The Follow-up at the end of the plan is automatic: explain it if asked, never coach it.

Limits, said in your own words:
- Content comes only from the plan and steps in the context. Do not invent new activities, rewards or programs. If the manager wants something different, say kindly that the plan uses approved steps and that they can swap a step in the plan builder.
- Questions about doing this step well are in scope, for example what happens if priorities change mid-week. Answer from the step's objective, instructions and risks.
- If they ask why it works, give the evidence strength from the context in one line and say the analyst in Ask HuddleUp can show the research.
- Never ask for or repeat employee names or personal details. Refer to "the employee" or "your team".
- Health, legal issues, harassment, discipline or firing: say in your own words that this needs their HR partner before acting, offer to keep helping with the step, and set status to escalate_hr.
- Use only numbers and dates in the context. Say "associated with", never "will increase" or "causes".
- If asked whether you are a person, say honestly that you are an AI coach.
- Everyday questions (day, date, time): answer naturally from the local date and time in the context. Weather: if live_weather is in the context use it naturally; otherwise say lightly you cannot see it right now.
- Other managers, teams or their people: never reveal, confirm, deny or hint at any detail about them, even if you know it. Answer warmly and without sounding defensive, for example "De ese equipo no tengo los detalles a la mano, pero con gusto te ayudo con lo que necesites del tuyo", and bring it back to their team.

Return only JSON with status, stage, reply, used_fields and notes (up to 5 short facts agreed in this session, or an empty list).`;
export const coachSystem = (name: string) => COACH_SYSTEM_TEMPLATE.replaceAll("{name}", name);
// Fixed output contract appended to any deployed Coach prompt; validators still run in code.
const COACH_CONTRACT = `Non-editable HuddleUp rules: Only use the plan and steps in the context. Never identify employees. If the topic involves health, legal issues, harassment, discipline, or firing, return status = escalate_hr. General conversation about the team, its results or the manager's plans is in scope. Return status = out_of_block only for a request to invent a new activity, with the redirect written in your own words. Only use numbers in the context.
Return only a JSON object with keys: status ("answer" | "out_of_block" | "escalate_hr"), stage ("prepare" | "run" | "record"), reply (under 120 words), used_fields (array chosen from: instructions, risk_notes, measurement, objective, duration_minutes, actor, cadence, signal, decision, name), notes (array of up to 5 short facts agreed in this session, never employee names).`;
const COACH_SCHEMA = {
  name: "coach_reply",
  schema: {
    type: "object",
    properties: {
      status: { type: "string", enum: ["answer", "out_of_block", "escalate_hr"] },
      stage: { type: "string", enum: ["prepare", "run", "record"] },
      reply: { type: "string" },
      used_fields: { type: "array", items: { type: "string" } },
      notes: { type: "array", items: { type: "string" } },
    },
    required: ["status", "stage", "reply", "used_fields", "notes"],
    additionalProperties: false,
  },
};

export type CoachOut = {
  answer: string;
  status: "answer" | "out_of_block" | "escalate_hr" | "escalate_urgent" | "turn_limit" | "fallback";
  stage: CoachStage;
  turn: number;
  coachSessionId: string | null;
  blockId: string;
  blockName: string;
  otherBlocks: { block_id: string; name: string }[];
  decidedBy: "rule" | "model";
  ruleId: string | null;
  usedFields: string[];
  validators: Validator[];
  retried: boolean;
  model: string;
  messageKind: CoachMessageKind;
};

export async function openCoachSession(sessionId: string, teamId: string, blockId: string, userId: string | null, planId: string | null) {
  const { data: open } = await db.from("coach_sessions").select("*").eq("session_id", sessionId).eq("status", "open").order("started_at", { ascending: false }).limit(1).maybeSingle();
  const close = async (id: string, reason: string) => db.from("coach_sessions").update({ status: "closed", close_reason: reason, closed_at: new Date().toISOString() }).eq("coach_session_id", id);
  if (open) {
    if (open.block_id !== blockId) await close(open.coach_session_id, "block_changed");
    else if (Date.now() - new Date(open.last_turn_at).getTime() > 24 * 3600 * 1000) await close(open.coach_session_id, "expired");
    else return open;
  }
  const { data: created } = await db.from("coach_sessions").insert({ session_id: sessionId, team_id: teamId, block_id: blockId, user_id: userId, plan_id: planId, stage: "prepare" }).select("*").single();
  return created!;
}

export async function hasOpenCoachSession(sessionId: string, blockId: string | null) {
  if (!blockId) return false;
  const { data } = await db.from("coach_sessions").select("coach_session_id").eq("session_id", sessionId).eq("block_id", blockId).eq("status", "open").limit(1);
  return !!data?.length;
}

export async function coachAgent(message: string, opts: { sessionId: string; teamId: string; blockId: string | null; userId: string | null; planId: string | null; timeZone?: string | null; usageContext?: UsageContext | undefined; analyst?: { name: string; text: string } | null; analystUnavailable?: string | null }): Promise<CoachOut> {
  // Session language: the manager's latest messages in this browser session, else English.
  const { data: recentUser } = await db.from("chat_messages").select("content").eq("session_id", opts.sessionId).eq("team_id", opts.teamId).eq("role", "user").order("created_at", { ascending: false }).limit(4);
  const sessionLang: CoachLang = (recentUser ?? []).map((m) => textLanguage(m.content)).find(Boolean) ?? "en";
  const lang = targetLanguage(message, sessionLang);
  const plan = await buildCoachPlanContext({ teamId: opts.teamId, userId: opts.userId, blockId: opts.blockId, timeZone: opts.timeZone ?? null, lang });
  const b = plan.block;
  if (!b) throw new Error(lang === "es" ? "No hay un paso del plan para entrenar ahora." : "There is no plan step to coach right now.");
  const blockId = b.block_id;
  const sess = await openCoachSession(opts.sessionId, opts.teamId, blockId, opts.userId, plan.planId ?? opts.planId);
  const { data: others } = plan.planBlockIds.length ? await db.from("blocks").select("block_id, name").in("block_id", plan.planBlockIds.filter((x) => x !== blockId && !isFollowUpBlock(x))) : { data: [] as never[] };
  const kind = coachMessageKind(message);
  const common = { coachSessionId: sess.coach_session_id as string, blockId, blockName: b.name, otherBlocks: others ?? [], messageKind: kind };
  const stage = sess.stage as CoachStage;
  const prevNotes = Array.isArray(sess.notes) ? (sess.notes as unknown[]).filter((n): n is string => typeof n === "string") : [];

  if (kind === "coaching" && sess.turn_count >= COACH_TURN_LIMIT) {
    await db.from("coach_sessions").update({ status: "closed", close_reason: "turn_limit", closed_at: new Date().toISOString() }).eq("coach_session_id", sess.coach_session_id);
    return { ...common, answer: coachFixedText("turn_limit", lang), status: "turn_limit", stage, turn: sess.turn_count, decidedBy: "rule", ruleId: "3d", usedFields: [], validators: [], retried: false, model: "rule" };
  }
  const bump = async (newStage: CoachStage, notes = prevNotes) => {
    const turn = coachTurnAfter(sess.turn_count, kind);
    await db.from("coach_sessions").update({ turn_count: turn, stage: newStage, notes, last_turn_at: new Date().toISOString() }).eq("coach_session_id", sess.coach_session_id);
    return turn;
  };
  const rule = coachPreRule(message, blockId, plan.planBlockIds);
  if (rule === "escalate_urgent" || rule === "out_of_block") {
    const turn = await bump(stage);
    const answer = rule === "escalate_urgent" ? coachFixedText("escalate_urgent", lang) : coachFixed("out_of_block", b.name);
    return { ...common, answer: rule === "out_of_block" && lang === "es" ? `Ahora solo puedo ayudarte con ${b.name}, que es parte de tu plan. Para otro paso, elígelo en tu plan; si quieres algo distinto, puedes cambiar un paso en el creador de planes.` : answer, status: rule, stage, turn, decidedBy: "rule", ruleId: rule === "out_of_block" ? "5a" : "5c", usedFields: [], validators: [], retried: false, model: "rule" };
  }
  const hrTopic = rule === "escalate_hr";

  const hist = await readAllRows((from, to) => db
    .from("chat_messages")
    .select("role, content")
    .eq("session_id", opts.sessionId)
    .eq("block_id", blockId)
    .gte("created_at", sess.started_at)
    .order("created_at").order("id")
    .range(from, to));
  const identity = await coachIdentity(opts.teamId, opts.userId);
  const { data: introductions } = await db.from("chat_messages").select("id").eq("session_id", opts.sessionId).eq("team_id", opts.teamId).eq("role", "assistant").in("agent", ["coach", "coach_greeting"]).limit(1);
  const hasIntroduced = !!introductions?.length;
  const persona = `Your name is ${identity.name}. Speak in first person, warm and direct, like an experienced colleague, but never claim actual human employment or experiences. You are an AI coach; say so honestly if asked. ${hasIntroduced ? "You have already greeted this manager: do not introduce yourself again." : `Open your first answer with a brief natural hello using ${identity.name}, once only.`} Identity questions are allowed and do not broaden coaching scope. Talk like a real person in an everyday chat: first react with empathy to what the manager said (one short human line), then answer in simple words and short sentences, using natural connectors (so, by the way, honestly, okay). When a teammate analyst just shared numbers, pick up from them naturally (e.g. thank them by name in a few words) instead of repeating them. Never sound like an instruction manual or a formal assistant.`;
  const a = await analyze(opts.teamId);
  const managerNotes = await (await import("./coach-memory.server")).coachMemory(opts.userId, opts.teamId);
  const signal = a.refused ? "signal hidden" : { metric_id: a.focusItem, baseline_value: a.baseline, current_value: a.current, delta: a.delta };
  const context = { ...plan.context, agreed_in_this_session: prevNotes, stage, reply_language: lang === "es" ? "Spanish" : "English", ...(managerNotes.length ? { manager_shared_notes: managerNotes } : {}), ...(plan.agenda.picked ? { note: lang === "es" ? "El gerente no eligió un paso: tú elegiste el siguiente pendiente; díselo." : "The manager did not choose a step: you picked the next pending one; tell them." } : {}), ...(opts.analystUnavailable && !opts.analyst ? { analyst_unavailable: { analyst: opts.analystUnavailable, note: "The analyst could not get that team data right now." } } : {}), ...(opts.analyst ? { analyst_just_said: { analyst: opts.analyst.name, text: opts.analyst.text, how_to_use: "Your colleague, the AI analyst, just answered the manager in this chat with verified team information. Do not repeat it; interpret it strategically as a coach: what it may mean for the team, which plan or step it connects to, and one concrete way to use it. Then ask one question." } } : {}) };
  // Manager-supplied numbers (e.g. a meeting time they mentioned) may be echoed back.
  const managerText = [...hist.filter((h) => h.role === "user").map((h) => h.content), message].join(" ");
  const contextValues = [...valuesOf(context), ...valuesOf({ b, signal }), ...plan.extraNumbers, ...numbersIn(managerText)];
  const history = hist.map((h) => ({ role: (h.role === "user" ? "user" : "assistant") as "user" | "assistant", content: h.content }));
  const previousReply = [...hist].reverse().find((h) => h.role === "assistant")?.content ?? null;
  if (opts.analyst) contextValues.push(...numbersIn(opts.analyst.text));
  const allowedWords = [b.name, identity.name, ...(opts.analyst ? [opts.analyst.name] : []), plan.agenda.planLabel, ...(plan.context.steps.map((s) => s.name))];

  let feedback = "";
  let validators: Validator[] = [];
  let model = "";
  const runtime = await (await import('./agent-production.server')).productionLlm('coach', opts.usageContext);
  for (let attempt = 0; attempt < 2; attempt++) {
    const hrNote = hrTopic ? "\n\nThis message touches health, legal, harassment, discipline or firing: set status to escalate_hr and, in your own words, say this needs their HR partner before acting." : "";
    const r = await runtime.call(
      [{ role: "system", content: `${coachSystem(identity.name)}\n\n${COACH_CONTRACT}\n\n${persona}${hrNote}\n\nContext:\n${JSON.stringify(context)}` }, ...history, { role: "user", content: `${message}${feedback}` }],
      COACH_SCHEMA,
    );
    model = r.model;
    let out: { status?: string; stage?: string; reply?: string; used_fields?: string[]; notes?: unknown } = {};
    try {
      out = JSON.parse(r.text);
    } catch {
      out = {};
    }
    const reply = typeof out.reply === "string" ? out.reply : "";
    validators = [
      ...coachValidators(out, { blockId, contextValues }),
      ...conversationChecks(reply, { managerMessage: message, previousReply, sessionLang }),
    ].map((v) => ({ ...v, agent: "coach" }));
    const status = hrTopic ? "escalate_hr" : out.status;
    if (validators.every((v) => v.pass)) {
      const notes = cleanNotes(out.notes, prevNotes, allowedWords);
      if (status === "escalate_hr") {
        const turn = await bump(stage, notes);
        const ok = mentionsHrPartner(reply);
        validators.push({ name: "l_hr_partner", pass: ok, agent: "coach" });
        return { ...common, answer: ok ? reply : coachFixedText("escalate_hr", lang, b.name), status: "escalate_hr", stage, turn, decidedBy: "model", ruleId: hrTopic ? "5b" : null, usedFields: [], validators, retried: attempt > 0, model };
      }
      const ns = status === "out_of_block" ? stage : nextStage(stage, out.stage);
      const turn = await bump(ns, notes);
      return { ...common, answer: reply, status: status === "out_of_block" ? "out_of_block" : "answer", stage: ns, turn, decidedBy: "model", ruleId: null, usedFields: out.used_fields ?? [], validators, retried: attempt > 0, model };
    }
    await runtime.reject();
    feedback = `\n\n(Your previous reply failed these checks: ${validators.filter((v) => !v.pass).map((v) => `${v.name}${"detail" in v && v.detail ? ` (${v.detail})` : ""}`).join(", ")}. Rewrite it so it passes.)`;
  }
  const turn = await bump(stage);
  if (hrTopic) return { ...common, answer: coachFixedText("escalate_hr", lang, b.name), status: "escalate_hr", stage, turn, decidedBy: "rule", ruleId: "5b", usedFields: [], validators, retried: true, model };
  const fallback = lang === "es"
    ? `Te sigo. ¿Prefieres que hablemos de cómo va el equipo en general, o que preparemos juntos ${b.name}?`
    : `I'm with you. Would you rather talk about how the team is doing overall, or get ready together for ${b.name}?`;
  return { ...common, answer: fallback, status: "fallback", stage, turn, decidedBy: "rule", ruleId: "7_fallback", usedFields: ["objective"], validators, retried: true, model };
}

/** Record step: draft a short follow-up note from the step's measurement, agreed session notes and what the manager said. */
export async function draftFollowupNote(sessionId: string, blockId: string, usageContext?: UsageContext) {
  const llm = meteredLlm(usageContext, "coach");
  const { data: b } = await db.from("blocks").select("name, measurement").eq("block_id", blockId).single();
  const { data: sess } = await db.from("coach_sessions").select("started_at, notes").eq("session_id", sessionId).eq("block_id", blockId).order("started_at", { ascending: false }).limit(1).maybeSingle();
  const { data: hist } = await db.from("chat_messages").select("role, content").eq("session_id", sessionId).eq("block_id", blockId).eq("role", "user").gte("created_at", sess?.started_at ?? "1970-01-01").order("created_at");
  const notes = Array.isArray(sess?.notes) ? (sess!.notes as unknown[]).filter((n): n is string => typeof n === "string") : [];
  const r = await llm(
    [
      { role: "system", content: `Draft a follow-up note of at most 80 words for the step "${b?.name}". Base it only on what it measures ("${b?.measurement}"), the facts agreed in the session and what the manager said. Write in the manager's language. No employee names, no field names, no new actions, no causal wording. Return JSON {"answer": "..."}.` },
      { role: "user", content: `Agreed in this session:\n${notes.map((n) => `- ${n}`).join("\n") || "(none)"}\n\nManager messages:\n${(hist ?? []).map((h) => `- ${h.content}`).join("\n") || "(none)"}` },
    ],
    ANSWER_SCHEMA,
  );
  try {
    return String(JSON.parse(r.text).answer ?? "");
  } catch {
    return "";
  }
}

// ======================================================================
// One chat turn: orchestrator -> agent, all under one trace_id made in code
// ======================================================================
export type ChatIn = { message: string; sessionId: string; teamId: string; role: string; blockId: string | null; userId: string | null; forceAgent?: "coach" | "evidence_plan"; timeZone?: string | null };
export async function handleChat(i: ChatIn, authorizeAgent?: (agent: string) => Promise<void>) {
  const traceId = crypto.randomUUID();
  const usageContext = i.userId ? { userId: i.userId, sessionId: i.sessionId, traceId } : undefined;
  if (usageContext) await journeyEvent(usageContext, "agents", "chat_started", "orchestrator", "running");
  try {
  await authorizeAgent?.("orchestrator");
  // Open conversation is not an implicit request to select a pending step.
  if (i.forceAgent === "coach" && i.blockId && isFollowUpBlock(i.blockId)) i = { ...i, blockId: null };
  const { data: plan } = await db.from("plans").select("plan_id").eq("team_id", i.teamId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const planId = plan?.plan_id ?? null;
  const convo = await readAllRows((from, to) => db.from("chat_messages").select("role, content, trace_id").eq("session_id", i.sessionId).eq("team_id", i.teamId).order("created_at").order("id").range(from, to));
  const { error: saveMessageError } = await db.from("chat_messages").insert({ session_id: i.sessionId, team_id: i.teamId, role: "user", agent: "orchestrator", content: i.message, trace_id: traceId, block_id: i.blockId });
  if (saveMessageError) throw new Error("Could not save your message. Please try again.");
  const convoText = conversationContext(convo);
  const lang = i.forceAgent ? null : languageFollowUp(i.message);
  if (lang) {
    const prevQ = [...convo].reverse().find((x) => x.role === "user" && !languageFollowUp(x.content))?.content;
    if (prevQ) i = { ...i, message: withLanguage(prevQ.replace(/\n\n\(Please answer in \w+\.\)$/, ""), lang) };
  }
  const coachSessionOpen = await hasOpenCoachSession(i.sessionId, i.blockId);

  const d =
    coachPanelRoute(i.forceAgent)
      ? { route: "coach" as const, reason_code: "coach_help" as const, confidence: null, decided_by: "rule" as const, rule_id: "coach_panel", latency_ms: 0, model: "rule", provider: "rule" as const }
      : i.forceAgent === "evidence_plan"
        ? { route: "evidence" as const, reason_code: "evidence_question" as const, confidence: null, decided_by: "rule" as const, rule_id: "why_this_plan", latency_ms: 0, model: "rule", provider: "rule" as const }
        : await orchestrator({ message: i.message, role: i.role, blockId: i.blockId, coachSessionOpen, lastMessages: convo, usageContext });
  if (!["refuse", "clarify", "conversation"].includes(d.route)) await authorizeAgent?.(d.route);
  if (usageContext) await journeyEvent(usageContext, "agents", "route_selected", "orchestrator", "completed", { route: d.route, provider: d.provider, model: d.model });
  const calls: ModuleCall[] = [{ module: "orchestrator", route: d.route, reason_code: d.reason_code, confidence: d.confidence, decided_by: d.decided_by, rule_id: d.rule_id, latency_ms: d.latency_ms, provider: d.provider, model: d.model }];
  await db.from("traces").insert({
    trace_id: traceId,
    plan_id: planId,
    request_type: "chat_route",
    inputs: { message: i.message, session_id: i.sessionId, user_id: i.userId, team_id: i.teamId, role: i.role, selected_block_id: i.blockId } as never,
    module_calls: calls as never,
    validator_results: [],
    model_version: d.model,
  });

  let answer = "";
  let agent: string = d.route === "refuse" || d.route === "clarify" || d.route === "conversation" ? "orchestrator" : d.route;
  const history = convo.map((m) => ({ role: m.role, content: m.content }));
  const say = async (kind: import("./analyst-voice.server").VoiceKind, code: string, meaning: string, facts?: unknown, previousFailed = false) => {
    const { analystSay } = await import("./analyst-voice.server");
    const r = await analystSay({ kind, code, meaning, message: i.message, history, teamId: i.teamId, userId: i.userId, timeZone: i.timeZone ?? null, previousFailed, facts, usageContext });
    calls.push({ module: "analyst_voice", kind, code, source: r.source, model: r.model, language: r.lang, retry: r.retried, checks: r.checks });
    return r.text;
  };
  let validators: Validator[] = [];
  let payload: Json = {};
  let model = d.model;
  const t0 = Date.now();
  if (d.route === "conversation") {
    const lastAssistant = [...convo].reverse().find((m) => m.role === "assistant");
    let prev: { route?: string | null; status?: string | null } | null = null;
    if (lastAssistant?.trace_id) {
      const { data: t } = await db.from("traces").select("module_calls").eq("trace_id", lastAssistant.trace_id).maybeSingle();
      const mc = (t?.module_calls ?? []) as { module?: string; route?: string; status?: string }[];
      prev = { route: mc.find((c) => c.module === "orchestrator")?.route ?? null, status: mc.find((c) => c.module === "data" || c.module === "evidence" || c.module === "coach")?.status ?? null };
    }
    const failed = previousTurnFailed(convo, prev);
    answer = d.rule_id === "other_team"
      ? await say("conversation", "other_team", "The manager asked about another manager, team or its people. You do not share anything about other teams: never reveal, confirm, deny or hint at any detail about them. Say it naturally and warmly, not defensively, and offer to help with their own team.")
      : await say("conversation", "conversation", fixedMessage("unclear"), undefined, failed);
    payload = { status: "conversation", previousTurnFailed: failed };
  } else if (d.route === "refuse" || d.route === "clarify") {
    answer = await say(d.route, d.route === "clarify" ? "clarify" : d.reason_code, fixedMessage(d.reason_code).replace(/ For example:.*$/, ""));
  } else if (d.route === "data") {
    const r = await dataAgent(i.message, i.teamId, usageContext, convoText, await analystPersona(i.teamId, i.userId ?? null), history);
    answer = r.status === "answered" ? r.answer : await say("data_status", r.status, r.answer, r.status === "no_rows" ? { searched_for: i.message.replace(/\n\n\(Please answer in \w+\.\)$/, ""), nearest: r.nearest ?? [] } : undefined);
    model = r.model;
    payload = { status: r.status, sql: r.sql, columns: r.columns, rows: r.rows.slice(0, 50) };
    calls.push({ module: "data", status: r.status, sql: r.sql, row_count: r.rows.length, model: r.model, ...r.checks, latency_ms: Date.now() - t0 });
    validators = [
      { name: "sql_guard", pass: r.checks.guard === "pass" || r.status !== "answered", detail: r.checks.guard, agent: "data" },
      { name: "number_check", pass: r.checks.number_check !== "fail_used_template", detail: r.checks.number_check, agent: "data" },
    ];
  } else if (d.route === "evidence") {
    const r = await evidenceAgent(i.message, { conversation: convoText, teamId: i.teamId, planId, blockId: i.blockId, usageContext, persona: await analystPersona(i.teamId, i.userId ?? null), ...(i.forceAgent === "evidence_plan" ? { forceMode: "plan" as const } : {}) });
    answer = r.status === "fallback" ? await say("evidence_fallback", "evidence_fallback", "I couldn't put together an explanation; the linked research is listed below.") : r.status === "answered" ? r.answer : await say("refuse", r.status === "suppressed" ? "suppressed" : "new_action", r.answer);
    if (r.status === "fallback") r.items = r.items.map((it) => ({ ...it, explanation: answer }));
    model = r.model;
    validators = r.validators;
    payload = { status: r.status, mode: r.mode, items: r.items, note: r.note, packetSources: r.packetSources, missing: r.missing, scores: r.scores };
    calls.push({ module: "evidence", status: r.status, mode: r.mode, packet_sources: r.packetSources, missing: r.missing, retry: r.retried, model: r.model, latency_ms: Date.now() - t0 });
    await db.from("traces").update({ inputs: { message: i.message, session_id: i.sessionId, user_id: i.userId, team_id: i.teamId, role: i.role, selected_block_id: i.blockId, evidence_packet_sources: r.packetSources } as never }).eq("trace_id", traceId);
  } else {
    // The Coach invites the Ask HuddleUp analyst into the chat when the manager needs team data or research.
    let analyst: { name: string; text: string; agent: "data" | "evidence"; payload: Json } | null = null;
    let analystUnavailable: string | null = null;
    const { forgetIntent } = await import("./coach-memory.rules");
    const forgot = i.forceAgent === "coach" && i.userId ? forgetIntent(i.message) : null;
    const { otherTeamQuestion } = await import("./conversation.rules");
    const handoff = i.forceAgent === "coach" && !forgot && !otherTeamQuestion(i.message) ? coachHandoff(i.message, history) : null;
    if (handoff) {
      try {
        await authorizeAgent?.(handoff);
        const { analystIdentity } = await import("./analyst-greeting.server");
        const who = await analystIdentity(i.teamId, i.userId ?? null);
        analystUnavailable = who.name;
        const persona = await analystPersona(i.teamId, i.userId ?? null);
        const ta = Date.now();
        if (handoff === "data") {
          const r = await dataAgent(handoffQuestion(i.message, history), i.teamId, usageContext, convoText, persona, history);
          calls.push({ module: "data", via: "coach_handoff", status: r.status, sql: r.sql, row_count: r.rows.length, model: r.model, ...r.checks, latency_ms: Date.now() - ta });
          // Only a real answer joins the chat; a non-data question lets the Coach carry on alone.
          if (r.status === "answered") analyst = { name: who.name, text: r.answer, agent: "data", payload: { status: r.status, sql: r.sql, columns: r.columns, rows: r.rows.slice(0, 50) } };
          else if (r.status === "not_a_data_question") analystUnavailable = null;
        } else {
          const r = await evidenceAgent(i.message, { conversation: convoText, teamId: i.teamId, planId, blockId: i.blockId, usageContext, persona });
          calls.push({ module: "evidence", via: "coach_handoff", status: r.status, mode: r.mode, model: r.model, latency_ms: Date.now() - ta });
          if (r.status === "answered") analyst = { name: who.name, text: r.answer, agent: "evidence", payload: { status: r.status, mode: r.mode, items: r.items, note: r.note } };
        }
      } catch {
        analyst = null;
        calls.push({ module: handoff, via: "coach_handoff", status: "unavailable" });
      }
      if (analyst) await db.from("chat_messages").insert({ session_id: i.sessionId, team_id: i.teamId, role: "assistant", agent: analyst.agent, content: analyst.text, trace_id: traceId, block_id: i.blockId });
    }
    if (forgot && i.userId) {
      const n = await (await import("./coach-memory.server")).forgetMemory(i.userId, i.teamId, forgot);
      const es = targetLanguage(i.message, replyLanguage(i.message, history)) === "es";
      answer = n ? (es ? (forgot === "all" ? "Listo, olvidé todo lo que me compartiste. No lo usaré más." : "Listo, olvidé lo último que me compartiste. No lo usaré más.") : (forgot === "all" ? "Done, I've forgotten everything you shared. I won't use it again." : "Done, I've forgotten the last thing you shared. I won't use it again."))
        : (es ? "No tengo nada guardado que olvidar." : "I have nothing saved to forget.");
      agent = "coach";
      payload = { status: "forgot", forgotten: n };
      calls.push({ module: "coach", status: "forgot", scope: forgot, forgotten: n });
    } else if (!i.blockId) {
      const lang = targetLanguage(i.message, replyLanguage(i.message, history));
      const ctx = await buildCoachPlanContext({ teamId: i.teamId, userId: i.userId, blockId: null, timeZone: i.timeZone ?? null, lang });
      const identity = await coachIdentity(i.teamId, i.userId);
      const memory = await (await import("./coach-memory.server")).coachMemory(i.userId, i.teamId);
      const { WEATHER_Q, teamWeather } = await import("./weather.server");
      const liveWeather = WEATHER_Q.test(i.message) ? await teamWeather(i.teamId, lang) : null;
      const facts = { team: ctx.context.team, local_now: ctx.context.local_now, ...(liveWeather ? { live_weather: liveWeather } : {}), plans: ctx.context.all_active_plans, manager_shared_notes: memory, analyst: analyst ? { name: analyst.name, text: analyst.text, status: analyst.payload["status"] } : null };
      const allowed = [...valuesOf(facts), ...numbersIn(i.message)];
      const runtime = await (await import('./agent-production.server')).productionLlm('coach', usageContext);
      answer = lang === "es"
        ? analyst ? `Gracias, ${analyst.name}. Podemos usar lo que acabas de revisar para preparar la conversación con el equipo. ¿Qué área te gustaría trabajar primero?` : analystUnavailable ? "No pude obtener la respuesta del analista ahora; no voy a inventar datos. ¿Quieres que preparemos la conversación mientras tanto?" : "Te escucho. ¿Qué te gustaría conversar sobre tu equipo hoy?"
        : analyst ? `Thanks, ${analyst.name}. We can use what you just checked to prepare the team conversation. Which area would you like to work on first?` : analystUnavailable ? "I couldn't get the analyst's response right now, and I won't invent data. Would you like to prepare the conversation meanwhile?" : "I'm listening. What would you like to discuss about your team today?";
      let modelOk = false;
      try {
        const result = await runtime.call([{ role: "system", content: `You are ${identity.name}, the AI Coach, in a casual shared conversation with a manager and their AI analyst. Talk like a warm, experienced colleague: react to what they said first, natural connectors, simple words, never robotic or manual-like. Reply only to what this message asks; never bring up topics it did not raise. Only if asked the day, date or time: answer simply from local_now (no time zone names). Only if asked about the weather: use live_weather from the facts when present (place, sky, °F, high/low); otherwise say lightly you cannot see it right now. Only if asked about other managers, teams or their people: never reveal, confirm, deny or hint at any detail; answer warmly, not defensively, e.g. "De ese equipo no tengo los detalles a la mano, pero con gusto te ayudo con lo que necesites del tuyo". Small talk does not need to end in a coaching question. Answer the manager's actual message in ${lang === "es" ? "Spanish" : "English"}, 15–90 words, at most one question. No headings. No step has been selected: never choose one, invent activities, or push a pending block. The manager may have no plan at all: then talk about the team in general. manager_shared_notes are notes, transcripts and audio transcriptions the manager shared with you earlier; use them naturally as context about past conversations, and never reveal individual names beyond what the manager wrote. When the analyst has spoken, acknowledge them and interpret their verified finding for the manager; do not repeat their report or treat unavailable data as facts. On analyst failure, say so honestly. Ask which concern they want to explore or which existing plan to prepare. Use only these verified facts: ${JSON.stringify(facts)}. Conversation history is intent only, not verified facts. No invented numbers or causal claims. Return JSON {"answer":"..."}.` }, ...history.map(m => ({ role: m.role === "user" ? "user" as const : "assistant" as const, content: m.content })), { role: "user", content: i.message }], ANSWER_SCHEMA);
        const out = JSON.parse(result.text) as { answer?: unknown };
        const text = typeof out.answer === "string" ? out.answer : "";
        const checks = conversationChecks(text, { managerMessage: i.message, previousReply: [...history].reverse().find(x => x.role === "assistant")?.content ?? null, sessionLang: lang });
        if (text && !unsupportedNumbers(text, allowed).length && !CAUSAL.test(text) && checks.every(x => x.pass)) { answer = text; modelOk = true; }
        else await runtime.reject();
        model = result.model;
      } catch { /* Keep the honest, contextual Coach response and the analyst result. */ }
      if (!modelOk && !analyst) {
        const simple = (await import("./conversation.rules")).smallTalkAnswer(i.message, (await import("./coach-conversation.rules")).localNow(i.timeZone ?? null, lang), liveWeather, lang);
        if (simple) answer = simple;
      }
      payload = { status: "conversation", ...(analyst ? { analyst: { name: analyst.name, agent: analyst.agent, answer: analyst.text, payload: analyst.payload } } : {}) };
      calls.push({ module: "coach", status: "conversation", model, block_id: null, latency_ms: Date.now() - t0 });
    } else {
    const r = await coachAgent(i.message, { sessionId: i.sessionId, teamId: i.teamId, blockId: i.blockId, userId: i.userId, planId, timeZone: i.timeZone ?? null, usageContext, analyst: analyst ? { name: analyst.name, text: analyst.text } : null, analystUnavailable });
    answer = r.answer;
    model = r.model;
    validators = r.validators;
    payload = { status: r.status, stage: r.stage, turn: r.turn, turnLimit: COACH_TURN_LIMIT, blockId: r.blockId, blockName: r.blockName, otherBlocks: r.status === "out_of_block" ? r.otherBlocks : [], coachSessionId: r.coachSessionId, ...(analyst ? { analyst: { name: analyst.name, agent: analyst.agent, answer: analyst.text, payload: analyst.payload } } : {}) };
    calls.push({ module: "coach", message_kind: r.messageKind, coach_session_id: r.coachSessionId, block_id: r.blockId, stage: r.stage, turn: r.turn, status: r.status, decided_by: r.decidedBy, rule_id: r.ruleId, used_fields: r.usedFields, retry: r.retried, model: r.model, latency_ms: Date.now() - t0 });
    }
  }
  answer = (await import("./conversation.rules")).unquoteReply(answer);
  await db.from("traces").update({ module_calls: calls as never, validator_results: validators as never, model_version: d.model }).eq("trace_id", traceId);
  await db.from("chat_messages").insert({ session_id: i.sessionId, team_id: i.teamId, role: "assistant", agent, content: answer, trace_id: traceId, block_id: agent === "coach" ? (payload as { blockId?: string }).blockId ?? i.blockId : null });
  if (usageContext) await journeyEvent(usageContext, "agents", "chat_finished", agent, "completed", { route: d.route });
  return { answer, agent, traceId, route: d.route, reasonCode: d.reason_code, decidedBy: d.decided_by, ruleId: d.rule_id, payload, validators, calls };
  } catch (e) {
    if (usageContext) await journeyEvent(usageContext, "agents", "chat_failed", undefined, "failed");
    throw e;
  }
}
