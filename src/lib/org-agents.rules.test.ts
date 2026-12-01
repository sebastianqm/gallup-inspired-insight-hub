import { describe, expect, it } from "vitest";
import { orgAgentCards, orgSummary, behindTheScenes } from "./org-agents.rules";

const depts = ["Store Operations", "Customer Service", "Finance"];
const manager = { isDev: false, ownDepartment: "Store Operations" };
const dev = { isDev: true, ownDepartment: "Store Operations" };

describe("org AI support cards", () => {
  it("managers see exactly two cards per department with that department's personas", () => {
    for (const d of depts) expect(orgAgentCards(d, manager)).toHaveLength(2);
    expect(orgAgentCards("Store Operations", manager).map(c => c.name)).toEqual(["Lucía", "Diego"]);
    expect(orgAgentCards("Customer Service", manager).map(c => c.name)).toEqual(["Marcus", "Hannah"]);
  });
  it("'Your coach' and 'Your analyst' only in the manager's own department", () => {
    expect(orgAgentCards("Store Operations", manager).map(c => c.label)).toEqual(["Your coach", "Your analyst"]);
    expect(orgAgentCards("Finance", manager).map(c => c.label)).toEqual(["AI coach", "AI analyst"]);
  });
  it("only the manager's own department cards are clickable", () => {
    expect(orgAgentCards("Store Operations", manager).every(c => c.clickable)).toBe(true);
    expect(orgAgentCards("Finance", manager).some(c => c.clickable)).toBe(false);
  });
  it("developers see real department personas and can open all", () => {
    const f = orgAgentCards("Finance", dev);
    expect(f.map(c => c.name)).toEqual(["Denise", "Noah"]);
    expect(f.every(c => c.clickable)).toBe(true);
    expect(f.map(c => c.label)).toEqual(["AI coach", "AI analyst"]);
  });
  it("people count excludes agents", () => {
    expect(orgSummary([{ headcount: 9 }, { headcount: 4 }])).toBe("2 teams · 13 people · 2 AI agents");
  });
  it("Behind the scenes is developer-only", () => {
    expect(behindTheScenes(false)).toEqual([]);
    expect(behindTheScenes(true)).toHaveLength(4);
  });
});
