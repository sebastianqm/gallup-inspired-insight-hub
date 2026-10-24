import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./huddle.server", () => ({ db: {}, llm: vi.fn(), SYSTEM_RULES: "", analyze: vi.fn() }));
import { orchestrator } from "./agents.server";

const input = { message: "Which Q12 item is lowest?", role: "Manager", blockId: null, coachSessionOpen: false, lastMessages: [] };
function reply(model = "returned-model", decision = { route: "data", reason_code: "data_question", confidence: 0.9 }) {
  return new Response(`data: ${JSON.stringify({ type: "message_start", message: { model } })}\n\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "input_json_delta", partial_json: JSON.stringify(decision) } })}\n\ndata: {"type":"message_stop"}\n\n`);
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("Agent 1 provider selection", () => {
  it("uses the direct endpoint and default model, recording the API-returned model", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    vi.stubEnv("ANTHROPIC_MODEL", "");
    const fetcher = vi.fn().mockResolvedValue(reply("claude-haiku-5-5"));
    vi.stubGlobal("fetch", fetcher);
    const result = await orchestrator(input);
    expect(fetcher.mock.calls[0]?.[0]).toBe("https://api.anthropic.com/v1/messages");
    const body = JSON.parse(fetcher.mock.calls[0]?.[1].body);
    expect(body).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 200, temperature: 0, stream: true, tool_choice: { type: "tool", name: "route_message" } });
    expect(result).toMatchObject({ route: "data", provider: "anthropic", model: "claude-haiku-5-5" });
  });
  it("honors the optional model override", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    vi.stubEnv("ANTHROPIC_MODEL", "custom-model");
    const fetcher = vi.fn().mockResolvedValue(reply());
    vi.stubGlobal("fetch", fetcher);
    await orchestrator(input);
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body).model).toBe("custom-model");
  });
  it("keeps the gateway request when the key is missing", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const fetcher = vi.fn().mockResolvedValue(reply());
    vi.stubGlobal("fetch", fetcher);
    expect((await orchestrator(input)).provider).toBe("lovable_gateway");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe("https://ai.gateway.lovable.dev/v1/messages");
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body).model).toBe("anthropic/claude-haiku-4-5");
    expect(fetcher.mock.calls[0]?.[1].signal).toBeUndefined();
  });
  it("falls back to the gateway exactly once, then rules on network errors", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    const fetcher = vi.fn().mockRejectedValue(new Error("network"));
    vi.stubGlobal("fetch", fetcher);
    expect(await orchestrator(input)).toMatchObject({ route: "clarify", reason_code: "model_output_invalid", provider: "rule", model: "rule" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("aborts direct routing at 8 seconds and uses the gateway once", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    const fetcher = vi.fn().mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))))).mockResolvedValueOnce(reply());
    vi.stubGlobal("fetch", fetcher);
    const pending = orchestrator(input);
    await vi.advanceTimersByTimeAsync(7999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).provider).toBe("lovable_gateway");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("routes a dollar question to the data agent with financial_question", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("anthropic/claude-haiku-4-5", { route: "data", reason_code: "financial_question", confidence: 0.92 })));
    const result = await orchestrator({ ...input, message: "How much did my team recover this cycle in dollars?" });
    expect(result).toMatchObject({ route: "data", reason_code: "financial_question", provider: "lovable_gateway" });
  });
  it("records rule without calling a model for block edits", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(await orchestrator({ ...input, message: "Create a new block for remote teams" })).toMatchObject({ route: "refuse", provider: "rule", model: "rule" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("never falls back on provider access denial", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(orchestrator(input)).rejects.toThrow("access/configuration");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});