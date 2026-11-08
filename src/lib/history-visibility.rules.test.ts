import { describe, expect, it } from "vitest";
import { changeDirection, closedPlans, summarizeHistory, type HistoryPlan } from "./plan-screens.rules";
import { followupSearchSchema } from "./followup-search";

const plan = (over: Partial<HistoryPlan>): HistoryPlan => ({
  plan_id: over.plan_id ?? "P1",
  status: over.status ?? "completed",
  decision: over.decision ?? null,
  is_simulated: over.is_simulated ?? false,
  created_at: over.created_at ?? "2024-02-14",
  closed_at: over.closed_at ?? "2024-04-01",
  plan_followups: over.plan_followups ?? null,
});
const fu = (delta: number | null, n = 7, comparable = true) => ({ comparable, delta, n_pulse: n, pulse_score: 4 });

describe("changeDirection", () => {
  it("rounds to 2 decimals first: 0.004 is Flat, 0.005 is Up, -0.005 is Down", () => {
    expect(changeDirection(0.004)).toBe("flat");
    expect(changeDirection(0.005)).toBe("up");
    expect(changeDirection(-0.005)).toBe("down");
    expect(changeDirection(0)).toBe("flat");
    expect(changeDirection(null)).toBeNull();
  });
});

describe("summarizeHistory", () => {
  it("counts plans without a visible result apart", () => {
    const s = summarizeHistory([
      plan({ plan_id: "A", plan_followups: fu(0.2) }),
      plan({ plan_id: "B", plan_followups: fu(null, 3, false) }),
      plan({ plan_id: "C", plan_followups: null }),
    ]);
    expect(s).toMatchObject({ total: 3, up: 1, flat: 0, down: 0, hidden: 2 });
  });
  it("counts removed plans as closed, including rejected ones", () => {
    const s = summarizeHistory([
      plan({ plan_id: "A", status: "removed", decision: "rejected" }),
      plan({ plan_id: "B", status: "removed" }),
      plan({ plan_id: "C", status: "in_progress" }),
    ]);
    expect(s.total).toBe(2);
    expect(s.hidden).toBe(2);
  });
  it("includes simulated plans even when their status is not closed", () => {
    const s = summarizeHistory([plan({ plan_id: "A", status: "accepted", is_simulated: true, plan_followups: fu(-0.3) })]);
    expect(s).toMatchObject({ total: 1, down: 1 });
  });
  it("reports the first plan date and the last closing date", () => {
    const s = summarizeHistory([
      plan({ plan_id: "A", created_at: "2024-02-14", closed_at: "2024-04-01" }),
      plan({ plan_id: "B", created_at: "2025-01-10", closed_at: "2025-03-02" }),
    ]);
    expect(s.firstDate).toBe("2024-02-14");
    expect(s.lastClosed).toBe("2025-03-02");
  });
  it("handles empty input", () => {
    expect(summarizeHistory([])).toEqual({ total: 0, firstDate: null, lastClosed: null, up: 0, flat: 0, down: 0, hidden: 0 });
  });
});

describe("closedPlans", () => {
  it("sorts by closing date, newest first, using created_at when closed_at is empty", () => {
    const closed = closedPlans([
      plan({ plan_id: "A", closed_at: null, created_at: "2024-05-01" }),
      plan({ plan_id: "B", closed_at: "2024-06-01" }),
    ]);
    expect(closed.map((p) => p.plan_id)).toEqual(["B", "A"]);
  });
});

describe("Follow-up view param", () => {
  it("defaults to current and accepts past", () => {
    expect(followupSearchSchema.parse({}).view).toBe("current");
    expect(followupSearchSchema.parse({ view: "past" }).view).toBe("past");
    expect(followupSearchSchema.parse({ view: "anything" }).view).toBe("anything");
  });
});
