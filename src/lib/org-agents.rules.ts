// Pure rules for the AI support cards on /org. Visual only: personas never change routing, permissions or data access.
import { coachPortrait } from "./coach-portrait";
import { analystPortrait } from "./analyst-portrait";

export type OrgAgentCard = { kind: "coach" | "analyst"; department: string; name: string; src: string; alt: string; label: string; clickable: boolean };

/** Two cards per department, always using that department's real persona (also for developers). */
export function orgAgentCards(department: string, viewer: { isDev: boolean; ownDepartment: string | null }): OrgAgentCard[] {
  const own = !viewer.isDev && viewer.ownDepartment === department;
  const clickable = viewer.isDev || own;
  const c = coachPortrait(department, "Manager"), a = analystPortrait(department, "Manager");
  return [
    { kind: "coach", department, name: c.name, src: c.src, alt: c.alt, label: own ? "Your coach" : "AI coach", clickable },
    { kind: "analyst", department, name: a.name, src: a.src, alt: a.alt, label: own ? "Your analyst" : "AI analyst", clickable },
  ];
}

/** People exclude AI agents. */
export const orgSummary = (teams: { headcount: number }[]) => `${teams.length} teams · ${teams.reduce((n, t) => n + t.headcount, 0)} people · 2 AI agents`;

/** Agents managers never talk to directly; shown only to developers. */
export const behindTheScenes = (isDev: boolean) => isDev ? ["Orchestrator", "Data agent", "Evidence agent", "Block agent"] : [];
