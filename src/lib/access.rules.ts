export const MODULES = [
  { id: "home", label: "Home", path: "/", devOnly: false },
  { id: "insights", label: "Insight Explorer", path: "/insights", devOnly: false },
  { id: "builder", label: "Action Plan Builder", path: "/builder", devOnly: false },
  { id: "coach", label: "Conversation Coach", path: "/coach", devOnly: false },
  { id: "followup", label: "Follow-up", path: "/followup", devOnly: false },
  { id: "tests", label: "System Checks", path: "/tests", devOnly: false },
  { id: "audit", label: "Trace detail", path: "/audit", devOnly: false },
  { id: "admin", label: "User management", path: "/admin", devOnly: true },
  { id: "journey", label: "User journeys", path: "/journey", devOnly: true },
  { id: "network", label: "Block Network", path: "/network", devOnly: true },
  { id: "agents", label: "AI Agents Management", path: "/agents", devOnly: true },
  { id: "customize", label: "App Customization", path: "/customize", devOnly: true },
  { id: "preview", label: "User Preview", path: "/preview", devOnly: true },
  { id: "library", label: "Block library", path: "/library", devOnly: false },
  { id: "financial", label: "Financial impact", path: "/financial", devOnly: false },
  { id: "hrplans", label: "Team plans", path: "/hr-plans", devOnly: false },
  { id: "myplan", label: "My team plan", path: "/my-plan", devOnly: false },
  { id: "org", label: "Organization", path: "/org", devOnly: false },
] as const;
export const AGENTS = ["orchestrator", "data", "evidence", "coach"] as const;
export type AgentId = typeof AGENTS[number];
export type AccessMap = Record<string, boolean>;
export type ManagedRole = "manager" | "developer" | "hr" | "employee";
export function hasAccess(role: ManagedRole, resource: string, overrides: AccessMap = {}, enabled = true) {
  if (!enabled) return false;
  const [kind, id] = resource.split(":");
  if (kind === "module") {
    const mod = MODULES.find(m => m.id === id);
    if (!mod) return false;
    // Employees only see their team plan; nobody else uses that view.
    if (role === "employee" || id === "myplan") return role === "employee" && id === "myplan";
    if (mod.devOnly) return role === "developer" && (id === "agents" ? overrides[resource] ?? true : true);
    // The block library is managed only by HR and developers; overrides cannot open it to managers.
    if (id === "library") return role === "hr" || role === "developer";
    if (id === "financial") return (role === "hr" || role === "developer") && (overrides[resource] ?? true);
    // Organization chart: managers see the company and their own team's structure; developers see every team.
    if (id === "org") return (role === "manager" || role === "developer") && (overrides[resource] ?? true);
    if (id === "hrplans") return (role === "hr" || role === "developer") && (overrides[resource] ?? true);
    if (role === "developer") return ["tests", "audit"].includes(id ?? "") ? overrides[resource] ?? true : false;
    // HR lands on the Organization overview (Home shows aggregates only and hides teams under 5 respondents).
    if (role === "hr") return overrides[resource] ?? id === "home";
    return overrides[resource] ?? id !== "audit";
  }
  if (kind === "agent" && AGENTS.some(a => a === id)) return role === "hr" || role === "employee" ? false : overrides[resource] ?? true;
  return false;
}
export function moduleFromPath(path: string) {
  if (path.startsWith("/blocks/")) return "builder";
  return MODULES.find(m => m.path === path)?.id;
}
export function sumKnownCosts(rows: { cost: number | null; currency: string | null }[]) {
  return rows.reduce<Record<string, number>>((a, row) => {
    if (row.cost !== null && row.currency) a[row.currency] = (a[row.currency] ?? 0) + row.cost;
    return a;
  }, {});
}
