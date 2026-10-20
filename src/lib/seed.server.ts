// Loads the team's CSV dataset into the database (idempotent reset of demo rows).
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const WAVE: Record<string, string> = { baseline: "W0", pulse_1: "W1", pulse_2: "W2" };
const num = (v: string) => (v === "" ? null : Number(v));

export async function loadDemoData() {
  const { SEED } = await import("./seed-data");
  const S = SEED as Record<string, Record<string, string>[]>;
  const ok = (r: { error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
  };
  // clear dependent rows first
  for (const t of ["chat_messages", "traces", "outcomes", "events", "plan_blocks", "plans", "signals", "survey_answers", "employees", "teams"] as const) {
    const key = t === "plan_blocks" ? "plan_id" : t === "chat_messages" ? "session_id" : t === "traces" ? "trace_id" : t === "outcomes" || t === "events" ? "plan_id" : t === "survey_answers" ? "response_id" : t === "employees" ? "employee_id" : t === "teams" ? "team_id" : t === "signals" ? "signal_id" : "plan_id";
    if (t === "outcomes" || t === "events") ok(await db.from(t).delete().gte("created_at" as never, "1900-01-01" as never), t);
    else ok(await db.from(t).delete().not(key as never, "is", null), t);
  }
  const mgr = new Map(S.employees!.map((e) => [e.employee_id, e]));
  ok(await db.from("teams").insert(S.teams!.map((t) => ({
    team_id: t.team_id!, name: t.team_name!, function: t.department!, department: t.department!, location: t.location!,
    manager_id: t.manager_id!, manager_name: `${mgr.get(t.manager_id!)?.role ?? "Manager"} (${t.manager_id})`, headcount: Number(t.team_size), company: t.company!,
  }))), "teams");
  ok(await db.from("employees").insert(S.employees!.map((e) => ({
    employee_id: e.employee_id!, team_id: e.team_id!, role: e.role!, role_level: e.level!, is_manager: e.is_manager === "True",
    age_band: e.age_band!, tenure_band: e.tenure_band!, hire_date: e.hire_date!, work_mode: e.work_mode!, employment_type: e.employment_type!, manager_id: e.manager_id || null,
  }))), "employees");
  const ans = S.survey_responses!.map((r) => ({
    response_id: r.response_id!, employee_id: r.employee_id!, team_id: r.team_id!, wave_id: WAVE[r.wave!]!, survey_date: r.survey_date!, item_id: r.item!, score: Number(r.score),
  }));
  for (let i = 0; i < ans.length; i += 500) ok(await db.from("survey_answers").insert(ans.slice(i, i + 500)), "survey_answers");
  ok(await db.from("signals").insert(S.signals!.map((s) => ({
    signal_id: s.signal_id!, team_id: s.team_id!, metric_id: s.metric_id || null, baseline_value: num(s.baseline_value!), company_value: num(s.company_value!),
    current_value: num(s.baseline_value!), delta: num(s.delta!), respondents: Number(s.respondents), computed_at: s.computed_at!, confidence: s.confidence!, note: s.note!,
    segment_definition: "Team members only, baseline vs company average",
  }))), "signals");
  const evs = S.events!;
  ok(await db.from("plans").insert(S.plans!.map((p) => {
    const mine = evs.filter((e) => e.plan_id === p.plan_id);
    const status = p.decision === "removed_by_manager" ? "removed" : mine.length && mine.every((e) => e.event_type === "completed") ? "completed" : "in_progress";
    return { plan_id: p.plan_id!, team_id: p.team_id!, signal_id: p.signal_id!, focus_item: p.focus_item!, block_sequence: p.block_sequence!, recommender_version: p.recommender_version!, created_at: p.created_at!, decision: p.decision!, decided_by: p.decided_by!, status };
  })), "plans");
  ok(await db.from("plan_blocks").insert(S.plans!.flatMap((p) => p.block_sequence!.split(" > ").map((b, i) => ({
    plan_id: p.plan_id!, position: i + 1, block_id: b.trim(), decision: p.decision === "removed_by_manager" ? "removed" : "accepted",
  })))), "plan_blocks");
  ok(await db.from("events").insert([
    ...S.plans!.map((p) => ({ plan_id: p.plan_id!, block_id: null, event_type: p.decision === "removed_by_manager" ? "removed" : "accepted", created_at: p.created_at!, event_date: p.created_at!, actor_role: "Manager" })),
    ...evs.map((e) => ({ event_code: e.event_id!, plan_id: e.plan_id!, block_id: e.block_id!, step: Number(e.step), event_type: e.event_type!, event_date: e.event_date || null, created_at: e.event_date || "2026-03-30", actor_role: e.actor_role! })),
  ]), "events");
  ok(await db.from("outcomes").insert(S.outcomes!.map((o) => ({
    outcome_code: o.outcome_id!, team_id: o.team_id!, plan_id: o.plan_id || null, metric_id: o.metric_id!, window_label: o.window!, window_days: o.window!.startsWith("6") ? 42 : 84,
    baseline: num(o.baseline!), followup: num(o.followup!), delta: num(o.delta!), n_baseline: Number(o.n_baseline), n_followup: Number(o.n_followup), comparable_flag: o.comparable_flag === "True",
  }))), "outcomes");
  ok(await db.from("traces").insert(S.plans!.map((p) => ({
    trace_id: `TRC_${p.plan_id}`, plan_id: p.plan_id!, request_type: "imported_plan", model_version: `${p.recommender_version} (imported)`, created_at: p.created_at!,
    inputs: { team_id: p.team_id, focus_item: p.focus_item, signal_id: p.signal_id, role: "Manager" },
    module_calls: [{ module: "recommend", output: p.block_sequence!.split(" > ") }], validator_results: [],
  }))), "traces");
  return { teams: S.teams!.length, employees: S.employees!.length, answers: ans.length, plans: S.plans!.length };
}
