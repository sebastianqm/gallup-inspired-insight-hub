import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { teamsQ } from "@/lib/queries";
import { analystPortrait } from "@/lib/analyst-portrait";
import { cn } from "@/lib/utils";

export function useAnalyst() {
  const { teamId, role } = useApp();
  const { data: teams } = useQuery(teamsQ);
  return analystPortrait(teams?.find(t => t.team_id === teamId)?.department, role);
}

export function AnalystPortrait({ className, label = true }: { className?: string; label?: boolean }) {
  const portrait = useAnalyst();
  return <span className="inline-flex shrink-0 items-center gap-2">
    <img src={portrait.src} alt={portrait.alt} width={512} height={512} loading="lazy" className={cn("size-8 shrink-0 rounded-full border-2 border-primary object-cover", className)} />
    {label && <span className="text-xs font-semibold">{portrait.name} · AI analyst</span>}
  </span>;
}

/** Typing indicator shown with the portrait while a greeting or answer is being written. */
export function TypingWithFace({ face }: { face: React.ReactNode }) {
  return <div className="mr-4 flex items-center gap-2 px-3 py-2" role="status" aria-label="Typing">
    {face}
    <span className="flex gap-1 rounded-full bg-muted px-3 py-2">{[0, 150, 300].map(d => <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${d}ms` }} />)}</span>
  </div>;
}
