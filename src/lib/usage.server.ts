import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { llm } from "./huddle.server";
export type UsageContext = { userId: string; sessionId: string; traceId?: string };
export type ModelUsage = { input: number | null; output: number | null; cached: number | null; cacheWrite?: number | null; cacheWrite1h?: number | null };
type Tier = { min?: number; max?: number; cost: string };
export async function creditEstimate(model: string, usage: ModelUsage) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key || usage.input === null || usage.output === null) return null;
  try {
    const r = await fetch("https://ai.gateway.lovable.dev/v1/models", { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) return null;
    const catalog = await r.json();
    const item = catalog.data?.find((m: { id: string }) => m.id === model || m.id === `anthropic/${model.replace(/-\d{8}$/, "")}` || m.id === `openai/${model}`);
    const p = item?.pricing;
    if (p?.cost_currency !== "credits") return null;
    const tier = (tiers: Tier[] | undefined) => tiers?.find(t => usage.input !== null && usage.input >= (t.min ?? 0) && (t.max === undefined || usage.input < t.max));
    const input = tier(p.input?.text?.tiers), output = tier(p.output?.text?.tiers), cached = tier(p.input?.text?.cache_read?.tiers);
    const write = tier(p.input?.text?.cache_write?.tiers), write1h = tier(p.input?.text?.cache_write_1h?.tiers);
    if (!input || !output || ((usage.cached ?? 0) > 0 && !cached) || ((usage.cacheWrite ?? 0) > 0 && !write) || ((usage.cacheWrite1h ?? 0) > 0 && !write1h)) return null;
    // Anthropic input excludes cache tokens; OpenAI input includes them.
    const normal = model.includes("claude") ? usage.input : Math.max(0, usage.input - (usage.cached ?? 0));
    return normal * Number(input.cost) + usage.output * Number(output.cost) + (usage.cached ?? 0) * Number(cached?.cost ?? 0) + Math.max(0, (usage.cacheWrite ?? 0) - (usage.cacheWrite1h ?? 0)) * Number(write?.cost ?? 0) + (usage.cacheWrite1h ?? 0) * Number(write1h?.cost ?? 0);
  } catch { return null; }
}
export async function journeyEvent(ctx: UsageContext, module: string, kind: string, agent?: string, status = "completed", metadata: Record<string, unknown> = {}) {
  await db.from("journey_events").insert({ user_id: ctx.userId, session_id: ctx.sessionId, trace_id: ctx.traceId ?? null, module, kind, agent: agent ?? null, status, metadata: metadata as never });
}
export async function meterCall<T extends { model: string; usage?: ModelUsage; runId?: string | null }>(ctx: UsageContext | undefined, agent: string, provider: string, call: () => Promise<T>) {
  if (!ctx) return call();
  const t0 = Date.now();
  const { data } = await db.from("agent_usage").insert({ user_id: ctx.userId, session_id: ctx.sessionId, trace_id: ctx.traceId ?? null, agent, provider }).select("id").single();
  await journeyEvent(ctx, "agents", "agent_started", agent, "running");
  try {
    const result = await call();
    const usage = result.usage;
    const cost = provider === "lovable_gateway" && usage ? await creditEstimate(result.model, usage) : null;
    if (data) await db.from("agent_usage").update({ status: "completed", model: result.model, input_tokens: usage?.input ?? null, output_tokens: usage?.output ?? null, cached_tokens: usage?.cached ?? null, cost, currency: cost === null ? null : "credits", cost_kind: cost === null ? "unknown" : "estimate", run_id: result.runId ?? null, latency_ms: Date.now() - t0, completed_at: new Date().toISOString() }).eq("id", data.id);
    await journeyEvent(ctx, "agents", "agent_finished", agent, "completed", { provider, model: result.model });
    return result;
  } catch (e) {
    if (data) await db.from("agent_usage").update({ status: "failed", error: failureReason(e), latency_ms: Date.now() - t0, completed_at: new Date().toISOString() }).eq("id", data.id);
    await journeyEvent(ctx, "agents", "agent_failed", agent, "failed", { error: failureReason(e) });
    throw e;
  }
}
export function meteredLlm(ctx: UsageContext | undefined, agent: string) {
  return async (...args: Parameters<typeof llm>) => {
    const { assignedConnection } = await import("./agent-production.server");
    const provider = await assignedConnection(agent).then(l => l.config.provider, () => "unassigned");
    return meterCall(ctx, agent, provider, () => llm(args[0], args[1], agent));
  };
}

/** Short plain reason for a failed call; never includes keys or request bodies. */
export function failureReason(e: unknown) {
  const m = (e instanceof Error ? e.message : String(e)).replace(/(sk|key|Bearer)[-_ ]?[A-Za-z0-9._-]{12,}/gi, "[hidden]");
  if (/timeout|aborted/i.test(m)) return "The AI connection took too long to answer.";
  if (/401|403|unauthori|api.key/i.test(m)) return "The AI connection rejected its key.";
  if (/429|rate/i.test(m)) return "The AI connection is busy (rate limit).";
  if (/402|credit|payment/i.test(m)) return "The AI account has no credit left.";
  return m.slice(0, 200);
}
