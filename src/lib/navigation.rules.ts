// Pure rules for role menus and the Navigation editor. No I/O.
// A menu only orders and groups what a role can already open; access.rules.ts stays the authority.
import { z } from "zod";
import { MODULES, hasAccess, type AccessMap, type ManagedRole } from "./access.rules";

export type NavGroup = { id: string; title: string; modules: string[] };
export type RoleNav = { groups: NavGroup[]; hidden: string[] };
export type NavigationConfig = Partial<Record<ManagedRole, RoleNav>>;

export const ROLE_LABELS: Record<ManagedRole, string> = { manager: "Manager", employee: "Employee", hr: "HR", developer: "Developer" };

const g = (id: string, title: string, modules: string[]): NavGroup => ({ id, title, modules });

/** Default menus: each role sees its modules in the order of its work. The first item is the landing page. */
export const DEFAULT_MENUS: Record<ManagedRole, RoleNav> = {
  manager: { hidden: [], groups: [
    g("start", "Start", ["home"]),
    g("understand", "1 · Understand", ["org"]),
    g("plan", "2 · Plan", ["builder"]),
    g("talk", "3 · Talk", ["coach"]),
    g("followup", "4 · Follow up and learn", ["followup"]),
  ] },
  employee: { hidden: [], groups: [g("plan", "My team", ["myplan"])] },
  hr: { hidden: [], groups: [
    g("overview", "Overview", ["home"]),
    g("plans", "Oversee plans", ["hrplans"]),
    g("library", "Library", ["library"]),
    g("value", "Value", ["financial"]),
  ] },
  developer: { hidden: [], groups: [
    g("health", "Health", ["tests", "audit", "journey"]),
    g("blocks", "Blocks and plans", ["library", "network", "hrplans", "financial"]),
    g("people", "People and organization", ["admin", "org"]),
    g("ai", "AI", ["agents"]),
    g("experience", "Experience", ["customize", "preview"]),
  ] },
};

/** Modules a role can open with its default access (no per-user overrides). The editor never grants access. */
export function defaultModules(role: ManagedRole) {
  return MODULES.filter((m) => hasAccess(role, `module:${m.id}`)).map((m) => m.id);
}

const groupTitle = z.string().max(30).refine((s) => s.trim().length > 0 && !/[<>]/.test(s) && !/javascript:/i.test(s), "Group titles are plain text, 30 characters at most.");
export const navGroupSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[a-z0-9-]+$/, "Group id must be lowercase letters, numbers and dashes."),
  title: groupTitle,
  modules: z.array(z.string()).max(30),
});
export const roleNavSchema = z.object({ groups: z.array(navGroupSchema).max(12), hidden: z.array(z.string()).max(30).default([]) });
export const navigationSchema = z.record(z.enum(["manager", "employee", "hr", "developer"]), roleNavSchema);

/** Structural issues: unknown or duplicated modules, or modules the role cannot open by default. */
export function navigationIssues(nav: NavigationConfig): string[] {
  const issues: string[] = [];
  const known: Set<string> = new Set(MODULES.map((m) => m.id));
  for (const [role, rn] of Object.entries(nav) as [ManagedRole, RoleNav][]) {
    if (!rn) continue;
    const label = ROLE_LABELS[role] ?? role;
    const allowed: Set<string> = new Set(defaultModules(role));
    const seen = new Set<string>();
    const ids = new Set<string>();
    for (const gr of rn.groups) {
      if (ids.has(gr.id)) issues.push(`${label}: duplicate group id "${gr.id}".`);
      ids.add(gr.id);
      for (const m of gr.modules) {
        if (!known.has(m)) { issues.push(`${label}: unknown module "${m}".`); continue; }
        if (!allowed.has(m)) issues.push(`${label}: "${m}" is not available to this role.`);
        if (seen.has(m)) issues.push(`${label}: "${m}" appears more than once.`);
        seen.add(m);
      }
    }
    for (const m of rn.hidden) {
      if (!known.has(m)) { issues.push(`${label}: unknown module "${m}".`); continue; }
      if (seen.has(m)) issues.push(`${label}: "${m}" is both hidden and in a group.`);
      seen.add(m);
    }
  }
  return issues;
}

/** Publish-blocking rules: every configured role keeps at least one visible module; developers keep App Customization. */
export function navigationPublishIssues(nav: NavigationConfig): string[] {
  const issues: string[] = [];
  for (const role of ["manager", "employee", "hr", "developer"] as const) {
    const rn = nav[role];
    if (!rn) continue; // roles without a custom menu keep the default
    const visible = rn.groups.reduce((a, gr) => a + gr.modules.length, 0);
    if (visible === 0) issues.push(`${ROLE_LABELS[role]}: the menu needs at least one visible module.`);
  }
  const dev = nav.developer;
  if (dev && !dev.groups.some((gr) => gr.modules.includes("customize")))
    issues.push("Developer: App Customization must stay visible so nobody is locked out.");
  return issues;
}

export const MERGED_INTO_HOME = ["insights"];

/** Effective menu for a role: configured or default, filtered by real access, with a "More" group for anything else the user can open. */
export function menuForRole(role: ManagedRole, nav: NavigationConfig | undefined, access: AccessMap = {}, enabled = true): NavGroup[] {
  const base = nav?.[role] ?? DEFAULT_MENUS[role];
  // Insight Explorer was merged into Home: never list it as its own page.
  const hidden = new Set([...base.hidden, ...MERGED_INTO_HOME]);
  const can = (id: string) => hasAccess(role, `module:${id}`, access, enabled);
  const groups = base.groups
    .map((gr) => ({ ...gr, modules: gr.modules.filter((id) => !hidden.has(id) && can(id)) }))
    .filter((gr) => gr.modules.length > 0);
  const listed: Set<string> = new Set([...base.groups.flatMap((gr) => gr.modules), ...hidden]);
  const more = MODULES.filter((m) => !listed.has(m.id) && can(m.id)).map((m) => m.id);
  if (more.length) groups.push({ id: "more", title: "More", modules: more });
  return groups;
}

/** The first visible module of a role's menu is where the role lands after sign-in. */
export function landingPath(role: ManagedRole, nav?: NavigationConfig, access: AccessMap = {}, enabled = true) {
  const first = menuForRole(role, nav, access, enabled)[0]?.modules[0];
  return MODULES.find((m) => m.id === first)?.path ?? "/";
}
