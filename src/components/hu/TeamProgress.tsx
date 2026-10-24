import { useQuery } from "@tanstack/react-query";
import { Eye, Users } from "lucide-react";
import { getTeamPlanProgress } from "@/lib/team.functions";
import { Label, Meter, Pill } from "./kit";

export const teamProgressQ = { queryKey: ["team-progress"], queryFn: () => getTeamPlanProgress(), refetchInterval: 30000 };

export function MemberCount({ planId }: { planId: string }) {
  const { data } = useQuery(teamProgressQ);
  const p = data?.plans[planId];
  const n = p?.members ?? data?.teamSize;
  if (n === undefined) return null;
  return <Pill help="Action plans are for the whole team. Everyone on your team takes part."><Users className="mr-1 inline size-3" />{n} employees in this plan</Pill>;
}

export function TeamProgress({ planId }: { planId: string }) {
  const { data, isLoading } = useQuery(teamProgressQ);
  const p = data?.plans[planId];
  if (isLoading) return <p className="mt-4 text-sm text-muted-foreground">Loading team progress…</p>;
  if (!p) return null;
  const pct = (v: number) => Math.round(v * 100);
  return (
    <div className="mt-5 rounded-2xl border bg-background/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Team progress</Label>
        <div className="flex flex-wrap gap-2">
          <Pill><Users className="mr-1 inline size-3" />{p.members} employees in this plan</Pill>
          <Pill tone="ok" help="Team members who have opened their activities."><Eye className="mr-1 inline size-3" />{p.viewed}/{p.members} viewed</Pill>
        </div>
      </div>
      {p.startsAt && <p className="mt-2 text-xs text-muted-foreground">Starts for everyone at {new Date(p.startsAt).toLocaleString()} — or as soon as a team member opens it.</p>}
      <div className="mt-3 flex items-center gap-3"><div className="flex-1"><Meter value={pct(p.teamProgress)} /></div><span className="text-sm font-bold tabular-nums">{pct(p.teamProgress)}%</span></div>
      <table className="mt-4 w-full text-sm">
        <thead><tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground"><th className="py-2">Team member</th><th>Viewed</th><th className="text-right">Activities</th><th className="w-1/3 pl-4">Progress</th></tr></thead>
        <tbody>
          {p.rows.map(r => (
            <tr key={r.employeeId} className="border-b last:border-0">
              <td className="py-2"><div className="font-semibold">{r.name ?? r.employeeId}</div><div className="text-xs text-muted-foreground">{r.role}</div></td>
              <td>{r.viewedAt ? <Pill tone="ok">{new Date(r.viewedAt).toLocaleDateString()}</Pill> : <Pill>not yet</Pill>}</td>
              <td className="text-right tabular-nums">{r.completed}/{p.total}</td>
              <td className="pl-4"><div className="flex items-center gap-2"><div className="flex-1"><Meter value={pct(r.progress)} tone="lavender" /></div><span className="w-9 text-right text-xs tabular-nums">{pct(r.progress)}%</span></div></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted-foreground">Progress shows participation in plan activities. Individual survey answers stay private.</p>
    </div>
  );
}
