import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Dev-only: block sequences of every plan (dates, status and block order only — no team or people data). */
export const getNetworkPlans = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await (await import("./access.server")).requireDeveloper(context);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.from("plans").select("created_at, status, plan_blocks(block_id, position)");
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []).map(p => ({ created_at: p.created_at, status: p.status, blocks: (p.plan_blocks ?? []).map(b => ({ block_id: b.block_id, position: b.position })) }));
});
