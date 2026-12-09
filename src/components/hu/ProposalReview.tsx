import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { proposeBlock } from "@/lib/blocks.functions";
import { Pill } from "./kit";

type Review = Awaited<ReturnType<typeof proposeBlock>>;
export function ProposalReview({ review }: { review: Review }) {
  return <section className="space-y-4 border-t pt-4" aria-label="Proposal review result">
    <div className="font-semibold">{review.decision === "auto_approved" ? "✓ Automatically approved for trial" : review.decision === "auto_rejected" ? "Automatically rejected · previous HR / Dev decision" : "Pending HR / Dev review"}</div>
    {review.learning && <div className="text-sm text-muted-foreground">Similar HR / Dev decisions: {review.learning.reasons.map(r => <p key={r.block_id}>{review.similar.find(b => b.block_id === r.block_id)?.name ?? "Similar action"}{r.reason ? ` · ${r.reason}` : ""}</p>)}</div>}
    {review.reviewError && <p className="text-sm text-warning">The automatic comparison could not finish. HR / Dev will review this proposal.</p>}
    {review.capacityReached && <p className="text-sm text-muted-foreground">Activation is waiting for available capacity.</p>}
    {review.similar.map(b => <article key={b.block_id} className="space-y-2 rounded-xl border bg-card p-3">
      <div className="font-semibold">{b.name} <Pill tone={b.status === "active" ? "ok" : "warn"}>{b.status}</Pill></div>
      {b.status !== "active" && <p className="text-xs text-muted-foreground">{b.inactive_reason === "poor_performance" ? "Inactive due to poor performance" : b.inactive_reason === "manual" ? "Inactive by manual decision" : "Inactive · reason not recorded"}</p>}
      <p className="text-xs text-muted-foreground">{b.cycles} comparable 12-week plan observations · Mean change: {b.avg_delta === null ? "No data" : b.avg_delta.toFixed(2)}</p>
      <p className="text-xs text-muted-foreground">Observed across plans containing this action; not its isolated effect.</p>
      {b.points.length > 0 && <div className="h-40 w-full min-w-0" aria-label={`Historical performance for ${b.name}`}>
        <ResponsiveContainer width="100%" height="100%"><LineChart data={b.points.map(p => ({ ...p, date: p.date.slice(0, 10) }))}><CartesianGrid stroke="var(--border)" /><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip /><Line dataKey="delta" name="Observed change" stroke="var(--primary)" strokeWidth={2} /></LineChart></ResponsiveContainer>
      </div>}
      {b.scenario ? <><p className="text-xs font-semibold">Your team · illustrative scenario, not a prediction</p><div className="h-40 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><LineChart data={b.scenario}><XAxis dataKey="week" tick={{ fontSize: 10 }} /><YAxis domain={[1, 5]} /><Tooltip /><Line dataKey="score" name="Scenario mean" stroke="var(--primary)" strokeDasharray="5 5" strokeWidth={2} /></LineChart></ResponsiveContainer></div><p className="text-xs text-muted-foreground">Historical plan results are associated with this action. This scenario assumes the same change over 12 weeks.</p></> : <p className="text-xs text-muted-foreground">No reliable projection yet: at least 10 comparable observations and a visible team score are needed.</p>}
    </article>)}
  </section>;
}