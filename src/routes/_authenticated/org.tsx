import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Building2, MapPin, Users } from "lucide-react";
import { teamsQ } from "@/lib/queries";
import { useApp } from "@/lib/app-state";
import { PageTitle, Pill } from "@/components/hu/kit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/org")({
  loader: ({ context }) => context.queryClient.ensureQueryData(teamsQ),
  head: () => ({ meta: [{ title: "Organization — HuddleUp" }, { name: "description", content: "See where each team and manager sits in the organization." }, { property: "og:title", content: "Organization — HuddleUp" }, { property: "og:description", content: "Interactive organization chart of teams and managers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: OrgPage,
});

function OrgPage() {
  const { data: teams } = useSuspenseQuery(teamsQ);
  const { teamId } = useApp();
  const company = teams[0]?.company ?? "Organization";
  const depts = [...new Set(teams.map(t => t.department ?? "Other"))].sort();
  const total = teams.reduce((a, t) => a + t.headcount, 0);
  return <div>
    <PageTitle title="Organization" right={<Pill tone="soft">{teams.length} teams · {total} people</Pill>} />
    <p className="mb-8 max-w-2xl text-muted-foreground">Where every team sits. Your team is highlighted. Teams with fewer than 5 people keep their results hidden for privacy.</p>
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-3 rounded-2xl bg-primary px-6 py-4 text-primary-foreground"><Building2 /><span className="font-display text-lg font-bold">{company}</span></div>
      <div className="h-8 w-px bg-border" />
      <div className="grid w-full gap-6 border-t pt-8 sm:grid-cols-2 lg:grid-cols-3">
        {depts.map(d => <div key={d} className="rounded-3xl border bg-card p-5">
          <h2 className="mb-4 font-display text-lg font-bold">{d}</h2>
          <div className="space-y-3">{teams.filter(t => (t.department ?? "Other") === d).map(t => {
            const mine = t.team_id === teamId;
            return <div key={t.team_id} className={cn("rounded-2xl border p-4", mine ? "border-primary bg-mint text-mint-foreground" : "bg-background")}>
              <div className="flex items-start justify-between gap-2"><div className="font-bold">{t.name}</div>{mine && <Pill tone="ok">Your team</Pill>}</div>
              <div className="mt-1 text-sm">{t.manager_name}</div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><Users className="size-3" />{t.headcount}{t.headcount < 5 && " · results hidden"}</span>{t.location && <span className="flex items-center gap-1"><MapPin className="size-3" />{t.location}</span>}</div>
            </div>;
          })}</div>
        </div>)}
      </div>
    </div>
  </div>;
}
