import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { getFinancialImpactAdmin, recalculateFinancialImpact, saveBlockCost, saveFinanceAssumptions, saveTeamFinancials } from "@/lib/financial.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, Label, Panel, Pill, Stat, fmt, money, signed } from "./kit";
import { HelpLabel } from "./Hint";

type AdminData = Awaited<ReturnType<typeof getFinancialImpactAdmin>>;
const time = (v: string | null) => (v ? new Date(v).toLocaleString() : "—");
const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(0)}%`);

/** HR/Dev financial impact administration. Figures never feed ranking, selection, maturity or trials. */
export function FinancialAdmin({ blocks }: { blocks: { block_id: string; name: string }[] }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["financial-admin"], queryFn: () => getFinancialImpactAdmin() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["financial-admin"] });
  const recalc = useMutation({
    mutationFn: (teamId?: string) => recalculateFinancialImpact({ data: teamId ? { teamId } : {} }),
    onSuccess: () => { void refresh(); toast.success("Recalculated. Validators and trace recorded."); },
    onError: (e) => toast.error(e.message),
  });
  const d = q.data;

  return (
    <div className="space-y-8">
      {q.isLoading && <div className="h-40 animate-pulse rounded-xl bg-muted" />}
      {q.isError && <Empty>Could not load financial data: {q.error.message}</Empty>}
      {d && (
        <>
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold"><HelpLabel help="Sum over each team's latest run. Teams hidden for privacy (n<5) are excluded. Estimates only; they never affect ranking or selection.">Organization totals</HelpLabel></h2>
              <Button variant="outline" disabled={recalc.isPending} help="Recalculate every team with the current assumptions, costs and survey waves." onClick={() => recalc.mutate(undefined)}><RefreshCw /> {recalc.isPending ? "Recalculating…" : "Recalculate all"}</Button>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Employees covered" value={String(d.org.employeesCovered)} help="Headcount of non-suppressed teams with a latest run." />
              <Stat label="Lens A recovered" value={money(d.org.lensA)} help="Recovered disengagement cost (34% of salary per actively disengaged person, Gallup estimate)." />
              <Stat label="Turnover savings" value={money(d.org.turnoverSavings)} help="Avoided replacement cost from lower expected turnover." />
              <Stat label="Absenteeism savings" value={money(d.org.absenceSavings)} help="Value of avoided absence days." />
              <Stat label="Total estimated impact" value={money(d.org.total)} />
              <Stat label="Implementation cost" value={money(d.org.implementationCost)} />
              <Stat label="Net" value={money(d.org.net)} tone={d.org.net > 0 ? "up" : d.org.net < 0 ? "down" : "flat"} />
              <Stat label="ROI" value={d.org.roi == null ? "n/a" : pct(d.org.roi)} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-bold">By team</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>{["Team", "n", "GM change", "AD change", "Total", "Cost", "Net", "ROI", "Flags", "Last run", ""].map((h, i) => <th key={i} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {d.teams.map((t) => (
                    <tr key={t.team_id} className="border-b">
                      <td className="px-2 py-2 font-semibold">{t.name}</td>
                      <td className="px-2 py-2 tabular-nums">{t.n ?? "—"}</td>
                      <td className="px-2 py-2 tabular-nums">{signed(t.grand_mean_change)}</td>
                      <td className="px-2 py-2 tabular-nums">{t.ad_pct_change == null ? "—" : `${(t.ad_pct_change * 100).toFixed(1)} pts`}</td>
                      <td className="px-2 py-2 tabular-nums">{t.suppressed ? "—" : money(t.total_impact)}</td>
                      <td className="px-2 py-2 tabular-nums">{t.suppressed ? "—" : t.implementation_cost == null ? "Cost not set" : money(t.implementation_cost)}</td>
                      <td className="px-2 py-2 tabular-nums">{t.suppressed ? "—" : money(t.net_impact)}</td>
                      <td className="px-2 py-2 tabular-nums">{t.roi == null ? "n/a" : pct(t.roi)}</td>
                      <td className="px-2 py-2">
                        {t.suppressed && <Pill tone="bad" help="Fewer than 5 respondents. Hidden to protect privacy.">Suppressed</Pill>}
                        {t.illustrative && !t.suppressed && <Pill tone="warn" help="Fewer than 10 comparable cycles for at least one credited block. Treat as an example, not a measurement.">Illustrative</Pill>}
                      </td>
                      <td className="px-2 py-2 text-xs text-muted-foreground">{time(t.last_run)}</td>
                      <td className="px-2 py-2"><Button size="sm" variant="outline" disabled={recalc.isPending} help="Recalculate only this team with the latest waves and current inputs." onClick={() => recalc.mutate(t.team_id)}><RefreshCw /> Recalculate</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <TeamFinancialsEditor rows={d.teamFinancials} teams={d.teams} onSaved={refresh} />
          <BlockCostsEditor blocks={blocks} costs={d.blockCosts} onSaved={refresh} />
          <AssumptionsEditor assumptions={d.assumptions} history={d.history} onSaved={refresh} />

          <section>
            <h2 className="mb-3 text-xl font-bold"><HelpLabel help="Three lowest company means at the baseline wave (W0), non-suppressed teams only.">Weakest Q12 items at baseline</HelpLabel></h2>
            <div className="flex flex-wrap gap-3">
              {d.weakestItems.map((w) => (
                <Panel key={w.item_id} className="!p-4"><div className="font-mono text-xs font-semibold text-primary">{w.item_id}</div><div className="text-2xl font-bold tabular-nums">{fmt(w.mean, 2)}</div><div className="text-xs text-muted-foreground">{w.teams} teams</div></Panel>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function TeamFinancialsEditor({ rows, teams, onSaved }: { rows: AdminData["teamFinancials"]; teams: AdminData["teams"]; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: (v: { team_id: string; avg_salary: number; annual_turnover: number; absence_days_per_employee: number; revenue_per_employee: number | null }) => saveTeamFinancials({ data: v }),
    onSuccess: () => { onSaved(); toast.success("Saved and team recalculated."); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section>
      <h2 className="mb-1 text-xl font-bold"><HelpLabel help="Synthetic demo inputs per team. Salary must be positive, turnover between 0% and 100%, absence days zero or more.">Team financial inputs</HelpLabel></h2>
      <p className="mb-3 text-xs text-muted-foreground">Synthetic demo data. Not real salaries. Saving recalculates that team.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs text-muted-foreground">
            <tr>{["Team", "Avg salary", "Annual turnover %", "Absence days / person", "Revenue / employee (optional)", ""].map((h, i) => <th key={i} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {teams.map((t) => <TeamFinRow key={t.team_id} team={t} row={rows.find((r) => r.team_id === t.team_id) ?? null} saving={save.isPending} onSave={(v) => save.mutate(v)} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TeamFinRow({ team, row, saving, onSave }: { team: AdminData["teams"][number]; row: AdminData["teamFinancials"][number] | null; saving: boolean; onSave: (v: { team_id: string; avg_salary: number; annual_turnover: number; absence_days_per_employee: number; revenue_per_employee: number | null }) => void }) {
  const [salary, setSalary] = useState(row ? String(row.avg_salary) : "");
  const [turnover, setTurnover] = useState(row ? String(Number(row.annual_turnover) * 100) : "");
  const [absence, setAbsence] = useState(row ? String(row.absence_days_per_employee) : "");
  const [revenue, setRevenue] = useState(row?.revenue_per_employee != null ? String(row.revenue_per_employee) : "");
  return (
    <tr className="border-b">
      <td className="px-2 py-2 font-semibold">{team.name}</td>
      <td className="px-2 py-2"><Input aria-label={`Avg salary ${team.team_id}`} type="number" min={1} className="w-28" value={salary} onChange={(e) => setSalary(e.target.value)} /></td>
      <td className="px-2 py-2"><Input aria-label={`Turnover ${team.team_id}`} type="number" min={0} max={100} className="w-20" value={turnover} onChange={(e) => setTurnover(e.target.value)} /></td>
      <td className="px-2 py-2"><Input aria-label={`Absence ${team.team_id}`} type="number" min={0} className="w-20" value={absence} onChange={(e) => setAbsence(e.target.value)} /></td>
      <td className="px-2 py-2"><Input aria-label={`Revenue ${team.team_id}`} type="number" min={0} className="w-28" placeholder="optional" value={revenue} onChange={(e) => setRevenue(e.target.value)} /></td>
      <td className="px-2 py-2"><Button size="sm" variant="outline" disabled={saving} help="Validate, save and recalculate this team." onClick={() => onSave({ team_id: team.team_id, avg_salary: Number(salary), annual_turnover: Number(turnover) / 100, absence_days_per_employee: Number(absence), revenue_per_employee: revenue === "" ? null : Number(revenue) })}><Save /> Save</Button></td>
    </tr>
  );
}

function BlockCostsEditor({ blocks, costs, onSaved }: { blocks: { block_id: string; name: string }[]; costs: AdminData["blockCosts"]; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: (v: { block_id: string; cost_per_team: number | null }) => saveBlockCost({ data: v }),
    onSuccess: () => { onSaved(); toast.success("Cost saved. All teams recalculated."); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section>
      <h2 className="mb-1 text-xl font-bold"><HelpLabel help="Cost per team cycle for each block. Empty means not set: any plan using the block reports Cost not set. Saving recalculates all teams.">Block costs</HelpLabel></h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {blocks.map((b) => <BlockCostRow key={b.block_id} block={b} cost={costs[b.block_id] ?? null} saving={save.isPending} onSave={(c) => save.mutate({ block_id: b.block_id, cost_per_team: c })} />)}
      </div>
    </section>
  );
}

function BlockCostRow({ block, cost, saving, onSave }: { block: { block_id: string; name: string }; cost: number | null; saving: boolean; onSave: (cost: number | null) => void }) {
  const [v, setV] = useState(cost == null ? "" : String(cost));
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2">
      <span className="min-w-0 flex-1 truncate text-sm"><span className="font-mono text-xs font-semibold text-primary">{block.block_id}</span> {block.name}</span>
      <Input aria-label={`Cost ${block.block_id}`} type="number" min={0} className="w-24" placeholder="not set" value={v} onChange={(e) => setV(e.target.value)} />
      <Button size="sm" variant="ghost" disabled={saving} aria-label={`Save cost ${block.block_id}`} onClick={() => onSave(v === "" ? null : Number(v))}><Save /></Button>
    </div>
  );
}

const ASSUMPTION_FIELDS: { key: string; label: string; note: string; placeholder?: boolean; pct?: boolean }[] = [
  { key: "ad_coef", label: "Actively disengaged cost (% of salary)", note: "Gallup estimate: 34% of salary per actively disengaged employee.", pct: true },
  { key: "ne_coef", label: "Not engaged cost (% of salary)", note: "No published Gallup figure; kept at 0 for the most conservative view.", pct: true },
  { key: "engaged_cutoff", label: "Engaged cutoff (mean)", note: "GrandMean at or above which a person counts as Engaged." },
  { key: "ad_cutoff", label: "Actively disengaged cutoff (mean)", note: "GrandMean below which a person counts as Actively Disengaged." },
  { key: "turnover_gap_high", label: "Turnover gap · high-turnover orgs", note: "Gallup meta-analysis: 51% less turnover in high-turnover organizations.", pct: true },
  { key: "turnover_gap_low", label: "Turnover gap · low-turnover orgs", note: "Gallup meta-analysis: 21% less turnover in low-turnover organizations.", pct: true },
  { key: "turnover_split", label: "High/low turnover threshold", note: "Team annual turnover above this share uses the high-turnover gap.", pct: true },
  { key: "absence_gap", label: "Absenteeism gap", note: "Gallup meta-analysis: 78% lower absenteeism in top-quartile teams.", pct: true },
  { key: "productivity_gap", label: "Productivity gap (reference only)", note: "Gallup meta-analysis: 14% productivity difference. Shown as reference, never added to the total.", pct: true },
  { key: "replacement_multiplier", label: "Replacement cost (% of salary)", note: "Estimated cost of replacing one person, as a share of salary." },
  { key: "working_days", label: "Working days per year", note: "Used to value one absence day from salary." },
  { key: "percentile_gap", label: "Percentile gap", note: "Percentile distance between bottom and top quartile when percentile data is available." },
  { key: "gm_bottom", label: "Bottom quartile GrandMean", note: "Placeholder until real quartile data exists.", placeholder: true },
  { key: "gm_top", label: "Top quartile GrandMean", note: "Placeholder until real quartile data exists. Must stay above the bottom quartile.", placeholder: true },
];

function AssumptionsEditor({ assumptions, history, onSaved }: { assumptions: AdminData["assumptions"]; history: AdminData["history"]; onSaved: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(assumptions ?? {}).filter(([k]) => k !== "id" && k !== "updated_by" && k !== "updated_at").map(([k, v]) => [k, typeof v === "boolean" ? (v ? "1" : "0") : String(v)])));
  const [includeTA, setIncludeTA] = useState<boolean>(Boolean(assumptions?.include_turnover_absence));
  const save = useMutation({
    mutationFn: () => {
      const payload: Record<string, number | boolean> = { include_turnover_absence: includeTA };
      for (const f of ASSUMPTION_FIELDS) {
        const raw = Number(vals[f.key]);
        payload[f.key] = f.pct ? raw / 100 : raw;
      }
      return saveFinanceAssumptions({ data: payload as never });
    },
    onSuccess: () => { onSaved(); toast.success("Assumptions saved. History recorded by the database trigger."); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold"><HelpLabel help="Coefficients of the deterministic estimate. Saving writes a history entry. Runs already stored are not recalculated automatically.">Finance assumptions</HelpLabel></h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {ASSUMPTION_FIELDS.map((f) => (
          <label key={f.key} className="text-sm font-semibold">
            <span className="flex items-center gap-2">{f.label}{f.placeholder && <Pill tone="warn" help="Placeholder value until real quartile data exists.">PLACEHOLDER</Pill>}</span>
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{f.note}</span>
            <Input aria-label={f.label} type="number" step="any" className="mt-1 w-32" value={vals[f.key] ?? ""} onChange={(e) => setVals((s) => ({ ...s, [f.key]: e.target.value }))} />
          </label>
        ))}
        <label className="flex items-start gap-2 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="mt-1 size-4 accent-primary" checked={includeTA} onChange={(e) => setIncludeTA(e.target.checked)} />
          <span>Include turnover and absenteeism savings
            <span className="mt-0.5 block text-xs font-normal text-warning">May overlap with the 34% figure. Turn off for the most conservative view.</span>
          </span>
        </label>
      </div>
      <Button className="mt-4" disabled={save.isPending} help="Validate and save all coefficients. Existing runs keep the assumptions they were calculated with." onClick={() => save.mutate()}><Save /> {save.isPending ? "Saving…" : "Save assumptions"}</Button>

      <h3 className="mb-2 mt-8 text-lg font-bold"><HelpLabel help="Last 10 assumption changes, written automatically by the database trigger.">Assumption history</HelpLabel></h3>
      {history.length === 0 && <Empty>No assumption changes recorded yet.</Empty>}
      <div className="space-y-2">
        {history.map((h) => (
          <details key={h.id} className="rounded-xl border bg-card p-3">
            <summary className="cursor-pointer text-sm font-semibold">{time(h.created_at)}</summary>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify({ before: h.before, after: h.after }, null, 2)}</pre>
          </details>
        ))}
      </div>
    </section>
  );
}
