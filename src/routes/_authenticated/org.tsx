import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Briefcase, Building2, ChevronRight, Laptop, MapPin, UserRound, Users } from "lucide-react";
import { teamsQ } from "@/lib/queries";
import { useApp } from "@/lib/app-state";
import { getTeamStructure } from "@/lib/org.functions";
import { PageTitle, Pill } from "@/components/hu/kit";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/org")({
  loader: ({ context }) => context.queryClient.ensureQueryData(teamsQ),
  head: () => ({ meta: [{ title: "Organization — HuddleUp" }, { name: "description", content: "See where each team and manager sits in the organization." }, { property: "og:title", content: "Organization — HuddleUp" }, { property: "og:description", content: "Interactive organization chart of teams and managers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: OrgPage,
});

function OrgPage() {
  const { data: teams } = useSuspenseQuery(teamsQ);
  const { teamId, role } = useApp();
  const isDev = role === "Developer";
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const company = teams[0]?.company ?? "Organization";
  const depts = [...new Set(teams.map(t => t.department ?? "Other"))].sort();
  const total = teams.reduce((a, t) => a + t.headcount, 0);
  const canOpen = (id: string) => isDev || id === teamId;
  return <div>
    <PageTitle title="Organization" right={<Pill tone="soft">{teams.length} teams · {total} people</Pill>} />
    <p className="mb-8 max-w-2xl text-muted-foreground">{isDev ? "Click any manager to see their team structure." : "Where every team sits. Click your name to see your team structure."} Teams with fewer than 5 people keep their results hidden for privacy.</p>
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-3 rounded-2xl bg-primary px-6 py-4 text-primary-foreground"><Building2 /><span className="font-display text-lg font-bold">{company}</span></div>
      <div className="h-8 w-px bg-border" />
      <div className="grid w-full gap-6 border-t pt-8 sm:grid-cols-2 lg:grid-cols-3">
        {depts.map(d => <div key={d} className="rounded-3xl border bg-card p-5">
          <h2 className="mb-4 font-display text-lg font-bold">{d}</h2>
          <div className="space-y-3">{teams.filter(t => (t.department ?? "Other") === d).map(t => {
            const mine = t.team_id === teamId && !isDev;
            const clickable = canOpen(t.team_id);
            const body = <>
              <div className="flex items-start justify-between gap-2"><div className="font-bold">{t.name}</div>{mine && <Pill tone="ok">Your team</Pill>}</div>
              <div className={cn("mt-1 flex items-center gap-1 text-sm", clickable && "font-semibold underline-offset-4 group-hover:underline")}>{t.manager_name}{clickable && <ChevronRight className="size-3.5" />}</div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Users className="size-3" />{t.headcount}{t.headcount < 5 && " · results hidden"}</span>{t.location && <span className="flex items-center gap-1"><MapPin className="size-3" />{t.location}</span>}</div>
            </>;
            const cls = cn("w-full rounded-2xl border p-4 text-left", mine ? "border-primary bg-mint text-mint-foreground" : "bg-background");
            return clickable
              ? <button key={t.team_id} onClick={() => setOpenTeam(t.team_id)} className={cn(cls, "group transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")} aria-label={`See ${t.manager_name}'s team`}>{body}</button>
              : <div key={t.team_id} className={cls}>{body}</div>;
          })}</div>
        </div>)}
      </div>
    </div>
    <Sheet open={!!openTeam} onOpenChange={o => !o && setOpenTeam(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">{openTeam && <TeamStructure teamId={openTeam} />}</SheetContent>
    </Sheet>
  </div>;
}

function TeamStructure({ teamId }: { teamId: string }) {
  const q = useQuery({ queryKey: ["team-structure", teamId], queryFn: () => getTeamStructure({ data: { teamId } }) });
  if (q.isLoading) return <div className="h-60 animate-pulse rounded-2xl bg-muted/60" />;
  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (!q.data) return null;
  const { team, members } = q.data;
  const remote = members.filter(m => m.workMode?.toLowerCase().includes("remote")).length;
  return <div>
    <SheetHeader className="items-center text-center">
      <div className="grid size-16 place-items-center rounded-full bg-primary text-primary-foreground"><UserRound className="size-8" /></div>
      <SheetTitle className="font-display text-2xl">{team.manager_name}</SheetTitle>
      <SheetDescription>Manager · {team.name}{team.location ? ` · ${team.location}` : ""}</SheetDescription>
    </SheetHeader>
    <div className="mt-5 grid grid-cols-3 gap-2 text-center">
      <div className="rounded-2xl bg-mint p-3 text-mint-foreground"><div className="font-display text-xl font-bold">{members.length}</div><div className="text-[11px] font-semibold">Direct reports</div></div>
      <div className="rounded-2xl bg-lavender p-3 text-lavender-foreground"><div className="font-display text-xl font-bold">{new Set(members.map(m => m.role)).size}</div><div className="text-[11px] font-semibold">Roles</div></div>
      <div className="rounded-2xl bg-peach p-3 text-peach-foreground"><div className="font-display text-xl font-bold">{remote}</div><div className="text-[11px] font-semibold">Remote</div></div>
    </div>
    <div className="relative mt-6 flex justify-center"><div className="h-6 w-px bg-border" /></div>
    <ul className="space-y-2 border-l-2 border-muted pl-4">
      {members.map(m => (
        <li key={m.employeeId} className="relative flex items-center gap-3 rounded-2xl border bg-card p-3">
          <span className="absolute -left-[18px] top-1/2 h-px w-4 bg-border" />
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold uppercase">{m.name ? m.name.split(" ").map(w => w[0]).join("").slice(0, 2) : m.employeeId.slice(-2)}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">{m.name ?? `Team member ${m.employeeId.replace(/^E0*/, "#")}`}</div>
            <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Briefcase className="size-3" />{m.role}</span>
              <span>{m.tenure}</span>
              {m.workMode && <span className="inline-flex items-center gap-1"><Laptop className="size-3" />{m.workMode}</span>}
            </div>
          </div>
          {m.hasAccount && <Pill tone="ok">App user</Pill>}
        </li>
      ))}
    </ul>
    <p className="mt-4 text-xs text-muted-foreground">Roster only. Individual survey answers are never shown.</p>
  </div>;
}
