// Deterministic, clearly synthetic data for the developer User Preview. Never stored, never mixed with real measurements.
export const DEMO_ORG = "HuddleUp Demo Company";
export type PreviewRole = "manager" | "employee" | "hr";
export const PERSONAS: Record<PreviewRole, { name: string; title: string; label: string; email: string }> = {
  manager: { name: "Alex Morgan", title: "Store Manager · Demo Team (12 people)", label: "Manager", email: "alex.morgan@demo.example" },
  employee: { name: "Jordan Lee", title: "Sales Associate · Demo Team", label: "Employee", email: "jordan.lee@demo.example" },
  hr: { name: "Taylor Brooks", title: "People & Culture Admin", label: "Admin", email: "taylor.brooks@demo.example" },
};
const LABELS = ["Knows what is expected", "Has materials and equipment", "Does what they do best", "Recent recognition", "Someone cares about them", "Someone encourages development", "Opinions count", "Mission feels important", "Coworkers committed to quality", "Close friend at work", "Talked about progress", "Opportunities to learn and grow"];
const TEAM = [4.12, 3.95, 3.88, 3.18, 4.05, 3.52, 3.61, 4.21, 3.97, 3.74, 3.46, 3.69];
const COMPANY = [4.0, 3.9, 3.8, 3.55, 3.95, 3.7, 3.7, 4.0, 3.9, 3.6, 3.65, 3.8];
export const DEMO_ITEMS = LABELS.map((label, i) => ({ id: `Q${String(i + 1).padStart(2, "0")}`, label, team: TEAM[i]!, company: COMPANY[i]!, favorable: Math.round((TEAM[i]! - 1) * 22) }));
export const DEMO_FOCUS = { id: "Q04", label: "Recent recognition", trend: [{ wave: "Baseline", value: 3.02 }, { wave: "Pulse 1", value: 3.11 }, { wave: "Pulse 2", value: 3.18 }] };
export const DEMO_BLOCKS = [
  { id: "DEMO_REC_01", name: "Weekly shout-out huddle", minutes: 15, done: true },
  { id: "DEMO_REC_02", name: "Personal recognition note", minutes: 10, done: true },
  { id: "DEMO_REC_03", name: "Peer kudos board", minutes: 20, done: false },
  { id: "DEMO_REC_04", name: "Recognition check-in 1:1", minutes: 25, done: false },
];
export const DEMO_PLANS = [
  { number: 2, area: "Q04", label: "Recent recognition", status: "in_progress", progress: 0.5, members: 11, viewed: 8 },
  { number: 1, area: "Q11", label: "Talked about progress", status: "completed", progress: 1, members: 11, viewed: 11 },
];
export const DEMO_MEMBERS = ["Jordan Lee", "Sam Rivera", "Casey Kim", "Riley Patel", "Morgan Diaz", "Drew Chen", "Jamie Fox", "Avery Stone"].map((n, i) => ({ name: n, done: [3, 2, 2, 1, 1, 1, 0, 0][i]!, total: 4 }));
export const DEMO_NOTIFICATIONS: Record<PreviewRole, string[]> = {
  manager: ["Pulse 2 results are ready for Demo Team.", "8 of 11 team members opened Plan #2."],
  employee: ["Your team started Plan #2 · Recent recognition.", "New activity this week: Peer kudos board."],
  hr: ["2 block proposals are waiting for review.", "Active block capacity: 18 of 20."],
};
export const DEMO_TEAMS = [
  { name: "Demo Team", manager: "Alex Morgan", people: 12, mean: 3.78, plans: 1 },
  { name: "Demo Warehouse", manager: "Chris Ward", people: 9, mean: 3.64, plans: 2 },
  { name: "Demo Support", manager: "Pat Nguyen", people: 7, mean: 3.91, plans: 0 },
  { name: "Demo Online", manager: "Lee Brooks", people: 4, mean: null, plans: 0 },
];
export const DEMO_LIBRARY = [
  { id: "DEMO_REC_01", name: "Weekly shout-out huddle", area: "Q04", maturity: "established", origin: "manual", obs: 14, delta: 0.31 },
  { id: "DEMO_EXP_01", name: "Role clarity reset", area: "Q01", maturity: "established", origin: "csv", obs: 11, delta: 0.22 },
  { id: "DEMO_DEV_02", name: "Growth conversation", area: "Q06", maturity: "trial", origin: "ai", obs: 3, delta: null },
  { id: "DEMO_PRG_01", name: "Monthly progress talk", area: "Q11", maturity: "ready", origin: "manual", obs: 6, delta: 0.12 },
];
export const DEMO_FINANCIAL = { impact: 4820, cost: 1350, net: 3470, illustrative: true };
