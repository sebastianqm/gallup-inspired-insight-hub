import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const repairAgents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireAccess(context, "module:tests");
    return (await import("./agent-repair.server")).repairAgents(context.userId);
  });

export const getSystemMap = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await (await import("./access.server")).requireAccess(context, "module:tests");
    return (await import("./agent-repair.server")).systemMap();
  });
