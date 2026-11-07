import { describe, expect, it } from "vitest";
import { DEFAULT_MENUS, defaultModules, landingPath, menuForRole, navigationIssues, navigationPublishIssues, navigationSchema, type NavigationConfig } from "./navigation.rules";
import { hasAccess } from "./access.rules";

describe("Default menus per role", () => {
  it("Manager menu follows the work cycle and lands on Home", () => {
    const menu = menuForRole("manager", undefined);
    expect(menu.map((g) => g.title)).toEqual(["Start", "1 · Understand", "2 · Plan", "3 · Talk", "4 · Follow up and learn", "More"]);
    expect(menu[0]!.modules).toEqual(["home"]);
    expect(menu[1]!.modules).toEqual(["insights", "org"]);
    expect(menu[2]!.modules).toEqual(["builder"]);
    expect(menu[3]!.modules).toEqual(["coach"]);
    expect(menu[4]!.modules).toEqual(["followup"]);
    expect(landingPath("manager")).toBe("/");
  });
  it("System Checks is not in the manager menu by default but stays reachable under More", () => {
    const menu = menuForRole("manager", undefined);
    expect(menu.slice(0, 5).flatMap((g) => g.modules)).not.toContain("tests");
    expect(menu.find((g) => g.id === "more")?.modules).toContain("tests");
    expect(hasAccess("manager", "module:tests")).toBe(true);
  });
  it("Employee menu is only My team plan", () => {
    const menu = menuForRole("employee", undefined);
    expect(menu).toHaveLength(1);
    expect(menu[0]!.modules).toEqual(["myplan"]);
    expect(landingPath("employee")).toBe("/my-plan");
  });
  it("HR menu starts with the Organization overview and lands on it", () => {
    const menu = menuForRole("hr", undefined);
    expect(menu.map((g) => g.title)).toEqual(["Overview", "Oversee plans", "Library", "Value"]);
    expect(menu[0]!.modules).toEqual(["home"]);
    expect(menu.flatMap((g) => g.modules)).toEqual(["home", "hrplans", "library", "financial"]);
    expect(landingPath("hr")).toBe("/");
  });
  it("Developer menu groups health, blocks, people, AI and experience", () => {
    const menu = menuForRole("developer", undefined);
    expect(menu.map((g) => g.title)).toEqual(["Health", "Blocks and plans", "People and organization", "AI", "Experience"]);
    expect(menu[0]!.modules).toEqual(["tests", "audit", "journey"]);
    expect(menu[1]!.modules).toEqual(["library", "network", "hrplans", "financial"]);
    expect(menu[2]!.modules).toEqual(["admin", "org"]);
    expect(menu[3]!.modules).toEqual(["agents"]);
    expect(menu[4]!.modules).toEqual(["customize", "preview"]);
    expect(landingPath("developer")).toBe("/tests");
  });
});

describe("More group and access filtering", () => {
  it("a module opened through a per-user override appears under More", () => {
    const menu = menuForRole("manager", undefined, { "module:audit": true });
    expect(menu.find((g) => g.id === "more")?.modules).toContain("audit");
  });
  it("a module the user cannot open never appears", () => {
    const menu = menuForRole("manager", undefined, { "module:insights": false });
    expect(menu.flatMap((g) => g.modules)).not.toContain("insights");
    expect(menu.flatMap((g) => g.modules)).not.toContain("library");
  });
  it("hidden modules leave the menu but access is unchanged", () => {
    const nav: NavigationConfig = { manager: { groups: DEFAULT_MENUS.manager.groups, hidden: ["insights"] } };
    const menu = menuForRole("manager", nav);
    expect(menu.flatMap((g) => g.modules)).not.toContain("insights");
    expect(hasAccess("manager", "module:insights")).toBe(true);
  });
  it("disabled accounts see an empty menu", () => {
    expect(menuForRole("manager", undefined, {}, false)).toEqual([]);
  });
});

describe("Navigation editor validation", () => {
  it("accepts a valid custom menu", () => {
    const nav: NavigationConfig = { manager: { groups: [{ id: "start", title: "Begin", modules: ["home", "insights"] }], hidden: [] } };
    expect(navigationSchema.safeParse(nav).success).toBe(true);
    expect(navigationIssues(nav)).toEqual([]);
    expect(navigationPublishIssues(nav)).toEqual([]);
  });
  it("rejects unknown module ids", () => {
    const nav: NavigationConfig = { manager: { groups: [{ id: "x", title: "X", modules: ["nope"] }], hidden: [] } };
    expect(navigationIssues(nav).join(" ")).toContain('unknown module "nope"');
  });
  it("rejects modules the role cannot open by default", () => {
    const nav: NavigationConfig = { employee: { groups: [{ id: "x", title: "X", modules: ["myplan", "library"] }], hidden: [] } };
    expect(navigationIssues(nav).join(" ")).toContain('"library" is not available');
  });
  it("rejects duplicated modules and group titles over 30 characters", () => {
    const dup: NavigationConfig = { manager: { groups: [{ id: "a", title: "A", modules: ["home"] }, { id: "b", title: "B", modules: ["home"] }], hidden: [] } };
    expect(navigationIssues(dup).join(" ")).toContain("appears more than once");
    const long = { manager: { groups: [{ id: "a", title: "T".repeat(31), modules: ["home"] }], hidden: [] } };
    expect(navigationSchema.safeParse(long).success).toBe(false);
  });
  it("blocks publishing when a role has no visible module", () => {
    const nav: NavigationConfig = { hr: { groups: [{ id: "x", title: "X", modules: [] }], hidden: ["home", "hrplans", "library", "financial"] } };
    expect(navigationPublishIssues(nav).join(" ")).toContain("HR: the menu needs at least one visible module");
  });
  it("blocks publishing when developers hide App Customization", () => {
    const nav: NavigationConfig = { developer: { groups: [{ id: "x", title: "X", modules: ["tests"] }], hidden: ["customize"] } };
    expect(navigationPublishIssues(nav).join(" ")).toContain("App Customization must stay visible");
  });
  it("default module lists match each role's default access", () => {
    expect(defaultModules("employee")).toEqual(["myplan"]);
    expect(defaultModules("hr")).toEqual(["home", "library", "financial", "hrplans"]);
    expect(defaultModules("manager")).toContain("tests");
    expect(defaultModules("developer")).toContain("network");
  });
});
