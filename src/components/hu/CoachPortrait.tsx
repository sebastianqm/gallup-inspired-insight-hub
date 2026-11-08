import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { teamsQ } from "@/lib/queries";
import { coachPortrait } from "@/lib/coach-portrait";
import { cn } from "@/lib/utils";

export function CoachPortrait({ className, label = true }: { className?: string; label?: boolean }) {
  const { teamId, role } = useApp();
  const { data: teams } = useQuery(teamsQ);
  const team = teams?.find(t => t.team_id === teamId);
  const portrait = coachPortrait(team?.department, role);
  return <span className="inline-flex shrink-0 items-center gap-2">
    <img src={portrait.src} alt={portrait.alt} width={512} height={512} loading="lazy" className={cn("size-8 shrink-0 rounded-full border-2 border-primary object-cover", className)} />
    {label && <span className="text-xs font-semibold">{portrait.name} · AI coach</span>}
  </span>;
}