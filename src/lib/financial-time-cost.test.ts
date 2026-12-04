import { describe, it, expect } from "vitest";
import { annualImplementationCost, blockTimeCost, financialWindowMonths, managerTimeInvested, totalTimeCost, roi } from "./financial.rules";
import { DEMO_BLOCK_COSTS } from "./finance-seed";
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);
const base = { sessions: 1, durationMinutes: 2, members: 9, hourlyRate: 70000 / 2080, laborMultiplier: 1, materials: 0 };
describe("time-based costs", () => {
  it("overhead is counted once, even for multiple plans sharing a block", () => expect(totalTimeCost([{ plan_id: "P1", block_id: "REC_01", cost: 10 }, { plan_id: "P2", block_id: "REC_01", cost: 10 }], 2, 30)).toBe(50));
  it("no plan incurs no overhead", () => expect(totalTimeCost([], 0, 30)).toBe(0));
  it("a missing driver or duration makes total cost unknown", () => expect(totalTimeCost([{ block_id: "MGR_UNKNOWN", cost: null }, { block_id: "REC_01", cost: 10 }], 1, 30)).toBeNull());
  it("formula includes every actual numeric driver and calculated amount", () => { const r = blockTimeCost({ ...base, format: "one_on_one", durationMinutes: 15 }); for (const number of ["1 session", "15 min", "18 people", "9 members", "$33.65/h", "1 labor multiplier", "$0.00 materials", "$151.44"]) expect(r.formula).toContain(number); });
  it("T12 uses the exact annual salary conversion", () => close(base.hourlyRate, 33.6538461538));
  it("REC_01 counts nine people and 0.3 hours", () => { const r = blockTimeCost({ ...base, format: "individual_task" }); expect(r.people).toBe(9); close(r.hours, .3); close(r.cost, 10.0961538462); });
  it("REC_02 counts both manager and member time", () => { const r = blockTimeCost({ ...base, format: "one_on_one", durationMinutes: 15 }); expect(r.people).toBe(18); close(r.hours, 4.5); close(r.cost, 151.4423076923); });
  it("FUP_01 still costs time without receiving impact credit", () => close(blockTimeCost({ ...base, format: "individual_task" }).cost, 10.0961538462));
  it("P12 total, net and ROI reproduce the supplied case", () => { const cost = blockTimeCost({ ...base, format: "individual_task" }).cost * 2 + blockTimeCost({ ...base, format: "one_on_one", durationMinutes: 15 }).cost; close(cost, 171.6346153846); const net = 1545.8333333333 - cost; close(net, 1374.1987179487); close(roi(net, cost) ?? NaN, 8.0065359477); });
  it("team meetings include one manager", () => expect(blockTimeCost({ ...base, format: "team_meeting" }).people).toBe(10));
  it("manager tasks count only one person", () => expect(blockTimeCost({ ...base, format: "manager_task" }).people).toBe(1));
  it("1.3 scales labor but not materials", () => { const r = blockTimeCost({ ...base, format: "individual_task", laborMultiplier: 1.3, materials: 20 }); close(r.cost, 10.096153846153846 * 1.3 + 20); });
  it("manager projections allow only block identity, hours and cost", () => { const r = managerTimeInvested([{ block_id: "REC_02", hours: 4.5, cost: 151.4423076923, hourly_rate: base.hourlyRate, formula: "sensitive", members: 9 }]); expect(r).toEqual([{ blockId: "REC_02", label: "REC_02", hours: 4.5, cost: 151.4423076923 }]); });
  it("zero members and manager-only work do not invent attendees", () => { expect(blockTimeCost({ ...base, members: 0, format: "one_on_one" }).cost).toBe(0); expect(blockTimeCost({ ...base, members: 0, format: "manager_task" }).people).toBe(1); });
  it("annualizes window plan time and adds a separate AI budget line", () => {
    const months = financialWindowMonths("2026-02-02", "2026-05-11");
    const annual = annualImplementationCost([{ block_id: "REC_01", cost: 100 }, { block_id: "REC_02", cost: 20 }], 1, 0, months, 20);
    close(annual.windowMonths, 98 / 30.44);
    close(annual.planTimeCostWindow ?? Number.NaN, 120);
    close(annual.planTimeCostAnnual ?? Number.NaN, 120 * 12 / months);
    close(annual.aiCostAnnual, 240);
    close(annual.implementationCost ?? Number.NaN, 120 * 12 / months + 240);
    expect(annual.aiLine).toMatchObject({ block_id: null, label: "AI budget", cost: 240 });
  });
  it("uses a minimum one-month window and keeps unknown plan costs unknown", () => {
    expect(financialWindowMonths("2026-02-02", "2026-02-03")).toBe(1);
    const annual = annualImplementationCost([{ block_id: "MGR_01", cost: null }], 1, 0, 3, 20);
    expect(annual.planTimeCostAnnual).toBeNull();
    expect(annual.implementationCost).toBeNull();
    expect(annual.aiCostAnnual).toBe(240);
  });
  it("all 20 prescribed drivers stay in sync, materials zero, no manager proposals", () => {
    expect(DEMO_BLOCK_COSTS.map(d => `${d.block_id} ${d.format} ${d.sessions}`).join("|" )).toBe("CARE_01 one_on_one 4|CLR_01 one_on_one 1|CLR_02 team_meeting 3|DEV_01 one_on_one 1|FUP_01 individual_task 1|FUP_02 team_meeting 1|GRO_01 one_on_one 1|GRO_02 one_on_one 1|PRG_01 one_on_one 6|PUR_01 team_meeting 4|QLT_01 team_meeting 1|QLT_02 team_meeting 4|REC_01 individual_task 1|REC_02 one_on_one 1|REC_03 team_meeting 4|REL_01 team_meeting 4|RES_01 team_meeting 1|RES_02 manager_task 4|STR_01 manager_task 1|VOI_01 team_meeting 3");
    expect(DEMO_BLOCK_COSTS.every(d => d.materials_cost === 0)).toBe(true);
  });
});