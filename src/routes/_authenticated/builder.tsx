import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCopy } from "@/lib/app-config";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowDown, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, Clock, GripVertical, Plus, RotateCcw, Save, Sparkles, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { deletePlan, getEligible, recommendPlan, savePlan } from "@/lib/huddle.functions";
import { getPlanLinks, rejectRecommendation, recordNoPlan } from "@/lib/plan-screens.functions";
import { proposeBlock } from "@/lib/blocks.functions";
import { blocksQ, itemsQ, plansQ } from "@/lib/queries";
import { MAX_PLAN_BLOCKS, checkManagerSequence, isEdge } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Empty, PageTitle, Panel, Pill } from "@/components/hu/kit";
import { EvidenceCards, askHuddle } from "@/components/hu/ChatPanel";
import { ProposalReviewDialog } from "@/components/hu/ProposalReviewDialog";
import { canEditPlan, canDeletePlan, canRejectRecommendation, planStage, followUpDate, FOLLOW_UP_QUESTIONS } from "@/lib/lifecycle.rules";
import { cn, planNumber } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/builder")({
  validateSearch: (s: Record<string, unknown>): { plan?: string } => (typeof s["plan"] === "string" ? { plan: s["plan"] } : {}),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Action Plan Builder — HuddleUp" },
      { name: "description", content: "Drag approved action blocks into a plan, reorder them, and schedule each step." },
      { property: "og:title", content: "Action Plan Builder — HuddleUp" },
      { property: "og:description", content: "Build and adjust your team's action plan from approved blocks." },
    ],
  }),
  component: Builder,
});

type Step = { uid: string; block_id: string; due_date: string; owner: string; note: string };
type BlockRow = { block_id: string; name: string; actor: string | null; duration_minutes: number | null; q12_item: string; measurement: string | null; evidence_strength?: string | null; evidence_note?: string | null; eligibility_rules?: { measurement_window_weeks?: number } | null };

const addDays = (d: number) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  return t.toISOString().slice(0, 10);
};
const uid = () => Math.random().toString(36).slice(2, 10);

function Builder() {
  const copy = useCopy();
  const { teamId, sessionId } = useApp();
  const why = useMutation({ mutationFn: () => askHuddle({ message: "Why this plan?", sessionId, blockId: null, forceAgent: "evidence_plan" }), onError: (e) => toast.error(e.message) });
  const qc = useQueryClient();
  const plans = useQuery(plansQ(teamId));
  const { data: blocks } = useQuery(blocksQ);
  const { data: edges = [] } = useQuery({ queryKey: ["plan-links"], queryFn: () => getPlanLinks() });
  const { plan: planParam } = Route.useSearch();
  const navTo = useNavigate();
  const [planTab, setPlanTab] = useState("unfinished");
  const [periodNote, setPeriodNote] = useState<string | null>(null);
  const [exception, setException] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const reject = useMutation({mutationFn: (planId: string) => rejectRecommendation({data:{planId}}), onSuccess: () => { void qc.invalidateQueries({queryKey:["plans",teamId]}); setPlanTab("removed"); void navTo({to:"/builder",search:{}}); toast.success("Recommendation rejected — history retained"); }, onError: e => toast.error(e.message)});
  const noPlan = useMutation({mutationFn: () => recordNoPlan({data:{note:periodNote ?? ""}}), onSuccess: () => {setPeriodNote(null); toast.success("Period review saved: no plan");}, onError:e=>toast.error(e.message)});
  const { data: items = [] } = useQuery(itemsQ);
  const allPlans = plans.data ?? [];
  const openPlans = allPlans.filter(p => planTab === "unfinished" ? !["completed", "removed"].includes(p.status) : planStage(p) === planTab);
  const plan = allPlans.find(p => p.plan_id === planParam) ?? openPlans[0];
  const historical = !!plan && (plan.is_simulated || plan.plan_blocks.some(b=>b.block_id.startsWith("FUP_")));
  const editable = !!plan && !historical && canEditPlan(plan);
  const removePlan = useMutation({ mutationFn: () => { if (!plan) throw new Error("Select a plan"); return deletePlan({ data: { planId: plan.plan_id } }); }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["plans", teamId] }); setPlanTab("removed"); void navTo({ to: "/builder", search: {} }); toast.success("Plan deleted · history retained"); }, onError: e => toast.error(e.message) });
  const focus = plan?.focus_item ?? undefined;
  const eligible = useQuery({ queryKey: ["eligible", teamId, focus ?? ""], queryFn: () => getEligible({ data: { teamId, ...(focus ? { focusItem: focus } : {}) } }) });

  const saved: Step[] = useMemo(
    () =>
      plan
        ? [...plan.plan_blocks]
            .filter((p) => p.decision !== "removed")
            .sort((a, b) => a.position - b.position)
            .map((p, i) => ({
              uid: `${p.plan_id}-${p.position}`,
              block_id: p.replaced_by_block_id ?? p.block_id,
              due_date: p.due_date ?? addDays(7 * (i + 1)),
              owner: p.owner ?? "",
              note: p.note ?? "",
            }))
        : [],
    [plan],
  );
  const [steps, setSteps] = useState<Step[]>([]);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [propose, setPropose] = useState<{ name: string; objective: string; instructions: string; duration: string; area: string } | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewProposal, setReviewProposal] = useState({ name: "", area: "" });
  const proposeMut = useMutation({
    onMutate: () => { setReviewProposal({ name: propose?.name ?? "", area: propose?.area ?? "" }); setReviewOpen(true); },
    mutationFn: () => {
      if (!propose) throw new Error("Enter a proposal");
      return proposeBlock({ data: {
        name: propose.name, q12_item: propose.area, actor: "Manager", objective: propose.objective, instructions: propose.instructions,
        duration_minutes: propose.duration ? Number(propose.duration) : null, cadence: null, measurement: null, risk_notes: null, engagement_need: null,
      } });
    },
    onSuccess: () => { setPropose(null); setReviewOpen(true); void qc.invalidateQueries({ queryKey: ["blocks"] }); void qc.invalidateQueries({ queryKey: ["edges"] }); void qc.invalidateQueries({ queryKey: ["eligible"] }); },
    onError: () => setReviewOpen(true),
  });
  useEffect(() => {
    setSteps(saved);
    setException(plan?.size_exception ?? false);
    setExceptionReason(plan?.size_exception_reason ?? "");
    setDirty(false);
  }, [saved]);

  const update = (next: Step[]) => {
    if (!editable) return;
    setSteps(next);
    setDirty(true);
  };
  const byId = (id: string) => blocks?.find((b) => b.block_id === id) as BlockRow | undefined;
  const eligIds = (eligible.data ?? []).map((e) => e.block_id);
  const seq = steps.map((s) => s.block_id);
  const maxBlocks = exception ? 5 : MAX_PLAN_BLOCKS;
  const checks = checkManagerSequence(seq, eligIds, edges, (blocks ?? []) as never, undefined, { sizeException: exception });
  const hardOk = checks.filter((c) => c.hard).every((c) => c.pass) && (steps.length !== 5 || !!exceptionReason.trim());
  const last = seq[seq.length - 1];
  const followUpPreview = steps.length ? ((plan as { follow_up_date?: string | null } | undefined)?.follow_up_date ?? followUpDate(steps, (blocks ?? []).filter((b) => seq.includes(b.block_id)) as never)) : null;
  const library = (blocks ?? []).filter((b) => eligIds.includes(b.block_id)) as BlockRow[];
  const totalMin = steps.reduce((a, s) => a + (byId(s.block_id)?.duration_minutes ?? 0), 0);

  function addBlock(id: string, at = steps.length) {
    if (!editable) return;
    if (steps.length >= maxBlocks) { toast.error(`A plan holds up to ${maxBlocks} blocks. Remove one first.`); return; }
    if (seq.includes(id)) { toast.error("That block is already in the plan."); return; }
    const next = [...steps];
    next.splice(at, 0, { uid: uid(), block_id: id, due_date: addDays(7 * (at + 1)), owner: "", note: "" });
    update(next);
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  function onDragStart(e: DragStartEvent) {
    setDragging(String(e.active.id));
  }
  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const a = String(e.active.id);
    const o = e.over ? String(e.over.id) : null;
    if (!o) return;
    if (a.startsWith("lib:")) {
      const idx = steps.findIndex((s) => s.uid === o);
      addBlock(a.slice(4), idx === -1 ? steps.length : idx);
      return;
    }
    const from = steps.findIndex((s) => s.uid === a);
    const to = steps.findIndex((s) => s.uid === o);
    if (from !== -1 && to !== -1 && from !== to) update(arrayMove(steps, from, to));
  }
  const move = (i: number, d: -1 | 1) => update(arrayMove(steps, i, i + d));

  const save = useMutation({
    mutationFn: (accept: boolean) =>
      { if (!plan || !editable) throw new Error("Only drafts and new plans can be edited."); return savePlan({ data: { planId: plan.plan_id, accept, sizeException: exception, sizeExceptionReason: exceptionReason, steps: steps.map((s) => ({ block_id: s.block_id, due_date: s.due_date || null, owner: s.owner || null, note: s.note || null })) } }); },
    onSuccess: (_r, accept) => {
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      toast.success(accept ? "Action plan accepted. Your team can start." : "Draft saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  const recommend = useMutation({
    mutationFn: () => recommendPlan({ data: { teamId } }),
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.refused ? "Not enough responses to recommend a plan." : "The recommendation did not pass its checks."); return; }
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      toast.success("Recommended plan ready. Adjust it as you like.");
    },
    onError: (e) => toast.error(e.message),
  });

  const draggingBlock = dragging ? byId(dragging.startsWith("lib:") ? dragging.slice(4) : steps.find((s) => s.uid === dragging)?.block_id ?? "") : undefined;

  return (
    <div>
      <PageTitle
        title={copy("builder.title")}
        sub="Drag approved blocks into your plan, reorder them, and schedule each step. HuddleUp checks every change against the Action Graph."
        right={
          plan && (
            <div className="flex flex-wrap gap-2">
              <Button help="Explain this plan using approved evidence; this makes an AI call." variant="outline" size="sm" onClick={() => why.mutate()} disabled={why.isPending}><Sparkles /> {why.isPending ? "Explaining…" : "Why this plan?"}</Button>
              <Button help="Discard unsaved adjustments and restore the saved plan." variant="ghost" size="sm" onClick={() => { setSteps(saved); setDirty(false); }} disabled={!editable || !dirty}><RotateCcw /> Undo changes</Button>
              <Button help={!editable ? "Only drafts and new plans can be edited." : !hardOk ? "Resolve the required plan checks before saving." : "Save your adjustments without accepting the plan."} variant="outline" size="sm" onClick={() => save.mutate(false)} disabled={!editable || !hardOk || save.isPending}><Save /> Save draft</Button>
              {canRejectRecommendation(plan) && <Button variant="outline" size="sm" disabled={reject.isPending} onClick={() => {if(window.confirm("Reject this recommendation?")) reject.mutate(plan.plan_id);}}>Reject recommendation</Button>}
              {canDeletePlan(plan) && !historical && <Button help="Remove this plan from active work while retaining its history." variant="destructive" size="sm" disabled={removePlan.isPending} onClick={() => { if (window.confirm("Delete this plan? Its history will be retained.")) removePlan.mutate(); }}><Trash2 /> Delete plan</Button>}
              <Button help={!editable ? "Only drafts and new plans can be accepted here." : !hardOk ? "Resolve the required plan checks before accepting." : "Accept this sequence. Further block edits will be locked."} size="sm" onClick={() => save.mutate(true)} disabled={!editable || !hardOk || save.isPending}><Check /> Accept plan</Button>
            </div>
          )
        }
      />

      <section className="mb-6 rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Your plans</h2>
            <Button variant="ghost" size="sm" onClick={() => setPeriodNote("")}>No plan this period</Button>
            <p className="text-sm text-muted-foreground">Pick a plan to open it below.</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Plan status">
            {[["unfinished", "Active"], ["draft", "Drafts"], ["new", "New"], ["accepted", "Accepted"], ["in_progress", "In progress"], ["completed", "Completed"], ["removed", "Deleted"]].map(([id, label]) => {
              const n = allPlans.filter(p => id === "unfinished" ? !["completed", "removed"].includes(p.status) : planStage(p) === id).length;
              const on = planTab === id;
              return (
                <button key={id} role="tab" aria-selected={on} onClick={() => { setPlanTab(id ?? "unfinished"); void navTo({ to: "/builder", search: {} }); }}
                  className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                  {label}<span className={cn("ml-1.5 tabular-nums", on ? "text-primary" : "opacity-60")}>{n}</span>
                </button>
              );
            })}
          </div>
        </div>
        {periodNote !== null && <form className="mt-3 space-y-2" onSubmit={e=>{e.preventDefault();noPlan.mutate();}}><Textarea required aria-label="No plan note" placeholder="Why no plan this period?" value={periodNote} onChange={e=>setPeriodNote(e.target.value)} /><Button type="submit" size="sm" disabled={!periodNote.trim() || noPlan.isPending}>Save period review</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setPeriodNote(null)}>Cancel</Button></form>}
        {openPlans.length > 0 && (
          <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
            {openPlans.map((p) => {
              const stage = planStage(p);
              const total = (p.plan_blocks ?? []).filter((x) => x.decision !== "removed").length;
              const done = new Set((p.events ?? []).filter((e) => e.event_type === "completed" && e.block_id).map((e) => e.block_id)).size;
              const pct = total ? Math.round((Math.min(done, total) / total) * 100) : 0;
              const sel = p.plan_id === plan?.plan_id;
              const tone = stage === "in_progress" ? "bg-mint" : stage === "accepted" ? "bg-lavender" : stage === "completed" ? "bg-muted" : "bg-peach";
              return (
                <button key={p.plan_id} onClick={() => navTo({ to: "/builder", search: { plan: p.plan_id } })}
                  className={cn("group w-60 shrink-0 rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md", sel ? "border-primary ring-2 ring-primary/30" : "bg-background")}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Plan #{planNumber(plans.data, p.plan_id) ?? p.plan_id}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize text-foreground", tone)}>{stage.replace("_", " ")}</span>
                  </div>
                  <div className="mt-2 font-display text-base font-bold leading-tight">{p.focus_item} · {items.find((i) => i.item_id === p.focus_item)?.short_label ?? "Focus area"}</div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{total} steps</span><span className="tabular-nums">{pct}% done</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
                  {p.is_simulated && <Pill className="mt-2">Simulated history</Pill>}
                  <div className="mt-2 text-[11px] text-muted-foreground">Created {new Date(p.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(new Date(p.created_at).getFullYear() !== new Date().getFullYear() ? {year:"numeric"} : {}) })}</div>
                </button>
              );
            })}
          </div>
        )}
      </section>
      {plans.isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-muted" />
      ) : !plan ? planTab !== "unfinished" && planTab !== "new" ? <Empty>No plans in this group.</Empty> : (
        <Panel tint className="text-center">
          <Sparkles className="mx-auto size-8 text-primary" />
          <h2 className="mt-2 text-lg font-bold">Start your action plan</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">HuddleUp suggests a starting sequence from your team's focus area. You can then drag, reorder and schedule every step.</p>
          <Button className="mt-4" onClick={() => recommend.mutate()} disabled={recommend.isPending}><Sparkles /> Get recommended plan</Button>
        </Panel>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
            {/* Library */}
            <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Approved blocks for your team</div>
              {eligible.isLoading && <div className="h-24 animate-pulse rounded-lg bg-muted" />}
              {library.map((b) => (
                <LibraryCard key={b.block_id} b={b} used={!editable || seq.includes(b.block_id)} suggested={seq.some(id => isEdge(edges, id, b.block_id)) && !seq.includes(b.block_id)} trial={seq.some(id => edges.some(e=>e.from_block_id===id && e.to_block_id===b.block_id && e.trial))} onAdd={() => addBlock(b.block_id)} />
              ))}
              {!eligible.isLoading && library.length === 0 && <Empty>No eligible blocks for this team.</Empty>}
              <p className="text-xs text-muted-foreground">Drag a block into the plan or tap +. “Fits next” marks blocks that link from your last step.</p>
              {propose ? (
                <form className="space-y-2 rounded-xl border bg-card p-3" onSubmit={(e) => { e.preventDefault(); proposeMut.mutate(); }}>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Propose a new block</div>
                  <label className="text-xs font-semibold">Q12 area<select required aria-label="Proposal area" className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={propose.area} onChange={e => setPropose({ ...propose, area: e.target.value })}><option value="">Select an area</option>{items.map(i => <option key={i.item_id} value={i.item_id}>{i.item_id} · {i.short_label}</option>)}</select></label>
                  <Input required aria-label="Block name" placeholder="Name, e.g. Peer recognition circle" value={propose.name} onChange={(e) => setPropose({ ...propose, name: e.target.value })} />
                  <Textarea required aria-label="Why it helps" rows={2} placeholder="Why would this help your team?" value={propose.objective} onChange={(e) => setPropose({ ...propose, objective: e.target.value })} />
                  <Textarea required minLength={10} aria-label="How it works" rows={2} placeholder="How would you run it?" value={propose.instructions} onChange={(e) => setPropose({ ...propose, instructions: e.target.value })} />
                  <Input aria-label="Duration in minutes" type="number" min={5} max={240} placeholder="Minutes" value={propose.duration} onChange={(e) => setPropose({ ...propose, duration: e.target.value })} />
                  <div className="flex gap-2">
                    <Button size="sm" type="submit" disabled={proposeMut.isPending}>{proposeMut.isPending ? "AI reviewing similarity…" : "Submit for review"}</Button>
                    <Button size="sm" variant="ghost" type="button" onClick={() => setPropose(null)}>Cancel</Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Unique proposals are automatically approved within the active-block limit. Similar proposals wait for HR / Dev.</p>
                </form>
              ) : (
                <Button help="Suggest a block for a Q12 area. AI checks for similar active and historical blocks before rule-based approval." variant="outline" size="sm" className="w-full" onClick={() => setPropose({ name: "", objective: "", instructions: "", duration: "", area: focus ?? "" })}><Plus /> Propose a new block</Button>
              )}
              {(proposeMut.isPending || proposeMut.data || proposeMut.error) && <Button variant="outline" size="sm" className="w-full" onClick={() => setReviewOpen(true)}><Sparkles />{proposeMut.isPending ? "View AI review" : "View review decision"}</Button>}
            </aside>

            {/* Plan canvas */}
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold text-muted-foreground">Plan #{planNumber(plans.data, plan.plan_id) ?? plan.plan_id}</span>
                <Pill tone="navy">{planStage(plan).replace("_", " ")}</Pill>
                {dirty && <Pill tone="warn">unsaved changes</Pill>}
                <span className="ml-auto flex items-center gap-1 text-muted-foreground"><Clock className="size-4" /> {totalMin} min total · {steps.length}/{maxBlocks} blocks</span>
              </div>

              {plan.recommendation_explanation && <div className="mb-4 border-l-2 border-primary pl-4 text-sm leading-relaxed">{plan.recommendation_explanation}</div>}
              {editable && <div className="mb-4 space-y-2"><Button variant="outline" size="sm" onClick={()=>{setException(!exception);setDirty(true);}}> {exception ? "Cancel 5-block exception" : "Request 5-block exception"}</Button>{exception && <Textarea required aria-label="5-block exception reason" placeholder="Required reason for a 5-block plan" value={exceptionReason} onChange={e=>{setExceptionReason(e.target.value);setDirty(true);}} />}</div>}
              <PlanDrop empty={steps.length === 0}>
                <SortableContext items={steps.map((s) => s.uid)} strategy={verticalListSortingStrategy}>
                  {steps.map((s, i) => {
                    const b = byId(s.block_id);
                    const next = steps[i + 1];
                    const linked = next ? seq.slice(0,i+1).some(id=>isEdge(edges,id,next.block_id)) : true;
                    return (
                      <Fragment key={s.uid}>
                        <StepCard
                          readOnly={!editable}
                          step={s}
                          index={i}
                          b={b}
                          eligible={eligIds.includes(s.block_id)}
                          open={open === s.uid}
                          onToggle={() => setOpen(open === s.uid ? null : s.uid)}
                          onChange={(p) => update(steps.map((x) => (x.uid === s.uid ? { ...x, ...p } : x)))}
                          onRemove={() => update(steps.filter((x) => x.uid !== s.uid))}
                          onUp={i > 0 ? () => move(i, -1) : undefined}
                          onDown={i < steps.length - 1 ? () => move(i, 1) : undefined}
                        />
                        {next && (
                          <div className={cn("flex items-center justify-center gap-2 py-1.5 text-xs", linked ? "text-primary" : "text-destructive")}>
                            <ArrowDown className="size-4" />
                            {linked ? "Linked on the Action Graph" : "These two steps are not linked — reorder or swap a block"}
                          </div>
                        )}
                      </Fragment>
                    );
                  })}
                 </SortableContext>
              </PlanDrop>

              {steps.length > 0 && (
                <div className="mt-3 rounded-xl border border-dashed bg-muted/40 p-4" aria-label="Fixed follow-up step">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-muted-foreground">{steps.length + 1}</span>
                    <span className="font-bold">Follow-up pulse</span>
                    <Pill tone="navy" help="Follow-up is a fixed system step, not a block. It cannot be removed, replaced, reordered or costed.">System step · locked</Pill>
                    {followUpPreview && <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3" /> {followUpPreview}</span>}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">After the measurement window, the focus item is re-asked in a pulse and you answer two questions: “{FOLLOW_UP_QUESTIONS[0]}” and “{FOLLOW_UP_QUESTIONS[1]}”. This produces the plan's outcome.</p>
                </div>
              )}

              {why.data && (
                <Panel className="mt-5">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why this plan</div>
                  {why.data.payload.items?.length ? <EvidenceCards items={why.data.payload.items} note={why.data.payload.note} packetSources={why.data.payload.packetSources} scores={why.data.payload.scores} traceId={why.data.traceId} /> : <p className="text-sm">{why.data.answer}</p>}
                </Panel>
              )}
              <Panel className="mt-5">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Plan checks</div>
                <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                  {checks.map((c) => (
                    <li key={c.name} className="flex items-start gap-2">
                      {c.pass ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", c.hard ? "text-destructive" : "text-warning")} />}
                      <span>{c.detail}{!c.pass && !c.hard && <span className="text-muted-foreground"> (recommended)</span>}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
          <DragOverlay>{draggingBlock ? <div className="rounded-xl border bg-card px-3 py-2 shadow-lg"><span className="font-mono text-xs font-semibold text-primary">{draggingBlock.block_id}</span> <span className="text-sm font-semibold">{draggingBlock.name}</span></div> : null}</DragOverlay>
        </DndContext>
      )}
      <ProposalReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} name={reviewProposal.name} area={reviewProposal.area} pending={proposeMut.isPending} review={proposeMut.isPending ? undefined : proposeMut.data} error={proposeMut.isPending ? null : proposeMut.error} />
    </div>
  );
}

function PlanDrop({ children, empty }: { children: ReactNode; empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: "plan" });
  return (
    <div ref={setNodeRef} className={cn("min-h-40 rounded-xl border-2 border-dashed p-3 transition", isOver ? "border-primary bg-secondary" : "border-border")}>
      {empty && <div className="grid h-36 place-items-center text-sm text-muted-foreground">Drop blocks here to build your plan</div>}
      {children}
    </div>
  );
}

function LibraryCard({ b, used, suggested, trial, onAdd }: { b: BlockRow; used: boolean; suggested: boolean; trial: boolean; onAdd: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `lib:${b.block_id}`, disabled: used });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "flex items-start gap-2 rounded-xl border bg-card p-3 transition",
        used ? "opacity-50" : "cursor-grab hover:border-primary active:cursor-grabbing",
        suggested && "border-primary ring-1 ring-primary",
        isDragging && "opacity-30",
      )}
    >
      <GripVertical className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs font-semibold text-primary">{b.block_id}</span>
          {suggested && <Pill tone="ok">Fits next</Pill>}{trial && !used && <Pill tone="warn">Trial link</Pill>}
          {used && <Pill>in plan</Pill>}
          {b.evidence_strength && <Pill tone="soft" {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>}
        </div>
        <div className="text-sm font-semibold leading-snug">{b.name}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{b.actor} · {b.duration_minutes} min</div>
      </div>
      {!used && (
        <Button size="icon" variant="ghost" className="size-7" onPointerDown={(e) => e.stopPropagation()} onClick={onAdd} aria-label={`Add ${b.name}`}>
          <Plus />
        </Button>
      )}
    </div>
  );
}

function StepCard(props: {
  readOnly: boolean;
  step: Step;
  index: number;
  b: BlockRow | undefined;
  eligible: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (p: Partial<Step>) => void;
  onRemove: () => void;
  onUp?: (() => void) | undefined;
  onDown?: (() => void) | undefined;
}) {
  const { readOnly, step, index, b, eligible, open, onToggle, onChange, onRemove, onUp, onDown } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.uid, disabled: readOnly });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("rounded-xl border bg-card shadow-[var(--shadow-card)]", isDragging && "z-10 opacity-60", !eligible && "border-destructive")}>
      <div className="flex items-center gap-3 p-4">
        <Button variant="ghost" size="icon" disabled={readOnly} {...attributes} {...listeners} className="cursor-grab touch-none text-muted-foreground hover:text-primary active:cursor-grabbing" aria-label="Drag to reorder">
          <GripVertical />
        </Button>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-primary">{step.block_id}</span>
            {!eligible && <Pill tone="bad">not eligible</Pill>}
            {b?.evidence_strength && <Pill tone="soft" {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>}
          </div>
          <Link to="/blocks/$blockId" params={{ blockId: step.block_id }} className="block truncate font-bold hover:underline">{b?.name ?? step.block_id}</Link>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><CalendarDays className="size-3" /> {step.due_date || "no date"}</span>
            <span className="flex items-center gap-1"><User className="size-3" /> {step.owner || b?.actor}</span>
            <span className="flex items-center gap-1"><Clock className="size-3" /> {b?.duration_minutes} min</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <Button size="icon" variant="ghost" className="size-8" onClick={onUp} disabled={readOnly || !onUp} aria-label="Move up"><ChevronUp /></Button>
          <Button size="icon" variant="ghost" className="size-8" onClick={onDown} disabled={readOnly || !onDown} aria-label="Move down"><ChevronDown /></Button>
          <Button help={open ? "Collapse this step’s details." : readOnly ? "View the saved schedule, owner and notes." : "Adjust this step’s due date, owner and notes."} size="sm" variant="ghost" onClick={onToggle}>{open ? "Close" : readOnly ? "Details" : "Adjust"}</Button>
          <Button size="icon" variant="ghost" className="size-8 text-destructive" disabled={readOnly} onClick={onRemove} aria-label="Remove step"><Trash2 /></Button>
        </div>
      </div>
      {open && (
        <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Due date
            <Input disabled={readOnly} type="date" className="mt-1" value={step.due_date} onChange={(e) => onChange({ due_date: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Owner
            <Input disabled={readOnly} className="mt-1" placeholder={b?.actor ?? "Who leads this step"} value={step.owner} maxLength={80} onChange={(e) => onChange({ owner: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">
            Notes for this step
            <Textarea disabled={readOnly} className="mt-1" rows={2} maxLength={500} placeholder="e.g. Run it in the Monday stand-up" value={step.note} onChange={(e) => onChange({ note: e.target.value })} />
          </label>
          {b?.measurement && <div className="text-xs text-muted-foreground sm:col-span-2">How it's measured: {b.measurement}</div>}
        </div>
      )}
    </div>
  );
}
