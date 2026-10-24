import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { getMyFinancialImpact } from "@/lib/financial.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, Label, Panel, Pill, Stat, money, signed } from "./kit";
import { HelpLabel } from "./Hint";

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
          <HelpLabel help="A deterministic estimate of money recovered when engagement improves. Associations on synthetic data, not proof of cause.">Estimated financial impact</HelpLabel>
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
            <Stat label="Estimated impact" value={money(impact.totalImpact)} help="Estimated money recovered from lower disengagement, turnover and absenteeism. An association, not proof of cause." />
            <Stat label="Implementation cost" value={impact.implementationCost == null ? "Cost not set" : money(impact.implementationCost)} help="Cost of every block in the plan, including follow-up pulses. Computed from time spent using HR/Dev cost drivers." />
            <Stat label="Net" value={impact.netImpact == null ? "—" : money(impact.netImpact)} tone={(impact.netImpact ?? 0) > 0 ? "up" : (impact.netImpact ?? 0) < 0 ? "down" : "flat"} help="Estimated impact minus implementation cost." />
            <Stat label="ROI" value={impact.roi == null ? "n/a" : `${(impact.roi * 100).toFixed(0)}%`} help="Net divided by implementation cost. n/a when cost is not set." />
          </div>

          {(q.data?.timeInvested.length ?? 0) > 0 && <section className="mt-5"><h3 className="text-sm font-bold">Time invested</h3><table className="mt-2 w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2">Block</th><th className="text-right">People-hours</th><th className="text-right">Cost</th></tr></thead><tbody>{q.data?.timeInvested.map((l, i) => <tr key={i} className="border-b"><td className="py-2">{l.label}</td><td className="text-right tabular-nums">{l.hours == null ? "—" : l.hours.toFixed(2)}</td><td className="text-right tabular-nums">{l.cost == null ? "Unknown" : money(l.cost)}</td></tr>)}</tbody></table><p className="mt-2 text-xs text-muted-foreground">Cost is the time your team and you spent, valued at the team's average pay.</p></section>}
          {impact.attribution.length > 0 && (
            <table className="mt-5 w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2">Block</th><th>Name</th><th className="text-right">Attributed impact</th>
                </tr>
              </thead>
              <tbody>
                {impact.attribution.filter((r) => !r.unattributed).map((r) => (
                  <tr key={r.blockId} className="border-b last:border-0">
                    <td className="py-2 font-mono font-semibold">{r.blockId}</td>
                    <td>{r.blockName ?? "—"}</td>
                    <td className="text-right tabular-nums">{money(r.impact)}</td>
                  </tr>
                ))}
                {impact.attribution.some((r) => r.unattributed) && (
                  <tr className="border-b last:border-0 text-muted-foreground">
                    <td className="py-2 font-semibold">Unattributed</td>
                    <td><HelpLabel help="Impact not credited to any specific block. Follow-up pulse blocks never receive credit.">Not linked to a block</HelpLabel></td>
                    <td className="text-right tabular-nums">{money(impact.attribution.find((r) => r.unattributed)?.impact ?? 0)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Estimated with Gallup coefficients on synthetic data. Associations, not proof of cause. Only {impact.measuredItems.join(", ") || "no item"} was re-measured after baseline; the other {12 - impact.measuredItems.length} items are carried from baseline.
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
              <p><b>Turnover.</b> Gallup's meta-analysis links top-quartile engagement to <b>{Math.round(a.turnover_gap_high * 100)}% less turnover</b> in low-turnover organizations and <b>{Math.round(a.turnover_gap_low * 100)}%</b> in high-turnover ones. We scale that gap by how far the team moved between the bottom quartile (mean {a.gm_bottom}) and the top quartile (mean {a.gm_top}), then value each avoided exit at {Math.round(a.replacement_multiplier * 100)}% of salary.</p>
              <p><b>Absenteeism.</b> The same meta-analysis links top-quartile engagement to <b>{Math.round(a.absence_gap * 100)}% lower absenteeism</b>, scaled the same way and valued per working day ({a.working_days} days per year).{!a.include_turnover_absence && " Turnover and absenteeism are currently turned off, so only the disengagement cost is counted."}</p>
              <p><b>Credit per block.</b> Blocks are credited in proportion to the improvement of the Q12 area their plan targets. Follow-up pulse (FUP) blocks measure; they get no credit.</p>
              <p><b>Costs.</b> Cost equals the number of sessions times minutes per session, divided by sixty, times the people participating, times the hourly value of their time and the labor multiplier, plus materials. One-on-one sessions count both manager and member time; meetings include the manager; individual tasks count members; manager tasks count only the manager. Program overhead is added once per team cycle when configured. These are planned time estimates, not tracked hours.</p>
              <p className="text-xs text-muted-foreground">All figures are deterministic estimates on synthetic demo data. They never affect block ranking, selection, maturity or trials.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
