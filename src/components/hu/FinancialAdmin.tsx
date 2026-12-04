import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { getFinancialImpactAdmin, recalculateFinancialImpact, saveBlockCost, saveFinanceAssumptions, saveTeamFinancials } from "@/lib/financial.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, Label, Panel, Pill, Stat, fmt, money, signed } from "./kit";
import { HelpLabel } from "./Hint";
import { COST_FORMATS, COST_FORMAT_LABELS, FINANCIAL_COPY, type CostFormat } from "@/lib/financial.rules";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
              <Stat label="Lens A recovered per year" value={money(d.org.lensA)} help="Recovered annual disengagement cost (34% of salary per actively disengaged person, Gallup estimate)." />
              <Stat label="Turnover savings per year" value={money(d.org.turnoverSavings)} help="Avoided annual replacement cost from lower expected turnover." />
              <Stat label="Absenteeism savings per year" value={money(d.org.absenceSavings)} help="Annual value of avoided absence days." />
              <Stat label="Total estimated impact per year" value={money(d.org.total)} />
              <Stat label="Implementation cost per year" value={money(d.org.implementationCost)} />
              <Stat label="Net per year" value={money(d.org.net)} tone={d.org.net > 0 ? "up" : d.org.net < 0 ? "down" : "flat"} />
              <Stat label={FINANCIAL_COPY.potentialLabel} value={money(d.org.potential)} help="Annual turnover and absence savings with a full engagement improvement share of 100%." />
              <Stat label="ROI" value={d.org.roi == null ? "n/a" : pct(d.org.roi)} />
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xl font-bold">By team</h2>
            <p className="mb-4 text-sm text-muted-foreground">Window plan time cost = sessions x minutes / 60 x people x hourly rate x labor multiplier + materials. Annual plan time cost = window cost x 12 / window months. Implementation cost per year = annual plan time cost + monthly AI budget x 12.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>{["Team", "n", "GM change", "AD change", "Total / year", "Cost / year", "Net / year", "ROI", "Flags", "Last run", ""].map((h, i) => <th key={i} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {d.teams.map((t) => (
                    <Fragment key={t.team_id}><tr className="border-b">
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
                    {!t.suppressed && t.total_impact != null && <tr><td colSpan={11} className="px-2 pt-3"><NetBreakdown t={t} includeTA={!!d.assumptions?.include_turnover_absence} /></td></tr>}
                    {!t.suppressed && <tr className="border-b"><td colSpan={11} className="px-2 py-3"><details><summary className="cursor-pointer text-sm font-semibold text-primary">Cost breakdown · {t.name}</summary><div className="mt-3 space-y-3">{t.cost_breakdown.length === 0 && <p>No time-based breakdown stored.</p>}{t.cost_breakdown.map((l, i) => <div key={i} className="border-l-2 border-primary pl-3"><p className="font-semibold">{l.block_id ?? l.label} {l.plan_id ? `· ${l.plan_id}` : ""}</p><p className="break-words">{l.formula ?? `${l.label}: ${money(l.cost)}`}</p>{l.hourly_rate != null && <p className="text-xs text-muted-foreground">Hourly rate: ${l.hourly_rate.toFixed(8)}/h · People-hours: {l.hours?.toFixed(4)}</p>}</div>)}</div></details></td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <TeamFinancialsEditor rows={d.teamFinancials} teams={d.teams} onSaved={refresh} />
          <BlockCostsEditor blocks={blocks} costs={d.costDrivers} onSaved={refresh} />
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

function BlockCostsEditor({ blocks, costs, onSaved }: { blocks: { block_id: string; name: string }[]; costs: AdminData["costDrivers"]; onSaved: () => void }) {
  const save = useMutation({ mutationFn: (v: { block_id: string; format: CostFormat; sessions: number; materials_cost: number }) => saveBlockCost({ data: v }), onSuccess: () => { onSaved(); toast.success("Drivers saved. All teams recalculated."); }, onError: e => toast.error(e.message) });
  return <section><h2 className="mb-3 text-xl font-bold"><HelpLabel help="Time format, sessions over the cycle and non-labor materials. Missing drivers mean unknown cost; manager proposals remain unknown.">Cost drivers</HelpLabel></h2><div className="divide-y border-y">{blocks.map(b => <BlockCostRow key={b.block_id} block={b} driver={costs[b.block_id]} saving={save.isPending} onSave={v => save.mutate({ block_id: b.block_id, ...v })} />)}</div></section>;
}
function BlockCostRow({ block, driver, saving, onSave }: { block: { block_id: string; name: string }; driver: AdminData["costDrivers"][string] | undefined; saving: boolean; onSave: (v: { format: CostFormat; sessions: number; materials_cost: number }) => void }) {
  const [format, setFormat] = useState<CostFormat | "">((driver?.format as CostFormat) ?? "");
  const [sessions, setSessions] = useState(String(driver?.sessions ?? ""));
  const [materials, setMaterials] = useState(String(driver?.materials_cost ?? 0));
  if (block.block_id.startsWith("MGR_")) return <div className="py-3 text-sm">{block.name} · No driver — cost unknown</div>;
  return <div className="flex flex-wrap items-end gap-3 py-3"><span className="min-w-48 flex-1 text-sm font-semibold">{block.block_id} · {block.name}</span><label className="text-xs">Format<Select value={format} onValueChange={v => setFormat(v as CostFormat)}><SelectTrigger aria-label={`Format ${block.block_id}`} className="mt-1 w-48"><SelectValue placeholder="Unknown" /></SelectTrigger><SelectContent>{COST_FORMATS.map(f => <SelectItem key={f} value={f}>{COST_FORMAT_LABELS[f]}</SelectItem>)}</SelectContent></Select></label><label className="text-xs">Sessions<Input aria-label={`Sessions ${block.block_id}`} type="number" min={1} step={1} className="mt-1 w-20" value={sessions} onChange={e => setSessions(e.target.value)} /></label><label className="text-xs">Materials ($)<Input aria-label={`Materials ${block.block_id}`} type="number" min={0} className="mt-1 w-24" value={materials} onChange={e => setMaterials(e.target.value)} /></label><Button size="icon" variant="ghost" aria-label={`Save drivers ${block.block_id}`} disabled={saving || !format || !Number.isInteger(Number(sessions)) || Number(sessions) <= 0 || Number(materials) < 0} onClick={() => { if (format) onSave({ format, sessions: Number(sessions), materials_cost: Number(materials) }); }}><Save /></Button></div>;
}

const ASSUMPTION_FIELDS: { key: string; label: string; note: string; placeholder?: boolean; pct?: boolean }[] = [
  { key: "annual_hours", label: "Annual hours", note: "Annual paid hours used to convert average salary to an hourly rate. Default 2080." },
  { key: "labor_cost_multiplier", label: "Labor cost multiplier", note: "1.0 = salary only; about 1.3 includes benefits. Allowed range: 1–3." },
  { key: "program_overhead_per_team", label: "Program overhead per team", note: "PLACEHOLDER: platform license and HR admin time per team per cycle, not included unless set.", placeholder: true },
  { key: "ad_coef", label: "Actively disengaged cost (% of salary)", note: "Gallup estimate: 34% of salary per actively disengaged employee.", pct: true },
  { key: "ne_coef", label: "Not engaged cost (% of salary)", note: "No published Gallup figure; kept at 0 for the most conservative view.", pct: true },
  { key: "engaged_cutoff", label: "Engaged cutoff (mean)", note: "GrandMean at or above which a person counts as Engaged." },
  { key: "ad_cutoff", label: "Actively disengaged cutoff (mean)", note: "GrandMean below which a person counts as Actively Disengaged." },
  { key: "turnover_gap_high", label: "Turnover gap · high-turnover orgs", note: FINANCIAL_COPY.turnoverHighNote, pct: true },
  { key: "turnover_gap_low", label: "Turnover gap · low-turnover orgs", note: FINANCIAL_COPY.turnoverLowNote, pct: true },
  { key: "turnover_split", label: "High/low turnover threshold", note: "Team annual turnover above this share uses the high-turnover gap.", pct: true },
  { key: "absence_gap", label: "Absenteeism gap", note: "Gallup meta-analysis: 78% lower absenteeism in top-quartile teams.", pct: true },
  { key: "productivity_gap", label: "Productivity gap (reference only)", note: "Gallup meta-analysis: 14% productivity difference. Shown as reference, never added to the total.", pct: true },
  { key: "replacement_multiplier", label: "Replacement cost (% of salary)", note: FINANCIAL_COPY.replacementNote },
  { key: "ai_cost_per_team_month", label: "AI budget per team per month", note: FINANCIAL_COPY.aiBudgetNote },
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
      <h2 className="mb-3 text-xl font-bold"><HelpLabel help="Coefficients of the deterministic estimate. Saving writes a history entry. Saving recalculates all teams; historical runs retain their original inputs.">Finance assumptions</HelpLabel></h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {ASSUMPTION_FIELDS.map((f) => (
          <label key={f.key} className="text-sm font-semibold">
            <span className="flex items-center gap-2">{f.label}{f.placeholder && <Pill tone="warn" help="Placeholder estimate; not a measured input.">PLACEHOLDER</Pill>}</span>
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
      <Button className="mt-4" disabled={save.isPending} help="Validate and save all coefficients. All teams are recalculated; historical runs keep their original assumptions." onClick={() => save.mutate()}><Save /> {save.isPending ? "Saving…" : "Save assumptions"}</Button>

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

/** Shows how Total and Net are built, with the stored run values. */
function NetBreakdown({ t, includeTA }: { t: AdminData["teams"][number]; includeTA: boolean }) {
  const p = t.parts;
  const m = (v: number | null) => (v == null ? "—" : money(v));
  const cost = t.implementation_cost ?? 0;
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold text-primary">Total & net breakdown · {t.name}</summary>
      <div className="mt-3 space-y-2 border-l-2 border-primary pl-3 text-sm">
        <p><span className="font-semibold">1. Disengagement cost avoided</span> = cost at baseline − cost at follow-up = {m(p.cost_baseline)} − {m(p.cost_followup)} = <b>{m(p.lens_a)}</b></p>
        <p className="text-xs text-muted-foreground">Cost at each wave = people × average salary × (% actively disengaged × AD coefficient + % not engaged × NE coefficient).</p>
        <p><span className="font-semibold">2. Turnover savings</span> = exits avoided ({p.exits_avoided?.toFixed(3) ?? "—"}) × average salary × replacement multiplier = <b>{m(p.turnover_savings)}</b></p>
        <p><span className="font-semibold">3. Absence savings</span> = days saved ({p.days_saved?.toFixed(2) ?? "—"}) × average salary ÷ working days = <b>{m(p.absence_savings)}</b></p>
        <p className="text-xs text-muted-foreground">Exits avoided and days saved scale with the engagement improvement share ({p.impact_fraction == null ? "—" : `${(p.impact_fraction * 100).toFixed(1)}%`}).</p>
        <p className="pt-1"><span className="font-semibold">Total per year</span> = {includeTA ? `${m(p.lens_a)} + ${m(p.turnover_savings)} + ${m(p.absence_savings)}` : `${m(p.lens_a)} (turnover and absence excluded by assumptions)`} = <b>{m(t.total_impact)}</b></p>
        <p><span className="font-semibold">Implementation cost per year</span> = annual plan time cost ({m(t.plan_time_cost_annual)}) + annual AI budget ({m(t.ai_cost_annual)}) = <b>{m(cost)}</b>. Window plan time cost = {m(t.plan_time_cost_window)}; window = {t.window_months?.toFixed(2) ?? "—"} months.</p>
        <p><span className="font-semibold">Net per year</span> = Total per year − Cost per year = {m(t.total_impact)} − {m(cost)} = <b>{m(t.net_impact)}</b></p>
        <p><span className="font-semibold">ROI</span> = Net per year ÷ Cost per year = {t.roi == null ? "n/a (no cost)" : `${(t.roi * 100).toFixed(1)}%`}</p>
        <p><span className="font-semibold">{FINANCIAL_COPY.potentialLabel}</span> = {m(p.potential_turnover_savings)} turnover + {m(p.potential_absence_savings)} absence = <b>{m((p.potential_turnover_savings ?? 0) + (p.potential_absence_savings ?? 0))}</b></p>
      </div>
    </details>
  );
}
