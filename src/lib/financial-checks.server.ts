/* eslint-disable @typescript-eslint/no-explicit-any */
// Financial impact System Checks (engine suite, F1–F5). All read-only except F3,
// which runs the real T12 calculation and proves the block ranking is untouched.
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { activeMemberCount, annualImplementationCost, attributeImpact, blockTimeCost, computeTeamImpact, financialWindowMonths, mapAssumptions, DEFAULT_ASSUMPTIONS, type Mix } from "./financial.rules";

export interface FinancialCheckDef {
  name: string;
  run: () => Promise<[boolean, string]>;
}

const toMix = (m: any): Mix => ({
  grandMean: Number(m.grand_mean),
  pctEngaged: Number(m.pct_engaged),
  pctNotEngaged: Number(m.pct_not_engaged),
  pctActivelyDisengaged: Number(m.pct_actively_disengaged),
});

const close = (a: number | null | undefined, b: number | null | undefined, tol: number) =>
  a != null && b != null && Math.abs(a - b) <= tol;

export function financialCheckDefs(): FinancialCheckDef[] {
  return [
    {
      name: "Financial rules match the known case",
      run: async () => {
        const impact = computeTeamImpact({
          headcount: 25,
          avgSalary: 62000,
          annualTurnover: 0.22,
          absenceDays: 6,
          revenuePerEmployee: null,
          base: { grandMean: 3.34, pctEngaged: 0.08, pctNotEngaged: 0.76, pctActivelyDisengaged: 0.16 },
          follow: { grandMean: 3.44, pctEngaged: 0.12, pctNotEngaged: 0.8, pctActivelyDisengaged: 0.08 },
          suppressed: false,
          a: DEFAULT_ASSUMPTIONS,
        });
        const pass = close(impact.total ?? null, 54343, 1e-6);
        return [pass, `expected total 54343, actual ${impact.total ?? "null"}`];
      },
    },
    {
      name: "Financial run reproduces from stored inputs",
      run: async () => {
        const { data: run, error } = await db
          .from("financial_impact_runs")
          .select("*")
          .eq("team_id", "T12")
          .eq("suppressed", false)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw new Error(`financial_impact_runs: ${error.message}`);
        if (!run) return [false, "no non-suppressed T12 run found"];
        const { data: trace, error: tErr } = await db.from("traces").select("module_calls").eq("trace_id", run.trace_id as string).maybeSingle();
        if (tErr) throw new Error(`traces: ${tErr.message}`);
        const cmp = ((trace?.module_calls as any[]) ?? []).find((c) => c.module === "team_engagement_comparison")?.output;
        if (!cmp) return [false, `trace ${run.trace_id} has no stored comparison output`];
        const inputs = run.inputs as any;
        const fin = inputs.team_financials;
        const impact = computeTeamImpact({
          headcount: Number(inputs.headcount),
          avgSalary: Number(fin.avg_salary),
          annualTurnover: Number(fin.annual_turnover),
          absenceDays: Number(fin.absence_days_per_employee),
          revenuePerEmployee: fin.revenue_per_employee == null ? null : Number(fin.revenue_per_employee),
          base: toMix(cmp.base),
          follow: toMix(cmp.follow),
          suppressed: false,
          a: mapAssumptions(inputs.assumptions),
        });
        const items: Record<string, { base: number; follow: number }> = {};
        for (const [k, v] of Object.entries((cmp.items ?? {}) as Record<string, any>)) {
          items[k] = { base: Number((v as any).base), follow: Number((v as any).follow) };
        }
        const attribution = attributeImpact(impact.total ?? 0, items, inputs.plans ?? []);
        const res = run.results as any;
        const totalOk = close(impact.total ?? null, res.total_impact == null ? null : Number(res.total_impact), 0.01);
        const expectedNet = res.implementation_cost == null ? null : (impact.total ?? 0) - Number(res.implementation_cost);
        const netOk = res.net_impact == null ? expectedNet == null : close(expectedNet, Number(res.net_impact), 0.01);
        const stored = new Map((((run.attribution as any)?.blocks ?? []) as any[]).map((b) => [String(b.blockId), Number(b.impact)]));
        const recomputed = new Map(attribution.blocks.map((b) => [b.blockId, b.impact]));
        const blockDiffs = [...stored.entries()].filter(([id, v]) => !close(v, recomputed.get(id) ?? null, 0.01));
        const blocksOk = stored.size === recomputed.size && blockDiffs.length === 0;
        return [
          totalOk && netOk && blocksOk,
          `run ${run.run_id}: total stored ${res.total_impact} vs recomputed ${impact.total} (${totalOk ? "match" : "MISMATCH"}); net stored ${res.net_impact} vs ${expectedNet} (${netOk ? "match" : "MISMATCH"}); blocks ${stored.size} stored vs ${recomputed.size} recomputed${blockDiffs.length ? `; differing: ${blockDiffs.map(([id]) => id).join(",")}` : ""}`,
        ];
      },
    },
    {
      name: "Financial impact never changes block ranking",
      run: async () => {
        const { portfolioHash, runFinancialImpact } = await import("./financial.server");
        const before = await portfolioHash();
        const r = await runFinancialImpact("T12");
        if (r.status !== "ok") return [false, `T12 run returned status ${r.status}`];
        const after = await portfolioHash();
        const { data: trace, error } = await db.from("traces").select("validator_results").eq("trace_id", r.trace_id as string).maybeSingle();
        if (error) throw new Error(`traces: ${error.message}`);
        const validator = ((trace?.validator_results as any[]) ?? []).find((v) => v.name === "no_ranking_side_effects");
        const pass = before === after && validator?.pass === true;
        return [pass, `ranking md5 ${before === after ? `unchanged (${before})` : `CHANGED ${before} -> ${after}`}; trace validator no_ranking_side_effects=${validator?.pass ?? "missing"} (${validator?.detail ?? "no detail"})`];
      },
    },
    {
      name: "Financial data is not exposed",
      run: async () => {
        const { data, error } = await (db.rpc as any)("financial_privilege_audit");
        if (error) throw new Error(`financial_privilege_audit: ${error.message}`);
        const audit = data as { anon_select: Record<string, boolean>; authenticated_select: Record<string, boolean>; forbidden_columns: string[] };
        const anonLeaks = Object.entries(audit.anon_select).filter(([, v]) => v).map(([k]) => k);
        const authLeaks = audit.authenticated_select["agent_team_financial_impact"] ? ["agent_team_financial_impact"] : [];
        const cols = audit.forbidden_columns ?? [];
        const pass = anonLeaks.length === 0 && authLeaks.length === 0 && cols.length === 0;
        return [
          pass,
          `anon select: none on 6 financial tables/views (${anonLeaks.length ? `LEAK: ${anonLeaks.join(",")}` : "ok"}); authenticated select on agent view: ${authLeaks.length ? "LEAK" : "no"}; sensitive columns in financial views: ${cols.length ? cols.join(",") : "none"}`,
        ];
      },
    },
    {
      name: "Suppressed teams stay hidden",
      run: async () => {
        const { data: runs, error } = await db
          .from("financial_impact_runs")
          .select("team_id, baseline_wave, followup_wave, suppressed, results, created_at")
          .order("created_at", { ascending: false });
        if (error) throw new Error(`financial_impact_runs: ${error.message}`);
        const latest = new Map<string, any>();
        for (const r of runs ?? []) if (!latest.has(r.team_id)) latest.set(r.team_id, r);
        const suppressedTeams: string[] = [];
        const leaks: string[] = [];
        for (const [team, run] of latest) {
          const { data: cmp, error: cErr } = await (db.rpc as any)("team_engagement_comparison", { p_team: team, p_base: run.baseline_wave, p_follow: run.followup_wave });
          if (cErr) throw new Error(`team_engagement_comparison(${team}): ${cErr.message}`);
          if (cmp?.suppressed) {
            suppressedTeams.push(team);
            if (run.suppressed !== true || (run.results as any)?.total_impact != null) leaks.push(team);
          }
        }
        return [
          leaks.length === 0,
          `suppressed teams: ${suppressedTeams.sort().join(", ") || "none"}; latest runs suppressed with null figures${leaks.length ? `; LEAKS: ${leaks.join(",")}` : ""}`,
        ];
      },
    },
    {
      name: "Cost breakdown reproduces",
      run: async () => {
        const { data: run, error } = await db.from("financial_impact_runs").select("inputs, results").eq("team_id", "T12").order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw new Error(error.message);
        if (!run) return [false, "No T12 run"];
        const inputs = run.inputs as any, results = run.results as any;
        if (results.cost_method !== "time-based v1") return [false, "Latest T12 run is not time-based v1"];
        const drivers = new Map<string, any>((inputs.cost_drivers ?? []).map((d: any) => [d.block_id, d]));
        const expected = (inputs.plans ?? []).flatMap((p: any) => p.blockIds.map((id: string) => ({ plan: p.planId, id })));
        const lines: any[] = results.cost_breakdown ?? [];
        const blockLines = lines.filter(l => l.block_id != null);
        const failures: string[] = [];
        const followDate = String(inputs.waves?.followup?.date ?? "");
        const { data: employeeRows, error: employeeError } = await db.from("employees").select("is_manager, termination_date").eq("team_id", "T12");
        if (employeeError) throw new Error(`employees: ${employeeError.message}`);
        const expectedMembers = activeMemberCount(employeeRows ?? [], followDate);
        if (expectedMembers !== Number(inputs.members) || expectedMembers !== Number(results.members)) failures.push("active members");
        if (expected.length !== blockLines.length) failures.push("line count");
        for (let i = 0; i < expected.length; i++) {
          const e = expected[i], l = blockLines[i], d = drivers.get(e.id);
          if (!l || l.block_id !== e.id || l.plan_id !== e.plan || !d?.format || d.duration_minutes == null) { failures.push(e.id); continue; }
          const hourlyRate = Number(inputs.team_financials.avg_salary) / Number(inputs.assumptions.annual_hours);
          const v = blockTimeCost({ format: d.format, sessions: Number(d.sessions), durationMinutes: Number(d.duration_minutes), members: Number(inputs.members), hourlyRate, laborMultiplier: Number(inputs.assumptions.labor_cost_multiplier), materials: Number(d.materials_cost) });
          if (!close(v.cost, l.cost, .01) || !close(v.hours, l.hours, .01) || v.people !== l.people || l.members !== inputs.members || !close(hourlyRate, l.hourly_rate, 1e-6) || l.sessions !== d.sessions || l.format !== d.format || l.duration_minutes !== d.duration_minutes || l.labor_multiplier !== Number(inputs.assumptions.labor_cost_multiplier) || l.materials !== Number(d.materials_cost)) failures.push(e.id);
        }
        const overhead = inputs.plans?.length ? Number(inputs.assumptions.program_overhead_per_team) : 0;
        const overheadLines = lines.filter(l => l.block_id == null && l.label === "Program overhead");
        if (overhead > 0 ? overheadLines.length !== 1 || !close(overheadLines[0]?.cost, overhead, .01) : overheadLines.length !== 0) failures.push("overhead");
        const windowMonths = financialWindowMonths(String(inputs.waves?.baseline?.date), followDate);
        const annual = annualImplementationCost(blockLines, inputs.plans?.length ?? 0, Number(inputs.assumptions.program_overhead_per_team), windowMonths, Number(inputs.assumptions.ai_cost_per_team_month));
        const aiLines = lines.filter(l => l.block_id == null && l.label === "AI budget");
        if (aiLines.length !== 1 || !close(aiLines[0]?.cost, annual.aiCostAnnual, .01)) failures.push("AI budget");
        if (!close(annual.windowMonths, results.window_months, 1e-8)) failures.push("window months");
        if (!close(annual.planTimeCostWindow, results.plan_time_cost_window, .01)) failures.push("window plan cost");
        if (!close(annual.planTimeCostAnnual, results.plan_time_cost_annual, .01)) failures.push("annual plan cost");
        if (!close(annual.aiCostAnnual, results.ai_cost_annual, .01)) failures.push("annual AI cost");
        if (!close(annual.implementationCost, results.implementation_cost, .01)) failures.push("total");
        return [failures.length === 0, `${blockLines.length} block lines; ${expectedMembers} active members; window ${windowMonths.toFixed(4)} months; annual plan ${annual.planTimeCostAnnual?.toFixed(2)}, AI ${annual.aiCostAnnual.toFixed(2)}, implementation ${annual.implementationCost?.toFixed(2)}; ${failures.length ? `MISMATCH: ${failures.join(", ")}` : "all costs match within 0.01 (read only)"}`];
      },
    },
  ];
}
