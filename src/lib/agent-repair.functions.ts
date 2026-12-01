import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const repairAgents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireDeveloper(context);
    return (await import("./agent-repair.server")).repairAgents(context.userId);
  });
