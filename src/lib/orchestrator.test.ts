import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./huddle.server", () => ({ db: {}, llm: vi.fn(), SYSTEM_RULES: "", analyze: vi.fn() }));
vi.mock('./agent-production.server', () => ({ liveAgent: vi.fn().mockResolvedValue(null), runLive: vi.fn(), recordFallback: vi.fn().mockResolvedValue(undefined) }));
import { orchestrator } from "./agents.server";
import { liveAgent, runLive, recordFallback } from './agent-production.server';
import { defaultConfiguration } from './agent-management.rules';

const input = { message: "Which Q12 item is lowest?", role: "Manager", blockId: null, coachSessionOpen: false, lastMessages: [] };
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function _reply(model = "returned-model", decision = { route: "data", reason_code: "data_question", confidence: 0.9 }) {
  return new Response(`data: ${JSON.stringify({ type: "message_start", message: { model } })}\n\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "input_json_delta", partial_json: JSON.stringify(decision) } })}\n\ndata: {"type":"message_stop"}\n\n`);
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.mocked(liveAgent).mockResolvedValue(null); vi.clearAllMocks(); });
describe("Agent 1 uses only its assigned connection", () => {
  const azure = { ...defaultConfiguration, provider: 'azure' as const, model: 'gpt-5-mini', credential: 'account:2a270290-dc1a-4b94-b0e2-660893940978' };
  it("routes through the assigned connection and never calls another provider", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    vi.mocked(liveAgent).mockResolvedValue({promptSystem:'Custom router',config:azure,agentId:'a',promptVersionId:'p',configVersionId:'c'});
    vi.mocked(runLive).mockResolvedValue({text:JSON.stringify({route:'evidence',reason_code:'evidence_question',confidence:0.9}),model:'azure:gpt-5-mini',usage:{input:10,output:5,cached:null}});
    expect(await orchestrator(input)).toMatchObject({route:'evidence',provider:'azure',model:'deployed:azure:gpt-5-mini'});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("keeps fixed financial routing on the assigned connection", async () => {
    vi.mocked(liveAgent).mockResolvedValue({promptSystem:'Custom router',config:azure,agentId:'a',promptVersionId:'p',configVersionId:'c'});
    vi.mocked(runLive).mockResolvedValue({text:JSON.stringify({route:'evidence',reason_code:'financial_question',confidence:0.9}),model:'azure:gpt-5-mini',usage:{input:10,output:5,cached:null}});
    expect(await orchestrator(input)).toMatchObject({route:'data',provider:'azure'});
  });
  it("uses rules, not Lovable AI, when the assigned connection fails", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only-placeholder");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    vi.mocked(liveAgent).mockResolvedValue({promptSystem:'Custom router',config:azure,agentId:'a',promptVersionId:'p',configVersionId:'c'});
    vi.mocked(runLive).mockRejectedValue(new Error('network'));
    expect(await orchestrator(input)).toMatchObject({provider:'rule',model:'rule'});
    expect(recordFallback).toHaveBeenCalledTimes(1);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses rules, not Lovable AI, when no connection is assigned", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(await orchestrator(input)).toMatchObject({provider:'rule'});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("records rule without calling a model for block edits", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(await orchestrator({ ...input, message: "Create a new block for remote teams" })).toMatchObject({ route: "refuse", provider: "rule", model: "rule" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
