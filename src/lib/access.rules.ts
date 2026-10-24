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
] as const;
export const AGENTS = ["orchestrator", "data", "evidence", "coach"] as const;
export type AgentId = typeof AGENTS[number];
export type AccessMap = Record<string, boolean>;
export type ManagedRole = "manager" | "developer";
export function hasAccess(role: ManagedRole, resource: string, overrides: AccessMap = {}, enabled = true) {
  if (!enabled) return false;
  const [kind, id] = resource.split(":");
  if (kind === "module") {
    const mod = MODULES.find(m => m.id === id);
    if (!mod) return false;
    if (mod.devOnly) return role === "developer";
    if (role === "developer" && !["tests", "audit"].includes(id ?? "")) return false;
    return overrides[resource] ?? (role === "developer" || id !== "audit");
  }
  if (kind === "agent" && AGENTS.some(a => a === id)) return overrides[resource] ?? true;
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