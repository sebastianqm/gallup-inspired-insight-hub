import { describe, expect, it } from "vitest";
import { canSendPulseNow, closeReadiness } from "./lifecycle.rules";

describe("Follow-up close conditions", () => {
  it("blocks closing while a block has no result", () => {
    expect(closeReadiness({ status: "in_progress", blockResults: ["completed", null], pulseClosed: true, membersPending: 0 }).canClose).toBe(false);
  });
  it("blocks closing while the pulse is still open", () => {
    expect(closeReadiness({ status: "in_progress", blockResults: ["completed"], pulseClosed: false, membersPending: 0 }).canClose).toBe(false);
  });
  it("pending members only warn, they do not block closing", () => {
    const r = closeReadiness({ status: "in_progress", blockResults: ["partial"], pulseClosed: true, membersPending: 2 });
    expect(r.canClose).toBe(true);
    expect(r.checks.find(c => c.id === "members")?.ok).toBe(false);
  });
  it("accepted plans cannot be closed", () => {
    expect(closeReadiness({ status: "accepted", blockResults: ["completed"], pulseClosed: true, membersPending: 0 }).canClose).toBe(false);
  });
  it("pulse can be sent early only after every block has a result", () => {
    expect(canSendPulseNow({ status: "in_progress", blockResults: ["completed", "not_done"], hasFollowup: false })).toBe(true);
    expect(canSendPulseNow({ status: "in_progress", blockResults: ["completed", null], hasFollowup: false })).toBe(false);
    expect(canSendPulseNow({ status: "in_progress", blockResults: ["completed"], hasFollowup: true })).toBe(false);
  });
});
