import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, Label, Panel, Pill, Stat, money, signed } from "./kit";
import { HelpLabel } from "./Hint";
import { FINANCIAL_COPY, turnoverExplanation } from "@/lib/financial.rules";

const pctPts = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)} pts`);

/** Manager-facing estimated financial impact for their own team. Never shows salary, turnover or absence inputs. */
export function FinancialImpactPanel() {
  const q = useQuery({ queryKey: ["my-financial-impact"], queryFn: () => getMyFinancialImpact() });
  const [how, setHow] = useState(false);
  const impact = q.data?.impact;
  const a = q.data?.assumptions;

  return (
    <Panel className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>
          <HelpLabel help="Estimated from Gallup benchmarks and this team's change in engagement. Synthetic demo data.">Estimated financial impact</HelpLabel>
        </Label>
        {impact?.illustrative && (
          <Pill tone="warn" help="Fewer than 10 comparable cycles for at least one block. Treat as an example, not a measurement.">
            Illustrative
          </Pill>
        )}
      </div>

      {q.isLoading && <div className="mt-4 h-24 animate-pulse rounded-xl bg-muted" />}
      {q.isError && <Empty>Could not load the estimate.</Empty>}
      {impact?.status === "no_run" && <Empty>No estimate yet. HR or Dev can recalculate.</Empty>}
      {impact?.status === "suppressed" && <Empty>Hidden (n&lt;5)</Empty>}

      {impact?.status === "ok" && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="GrandMean change" value={signed(impact.grandMeanChange)} tone={(impact.grandMeanChange ?? 0) > 0 ? "up" : (impact.grandMeanChange ?? 0) < 0 ? "down" : "flat"} help="Change in the team's average Q12 score between baseline and the latest follow-up wave." />
            <Stat label="Actively Disengaged change" value={pctPts(impact.adPctChange)} tone={(impact.adPctChange ?? 0) < 0 ? "up" : (impact.adPctChange ?? 0) > 0 ? "down" : "flat"} help="Change in the share of the team that is actively disengaged, in percentage points. Lower is better." />
            <Stat label="Estimated impact per year" value={money(impact.totalImpact)} help="Estimated money recovered per year from lower disengagement, turnover and absenteeism, using Gallup benchmarks and this team's change in engagement." />
            <Stat label="Implementation cost per year" value={impact.implementationCost == null ? "Cost not set" : money(impact.implementationCost)} help="Annual plan time cost plus the annual AI budget. Plan time in the survey window is converted to a 12-month basis." />
            <Stat label="Net per year" value={impact.netImpact == null ? "—" : money(impact.netImpact)} tone={(impact.netImpact ?? 0) > 0 ? "up" : (impact.netImpact ?? 0) < 0 ? "down" : "flat"} help="Estimated annual impact minus annual implementation cost." />
            <Stat label="ROI" value={impact.roi == null ? "n/a" : `${(impact.roi * 100).toFixed(0)}%`} help="Net divided by implementation cost. n/a when cost is not set." />
          </div>
          <p className="mt-4 text-sm"><span className="font-semibold">{FINANCIAL_COPY.potentialLabel}:</span> {money(impact.potentialImpact)}</p>

          {(q.data?.plans.length ?? 0) > 0 && (
            <section className="mt-6">
              <h3 className="text-sm font-bold"><HelpLabel help="Annual plan time cost and estimated annual benefit credited to each plan's blocks. Follow-up pulses cost time but receive no credit. The team AI budget is not assigned to a plan.">Annual cost and benefit by plan</HelpLabel></h3>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                {q.data!.plans.map((p) => {
                  const max = Math.max(p.cost ?? 0, p.benefit, 1);
                  return (
                    <article key={p.planId} className="rounded-2xl border bg-background p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="font-display text-base font-bold">Plan #{p.number}{p.focus && <span className="ml-2 text-xs font-semibold text-muted-foreground">{p.focus}</span>}</div>
                        <div className={`font-display text-lg font-bold tabular-nums ${(p.net ?? 0) > 0 ? "text-success" : (p.net ?? 0) < 0 ? "text-destructive" : "text-muted-foreground"}`}>{p.net == null ? "—" : `${p.net > 0 ? "+" : ""}${money(p.net)}`}</div>
                      </div>
                      <div className="mt-3 space-y-1.5 text-xs">
                        <div className="flex items-center gap-2"><span className="w-14 text-muted-foreground">Benefit</span><div className="h-2 flex-1 rounded-full bg-muted"><div className="h-2 rounded-full bg-success" style={{ width: `${(p.benefit / max) * 100}%` }} /></div><span className="w-20 text-right tabular-nums">{money(p.benefit)}</span></div>
                        <div className="flex items-center gap-2"><span className="w-14 text-muted-foreground">Cost</span><div className="h-2 flex-1 rounded-full bg-muted"><div className="h-2 rounded-full bg-destructive/70" style={{ width: `${((p.cost ?? 0) / max) * 100}%` }} /></div><span className="w-20 text-right tabular-nums">{p.cost == null ? "Unknown" : money(p.cost)}</span></div>
                      </div>
                      <table className="mt-3 w-full text-xs">
                        <thead><tr className="border-b text-left text-muted-foreground"><th className="py-1.5">Block</th><th className="text-right">Hours</th><th className="text-right">Cost</th><th className="text-right">Benefit</th></tr></thead>
                        <tbody>{p.blocks.map((b, i) => (
                          <tr key={i} className="border-b last:border-0">
                            <td className="py-1.5"><span className="font-mono font-semibold">{b.blockId}</span> <span className="text-muted-foreground">{b.name}</span></td>
                            <td className="text-right tabular-nums">{b.hours == null ? "—" : b.hours.toFixed(1)}</td>
                            <td className="text-right tabular-nums">{b.cost == null ? "Unknown" : money(b.cost)}</td>
                            <td className="text-right tabular-nums">{b.credited ? money(b.benefit) : <span className="text-muted-foreground">{b.blockId.startsWith("FUP") ? "Measures only" : "No credit"}</span>}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                      <div className="mt-2 text-right text-[11px] text-muted-foreground">ROI {p.roi == null ? "n/a" : `${(p.roi * 100).toFixed(0)}%`}</div>
                    </article>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Plan costs and benefits below are per year. The AI budget is included once in team totals, not assigned to a plan. Cost is planned team time valued at average pay. A block used in two plans splits its benefit credit.</p>
            </section>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Estimated from Gallup benchmarks and this team's change in engagement on synthetic data. Only {impact.measuredItems.join(", ") || "no item"} was re-measured after baseline; the other {12 - impact.measuredItems.length} items are carried from baseline.
            </p>
            <Button variant="outline" size="sm" help="Open a plain-language explanation of the formula and the coefficients used." onClick={() => setHow(true)}><Calculator /> How is this calculated?</Button>
          </div>
        </>
      )}

      <Dialog open={how} onOpenChange={setHow}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>How is this calculated?</DialogTitle></DialogHeader>
          {a && (
            <div className="space-y-3 text-sm leading-relaxed">
              <p>Each person's answers place them in a category: Engaged, Not Engaged or Actively Disengaged. We compare the team's mix at baseline with the latest follow-up.</p>
              <p><b>Disengagement cost.</b> Each Actively Disengaged person is estimated to cost <b>{Math.round(a.ad_coef * 100)}% of salary</b> in lost productivity (an estimate attributed to Gallup). The drop in that cost is the first source of recovered money.</p>
              <p><b>Turnover.</b> {turnoverExplanation(a)} We scale that gap by how far the team moved between the bottom quartile (mean {a.gm_bottom}) and the top quartile (mean {a.gm_top}), then value each avoided exit at {Math.round(a.replacement_multiplier * 100)}% of annual pay.</p>
              <p><b>Absenteeism.</b> The same meta-analysis links top-quartile engagement to <b>{Math.round(a.absence_gap * 100)}% lower absenteeism</b>, scaled the same way and valued per working day ({a.working_days} days per year).{!a.include_turnover_absence && " Turnover and absenteeism are currently turned off, so only the disengagement cost is counted."}</p>
              <p><b>Credit per block.</b> Blocks are credited in proportion to the improvement of the Q12 area their plan targets. Follow-up pulse (FUP) blocks measure; they get no credit.</p>
              <p><b>Costs per year.</b> Plan time cost equals sessions times minutes per session, divided by sixty, times the people participating, times the hourly value of their time and the labor multiplier, plus materials. One-on-one sessions count both manager and member time; meetings include the manager; individual tasks count members; manager tasks count only the manager. Program overhead is added once per team cycle when configured.</p>
              <p><b>Annual formula.</b> Annual plan time cost = plan time cost in the baseline to follow-up window x 12 / window months. Annual AI budget = ${a.ai_cost_per_team_month.toFixed(2)} x 12 = {money(a.ai_cost_per_team_month * 12)}. Implementation cost per year = annual plan time cost + annual AI budget. These are planned time estimates, not tracked hours.</p>
              <p><b>Top-quartile potential.</b> Turnover and absence savings are recalculated with a full engagement improvement share of 100%, using the same team inputs and Gallup gaps.</p>
              <p className="text-xs text-muted-foreground">All figures are deterministic estimates on synthetic demo data. They never affect block ranking, selection, maturity or trials.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
