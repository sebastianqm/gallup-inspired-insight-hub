/* eslint-disable @typescript-eslint/no-explicit-any */
// Loads the team's CSV dataset into the database (idempotent reset of demo rows).
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { DEMO_BLOCK_COSTS, DEMO_TEAM_FINANCIALS } from "./finance-seed";

const WAVE: Record<string, string> = { baseline: "W0", pulse_1: "W1", pulse_2: "W2" };
const num = (v: string) => (v === "" ? null : Number(v));

export async function loadDemoData() {
  const { SEED } = await import("./seed-data");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const S = SEED as any;
  const ok = (r: { error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
  };
  // clear dependent rows first
  const keys = { financial_impact_runs: "run_id", team_financials: "team_id", chat_messages: "id", traces: "trace_id", outcomes: "outcome_id", events: "event_id", plan_blocks: "plan_id", plans: "plan_id", signals: "signal_id", survey_answers: "response_id", employees: "employee_id", teams: "team_id" } as const;
  for (const [t, k] of Object.entries(keys)) ok(await db.from(t as "teams").delete().not(k as "team_id", "is", null), t);
  const mgr = new Map<string, any>(S.employees!.map((e: any) => [e.employee_id, e]));
  ok(await db.from("teams").insert(S.teams!.map((t: any) => ({
    team_id: t.team_id!, name: t.team_name!, function: t.department!, department: t.department!, location: t.location!,
    manager_id: t.manager_id!, manager_name: `${mgr.get(t.manager_id!)?.role ?? "Manager"} (${t.manager_id})`, headcount: Number(t.team_size), company: t.company!,
  }))), "teams");
  ok(await db.from("team_financials").insert(DEMO_TEAM_FINANCIALS.map((f) => ({ ...f, revenue_per_employee: null }))), "team_financials");
  const { data: existingBlocks } = await db.from("blocks").select("block_id");
  const known = new Set((existingBlocks ?? []).map((b: { block_id: string }) => b.block_id));
  ok(await db.from("block_costs").upsert(DEMO_BLOCK_COSTS.filter((c) => known.has(c.block_id)).map((c) => ({ ...c })), { onConflict: "block_id" }), "block_costs");
  ok(await db.from("employees").insert(S.employees!.map((e: any) => ({
    employee_id: e.employee_id!, team_id: e.team_id!, role: e.role!, role_level: e.level!, is_manager: e.is_manager === "True",
    age_band: e.age_band!, tenure_band: e.tenure_band!, hire_date: e.hire_date!, work_mode: e.work_mode!, employment_type: e.employment_type!, manager_id: e.manager_id || null,
  }))), "employees");
  const ans = S.survey_responses!.map((r: any) => ({
    response_id: r.response_id!, employee_id: r.employee_id!, team_id: r.team_id!, wave_id: WAVE[r.wave!]!, survey_date: r.survey_date!, item_id: r.item!, score: Number(r.score),
  }));
  for (let i = 0; i < ans.length; i += 500) ok(await db.from("survey_answers").insert(ans.slice(i, i + 500)), "survey_answers");
  ok(await db.from("signals").insert(S.signals!.map((s: any) => ({
    signal_id: s.signal_id!, team_id: s.team_id!, metric_id: s.metric_id || null, baseline_value: num(s.baseline_value!), company_value: num(s.company_value!),
    current_value: num(s.baseline_value!), delta: num(s.delta!), respondents: Number(s.respondents), computed_at: s.computed_at!, confidence: s.confidence!, note: s.note!,
    segment_definition: "Team members only, baseline vs company average",
  }))), "signals");
  const evs = S.events!;
  ok(await db.from("plans").insert(S.plans!.map((p: any) => {
    const mine = evs.filter((e: any) => e.plan_id === p.plan_id);
    const status = p.decision === "removed_by_manager" ? "removed" : mine.length && mine.every((e: any) => e.event_type === "completed") ? "completed" : "in_progress";
    return { plan_id: p.plan_id!, team_id: p.team_id!, signal_id: p.signal_id!, focus_item: p.focus_item!, block_sequence: p.block_sequence!, recommender_version: p.recommender_version!, created_at: p.created_at!, decision: p.decision!, decided_by: p.decided_by!, status };
  })), "plans");
  ok(await db.from("plan_blocks").insert(S.plans!.flatMap((p: any) => p.block_sequence!.split(" > ").map((b: string, i: number) => ({
    plan_id: p.plan_id!, position: i + 1, block_id: b.trim(), decision: p.decision === "removed_by_manager" ? "removed" : "accepted",
  })))), "plan_blocks");
  ok(await db.from("events").insert([
    ...S.plans!.map((p: any) => ({ plan_id: p.plan_id!, block_id: null, event_type: p.decision === "removed_by_manager" ? "removed" : "accepted", created_at: p.created_at!, event_date: p.created_at!, actor_role: "Manager" })),
    ...evs.map((e: any) => ({ event_code: e.event_id!, plan_id: e.plan_id!, block_id: e.block_id!, step: Number(e.step), event_type: e.event_type!, event_date: e.event_date || null, created_at: e.event_date || "2026-03-30", actor_role: e.actor_role! })),
  ]), "events");
  ok(await db.from("outcomes").insert(S.outcomes!.map((o: any) => ({
    outcome_code: o.outcome_id!, team_id: o.team_id!, plan_id: o.plan_id || null, metric_id: o.metric_id!, window_label: o.window!, window_days: o.window!.startsWith("6") ? 42 : 84,
    baseline: num(o.baseline!), followup: num(o.followup!), delta: num(o.delta!), n_baseline: Number(o.n_baseline), n_followup: Number(o.n_followup), comparable_flag: o.comparable_flag === "True",
  }))), "outcomes");
  ok(await db.from("traces").insert(S.plans!.map((p: any) => ({
    trace_id: `TRC_${p.plan_id}`, plan_id: p.plan_id!, request_type: "imported_plan", model_version: `${p.recommender_version} (imported)`, created_at: p.created_at!,
    inputs: { team_id: p.team_id, focus_item: p.focus_item, signal_id: p.signal_id, role: "Manager" },
    module_calls: [{ module: "recommend", output: p.block_sequence!.split(" > ") }], validator_results: [],
  }))), "traces");
  // Recalculate financial impact for all teams after loading demo outcomes; never break the seed on failure.
  try {
    await (await import("./financial.server")).runFinancialImpactAll(null);
  } catch (e) {
    console.error("financial impact recalculation failed", e);
  }
  return { teams: S.teams!.length, employees: S.employees!.length, answers: ans.length, plans: S.plans!.length };
}
