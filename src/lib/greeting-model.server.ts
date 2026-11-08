import { ROUTER_MODEL } from "./agents.server";
import { meterCall, type UsageContext } from "./usage.server";

/** Greetings use the fast router-class model through the built-in gateway; agent answer settings are untouched. */
export async function fastGreeting(ctx: UsageContext, agent: string, system: string, signal: AbortSignal, user = "Greet me now.", maxTokens = 160) {
  return meterCall(ctx, agent, "lovable_gateway", async () => {
    const r = await fetch("https://ai.gateway.lovable.dev/v1/messages", {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${process.env["LOVABLE_API_KEY"] ?? ""}`, "X-Lovable-AIG-SDK": "fetch", "content-type": "application/json", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: ROUTER_MODEL, max_tokens: maxTokens, temperature: 1, system, messages: [{ role: "user", content: user }] }),
    });
    if (!r.ok) throw new Error(`greeting ${r.status}`);
    const j = await r.json() as { model?: string; content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number } };
    const text = (j.content ?? []).filter(c => c.type === "text").map(c => c.text ?? "").join("");
    return { text, model: j.model ?? ROUTER_MODEL, usage: { input: j.usage?.input_tokens ?? null, output: j.usage?.output_tokens ?? null, cached: j.usage?.cache_read_input_tokens ?? null } };
  });
}
