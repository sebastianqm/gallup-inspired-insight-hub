import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assumptionsRefinement, COST_FORMATS } from "./financial.rules";

/**
 * Recalculate the deterministic financial impact for one team or all teams.
 * HR/Dev only — managers can only read the public view (stage 4), never trigger runs.
 */
export const recalculateFinancialImpact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string().trim().min(1).max(20).optional() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:financial");
    const fin = await import("./financial.server");
    if (data.teamId) return fin.runFinancialImpact(data.teamId, { actor: context.userId });
    return fin.runFinancialImpactAll(context.userId);
  });

/** Manager read: own team's latest run via the public view + attribution fn. Never returns salary, turnover, absence or inputs. */
export const getMyFinancialImpact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireAccess(context, "module:followup");
    return (await import("./financial.server")).getManagerImpact(context);
  });

/** HR/Dev financial admin data for the standalone Financial impact module. */
export const getFinancialImpactAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireAccess(context, "module:financial");
    return (await import("./financial.server")).getAdminFinancialData(context);
  });

export const saveTeamFinancials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    team_id: z.string().trim().min(1).max(20),
    avg_salary: z.number().positive().max(100000000),
    annual_turnover: z.number().min(0).max(1),
    absence_days_per_employee: z.number().min(0).max(365),
    revenue_per_employee: z.number().positive().max(1000000000).nullable(),
  }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:financial");
    const fin = await import("./financial.server");
    await fin.saveTeamFinancials(context, data);
    return fin.runFinancialImpact(data.team_id, { actor: context.userId });
  });

export const saveBlockCost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    block_id: z.string().trim().min(1).max(30),
    format: z.enum(COST_FORMATS),
    sessions: z.number().int().positive(),
    materials_cost: z.number().min(0),
    note: z.string().trim().max(300).optional(),
  }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:financial");
    const fin = await import("./financial.server");
    await fin.saveBlockCost(context, data);
    return fin.runFinancialImpactAll(context.userId);
  });

const coef = z.number().min(0).max(1);
export const saveFinanceAssumptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      ad_coef: coef, ne_coef: coef, engaged_cutoff: z.number().min(1).max(5), ad_cutoff: z.number().min(1).max(5),
      turnover_gap_high: coef, turnover_gap_low: coef, turnover_split: coef,
      absence_gap: coef, productivity_gap: coef, replacement_multiplier: z.number().min(0).max(10),
      working_days: z.number().int().min(1).max(366), percentile_gap: z.number().min(1).max(100),
      gm_bottom: z.number().min(1).max(5), gm_top: z.number().min(1).max(5),
      include_turnover_absence: z.boolean(),
      annual_hours: z.number().int().positive(),
      labor_cost_multiplier: z.number().min(1).max(3),
      program_overhead_per_team: z.number().min(0),
      ai_cost_per_team_month: z.number().min(0),
    }).superRefine((v, ctx) => {
      const msg = assumptionsRefinement(v);
      if (msg) ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg });
    }),
  )
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:financial");
    const fin = await import("./financial.server");
    await fin.saveAssumptions(context, data);
    return fin.runFinancialImpactAll(context.userId);
  });
