import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Recalculate the deterministic financial impact for one team or all teams.
 * HR/Dev only — managers can only read the public view (stage 4), never trigger runs.
 */
export const recalculateFinancialImpact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string().trim().min(1).max(20).optional() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    const fin = await import("./financial.server");
    if (data.teamId) return fin.runFinancialImpact(data.teamId, { actor: context.userId });
    return fin.runFinancialImpactAll(context.userId);
  });
