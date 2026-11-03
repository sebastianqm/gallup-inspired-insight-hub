import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const blockInputSchema = z.object({
  block_id: z.string().trim().min(2).max(30).regex(/^[A-Z][A-Z0-9_]*$/, "Use uppercase letters, numbers and underscores, starting with a letter"),
  name: z.string().trim().min(3).max(120),
  q12_item: z.string().trim().min(1).max(12),
  actor: z.string().trim().max(60).nullable(),
  objective: z.string().trim().max(500).nullable(),
  instructions: z.string().trim().max(2000).nullable(),
  duration_minutes: z.number().int().min(5).max(240).nullable(),
  cadence: z.string().trim().max(60).nullable(),
  measurement: z.string().trim().max(300).nullable(),
  risk_notes: z.string().trim().max(500).nullable(),
  engagement_need: z.string().trim().max(120).nullable(),
  evidence_strength: z.enum(["strong", "moderate", "limited"]).nullable().optional(),
  evidence_note: z.string().trim().max(500).nullable().optional(),
});
export type BlockInput = z.infer<typeof blockInputSchema>;

/** Managers must choose a real Q12 area for similarity review. */
export const proposalSchema = blockInputSchema.omit({ block_id: true }).extend({ q12_item: z.string().regex(/^Q(0[1-9]|1[0-2])$/), objective: z.string().trim().min(3).max(500), instructions: z.string().trim().min(10).max(2000) });

export const setActiveBlockLimit = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ limit: z.number().int().min(15).max(10000) }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).setLimit(context, data.limit);
  });

export const getLibraryOverview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireLibraryManager(context);
  await (await import("./blocks.server")).reconcilePerformance();
  return (await import("./blocks.server")).overview();
});

export const manageBlockMaturity = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ids:z.array(z.string().min(1).max(30)).max(10000),action:z.enum(["select","trial","activate","pause"]),days:z.number().int().min(1).max(365).default(84)}))
  .handler(async ({context,data})=>{
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).manageMaturity(context,data.ids,data.action,data.days);
  });

export const saveLibraryBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ block: blockInputSchema, isNew: z.boolean() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).saveBlock(context, data.block, data.isNew);
  });

export const setLibraryBlockStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ block_id: z.string().min(1).max(30), action: z.enum(["approve", "reject", "suspend", "activate"]), reason: z.enum(["manual", "poor_performance"]).optional(), feedbackReason: z.string().trim().min(3).max(500).optional() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).setStatus(context, data.block_id, data.action, data.reason, data.feedbackReason);
  });

export const deleteLibraryBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ block_id: z.string().min(1).max(30), confirmation: z.string() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).deleteBlock(context, data.block_id, data.confirmation);
  });

export const importLibraryBlocks = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ rows: z.array(blockInputSchema).min(1).max(100) }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireLibraryManager(context);
    return (await import("./blocks.server")).importBlocks(context, data.rows);
  });

/** Only managers propose; AI review may approve a unique block within capacity. */
export const proposeBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(proposalSchema)
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:builder");
    const { data: manager } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "manager" });
    if (!manager) throw new Error("Only managers can propose from the builder.");
    return (await import("./blocks.server")).propose(context, data);
  });
