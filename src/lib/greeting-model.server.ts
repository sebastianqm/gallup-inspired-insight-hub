import { meterCall, type UsageContext } from "./usage.server";

/** Greetings and persona replies run only on the agent's assigned AI connection. */
export async function fastGreeting(ctx: UsageContext, agent: string, system: string, signal: AbortSignal, user = "Greet me now.", maxTokens = 160) {
  const { assignedConnection, callAssigned } = await import("./agent-production.server");
  const provider = await assignedConnection(agent).then(l => l.config.provider, () => "unassigned");
  return meterCall(ctx, agent, provider, async () => {
    // Reasoning deployments need room to think before writing a short reply.
    const r = await callAssigned(agent, [{ role: "system", content: system }, { role: "user", content: user }], { signal, maxTokens: Math.max(maxTokens, 1600) });
    return { text: r.text, model: r.model, usage: r.usage };
  });
}
