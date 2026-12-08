/* eslint-disable @typescript-eslint/no-explicit-any */
// Deterministic financial impact runs. No AI model computes any figure.
// Financial results never feed block ranking, selection, maturity or trials.
import { createHash } from "node:crypto";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import {
  activeMemberCount,
  annualImplementationCost,
  attributeImpact,
  blockTimeCost, managerTimeInvested, planFinancials, type PlanFinancial, COST_FORMATS, type CostBreakdownLine, type CostFormat,
  computeTeamImpact,
  financialWindowMonths,
  runIsIllustrative,
  mapAssumptions,
  plansInWindow,
  roi,
  toManagerImpact,
  type AttributionResult,
  type ManagerFinancialImpact,
  type Mix,
} from "./financial.rules";
import type { AuthContext } from "./access.server";

export type FinancialRunStatus = "ok" | "no_followup" | "missing_inputs" | "suppressed";

/** Exact top-level keys the team_financial_impact_public view reads, plus diagnostic detail. */
export interface FinancialResults {
  n: number;
  suppressed: boolean;
  grand_mean_change: number | null;
  ad_pct_change: number | null;
  total_impact: number | null;
  implementation_cost: number | null;
  net_impact: number | null;
  roi: number | null;
  measured_items: string[];
  carried_items: string[];
  cost_baseline: number | null;
  cost_followup: number | null;
  lens_a: number | null;
  impact_fraction: number | null;
  turnover_gap: number | null;
  exits_avoided: number | null;
  turnover_savings: number | null;
  days_saved: number | null;
  absence_savings: number | null;
  potential_turnover_savings: number | null;
  potential_absence_savings: number | null;
  productivity_reference: number | null;
  window_months: number;
  plan_time_cost_window: number | null;
  plan_time_cost_annual: number | null;
  ai_cost_annual: number;
  members: number;
  missing_cost_blocks: string[];
  comparable_cycles: number;
  block_observations: Record<string, number>;
  headcount: number;
  cost_breakdown: CostBreakdownLine[];
  cost_method: "time-based v1";
}

export interface FinancialRunResult {
  status: FinancialRunStatus;
  team_id?: string | undefined;
  run_id?: string | undefined;
  trace_id?: string | undefined;
  n?: number | undefined;
  results?: FinancialResults | undefined;
  attribution?: AttributionResult | undefined;
  validators?: { name: string; pass: boolean; detail: string }[] | undefined;
}

const ok = (r: { error: { message: string } | null }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
};

/** md5 of the ordered ranked_block_portfolio() output, used to prove a run never disturbs ranking. */
export async function portfolioHash(): Promise<string> {
  const { data, error } = await (db.rpc as any)("ranked_block_portfolio");
  if (error) throw new Error(`ranked_block_portfolio: ${error.message}`);
  const ordered = (data ?? [])
    .map((r: any) => ({ block_id: r.block_id, performance_rank: r.performance_rank, protected: r.protected }))
    .sort((a: any, b: any) => a.performance_rank - b.performance_rank || String(a.block_id).localeCompare(String(b.block_id)));
  return createHash("md5").update(JSON.stringify(ordered)).digest("hex");
}

const toMix = (m: any): Mix => ({
  grandMean: Number(m.grand_mean),
  pctEngaged: Number(m.pct_engaged),
  pctNotEngaged: Number(m.pct_not_engaged),
  pctActivelyDisengaged: Number(m.pct_actively_disengaged),
});

export async function runFinancialImpact(
  teamId: string,
  opts: { baselineWave?: string; followupWave?: string; actor?: string | null } = {},
): Promise<FinancialRunResult> {
  const actor = opts.actor ?? null;

  // Ranking hash before ANY read or write, so no_ranking_side_effects covers the whole run.
  const hashBefore = await portfolioHash();

  // Waves
  const { data: waves, error: wErr } = await db.from("survey_waves").select("wave_id, wave_date");
  if (wErr) throw new Error(`survey_waves: ${wErr.message}`);
  const byId = new Map((waves ?? []).map((w) => [w.wave_id, w.wave_date as string]));
  const baseline = opts.baselineWave ?? "W0";
  const baseDate = byId.get(baseline);
  if (!baseDate) throw new Error(`unknown baseline wave ${baseline}`);

  let followup = opts.followupWave;
  if (!followup) {
    // Check later waves newest first, one small query each, so a row cap can never hide the latest pulse.
    const later = (waves ?? [])
      .filter((w) => (w.wave_date as string) > baseDate)
      .sort((a, b) => String(b.wave_date).localeCompare(String(a.wave_date)));
    for (const w of later) {
      const { count, error: aErr } = await db.from("survey_answers").select("response_id", { count: "exact", head: true }).eq("team_id", teamId).eq("wave_id", w.wave_id);
      if (aErr) throw new Error(`survey_answers: ${aErr.message}`);
      if ((count ?? 0) > 0) { followup = w.wave_id; break; }
    }
  }
  if (!followup) return { status: "no_followup" as FinancialRunStatus };
  const followDate = byId.get(followup);
  if (!followDate || followDate <= baseDate) return { status: "no_followup" as FinancialRunStatus };

  // Inputs
  const [{ data: aRow, error: asErr }, { data: fin, error: fErr }, { data: team, error: tErr }] = await Promise.all([
    db.from("finance_assumptions").select("*").eq("id", true).single(),
    db.from("team_financials").select("*").eq("team_id", teamId).maybeSingle(),
    db.from("teams").select("headcount").eq("team_id", teamId).single(),
  ]);
  if (asErr) throw new Error(`finance_assumptions: ${asErr.message}`);
  if (fErr) throw new Error(`team_financials: ${fErr.message}`);
  if (tErr) throw new Error(`teams: ${tErr.message}`);
  if (!fin) return { status: "missing_inputs" as FinancialRunStatus }; // never fall back to a default salary
  const assumptions = mapAssumptions(aRow as Record<string, unknown>);
  const headcount = Number(team.headcount);
  const { data: employeeRows, error: memberErr } = await db.from("employees").select("is_manager, termination_date").eq("team_id", teamId);
  if (memberErr) throw new Error(`employees count: ${memberErr.message}`);
  const members = activeMemberCount(employeeRows ?? [], followDate);

  const { data: cmp, error: cErr } = await (db.rpc as any)("team_engagement_comparison", { p_team: teamId, p_base: baseline, p_follow: followup });
  if (cErr) throw new Error(`team_engagement_comparison: ${cErr.message}`);

  // Comparable cycles across ALL teams (same "reportable" definition as the Follow-up associations table).
  // A cycle counts when it has a Follow-up row (any window length) or a legacy 84-day window;
  // the simulated history counts like real data.
  const { data: fuPlans, error: fuErr } = await db.from("plan_followups").select("plan_id");
  if (fuErr) throw new Error(`plan_followups: ${fuErr.message}`);
  const fuIds = [...new Set((fuPlans ?? []).map((f) => f.plan_id as string))];
  const baseCount = () =>
    db.from("outcomes").select("outcome_id", { count: "exact", head: true }).eq("comparable_flag", true).gte("n_baseline", 5).gte("n_followup", 5).not("delta", "is", null);
  const { count: legacyCycles, error: ccErr } = await baseCount().eq("window_days", 84);
  if (ccErr) throw new Error(`outcomes: ${ccErr.message}`);
  const { count: fuCycles, error: cfErr } = fuIds.length
    ? await baseCount().in("plan_id", fuIds).neq("window_days", 84)
    : { count: 0, error: null };
  if (cfErr) throw new Error(`outcomes: ${cfErr.message}`);
  const comparableCycles = (legacyCycles ?? 0) + (fuCycles ?? 0);

  // Per-block comparable observations (read-only; same reportability rule as the Follow-up associations table)
  const { data: portfolio, error: pfErr } = await (db.rpc as any)("block_portfolio_metrics");
  if (pfErr) throw new Error(`block_portfolio_metrics: ${pfErr.message}`);
  const allObservations: Record<string, number> = {};
  for (const row of (portfolio ?? []) as { block_id: string; observations: number | null }[]) {
    allObservations[row.block_id] = Number(row.observations ?? 0);
  }
  // Suppressed runs have no credited blocks, so they are always illustrative.
  let illustrative = runIsIllustrative([], {});

  const inputsBase = {
    assumptions: aRow,
    team_financials: fin,
    headcount,
    members,
    waves: { baseline: { id: baseline, date: baseDate }, followup: { id: followup, date: followDate } },
  };

  if (cmp?.suppressed) {
    const runId = `FIR_${crypto.randomUUID()}`;
    ok(
      await db.from("financial_impact_runs").insert({
        run_id: runId,
        team_id: teamId,
        baseline_wave: baseline,
        followup_wave: followup,
        inputs: inputsBase,
        results: { n: cmp.n ?? 0, suppressed: true },
        attribution: {},
        suppressed: true,
        illustrative,
        trace_id: null,
        created_by: actor,
      } as any),
      "financial_impact_runs",
    );
    return { status: "suppressed" as FinancialRunStatus, run_id: runId, n: cmp.n ?? 0 };
  }

  // Plans in the window with their live blocks
  const { data: planRows, error: pErr } = await db
    .from("plans")
    .select("plan_id, status, created_at, focus_item, is_simulated")
    .eq("team_id", teamId)
    .in("status", ["accepted", "in_progress", "completed"]);
  if (pErr) throw new Error(`plans: ${pErr.message}`);
  const planIds = (planRows ?? []).map((p) => p.plan_id);
  const { data: blockRows, error: pbErr } = planIds.length
    ? await db.from("plan_blocks").select("plan_id, position, block_id, decision, replaced_by_block_id").in("plan_id", planIds)
    : { data: [] as any[], error: null };
  if (pbErr) throw new Error(`plan_blocks: ${pbErr.message}`);
  const windowPlans = plansInWindow(planRows ?? [], (blockRows as any) ?? [], baseDate, followDate);

  // Impact and attribution
  const items: Record<string, { base: number; follow: number }> = {};
  for (const [k, v] of Object.entries((cmp.items ?? {}) as Record<string, any>)) {
    items[k] = { base: Number((v as any).base), follow: Number((v as any).follow) };
  }
  const impact = computeTeamImpact({
    headcount,
    avgSalary: Number(fin.avg_salary),
    annualTurnover: Number(fin.annual_turnover),
    absenceDays: Number(fin.absence_days_per_employee),
    revenuePerEmployee: fin.revenue_per_employee == null ? null : Number(fin.revenue_per_employee),
    base: toMix(cmp.base),
    follow: toMix(cmp.follow),
    suppressed: false,
    a: assumptions,
  });
  const attribution = attributeImpact(impact.total ?? 0, items, windowPlans);
  illustrative = runIsIllustrative(attribution.blocks.map((b) => b.blockId), allObservations);
  const blockObservations = Object.fromEntries(attribution.blocks.map((b) => [b.blockId, allObservations[b.blockId] ?? 0]));

  // Implementation cost across ALL live blocks of window plans (FUP blocks included: no credit, real cost)
  const liveBlockIds = [...new Set(windowPlans.flatMap((p) => p.blockIds))];
  const missingCostBlocks: string[] = [];
  const costBreakdown: CostBreakdownLine[] = [];
  const hourlyRate = Number(fin.avg_salary) / Number(aRow.annual_hours);
  const laborMultiplier = Number(aRow.labor_cost_multiplier);
  let driverSnapshot: unknown[] = [];
  if (liveBlockIds.length) {
    const [{ data: costRows, error: costErr }, { data: durations, error: durationErr }] = await Promise.all([
      db.from("block_costs").select("block_id, format, sessions, materials_cost").in("block_id", liveBlockIds),
      db.from("blocks").select("block_id, duration_minutes").in("block_id", liveBlockIds),
    ]);
    if (costErr) throw new Error(`block_costs: ${costErr.message}`);
    if (durationErr) throw new Error(`blocks duration: ${durationErr.message}`);
    const costById = new Map((costRows ?? []).map((c) => [c.block_id, c]));
    const durationById = new Map((durations ?? []).map((c) => [c.block_id, c.duration_minutes]));
    driverSnapshot = liveBlockIds.map((id) => ({ block_id: id, ...costById.get(id), duration_minutes: durationById.get(id) ?? null }));
    for (const plan of windowPlans) for (const id of plan.blockIds) {
      const d = costById.get(id);
      const minutes = durationById.get(id);
      if (!d?.format || !COST_FORMATS.includes(d.format as CostFormat) || d.sessions == null || minutes == null || id.startsWith("MGR_")) {
        if (!missingCostBlocks.includes(id)) missingCostBlocks.push(id);
        costBreakdown.push({ plan_id: plan.planId, block_id: id, duration_minutes: minutes ?? null, members, cost: null, formula: "Cost unknown: missing time driver or duration." });
        continue;
      }
      const v = blockTimeCost({ format: d.format as CostFormat, sessions: d.sessions, durationMinutes: minutes, members, hourlyRate, laborMultiplier, materials: Number(d.materials_cost) });
      costBreakdown.push({ plan_id: plan.planId, block_id: id, format: d.format as CostFormat, sessions: d.sessions, duration_minutes: minutes, members, people: v.people, hours: v.hours, hourly_rate: hourlyRate, labor_multiplier: laborMultiplier, materials: Number(d.materials_cost), cost: v.cost, formula: v.formula });
    }
  }
  const overhead = windowPlans.length ? Number(aRow.program_overhead_per_team) : 0;
  const windowMonths = financialWindowMonths(baseDate, followDate);
  const annualCost = annualImplementationCost(costBreakdown, windowPlans.length, Number(aRow.program_overhead_per_team), windowMonths, assumptions.aiCostPerTeamMonth);
  const implementationCost = annualCost.implementationCost;
  if (overhead > 0) costBreakdown.push({ block_id: null, label: "Program overhead", cost: overhead, formula: `$${overhead.toFixed(2)} for the survey window` });
  costBreakdown.push(annualCost.aiLine);
  const costInputs = { ...inputsBase, cost_drivers: driverSnapshot, plans: windowPlans };
  const netImpact = implementationCost == null ? null : (impact.total ?? 0) - implementationCost;
  const roiValue = netImpact == null ? null : roi(netImpact, implementationCost);

  // Validators (no_ranking_side_effects is appended after the writes, below)
  const attributedSum = attribution.blocks.reduce((s, b) => s + b.impact, 0);
  const validators: { name: string; pass: boolean; detail: string }[] = [
    { name: "suppression", pass: cmp.suppressed === false, detail: `n=${cmp.n}` },
    { name: "inputs_present", pass: !!aRow && !!fin && headcount > 0, detail: `assumptions=${!!aRow} team_financials=${!!fin} headcount=${headcount}` },
    {
      name: "attribution_sums_to_total",
      pass: Math.abs(attributedSum + attribution.unattributed - (impact.total ?? 0)) <= 0.01,
      detail: `attributed=${attributedSum.toFixed(4)} unattributed=${attribution.unattributed.toFixed(4)} total=${(impact.total ?? 0).toFixed(4)}`,
    },
  ];

  const results: FinancialResults = {
    n: cmp.n,
    suppressed: false,
    grand_mean_change: impact.grandMeanChange ?? null,
    ad_pct_change: impact.adPctChange ?? null,
    total_impact: impact.total ?? null,
    implementation_cost: implementationCost,
    net_impact: netImpact,
    roi: roiValue,
    measured_items: cmp.measured_items ?? [],
    carried_items: cmp.carried_items ?? [],
    cost_baseline: impact.costBaseline ?? null,
    cost_followup: impact.costFollowup ?? null,
    lens_a: impact.lensA ?? null,
    impact_fraction: impact.impactFraction ?? null,
    turnover_gap: impact.turnoverGap ?? null,
    exits_avoided: impact.exitsAvoided ?? null,
    turnover_savings: impact.turnoverSavings ?? null,
    days_saved: impact.daysSaved ?? null,
    absence_savings: impact.absenceSavings ?? null,
    potential_turnover_savings: impact.potentialTurnoverSavings ?? null,
    potential_absence_savings: impact.potentialAbsenceSavings ?? null,
    productivity_reference: impact.productivityReference ?? null,
    window_months: annualCost.windowMonths,
    plan_time_cost_window: annualCost.planTimeCostWindow,
    plan_time_cost_annual: annualCost.planTimeCostAnnual,
    ai_cost_annual: annualCost.aiCostAnnual,
    members,
    missing_cost_blocks: missingCostBlocks,
    cost_breakdown: costBreakdown,
    cost_method: "time-based v1",
    comparable_cycles: comparableCycles ?? 0,
    block_observations: blockObservations,
    headcount,
  };

  // Trace first so the run can reference it
  const traceId = `TRC_FIN_${crypto.randomUUID()}`;
  ok(
    await db.from("traces").insert({
      trace_id: traceId,
      plan_id: null,
      request_type: "financial_impact",
      inputs: costInputs,
      module_calls: [
        { module: "team_engagement_comparison", output: cmp },
        { module: "computeTeamImpact", output: impact },
        { module: "attributeImpact", output: attribution },
      ],
      validator_results: validators,
      model_version: "financial-v1 (deterministic)",
    } as any),
    "traces",
  );

  const runId = `FIR_${crypto.randomUUID()}`;
  ok(
    await db.from("financial_impact_runs").insert({
      run_id: runId,
      team_id: teamId,
      baseline_wave: baseline,
      followup_wave: followup,
      inputs: costInputs,
      results,
      attribution,
      suppressed: false,
      illustrative,
      trace_id: traceId,
      created_by: actor,
    } as any),
    "financial_impact_runs",
  );

  // Only now, after every write, prove the ranking is untouched; then update ONLY the trace's validators.
  const hashAfter = await portfolioHash();
  validators.push({
    name: "no_ranking_side_effects",
    pass: hashBefore === hashAfter,
    detail: hashBefore === hashAfter ? `md5 ${hashBefore} unchanged` : `md5 changed ${hashBefore} -> ${hashAfter}`,
  });
  if (hashBefore !== hashAfter) console.error(`financial_impact run ${runId}: ranked_block_portfolio md5 changed ${hashBefore} -> ${hashAfter}`);
  ok(await db.from("traces").update({ validator_results: validators } as any).eq("trace_id", traceId), "traces validator update");

  return { status: "ok" as FinancialRunStatus, run_id: runId, trace_id: traceId, results, attribution, validators };
}

export async function runFinancialImpactAll(actor: string | null = null): Promise<FinancialRunResult[]> {
  const { data: teams, error } = await db.from("teams").select("team_id").order("team_id");
  if (error) throw new Error(`teams: ${error.message}`);
  const out: FinancialRunResult[] = [];
  for (const t of teams ?? []) {
    const r = await runFinancialImpact(t.team_id, { actor });
    out.push({ ...r, team_id: t.team_id });
  }
  return out;
}

/* ---------- Stage 4: read surfaces ---------- */

/** Coefficients a manager may see in the "How is this calculated?" dialog. Never salaries. */
export interface ManagerAssumptions {
  ad_coef: number;
  turnover_gap_high: number;
  turnover_gap_low: number;
  turnover_split: number;
  absence_gap: number;
  gm_bottom: number;
  gm_top: number;
  replacement_multiplier: number;
  ai_cost_per_team_month: number;
  working_days: number;
  include_turnover_absence: boolean;
}

/** Manager-facing impact: public view (own team) + attribution via SECURITY DEFINER fn. No salary/turnover/absence/inputs. */
export async function getManagerImpact(ctx: AuthContext) {
  const [view, attr, asm] = await Promise.all([
    ctx.supabase.from("team_financial_impact_public").select("*"),
    (ctx.supabase.rpc as any)("my_team_financial_attribution"),
    ctx.supabase.from("finance_assumptions").select("ad_coef, turnover_gap_high, turnover_gap_low, turnover_split, absence_gap, gm_bottom, gm_top, replacement_multiplier, ai_cost_per_team_month, working_days, include_turnover_absence").eq("id", true).single(),
  ]);
  if (view.error) throw new Error(`team_financial_impact_public: ${view.error.message}`);
  if (attr.error) throw new Error(`my_team_financial_attribution: ${attr.error.message}`);
  if (asm.error) throw new Error(`finance_assumptions: ${asm.error.message}`);
  const attribution: ManagerFinancialImpact["attribution"] = ((attr.data ?? []) as any[]).map((r) => ({
    blockId: r.block_id ?? null,
    blockName: r.block_name ?? null,
    impact: Number(r.impact ?? 0),
    share: r.share == null ? null : Number(r.share),
    unattributed: Boolean(r.is_unattributed),
  }));
  const viewRow = view.data?.[0];
  let timeInvested: ReturnType<typeof managerTimeInvested> = [];
  let plans: (Omit<PlanFinancial, "blocks"> & { number: number; focus: string | null; blocks: (PlanFinancial["blocks"][number] & { name: string | null })[] })[] = [];
  // Derive scope from the RLS-filtered view, never from a caller-supplied team or run ID.
  if (viewRow?.run_id && viewRow.team_id && !viewRow.suppressed) {
    const { data: run, error } = await db.from("financial_impact_runs").select("results, attribution").eq("run_id", viewRow.run_id).eq("team_id", viewRow.team_id).maybeSingle();
    if (error) throw new Error(`financial cost read: ${error.message}`);
    const lines = ((run?.results as any)?.cost_breakdown ?? []) as CostBreakdownLine[];
    timeInvested = managerTimeInvested(lines);
    const storedMonths = Number((run?.results as any)?.window_months ?? 1);
    const annualFactor = 12 / (Number.isFinite(storedMonths) && storedMonths > 0 ? storedMonths : 1);
    const pf = planFinancials(lines, (((run?.attribution as any)?.blocks ?? []) as { blockId: string; planIds: string[]; impact: number }[]), annualFactor);
    const [{ data: tp }, { data: bk }] = await Promise.all([
      db.from("plans").select("plan_id, created_at, focus_item").eq("team_id", viewRow.team_id),
      db.from("blocks").select("block_id, name").in("block_id", [...new Set(pf.flatMap((p) => p.blocks.map((b) => b.blockId)))]),
    ]);
    const { planNumber } = await import("./utils");
    plans = pf.map((p) => ({ ...p, number: planNumber(tp ?? [], p.planId) ?? 0, focus: tp?.find((x) => x.plan_id === p.planId)?.focus_item ?? null, blocks: p.blocks.map((b) => ({ ...b, name: (bk ?? []).find((x: any) => x.block_id === b.blockId)?.name ?? null })) })).sort((a, b) => a.number - b.number);
  }
  return { impact: toManagerImpact((viewRow as any) ?? null, attribution), assumptions: asm.data as unknown as ManagerAssumptions, timeInvested, plans };
}

/** HR/Dev financial admin: org totals, per-team table, editable inputs and history. */
export async function getAdminFinancialData(ctx: AuthContext) {
  const [runs, teams, fins, costs, asm, hist, scores] = await Promise.all([
    ctx.supabase.from("financial_impact_runs").select("run_id, team_id, baseline_wave, followup_wave, results, attribution, suppressed, illustrative, created_at").order("created_at", { ascending: false }),
    ctx.supabase.from("teams").select("team_id, name, headcount").order("team_id"),
    ctx.supabase.from("team_financials").select("*"),
    ctx.supabase.from("block_costs").select("block_id, format, sessions, materials_cost"),
    ctx.supabase.from("finance_assumptions").select("*").eq("id", true).single(),
    ctx.supabase.from("finance_assumption_history").select("id, before, after, created_at").order("created_at", { ascending: false }).limit(10),
    ctx.supabase.from("team_q12_scores").select("team_id, item_id, mean_score, suppressed").eq("wave_id", "W0"),
  ]);
  for (const [name, r] of Object.entries({ runs, teams, fins, costs, asm, hist, scores })) {
    if (r.error) throw new Error(`${name}: ${r.error.message}`);
  }
  const latest = new Map<string, NonNullable<typeof runs.data>[number]>();
  for (const r of runs.data ?? []) if (!latest.has(r.team_id)) latest.set(r.team_id, r);

  const perBlockImpact: Record<string, number> = {};
  const teamRows = (teams.data ?? []).map((t) => {
    const r = latest.get(t.team_id);
    const res = (r?.results ?? {}) as Record<string, any>;
    const num = (k: string) => (res[k] == null ? null : Number(res[k]));
    if (r && !r.suppressed) {
      for (const b of (((r.attribution as any)?.blocks ?? []) as { blockId: string; impact: number }[])) {
        perBlockImpact[b.blockId] = (perBlockImpact[b.blockId] ?? 0) + Number(b.impact ?? 0);
      }
    }
    return {
      team_id: t.team_id, name: t.name, headcount: t.headcount,
      baseline_wave: r?.baseline_wave ?? null, followup_wave: r?.followup_wave ?? null,
      members: num("members"), window_months: num("window_months"),
      plan_time_cost_window: num("plan_time_cost_window"), plan_time_cost_annual: num("plan_time_cost_annual"), ai_cost_annual: num("ai_cost_annual"),
      n: num("n"), grand_mean_change: num("grand_mean_change"), ad_pct_change: num("ad_pct_change"),
      total_impact: num("total_impact"), implementation_cost: num("implementation_cost"),
      net_impact: num("net_impact"), roi: num("roi"),
      parts: {
        cost_baseline: num("cost_baseline"), cost_followup: num("cost_followup"), lens_a: num("lens_a"),
        impact_fraction: num("impact_fraction"), exits_avoided: num("exits_avoided"), turnover_savings: num("turnover_savings"),
        days_saved: num("days_saved"), absence_savings: num("absence_savings"),
        potential_turnover_savings: num("potential_turnover_savings"), potential_absence_savings: num("potential_absence_savings"),
      },
      illustrative: r?.illustrative ?? null, suppressed: r?.suppressed ?? null, last_run: r?.created_at ?? null,
      cost_breakdown: (r?.suppressed ? [] : res["cost_breakdown"] ?? []) as CostBreakdownLine[],
    };
  });
  const visible = teamRows.filter((t) => t.suppressed === false);
  const sum = (k: "total_impact" | "implementation_cost" | "net_impact") => visible.reduce((s, t) => s + (t[k] ?? 0), 0);
  const lensA = visible.reduce((s, t) => s + Number((latest.get(t.team_id)?.results as any)?.lens_a ?? 0), 0);
  const turnover = visible.reduce((s, t) => s + Number((latest.get(t.team_id)?.results as any)?.turnover_savings ?? 0), 0);
  const absence = visible.reduce((s, t) => s + Number((latest.get(t.team_id)?.results as any)?.absence_savings ?? 0), 0);
  const potential = visible.reduce((s, t) => s + Number((latest.get(t.team_id)?.results as any)?.potential_turnover_savings ?? 0) + Number((latest.get(t.team_id)?.results as any)?.potential_absence_savings ?? 0), 0);
  const org = {
    employeesCovered: visible.reduce((s, t) => s + t.headcount, 0),
    lensA, turnoverSavings: turnover, absenceSavings: absence, potential,
    total: sum("total_impact"), implementationCost: sum("implementation_cost"), net: sum("net_impact"),
    roi: sum("implementation_cost") !== 0 ? sum("net_impact") / sum("implementation_cost") : null,
  };

  const byItem = new Map<string, number[]>();
  for (const s of scores.data ?? []) {
    if (s.suppressed || s.item_id == null || s.mean_score == null) continue;
    byItem.set(s.item_id, [...(byItem.get(s.item_id) ?? []), Number(s.mean_score)]);
  }
  const weakestItems = [...byItem.entries()]
    .map(([item_id, xs]) => ({ item_id, mean: xs.reduce((a, b) => a + b, 0) / xs.length, teams: xs.length }))
    .sort((a, b) => a.mean - b.mean)
    .slice(0, 3);

  return {
    org, teams: teamRows, perBlockImpact,
    costDrivers: Object.fromEntries((costs.data ?? []).map((c) => [c.block_id, c])),
    teamFinancials: fins.data ?? [],
    assumptions: asm.data,
    history: hist.data ?? [],
    weakestItems,
  };
}

export async function saveTeamFinancials(ctx: AuthContext, row: { team_id: string; avg_salary: number; annual_turnover: number; absence_days_per_employee: number; revenue_per_employee: number | null }) {
  const { error } = await ctx.supabase.from("team_financials").upsert({ ...row, updated_by: ctx.userId, updated_at: new Date().toISOString() } as any);
  if (error) throw new Error(`team_financials: ${error.message}`);
}

export async function saveBlockCost(ctx: AuthContext, driver: { block_id: string; format: CostFormat; sessions: number; materials_cost: number; note?: string | undefined }) {
  if (driver.block_id.startsWith("MGR_")) throw new Error("Manager-proposed blocks have no cost driver.");
  const { error } = await ctx.supabase.from("block_costs").upsert({ ...driver, updated_by: ctx.userId, updated_at: new Date().toISOString() } as any);
  if (error) throw new Error(`block_costs: ${error.message}`);
}

export async function saveAssumptions(ctx: AuthContext, values: Record<string, unknown>) {
  const { error } = await ctx.supabase.from("finance_assumptions").update({ ...values, updated_by: ctx.userId, updated_at: new Date().toISOString() } as any).eq("id", true);
  if (error) throw new Error(`finance_assumptions: ${error.message}`);
}
