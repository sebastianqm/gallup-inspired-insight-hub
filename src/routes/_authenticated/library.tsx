import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Check, CirclePlay, CirclePause, FileUp, History, Pencil, Plus, Trash2, TrendingUp, X } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { getFinancialImpactAdmin } from "@/lib/financial.functions";
import { COST_FORMAT_LABELS, type CostFormat } from "@/lib/financial.rules";
import { money } from "@/components/hu/kit";
import { toast } from "sonner";
import { deleteLibraryBlock, getLibraryOverview, importLibraryBlocks, saveLibraryBlock, setLibraryBlockStatus, setActiveBlockLimit, manageBlockMaturity, type BlockInput } from "@/lib/blocks.functions";
import { availableBlock, maturityLabel, rankPortfolio, DEFAULT_TRIAL_DAYS } from "@/lib/maturity.rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, PageTitle, Panel, Pill } from "@/components/hu/kit";
import { HelpLabel } from "@/components/hu/Hint";
import { cn } from "@/lib/utils";
import { ProposalReview } from "@/components/hu/ProposalReview";
import type { proposeBlock } from "@/lib/blocks.functions";

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Block library — HuddleUp" },
      { name: "description", content: "HR and developer management of the action block library: create, approve, suspend, delete, bulk import and performance." },
      { property: "og:title", content: "Block library — HuddleUp" },
      { property: "og:description", content: "Manage the approved action block library with a full change history." },
    ],
  }),
  component: Library,
});

type Overview = Awaited<ReturnType<typeof getLibraryOverview>>;
type BlockRow = Overview["blocks"][number];
const time = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : "—");
const originTone: Record<string, "soft" | "lavender" | "warn" | "ok"> = { library: "soft", bulk: "lavender", manual: "warn", ai: "ok" };
const statusTone: Record<string, "ok" | "warn" | "bad" | "soft"> = { active: "ok", draft: "warn", suspended: "bad" };
const emptyDraft: BlockInput = { block_id: "", name: "", q12_item: "Q04", actor: "Manager", objective: "", instructions: "", duration_minutes: 30, cadence: "", measurement: "", risk_notes: "", engagement_need: "", evidence_strength: null, evidence_note: null };

const CSV_HEADER = "block_id,name,q12_item,actor,objective,instructions,duration_minutes,cadence,measurement,risk_notes";
function parseCsv(text: string): BlockInput[] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); field = ""; if (row.some(v => v.trim())) rows.push(row); row = []; }
    else field += c;
  }
  row.push(field);
  if (row.some(v => v.trim())) rows.push(row);
  if (!rows.length) return [];
  const header = (rows[0] ?? []).map(h => h.trim());
  if (header.join(",") !== CSV_HEADER) throw new Error(`The first row must be exactly: ${CSV_HEADER}`);
  return rows.slice(1).map(r => ({
    block_id: r[0]?.trim() ?? "", name: r[1]?.trim() ?? "", q12_item: r[2]?.trim() ?? "",
    actor: r[3]?.trim() || null, objective: r[4]?.trim() || null, instructions: r[5]?.trim() || null,
    duration_minutes: r[6]?.trim() ? Number(r[6]) : null, cadence: r[7]?.trim() || null,
    measurement: r[8]?.trim() || null, risk_notes: r[9]?.trim() || null, engagement_need: null,
  }));
}

function Library() {
  const qc = useQueryClient();
  const { canAccess } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["library"], queryFn: () => getLibraryOverview(), refetchInterval:30000 });
  const [limit, setLimit] = useState(20);
  useEffect(()=>{if(data)setLimit(data.maxActiveBlocks);},[data?.maxActiveBlocks]);
  const [selected,setSelected]=useState<string[]>([]);
  const [trialDays,setTrialDays]=useState(DEFAULT_TRIAL_DAYS);
  const [trialBlock,setTrialBlock]=useState<BlockRow|null>(null);
  useEffect(()=>{if(data)setSelected(data.blocks.filter(b=>availableBlock(b,Date.now())).map(b=>b.block_id));},[data]);
  const maturity=useMutation({mutationFn:(d:{ids:string[];action:"select"|"trial"|"activate"|"pause";days?:number})=>manageBlockMaturity({data:{...d,days:d.days??trialDays}}),onSuccess:()=>{setTrialBlock(null);void refresh();void qc.invalidateQueries({queryKey:["blocks"]});void qc.invalidateQueries({queryKey:["eligible"]});void qc.invalidateQueries({queryKey:["notifications"]});toast.success("Maturity updated · history retained");},onError:e=>toast.error(e.message)});
  const limitSave = useMutation({ mutationFn: () => setActiveBlockLimit({ data: { limit } }), onSuccess: () => { void refresh(); toast.success("Active-block limit updated"); }, onError: e => toast.error(e.message) });
  const [tab, setTab] = useState("blocks");
  const finQ = useQuery({ queryKey: ["financial-admin"], queryFn: () => getFinancialImpactAdmin(), enabled: tab === "performance" && canAccess("module:financial") });
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<{ block: BlockInput; isNew: boolean } | null>(null);
  const [deleting, setDeleting] = useState<BlockRow | null>(null);
  const [confirm, setConfirm] = useState("");
  const [reviewing, setReviewing] = useState<{ block: BlockRow; action: "approve" | "reject" } | null>(null);
  const [feedbackReason, setFeedbackReason] = useState("");
  const [csv, setCsv] = useState("");
  const [csvRows, setCsvRows] = useState<BlockInput[] | null>(null);
  const [csvError, setCsvError] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [itemFilter, setItemFilter] = useState("all");

  const refresh = () => {void qc.invalidateQueries({queryKey:["blocks"]});void qc.invalidateQueries({queryKey:["eligible"]});void qc.invalidateQueries({queryKey:["notifications"]});return qc.invalidateQueries({ queryKey: ["library"] });};
  const save = useMutation({
    mutationFn: (d: { block: BlockInput; isNew: boolean }) => saveLibraryBlock({ data: d }),
    onSuccess: () => { setDraft(null); void refresh(); toast.success("Block saved · history updated"); },
    onError: (e) => toast.error(e.message),
  });
  const status = useMutation({
    mutationFn: (d: { block_id: string; action: "approve" | "reject" | "suspend" | "activate"; reason?: "manual" | "poor_performance"; feedbackReason?: string }) => setLibraryBlockStatus({ data: d }),
    onSuccess: (_r, d) => { setReviewing(null); void refresh(); toast.success(d.action === "approve" ? "Approved · ready for a trial or activation" : d.action === "reject" ? "Block rejected · review decision recorded" : d.action === "suspend" ? "Block suspended" : "Block activated"); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => { if (!deleting) throw new Error("Select a block"); return deleteLibraryBlock({ data: { block_id: deleting.block_id, confirmation: confirm } }); },
    onSuccess: () => { setDeleting(null); void refresh(); toast.success("Block deleted · history retained"); },
    onError: (e) => toast.error(e.message),
  });
  const importer = useMutation({
    mutationFn: (rows: BlockInput[]) => importLibraryBlocks({ data: { rows } }),
    onSuccess: (r) => { setCsv(""); setCsvRows(null); void refresh(); toast.success(`${r.imported} blocks imported as drafts · review and approve them`); },
    onError: (e) => toast.error(e.message),
  });

  const blocks = useMemo(() => (data?.blocks ?? []).filter(b => `${b.block_id} ${b.name}`.toLowerCase().includes(search.toLowerCase())), [data, search]);
  const counts = useMemo(() => ({
    total: data?.blocks.length ?? 0,
    active: data?.blocks.filter(b => availableBlock(b,Date.now())).length ?? 0,
    draft: data?.blocks.filter(b => b.status === "draft").length ?? 0,
    suspended: data?.blocks.filter(b => b.status === "suspended").length ?? 0,
  }), [data]);
  const perfRows = useMemo(() => (data?.blocks ?? [])
    .filter(b => itemFilter === "all" || b.q12_item === itemFilter)
    .map(b => {
      const s = data?.stats[b.block_id];
      const teams = (s?.teams ?? []).filter(t => teamFilter === "all" || t.team_id === teamFilter);
      return { b, s, teams };
    })
    .filter(r => teamFilter === "all" || r.teams.length > 0)
    .sort((a, z) => (z.s?.proposed ?? 0) - (a.s?.proposed ?? 0)), [data, teamFilter, itemFilter]);
  const q12Items = useMemo(() => [...new Set((data?.blocks ?? []).map(b => b.q12_item))].sort(), [data]);

  function previewCsv(text: string) {
    setCsv(text);
    setCsvRows(null);
    setCsvError("");
    if (!text.trim()) return;
    try { setCsvRows(parseCsv(text)); } catch (e) { setCsvError(e instanceof Error ? e.message : "Could not parse the CSV."); }
  }

  return (
    <div>
      <PageTitle
        title="Block library"
        sub="Action blocks, maturity and observed performance. Every change retains its history."
        right={<Button onClick={() => setDraft({ block: { ...emptyDraft }, isNew: true })}><Plus /> New block</Button>}
      />
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold"><HelpLabel help="Maximum available blocks, including trials. Default 20. Only HR/Dev can change it; the protected top 15 cannot be removed.">Maximum active blocks</HelpLabel><Input aria-label="Maximum active blocks" type="number" min={15} max={10000} value={limit} onChange={e => setLimit(Number(e.target.value))} className="mt-1 w-28" /></label>
        <Button help="Apply the entered active-block cap and record the change in history." variant="outline" disabled={limitSave.isPending} onClick={() => limitSave.mutate()}>Save limit</Button>
        <span className="text-sm text-muted-foreground">Automatic selection · Protected: {data?.protectedIds.length ?? 0} / 15 · Current limit: {data?.maxActiveBlocks ?? 20} · Active: {counts.active}</span>
        <span className="text-sm text-muted-foreground">Trials: {data?.blocks.filter(b=>b.maturity==="trial"&&availableBlock(b,Date.now())).length??0} · Ready for decision: {data?.blocks.filter(b=>b.maturity==="ready"||(b.maturity==="trial"&&!availableBlock(b,Date.now()))).length??0}</span>
      </div>
      <div className="mb-8 grid gap-4 sm:grid-cols-4">
        {[
          { label: "Blocks in library", value: counts.total },
          { label: "Active", value: counts.active },
          { label: "Drafts pending approval", value: counts.draft },
          { label: "Suspended", value: counts.suspended },
        ].map(s => (
          <Panel key={s.label} className="!p-5">
            <div className="text-sm text-muted-foreground">{s.label}</div>
            <div className="mt-2 text-3xl font-bold">{s.value}</div>
          </Panel>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap gap-2 border-b pb-4">
        {[{ id: "blocks", label: "Blocks", icon: Boxes }, {id:"selection",label:"Active selection",icon:Check}, {id:"trials",label:"Trials & decisions",icon:CirclePlay}, { id: "pending", label: "Pending", icon: History }, { id: "performance", label: "Performance", icon: TrendingUp }, { id: "history", label: "Change history", icon: History }, { id: "import", label: "Import CSV", icon: FileUp }].map(t => (
          <Button key={t.id} variant={tab === t.id ? "default" : "ghost"} onClick={() => setTab(t.id)}><t.icon />{t.label}</Button>
        ))}
      </div>

      {isLoading && <div className="h-40 animate-pulse rounded-xl bg-muted" />}

      {data&&tab==="selection"&&<section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-bold">Active selection · {selected.length} / {data.maxActiveBlocks}</h2><p className="mt-1 text-sm text-muted-foreground">Automatically selected by observed performance. Top 15 measured performers are locked; HR / Dev can adjust remaining slots and trials.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setSelected(rankPortfolio(data.portfolio.filter(p=>data.rankedIds.includes(p.block_id))).slice(0,data.maxActiveBlocks).map(p=>p.block_id))}><TrendingUp />Best observed performance</Button><Button disabled={maturity.isPending||selected.length>data.maxActiveBlocks||data.protectedIds.some(id=>!selected.includes(id))} onClick={()=>maturity.mutate({ids:selected,action:"select"})}><Check />Save tail adjustments</Button></div></div>
        <label className="block text-sm font-semibold">New-block trial length (days)<Input aria-label="Selection trial days" type="number" min={1} max={365} value={trialDays} onChange={e=>setTrialDays(Number(e.target.value))} className="mt-1 w-28" /></label>
        <p className="text-xs text-muted-foreground">Observed plan associations, not isolated block effects. No data is not zero; unknown performance ranks last.</p>
        <div className="divide-y border-y">{rankPortfolio(data.portfolio).map(p=>{const b=data.blocks.find(b=>b.block_id===p.block_id);if(!b||!data.rankedIds.includes(b.block_id))return null;return <label key={b.block_id} className="flex cursor-pointer items-start gap-3 py-4"><input type="checkbox" className="mt-1 size-4 accent-primary" disabled={data.protectedIds.includes(b.block_id)} checked={selected.includes(b.block_id)} onChange={e=>setSelected(s=>e.target.checked?[...s,b.block_id]:s.filter(id=>id!==b.block_id))} /><span className="min-w-0 flex-1"><span className="block font-semibold">{b.name} · {b.q12_item}{data.protectedIds.includes(b.block_id)&&<span className="ml-2 text-xs text-primary">Top 15 · Protected</span>}</span><span className="text-xs text-muted-foreground">{maturityLabel(b,Date.now())} · {p.observations} observations · {p.avg_delta===null?"No performance data":`Mean change ${p.avg_delta.toFixed(2)}`}</span></span></label>;})}</div>
      </section>}

      {data&&tab==="trials"&&<section className="space-y-4"><h2 className="text-xl font-bold">Trials & decisions</h2>{data.blocks.filter(b=>["trial","ready"].includes(b.maturity)).map(b=><article key={b.block_id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4"><div className="min-w-0"><h3 className="font-bold">{b.name}</h3><p className="text-sm text-muted-foreground">{b.q12_item} · {maturityLabel(b,Date.now())}</p>{b.trial_ends_at&&<p className="text-xs text-muted-foreground">Trial end: {time(b.trial_ends_at)}</p>}<p className="text-xs text-muted-foreground">{data.portfolio.find(p=>p.block_id===b.block_id)?.observations??0} comparable observations</p></div><div className="flex gap-2"><Button variant="outline" size="sm" disabled={maturity.isPending||data.protectedIds.includes(b.block_id)} onClick={()=>setTrialBlock(b)}><CirclePlay />{b.maturity==="trial"?"Extend trial":"Start trial"}</Button><Button size="sm" disabled={maturity.isPending||data.protectedIds.includes(b.block_id)} onClick={()=>maturity.mutate({ids:[b.block_id],action:"activate"})}><Check />Keep active</Button><Button variant="ghost" size="icon" aria-label={`Pause ${b.block_id}`} disabled={maturity.isPending||data.protectedIds.includes(b.block_id)} onClick={()=>maturity.mutate({ids:[b.block_id],action:"pause"})}><CirclePause /></Button></div></article>)}{!data.blocks.some(b=>["trial","ready"].includes(b.maturity))&&<Empty>No trials or decisions waiting.</Empty>}</section>}

      {data && (tab === "blocks" || tab === "pending") && (
        <>
          <Input aria-label="Search blocks" placeholder="Search blocks…" className="mb-5 max-w-sm" value={search} onChange={e => setSearch(e.target.value)} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>{["Block", "Area", "Origin label", "Maturity / review", "Duration", "Last change", ""].map((h, i) => <th key={i} className="px-3 py-3 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {blocks.filter(b => tab !== "pending" || ["pending", "reviewing"].includes(b.review_state) || (b.status === "draft" && !["rejected", "auto_rejected"].includes(b.review_state))).map(b => (
                  <tr key={b.block_id} className="border-b">
                    <td className="px-3 py-4">
                      <span className="font-mono text-xs font-semibold text-primary">{b.block_id}</span>
                      <div className="font-bold">{b.name}</div>{data.protectedIds.includes(b.block_id)&&<Pill tone="ok" help="One of the 15 best measured performers. Manual changes are blocked for HR and Dev.">Top 15 · Protected</Pill>}
                      {b.evidence_strength && <Pill tone={b.evidence_strength === "strong" ? "ok" : b.evidence_strength === "moderate" ? "navy" : "warn"} {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>}
                      {["pending", "reviewing"].includes(b.review_state) && <details className="mt-2 max-w-md text-xs"><summary className="cursor-pointer font-semibold text-warning">{b.review_state === "reviewing" ? "AI reviewing…" : "Pending · review details"}</summary><PendingReview block={b} /></details>}
                      {b.objective && <div className="mt-0.5 max-w-md truncate text-xs text-muted-foreground">{b.objective}</div>}
                    </td>
                    <td className="px-3 py-4"><Pill tone="navy">{b.q12_item}</Pill></td>
                    <td className="px-3 py-4"><Pill tone={originTone[b.origin ?? "library"] ?? "soft"}>{b.origin ?? "library"}</Pill></td>
                    <td className="px-3 py-4"><Pill tone={["rejected", "auto_rejected"].includes(b.review_state) ? "bad" : statusTone[b.status] ?? "soft"}>{["rejected", "auto_rejected"].includes(b.review_state) ? "rejected" : maturityLabel(b,Date.now())}</Pill>{b.trial_ends_at&&<p className="mt-1 text-xs text-muted-foreground">Until {time(b.trial_ends_at)}</p>}{b.review_state === "auto_approved" && <p className="mt-1 text-xs text-muted-foreground">Auto-approved</p>}</td>
                    <td className="px-3 py-4 text-xs text-muted-foreground">{b.duration_minutes ?? "—"} min</td>
                    <td className="px-3 py-4 text-xs text-muted-foreground">{time(b.updated_at)}</td>
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-1">
                        {b.status === "draft" && <Button variant="ghost" size="icon" aria-label={`Approve ${b.block_id}`} disabled={b.review_state === "reviewing" || status.isPending} help="Approve this proposal and teach future equivalent reviews, subject to capacity." onClick={() => { setReviewing({ block: b, action: "approve" }); setFeedbackReason(""); }}><Check className="text-success" /></Button>}
                        {b.status === "draft" && !["rejected", "auto_rejected"].includes(b.review_state) && <Button variant="ghost" size="icon" aria-label={`Reject ${b.block_id}`} disabled={b.review_state === "reviewing" || status.isPending} help="Reject this proposal with a reason, retained for future equivalent reviews." onClick={() => { setReviewing({ block: b, action: "reject" }); setFeedbackReason(""); }}><X className="text-destructive" /></Button>}
                        {b.status === "active" && <Button variant="ghost" size="icon" disabled={data.protectedIds.includes(b.block_id)} aria-label={`Suspend ${b.block_id}`} help="Stop use in new plans while keeping existing use and history." onClick={() => status.mutate({ block_id: b.block_id, action: "suspend", reason: window.confirm("Suspend due to poor performance? Choose Cancel for a manual decision.") ? "poor_performance" : "manual" })}><CirclePause className="text-warning" /></Button>}
                        {b.status === "suspended" && <Button variant="ghost" size="icon" disabled={data.protectedIds.includes(b.block_id)} aria-label={`Activate ${b.block_id}`} help="Make this suspended block available again, subject to the active-block cap." onClick={() => status.mutate({ block_id: b.block_id, action: "activate" })}><CirclePlay className="text-success" /></Button>}
                        {b.status === "candidate" && <Button variant="ghost" size="icon" disabled={data.protectedIds.includes(b.block_id)} aria-label={`Trial ${b.block_id}`} help="Start an approved block trial with an expiration date, within capacity." onClick={()=>setTrialBlock(b)}><CirclePlay className="text-success" /></Button>}
                        <Button variant="ghost" size="icon" disabled={data.protectedIds.includes(b.block_id)} aria-label={`Edit ${b.block_id}`} onClick={() => setDraft({ block: { block_id: b.block_id, name: b.name, q12_item: b.q12_item, actor: b.actor, objective: b.objective, instructions: b.instructions, duration_minutes: b.duration_minutes, cadence: b.cadence, measurement: b.measurement, risk_notes: b.risk_notes, engagement_need: b.engagement_need, evidence_strength: (b as { evidence_strength?: "strong" | "moderate" | "limited" | null }).evidence_strength ?? null, evidence_note: (b as { evidence_note?: string | null }).evidence_note ?? null }, isNew: false })}><Pencil /></Button>
                        <Button variant="ghost" size="icon" disabled={data.protectedIds.includes(b.block_id)} aria-label={`Delete ${b.block_id}`} onClick={() => { setDeleting(b); setConfirm(""); }}><Trash2 className="text-destructive" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {blocks.length === 0 && <Empty>No blocks match your search.</Empty>}
          </div>
        </>
      )}

      {data && tab === "performance" && (
        <>
          <div className="mb-5 flex flex-wrap gap-3">
            <select aria-label="Filter by team" className="rounded-lg border bg-background p-2 text-sm" value={teamFilter} onChange={e => setTeamFilter(e.target.value)}>
              <option value="all">All teams</option>
              {data.teams.map(t => <option key={t.team_id} value={t.team_id}>{t.name} · {t.manager_name}</option>)}
            </select>
            <select aria-label="Filter by area" className="rounded-lg border bg-background p-2 text-sm" value={itemFilter} onChange={e => setItemFilter(e.target.value)}>
              <option value="all">All Q12 areas</option>
              {q12Items.map(q => <option key={q} value={q}>{q}</option>)}
            </select>
          </div>
          <div className="space-y-3">
            {perfRows.map(({ b, s, teams }) => (
              <details key={b.block_id} className="rounded-xl border bg-card p-4">
                <summary className="cursor-pointer">
                  <span className="font-mono text-xs font-semibold text-primary">{b.block_id}</span> <span className="font-bold">{b.name}</span> <Pill tone={statusTone[b.status] ?? "soft"}>{b.status}</Pill> <Pill tone="soft">{b.actor ?? "—"}</Pill>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                    <span>Plans proposed: <b className="text-foreground">{s?.proposed ?? 0}</b></span>
                    <span>Accepted: <b className="text-foreground">{s?.accepted ?? 0}</b></span>
                    <span>Teams using it: <b className="text-foreground">{s?.teams.length ?? 0}</b></span>
                    <span><HelpLabel help="Average observed plan-outcome change for plans using this block. Association only, not proof that this block caused the change.">Avg outcome delta</HelpLabel>: <b className={cn("text-foreground", (s?.avgDelta ?? 0) > 0 && "text-success", (s?.avgDelta ?? 0) < 0 && "text-destructive")}>{s?.avgDelta === null || s?.avgDelta === undefined ? "No data yet" : s.avgDelta}</b></span>
                    <span><HelpLabel help="Sum of this block's attributed financial impact across teams' latest runs. Shown for context. Does not affect ranking, selection or trials.">Est. impact</HelpLabel>: <b className="text-foreground">{finQ.data?.perBlockImpact[b.block_id] != null ? money(finQ.data.perBlockImpact[b.block_id]) : "—"}</b></span>
                    <span><HelpLabel help="Cost is computed per team from time spent; see Financial impact">Cost drivers</HelpLabel>: <b className="text-foreground">{(() => { const d = finQ.data?.costDrivers[b.block_id]; return d?.format && d.sessions ? `${COST_FORMAT_LABELS[d.format as CostFormat]}, ${d.sessions} session${d.sessions === 1 ? "" : "s"} x ${b.duration_minutes ?? "?"} min` : "Unknown"; })()}</b></span>
                  </div>
                </summary>
                <table className="mt-4 w-full text-left text-sm">
                  <thead className="border-b text-xs text-muted-foreground"><tr>{["Team", "Manager", "Plans", "Accepted"].map((h, i) => <th key={i} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
                  <tbody>
                    {teams.map(t => {
                      const team = data.teams.find(x => x.team_id === t.team_id);
                      return (
                        <tr key={t.team_id} className="border-b">
                          <td className="px-2 py-2 font-semibold">{team?.name ?? t.team_id}</td>
                          <td className="px-2 py-2">{team?.manager_name ?? "—"}</td>
                          <td className="px-2 py-2 tabular-nums">{t.plans}</td>
                          <td className="px-2 py-2 tabular-nums">{t.accepted}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {teams.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No team has used this block yet.</p>}
              </details>
            ))}
            {perfRows.length === 0 && <Empty>No blocks match these filters.</Empty>}
          </div>
        </>
      )}

      {data && tab === "history" && (
        <div className="space-y-3">
          {data.history.length === 0 && <Empty>No changes recorded yet.</Empty>}
          {data.history.map(h => (
            <details key={h.id} className="rounded-xl border bg-card p-4">
              <summary className="cursor-pointer">
                <span className="font-mono text-xs font-semibold text-primary">{h.block_id}</span> <span className="font-bold">{h.action}</span>
                <div className="mt-1 text-xs text-muted-foreground">{time(h.created_at)} · by {h.actor_label}</div>
              </summary>
              <pre className="mt-4 overflow-x-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(h.changes, null, 2)}</pre>
            </details>
          ))}
        </div>
      )}

      {data && tab === "import" && (
        <Panel>
          <h3 className="font-display text-lg font-bold">Bulk import from CSV</h3>
          <p className="mt-1 text-sm text-muted-foreground">Upload up to 100 blocks at once. Imported blocks arrive as <b>drafts</b> with origin <b>bulk</b> — review and approve them in the Blocks tab before managers can use them. The first row must be exactly:</p>
          <code className="mt-2 block overflow-x-auto rounded-lg bg-muted p-3 text-xs">{CSV_HEADER}</code>
          <Textarea aria-label="CSV content" className="mt-4 font-mono text-xs" rows={8} placeholder={`${CSV_HEADER}\nRES_03,Weekly workload check-in,Q06,Manager,Spot overload early,Ask each person...`} value={csv} onChange={e => previewCsv(e.target.value)} />
          <input
            type="file" accept=".csv,text/csv" aria-label="Choose CSV file" className="mt-3 text-sm"
            onChange={e => { const f = e.target.files?.[0]; if (f) void f.text().then(previewCsv); }}
          />
          {csvError && <p role="alert" className="mt-3 text-sm text-destructive">{csvError}</p>}
          {csvRows && (
            <div className="mt-4">
              <div className="mb-2 text-sm font-semibold">Preview · {csvRows.length} blocks</div>
              <div className="max-h-56 overflow-y-auto rounded-lg border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted"><tr>{["ID", "Name", "Area", "Min"].map((h, i) => <th key={i} className="px-2 py-2">{h}</th>)}</tr></thead>
                  <tbody>{csvRows.map(r => <tr key={r.block_id} className="border-b"><td className="px-2 py-1.5 font-mono">{r.block_id}</td><td className="px-2 py-1.5">{r.name}</td><td className="px-2 py-1.5">{r.q12_item}</td><td className="px-2 py-1.5">{r.duration_minutes ?? "—"}</td></tr>)}</tbody>
                </table>
              </div>
              <Button className="mt-4" disabled={importer.isPending} onClick={() => importer.mutate(csvRows)}><FileUp /> {importer.isPending ? "Importing…" : `Import ${csvRows.length} blocks as drafts`}</Button>
            </div>
          )}
        </Panel>
      )}

      <Dialog open={draft !== null} onOpenChange={open => { if (!open) setDraft(null); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{draft?.isNew ? "New block" : `Edit ${draft?.block.block_id}`}</DialogTitle></DialogHeader>
          {draft && (
            <form className="space-y-4" onSubmit={e => { e.preventDefault(); save.mutate(draft); }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold">Block ID
                  <Input className="mt-1 font-mono" required disabled={!draft.isNew} placeholder="RES_03" value={draft.block.block_id} onChange={e => setDraft({ ...draft, block: { ...draft.block, block_id: e.target.value.toUpperCase() } })} />
                </label>
                <label className="text-sm font-semibold">Q12 area
                  <Input className="mt-1" required placeholder="Q06" value={draft.block.q12_item} onChange={e => setDraft({ ...draft, block: { ...draft.block, q12_item: e.target.value.toUpperCase() } })} />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">Name
                  <Input className="mt-1" required value={draft.block.name} onChange={e => setDraft({ ...draft, block: { ...draft.block, name: e.target.value } })} />
                </label>
                <label className="text-sm font-semibold">Who leads it (role)
                  <Input className="mt-1" placeholder="Manager" value={draft.block.actor ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, actor: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold">Duration (minutes)
                  <Input className="mt-1" type="number" min={5} max={240} value={draft.block.duration_minutes ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, duration_minutes: e.target.value ? Number(e.target.value) : null } })} />
                </label>
                <label className="text-sm font-semibold">Cadence
                  <Input className="mt-1" placeholder="Weekly" value={draft.block.cadence ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, cadence: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold">Engagement need
                  <Input className="mt-1" value={draft.block.engagement_need ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, engagement_need: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">Objective
                  <Textarea className="mt-1" rows={2} value={draft.block.objective ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, objective: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">Instructions
                  <Textarea className="mt-1" rows={4} value={draft.block.instructions ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, instructions: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">How it's measured
                  <Textarea className="mt-1" rows={2} value={draft.block.measurement ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, measurement: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">Risk notes
                  <Textarea className="mt-1" rows={2} value={draft.block.risk_notes ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, risk_notes: e.target.value || null } })} />
                </label>
                <label className="text-sm font-semibold"><HelpLabel help="Evidence grade from the approved library review. Shown to managers on block cards.">Evidence strength</HelpLabel>
                  <select aria-label="Evidence strength" className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={draft.block.evidence_strength ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, evidence_strength: (e.target.value || null) as "strong" | "moderate" | "limited" | null } })}>
                    <option value="">Not graded</option><option value="strong">strong</option><option value="moderate">moderate</option><option value="limited">limited</option>
                  </select>
                </label>
                <label className="text-sm font-semibold">Evidence note
                  <Input className="mt-1" maxLength={500} placeholder="Short caveat shown on hover" value={draft.block.evidence_note ?? ""} onChange={e => setDraft({ ...draft, block: { ...draft.block, evidence_note: e.target.value || null } })} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{draft.isNew ? "The block is created as a draft with origin manual. Approve it to make it available to managers." : "Edits apply immediately; an active block stays active."} The change is recorded in the history.</p>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save block"}</Button>
              {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={trialBlock!==null} onOpenChange={open=>{if(!open)setTrialBlock(null);}}><DialogContent><DialogHeader><DialogTitle>Trial · {trialBlock?.name}</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Available for new plans until the trial ends. Then HR / Dev reviews observed results and decides whether to keep it active. Existing plans remain intact.</p><label className="text-sm font-semibold">Trial lifespan (days)<Input aria-label="Trial lifespan" type="number" min={1} max={365} value={trialDays} onChange={e=>setTrialDays(Number(e.target.value))} /></label><Button disabled={maturity.isPending||trialDays<1||trialDays>365} onClick={()=>{if(trialBlock)maturity.mutate({ids:[trialBlock.block_id],action:"trial"});}}><CirclePlay />Start trial</Button></DialogContent></Dialog>

      <Dialog open={reviewing !== null} onOpenChange={open => { if (!open) setReviewing(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{reviewing?.action === "reject" ? "Reject" : "Approve"} {reviewing?.block.name}?</DialogTitle></DialogHeader>
          <label className="text-sm font-semibold"><HelpLabel help="Saved with your decision. Only equivalent future proposals can reuse it; ambiguous cases stay pending.">Review reason</HelpLabel><Textarea aria-label="Review reason" value={feedbackReason} onChange={e => setFeedbackReason(e.target.value)} maxLength={500} className="mt-2" /></label>
          <Button variant={reviewing?.action === "reject" ? "destructive" : "default"} disabled={status.isPending || feedbackReason.trim().length < 3} onClick={() => { if (reviewing) status.mutate({ block_id: reviewing.block.block_id, action: reviewing.action, feedbackReason }); }}>{reviewing?.action === "reject" ? <X /> : <Check />}{status.isPending ? "Saving…" : "Confirm decision"}</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {deleting?.block_id}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The block and its graph links are removed; the change history is retained. Blocks already used in plans cannot be deleted — suspend them instead. Enter the block id to confirm.</p>
          <Input aria-label="Deletion confirmation" value={confirm} onChange={e => setConfirm(e.target.value)} />
          <Button variant="destructive" disabled={confirm !== deleting?.block_id || remove.isPending} onClick={() => remove.mutate()}><Trash2 />{remove.isPending ? "Deleting…" : "Delete block"}</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PendingReview({ block }: { block: BlockRow }) {
  const details = block.review_details as { similar?: Awaited<ReturnType<typeof proposeBlock>>["similar"]; learning?: Awaited<ReturnType<typeof proposeBlock>>["learning"]; error?: string | null; matches?: string[]; reviewed?: boolean };
  return <ProposalReview review={{ ok: true, block_id: block.block_id, decision: "pending", similar: details.similar ?? [], reviewError: details.error ?? null, learning: details.learning ?? null, capacityReached: details.reviewed === true && details.matches?.length === 0 }} />;
}
