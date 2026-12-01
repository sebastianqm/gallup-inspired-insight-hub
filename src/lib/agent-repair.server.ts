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
