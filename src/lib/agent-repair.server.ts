import { callAssigned } from "./agent-production.server";
import { failureReason, meterCall } from "./usage.server";

export type RepairResult = { agent: string; ok: boolean; reason: string | null };
const AGENTS = ["orchestrator", "data", "evidence", "coach"] as const;

/** Sends one tiny request per agent (assigned connection, Azure backup). A success clears the failure on the map. */
export async function repairAgents(userId: string): Promise<RepairResult[]> {
  const ctx = { userId, sessionId: `repair:${userId}` };
  return Promise.all(AGENTS.map(async (agent) => {
    try {
      await meterCall(ctx, agent, "azure", () => callAssigned(agent, [{ role: "system", content: "Health check. Reply with OK." }, { role: "user", content: "ping" }], { maxTokens: 1600 }));
      return { agent, ok: true, reason: null };
    } catch (e) { return { agent, ok: false, reason: failureReason(e) }; }
  }));
}

/** Agent activity for the System Checks map: no user identities, only agent/status/timing/reason. */
export async function systemMap() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data, error } = await db.from("agent_usage").select("id,agent,status,created_at,input_tokens,output_tokens,latency_ms,provider,model,error").order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map(r => ({ ...r, trace_id: null, user_id: "", cost: null }));
}
