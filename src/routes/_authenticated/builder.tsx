import { createFileRoute, Link, useNavigate, useBlocker } from "@tanstack/react-router";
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
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, Clock, GripVertical, Home, Plus, RotateCcw, Save, Sparkles, Trash2, User } from "lucide-react";
import { CoachPortrait } from "@/components/hu/CoachPortrait";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { analyzeTeam, deletePlan, getEligible, recommendPlan, savePlan } from "@/lib/huddle.functions";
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
import { WIZARD_STEPS, entryStep, adjustBlocker, scheduleBlocker, canJumpTo, friendlyActionText } from "@/lib/plan-wizard.rules";
import { cn, planNumber } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/builder")({
  validateSearch: (s: Record<string, unknown>): { plan?: string; step?: number; area?: string } => ({
    ...(typeof s["plan"] === "string" ? { plan: s["plan"] } : {}),
    ...(typeof s["step"] === "number" ? { step: s["step"] } : {}),
    ...(typeof s["area"] === "string" ? { area: s["area"] } : {}),
  }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Action Plan Builder — HuddleUp" },
      { name: "description", content: "A guided five-step flow: focus area, recommendation, adjust, schedule, review and accept." },
      { property: "og:title", content: "Action Plan Builder — HuddleUp" },
      { property: "og:description", content: "Build a simple team plan with clear actions, dates and owners." },
    ],
  }),
  component: Builder,
});

type Step = { uid: string; block_id: string; due_date: string; owner: string; note: string };
type BlockRow = { block_id: string; name: string; actor: string | null; duration_minutes: number | null; q12_item: string; measurement: string | null; objective: string | null; instructions: string | null; evidence_strength?: string | null; evidence_note?: string | null; eligibility_rules?: { measurement_window_weeks?: number } | null };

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
  const { plan: planParam, step: stepParam, area: areaParam } = Route.useSearch();
  const navTo = useNavigate();
  const [planTab, setPlanTab] = useState("unfinished");
  const [periodNote, setPeriodNote] = useState<string | null>(null);
  const [exception, setException] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [acceptedPlanId, setAcceptedPlanId] = useState<string | null>(null);
  const reject = useMutation({mutationFn: (planId: string) => rejectRecommendation({data:{planId}}), onSuccess: () => { void qc.invalidateQueries({queryKey:["plans",teamId]}); setPlanTab("removed"); void navTo({to:"/builder",search:{}}); toast.success("Recommendation rejected — history retained"); }, onError: e => toast.error(e.message)});
  const noPlan = useMutation({mutationFn: () => recordNoPlan({data:{note:periodNote ?? ""}}), onSuccess: () => {setPeriodNote(null); toast.success("Period review saved: no plan");}, onError:e=>toast.error(e.message)});
  const { data: items = [] } = useQuery(itemsQ);
  const allPlans = plans.data ?? [];
  const openPlans = allPlans.filter(p => planTab === "unfinished" ? !["completed", "removed"].includes(p.status) : planStage(p) === planTab);
  // Step 1 (focus area) opens without a selected plan, even when other plans exist.
  const plan = allPlans.find(p => p.plan_id === planParam) ?? (stepParam === 1 ? undefined : openPlans[0]);
  const historical = !!plan && (plan.is_simulated || plan.plan_blocks.some(b=>b.block_id.startsWith("FUP_")));
  const editable = !!plan && !historical && canEditPlan(plan);
  const wizard = editable || (!plan && (planTab === "unfinished" || planTab === "new"));
  const entry = entryStep(plan ?? null) ?? 1;
  const step = !wizard ? 0 : !plan ? 1 : Math.min(5, Math.max(1, stepParam ?? entry));
  const [maxReached, setMaxReached] = useState(step);
  useEffect(() => { setMaxReached((m) => Math.max(m, step)); }, [step]);
  useEffect(() => { setMaxReached(entryStep(plan ?? null) ?? 1); setAcceptedPlanId(null); setOpenLibrary(null); }, [plan?.plan_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const removePlan = useMutation({ mutationFn: () => { if (!plan) throw new Error("Select a plan"); return deletePlan({ data: { planId: plan.plan_id } }); }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["plans", teamId] }); setPlanTab("removed"); void navTo({ to: "/builder", search: {} }); toast.success("Plan deleted · history retained"); }, onError: e => toast.error(e.message) });
  const focus = plan?.focus_item ?? undefined;
  const eligible = useQuery({ queryKey: ["eligible", teamId, focus ?? ""], queryFn: () => getEligible({ data: { teamId, ...(focus ? { focusItem: focus } : {}) } }) });

  // Step 1: focus area analysis (team score, company score, gap, suggested area).
  const [area, setArea] = useState<string | null>(areaParam ?? null);
  const analysis = useQuery({ queryKey: ["analyze", teamId, area ?? ""], queryFn: () => analyzeTeam({ data: { teamId, ...(area ? { focusItem: area } : {}) } }), placeholderData: (p) => p, enabled: wizard });
  const sig = analysis.data && !analysis.data.refused ? analysis.data : null;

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
  const [openLibrary, setOpenLibrary] = useState<string | null>(null);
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
  const measurementWeeks = steps.length ? Math.max(6, ...steps.map(s => Number(byId(s.block_id)?.eligibility_rules?.measurement_window_weeks) || 0)) : 6;
  const library = (blocks ?? []).filter((b) => eligIds.includes(b.block_id)) as BlockRow[];
  const totalMin = steps.reduce((a, s) => a + (byId(s.block_id)?.duration_minutes ?? 0), 0);
  const itemLabel = (id?: string | null) => items.find((i) => i.item_id === id)?.short_label ?? "Focus area";
  const actionText = (text: string) => friendlyActionText(text, blocks ?? [], items);
  const actionNames = Object.fromEntries((blocks ?? []).map((b) => [b.block_id, b.name]));
  const checkLabels: Record<string, string> = {
    size: "Number of actions", first_focus: "First action", unique: "No repeated actions", eligibility: "Actions available",
    graph: "Action order", requires_prior: "An earlier action is needed", requires_in_plan: "A companion action is needed",
    optional_first: "Choose a different first action", basic_needs_first: "Start with basic needs", "5-action exception reason": "Explain why this plan needs 5 actions",
  };

  function addBlock(id: string, at = steps.length) {
    if (!editable) return;
    if (steps.length >= maxBlocks) { toast.error(`A plan can have up to ${maxBlocks} actions. Remove one first.`); return; }
    if (seq.includes(id)) { toast.error("That action is already in the plan."); return; }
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
      setDirty(false);
      if (accept && plan) setAcceptedPlanId(plan.plan_id);
      toast.success(accept ? "Action plan accepted. Your team can start." : "Draft saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  const recommend = useMutation({
    mutationFn: () => recommendPlan({ data: { teamId, ...(area ? { focusItem: area } : {}) } }),
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.refused ? "Not enough responses to recommend a plan." : "The recommendation did not pass its checks."); return; }
      qc.invalidateQueries({ queryKey: ["plans", teamId] });
      toast.success("Recommended plan ready. Adjust it as you like.");
      if (r.planId) void navTo({ to: "/builder", search: { plan: r.planId, step: 2 } });
    },
    onError: (e) => toast.error(e.message),
  });

  // Step navigation keeps the place in the URL so refresh and the browser back button work.
  const goStep = (n: number) => navTo({ to: "/builder", search: { ...(plan ? { plan: plan.plan_id } : {}), ...(area ? { area } : {}), step: n } });

  // Leaving the flow with unsaved changes asks to save or discard; moving between steps never loses edits.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      const p = (l: unknown) => (l as { location?: { pathname?: string } }).location?.pathname;
      return dirty && editable && p(current) !== p(next);
    },
    withResolver: true,
  });
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty && editable) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, editable]);

  const continueFocus = () => {
    const focusItem = area ?? sig?.focusItem;
    const existing = allPlans.find((p) => p.focus_item === focusItem && p.status === "proposed");
    if (existing) { void navTo({ to: "/builder", search: { plan: existing.plan_id, step: entryStep(existing) ?? 2 } }); return; }
    recommend.mutate();
  };

  const step3Blocker = adjustBlocker(checks, exception && steps.length === 5, exceptionReason);
  const step4Blocker = scheduleBlocker(steps);
  const step3BlockerLabel = step3Blocker ? checkLabels[step3Blocker] ?? actionText(step3Blocker) : null;
  const draggingBlock = dragging ? byId(dragging.startsWith("lib:") ? dragging.slice(4) : steps.find((s) => s.uid === dragging)?.block_id ?? "") : undefined;

  // Built lazily: it dereferences the selected plan, which does not exist on step 1.
  const renderEditorCanvas = () => (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* Library */}
        <aside className="space-y-3 rounded-2xl border bg-muted/30 p-3 lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:self-start" aria-label="Action library">
          <div className="flex shrink-0 items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><span>Actions you can use</span>{!eligible.isLoading && <span className="rounded-full bg-card px-2 py-1">{library.length}</span>}</div>
          <div className="max-h-[55vh] min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1 lg:max-h-none lg:flex-1" data-testid="action-library-list" aria-label="Available actions">
            {eligible.isLoading && <div className="h-24 animate-pulse rounded-lg bg-muted" />}
            {library.map((b) => (
              <LibraryCard key={b.block_id} b={b} used={!editable || seq.includes(b.block_id)} suggested={seq.some(id => isEdge(edges, id, b.block_id)) && !seq.includes(b.block_id)} trial={seq.some(id => edges.some(e=>e.from_block_id===id && e.to_block_id===b.block_id && e.trial))} open={openLibrary === b.block_id} onToggle={() => setOpenLibrary(openLibrary === b.block_id ? null : b.block_id)} onAdd={() => addBlock(b.block_id)} />
            ))}
            {!eligible.isLoading && library.length === 0 && <Empty>No actions are available for this team yet.</Empty>}
          </div>
          <p className="shrink-0 text-xs text-muted-foreground">Tap a name for details. Drag an action into your plan or tap +. “Fits next” means it works well after your last action.</p>
          {propose ? (
            <form className="space-y-2 rounded-xl border bg-card p-3" onSubmit={(e) => { e.preventDefault(); proposeMut.mutate(); }}>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Suggest a new action</div>
              <label className="text-xs font-semibold">Area to improve<select required aria-label="Proposal area" className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={propose.area} onChange={e => setPropose({ ...propose, area: e.target.value })}><option value="">Select an area</option>{items.map(i => <option key={i.item_id} value={i.item_id}>{i.short_label}</option>)}</select></label>
              <Input required aria-label="Action name" placeholder="Name, e.g. Peer recognition circle" value={propose.name} onChange={(e) => setPropose({ ...propose, name: e.target.value })} />
              <Textarea required aria-label="Why it helps" rows={2} placeholder="Why would this help your team?" value={propose.objective} onChange={(e) => setPropose({ ...propose, objective: e.target.value })} />
              <Textarea required minLength={10} aria-label="How it works" rows={2} placeholder="How would you run it?" value={propose.instructions} onChange={(e) => setPropose({ ...propose, instructions: e.target.value })} />
              <Input aria-label="Duration in minutes" type="number" min={5} max={240} placeholder="Minutes" value={propose.duration} onChange={(e) => setPropose({ ...propose, duration: e.target.value })} />
              <div className="flex gap-2">
                <Button size="sm" type="submit" disabled={proposeMut.isPending}>{proposeMut.isPending ? "AI reviewing similarity…" : "Submit for review"}</Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => setPropose(null)}>Cancel</Button>
              </div>
              <p className="text-xs text-muted-foreground">New actions can be approved automatically when there is space. Similar proposals wait for HR / Dev.</p>
            </form>
          ) : (
            <Button help="Suggest an action for an area. AI checks for similar current and past actions before the approval rules run." variant="outline" size="sm" className="w-full" onClick={() => setPropose({ name: "", objective: "", instructions: "", duration: "", area: focus ?? "" })}><Plus /> Suggest a new action</Button>
          )}
          {(proposeMut.isPending || proposeMut.data || proposeMut.error) && <Button variant="outline" size="sm" className="w-full" onClick={() => setReviewOpen(true)}><Sparkles />{proposeMut.isPending ? "View AI review" : "View review decision"}</Button>}
        </aside>

        {/* Plan canvas */}
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-muted-foreground">Plan #{planNumber(plans.data, plan!.plan_id) ?? plan!.plan_id}</span>
            <Pill tone="navy">{planStage(plan!).replace("_", " ")}</Pill>
            {dirty && <Pill tone="warn">unsaved changes</Pill>}
            <span className="ml-auto flex items-center gap-1 text-muted-foreground"><Clock className="size-4" /> {totalMin} min total · {steps.length}/{maxBlocks} actions</span>
          </div>

          {editable && <div className="mb-4 space-y-2"><Button variant="outline" size="sm" onClick={()=>{setException(!exception);setDirty(true);}}> {exception ? "Cancel 5-action exception" : "Request 5-action exception"}</Button>{exception && <Textarea required aria-label="5-action exception reason" placeholder="Why does this plan need 5 actions?" value={exceptionReason} onChange={e=>{setExceptionReason(e.target.value);setDirty(true);}} />}</div>}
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
                        {linked ? "These actions work well together" : "These actions do not work in this order. Move them or choose another action."}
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
                <Pill tone="navy" help="This check-in happens automatically after the actions. It cannot be removed or moved.">Automatic check-in</Pill>
                {followUpPreview && <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3" /> {followUpPreview}</span>}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">After the actions, your team answers a short follow-up about the focus area. You also answer two questions: “{FOLLOW_UP_QUESTIONS[0]}” and “{FOLLOW_UP_QUESTIONS[1]}”. This produces the plan's outcome.</p>
            </div>
          )}

          <Panel className="mt-5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Is your plan ready?</div>
            <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
              {checks.map((c) => (
                <li key={c.name} className="flex items-start gap-2">
                  {c.pass ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", c.hard ? "text-destructive" : "text-warning")} />}
                  <span>{actionText(c.detail)}{!c.pass && !c.hard && <span className="text-muted-foreground"> (recommended)</span>}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
      <DragOverlay>{draggingBlock ? <div className="rounded-xl border bg-card px-3 py-2 shadow-lg"><span className="text-sm font-semibold">{draggingBlock.name}</span></div> : null}</DragOverlay>
    </DndContext>
  );

  return (
    <div>
      <PageTitle
        title={copy("builder.title")}
        sub="Choose an area, add simple actions, pick dates and review your plan. HuddleUp helps you put the actions in a workable order."
        right={
          plan && !wizard && (
            <div className="flex flex-wrap gap-2">
              <Button help="Explain this plan using approved evidence; this makes an AI call." variant="outline" size="sm" onClick={() => why.mutate()} disabled={why.isPending}><Sparkles /> {why.isPending ? "Explaining…" : "Why this plan?"}</Button>
              {canDeletePlan(plan) && !historical && <Button help="Remove this plan from active work while retaining its history." variant="destructive" size="sm" disabled={removePlan.isPending} onClick={() => { if (window.confirm("Delete this plan? Its history will be retained.")) removePlan.mutate(); }}><Trash2 /> Delete plan</Button>}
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
                  <div className="mt-2 font-display text-base font-bold leading-tight">{itemLabel(p.focus_item)}</div>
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
      ) : acceptedPlanId && plan && acceptedPlanId === plan.plan_id ? (
        <Panel tint className="text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" />
          <h2 className="mt-2 font-display text-xl font-bold">Plan #{planNumber(plans.data, plan.plan_id) ?? plan.plan_id} accepted</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Your team sees the plan in My team plan within 24 hours — or as soon as the first member opens it. The Follow-up pulse is scheduled for {followUpPreview}.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/coach" search={{ plan: plan.plan_id }}><Button className="h-auto flex-wrap py-2"><CoachPortrait className="size-5" /> Next: prepare the conversation</Button></Link>
            <Link to="/"><Button variant="outline"><Home /> Back to Home</Button></Link>
          </div>
        </Panel>
      ) : wizard ? (
        <div className="space-y-6">
          {/* Step bar: finished steps can be clicked; later steps cannot be skipped. */}
          <ol className="flex flex-wrap items-center gap-1 rounded-2xl border bg-card p-2" aria-label="Plan creation steps">
            {WIZARD_STEPS.map((s, i) => {
              const current = s.n === step;
              const done = s.n < step;
              const jumpable = canJumpTo(s.n, maxReached) && (!!plan || s.n === 1);
              return (
                <li key={s.id} className="flex items-center gap-1">
                  {i > 0 && <span className="mx-1 h-px w-4 bg-border" aria-hidden />}
                  <button
                    onClick={() => jumpable && goStep(s.n)}
                    disabled={!jumpable}
                    aria-current={current ? "step" : undefined}
                    className={cn("flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition", current ? "bg-primary text-primary-foreground" : done ? "text-primary hover:bg-secondary" : "text-muted-foreground", !jumpable && "cursor-not-allowed opacity-50")}
                  >
                    <span className={cn("grid size-5 place-items-center rounded-full text-[10px] font-bold", current ? "bg-primary-foreground/20" : done ? "bg-primary/15" : "bg-muted")}>{done ? <Check className="size-3" /> : s.n}</span>
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ol>

          {step === 1 && (
            <Panel className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold">1 · Focus area</h2>
                <p className="text-sm text-muted-foreground">Choose one thing to improve. We suggest starting with your team's lowest score.</p>
              </div>
              {plan ? (
                <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                  <div className="font-semibold">{itemLabel(plan.focus_item)}</div>
                  <p className="mt-1 text-muted-foreground">To change the area, reject this recommendation or keep it for later.</p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Focus area">
                    {items.map((i) => {
                      const on = (area ?? sig?.focusItem) === i.item_id;
                      return (
                        <button key={i.item_id} role="radio" aria-checked={on} onClick={() => setArea(i.item_id)}
                          className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary")}>
                          {i.short_label}
                        </button>
                      );
                    })}
                  </div>
                  {analysis.isLoading ? <div className="h-24 animate-pulse rounded-xl bg-muted" /> : sig ? (
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Area</div><div className="mt-1 font-display text-base font-bold leading-tight">{itemLabel(sig.focusItem)}</div>{sig.focusItem === sig.suggestedItem ? <Pill tone="ok" className="mt-2">Suggested priority</Pill> : <Pill className="mt-2">Your chosen area</Pill>}</div>
                      <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Your team</div><div className="mt-1 font-display text-2xl font-bold tabular-nums">{sig.current != null ? Number(sig.current).toFixed(2) : "—"}</div></div>
                      <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Company</div><div className="mt-1 font-display text-2xl font-bold tabular-nums">{sig.companyAvg != null ? Number(sig.companyAvg).toFixed(2) : "—"}</div></div>
                      <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Gap</div><div className={cn("mt-1 font-display text-2xl font-bold tabular-nums", Number(sig.delta) < 0 ? "text-destructive" : "text-success")}>{sig.delta != null ? `${Number(sig.delta) > 0 ? "+" : ""}${Number(sig.delta).toFixed(2)}` : "—"}</div></div>
                    </div>
                  ) : <Empty>Not enough responses to analyze this area yet.</Empty>}
                </>
              )}
              <WizardFooter
                back={null}
                continueLabel={plan ? "Continue" : recommend.isPending ? "Building recommendation…" : "Continue"}
                continueDisabled={!plan && (!sig || recommend.isPending)}
                onContinue={() => { if (plan) goStep(Math.max(2, entry)); else continueFocus(); }}
              />
            </Panel>
          )}

          {step === 2 && plan && (
            <Panel className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold">2 · Recommendation</h2>
                <p className="text-sm text-muted-foreground">Here is a suggested set of actions for {itemLabel(plan.focus_item)}. You can change anything in the next step.</p>
              </div>
              {plan.recommendation_explanation && <div className="border-l-2 border-primary pl-4 text-sm leading-relaxed">{actionText(plan.recommendation_explanation)}</div>}
              <ol className="space-y-2">
                {steps.map((s, i) => {
                  const b = byId(s.block_id);
                  const trial = i > 0 && edges.some((e) => e.from_block_id === seq[i - 1] && e.to_block_id === s.block_id && e.trial);
                  return (
                    <li key={s.uid} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">

                          {trial && <Pill tone="warn" help="This is a new combination of actions. We are still learning how well it works.">New combination</Pill>}
                          {b?.evidence_strength && <Pill tone="soft" {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>}
                        </div>
                        <div className="text-sm font-semibold">{b?.name ?? "Action"}</div>
                        {b?.objective && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{b.objective}</p>}
                      </div>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" /> {b?.duration_minutes} min</span>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => why.mutate()} disabled={why.isPending}><Sparkles /> {why.isPending ? "Explaining…" : "Why this plan?"}</Button>
                {canRejectRecommendation(plan) && <Button variant="outline" size="sm" disabled={reject.isPending} onClick={() => { if (window.confirm("Reject this recommendation?")) reject.mutate(plan.plan_id); }}>Reject recommendation</Button>}
                <Button variant="ghost" size="sm" onClick={() => setPeriodNote("")}>No plan this period</Button>
              </div>
              {why.data && (
                <Panel>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why this plan</div>
                  {why.data.payload.items?.length ? <EvidenceCards items={why.data.payload.items.map(it => ({ ...it, insight: actionText(it.insight), evidence: actionText(it.evidence), explanation: actionText(it.explanation) }))} note={why.data.payload.note ? actionText(why.data.payload.note) : undefined} packetSources={why.data.payload.packetSources} scores={why.data.payload.scores} traceId={why.data.traceId} simple actionNames={actionNames} /> : <p className="text-sm">{actionText(why.data.answer)}</p>}
                </Panel>
              )}
              <WizardFooter back={() => goStep(1)} continueLabel="Continue — adjust the plan" onContinue={() => goStep(3)} />
            </Panel>
          )}

          {step === 3 && plan && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold">3 · Adjust</h2>
                <p className="text-sm text-muted-foreground">Add, remove or move actions. HuddleUp tells you right away if the order works.</p>
              </div>
              {renderEditorCanvas()}
              <WizardFooter
                back={() => goStep(2)}
                continueLabel="Continue — schedule"
                continueDisabled={!hardOk}
                blocker={step3Blocker ? `Resolve first: ${step3BlockerLabel}` : null}
                onContinue={() => goStep(4)}
                middle={<>
                  <Button help="Discard unsaved adjustments and restore the saved plan." variant="ghost" size="sm" onClick={() => { setSteps(saved); setDirty(false); }} disabled={!dirty}><RotateCcw /> Undo changes</Button>
                  <Button help="Save your adjustments as a draft without accepting the plan." variant="outline" size="sm" onClick={() => save.mutate(false)} disabled={!hardOk || save.isPending}><Save /> Save draft</Button>
                </>}
              />
            </div>
          )}

          {step === 4 && plan && (
            <Panel className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold">4 · Schedule</h2>
                <p className="text-sm text-muted-foreground">Choose a date and a person for each action. Add a short note if it helps. The follow-up date is calculated for you.</p>
              </div>
              <div className="space-y-3">
                {steps.map((s, i) => {
                  const b = byId(s.block_id);
                  return (
                    <div key={s.uid} className="rounded-xl border bg-card p-4">
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>

                        <span className="text-sm font-semibold">{b?.name ?? "Action"}</span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold text-muted-foreground">Due date
                          <Input type="date" className={cn("mt-1", !s.due_date && "border-destructive")} value={s.due_date} onChange={(e) => update(steps.map((x) => (x.uid === s.uid ? { ...x, due_date: e.target.value } : x)))} />
                        </label>
                        <label className="text-xs font-semibold text-muted-foreground">Owner
                          <Input className="mt-1" placeholder={b?.actor ?? "Who leads this step"} value={s.owner} maxLength={80} onChange={(e) => update(steps.map((x) => (x.uid === s.uid ? { ...x, owner: e.target.value } : x)))} />
                        </label>
                        <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">Notes for this step
                          <Textarea className="mt-1" rows={2} maxLength={500} placeholder="e.g. Run it in the Monday stand-up" value={s.note} onChange={(e) => update(steps.map((x) => (x.uid === s.uid ? { ...x, note: e.target.value } : x)))} />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-xl border border-dashed bg-muted/40 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-muted-foreground">{steps.length + 1}</span>
                  <span className="font-bold">Follow-up pulse</span>
                  <Pill tone="navy">Automatic check-in</Pill>
                  {followUpPreview && <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3" /> {followUpPreview}</span>}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">The follow-up pulse happens {measurementWeeks} weeks after the last action. Your team answers a short question about the focus area.</p>
              </div>
              <WizardFooter
                back={() => goStep(3)}
                continueLabel="Continue — review"
                continueDisabled={!!step4Blocker}
                blocker={step4Blocker}
                onContinue={() => goStep(5)}
                middle={<Button help="Save your schedule as a draft without accepting the plan." variant="outline" size="sm" onClick={() => save.mutate(false)} disabled={!hardOk || save.isPending}><Save /> Save draft</Button>}
              />
            </Panel>
          )}

          {step === 5 && plan && (
            <Panel className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold">5 · Review and accept</h2>
                <p className="text-sm text-muted-foreground">One last look before your team sees this plan.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Focus area</div><div className="mt-1 font-display text-base font-bold">{itemLabel(plan.focus_item)}</div></div>
                <div className="rounded-xl border bg-card p-4"><div className="text-xs font-semibold text-muted-foreground">Follow-up pulse</div><div className="mt-1 font-display text-base font-bold">{followUpPreview ?? "—"}</div><div className="text-xs text-muted-foreground">Automatic check-in · {measurementWeeks} weeks after the last action</div></div>
              </div>
              <ol className="space-y-2">
                {steps.map((s, i) => {
                  const b = byId(s.block_id);
                  return (
                    <li key={s.uid} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 text-sm">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>

                      <span className="min-w-0 flex-1 font-semibold">{b?.name ?? "Action"}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3" /> {s.due_date || "no date"}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground"><User className="size-3" /> {s.owner || b?.actor}</span>
                    </li>
                  );
                })}
              </ol>
              {exception && steps.length === 5 && <p className="rounded-xl bg-sun/40 p-3 text-xs"><span className="font-semibold">5-action exception:</span> {exceptionReason}</p>}
              <div className="rounded-xl bg-secondary p-4 text-xs leading-relaxed text-secondary-foreground">
                <span className="font-semibold">What your team will see:</span> each member sees this plan in My team plan with the {steps.length} step{steps.length === 1 ? "" : "s"} in order, and marks the activities they have done. When the Follow-up pulse opens, they answer one question about {itemLabel(plan.focus_item)}. Individual answers stay private — you only see team totals.
              </div>
              <WizardFooter
                back={() => goStep(4)}
                continueLabel={save.isPending ? "Accepting…" : "Accept plan"}
                continueDisabled={!hardOk || !!step4Blocker || save.isPending}
                blocker={step3BlockerLabel ?? step4Blocker}
                onContinue={() => save.mutate(true)}
                middle={<Button help="Save as a draft and finish later." variant="outline" size="sm" onClick={() => save.mutate(false)} disabled={!hardOk || save.isPending}><Save /> Save draft</Button>}
              />
            </Panel>
          )}
        </div>
      ) : !plan ? (
        <Empty>No plans in this group.</Empty>
      ) : (
        renderEditorCanvas()
      )}
      <ProposalReviewDialog open={reviewOpen} onOpenChange={setReviewOpen} name={reviewProposal.name} area={itemLabel(reviewProposal.area)} pending={proposeMut.isPending} review={proposeMut.isPending ? undefined : proposeMut.data} error={proposeMut.isPending ? null : proposeMut.error} />

      {/* Unsaved-changes guard when leaving the flow */}
      {blocker.status === "blocked" && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" role="alertdialog" aria-modal="true" aria-label="Unsaved changes">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-lg font-bold">You have unsaved changes</h2>
            <p className="mt-1 text-sm text-muted-foreground">Save this plan as a draft before leaving, or discard your edits.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => blocker.reset()}>Stay</Button>
              <Button variant="outline" onClick={() => { setDirty(false); blocker.proceed(); }}>Discard changes</Button>
              <Button disabled={!hardOk || save.isPending} onClick={() => save.mutate(false, { onSuccess: () => blocker.proceed() } as never)}><Save /> Save draft and leave</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WizardFooter({ back, onContinue, continueLabel, continueDisabled, blocker, middle }: {
  back: (() => void) | null;
  onContinue: () => void;
  continueLabel: string;
  continueDisabled?: boolean;
  blocker?: string | null;
  middle?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
      {back && <Button variant="outline" onClick={back}><ArrowLeft /> Back</Button>}
      {middle}
      <div className="ml-auto flex items-center gap-3">
        {continueDisabled && blocker && <span className="text-xs font-semibold text-destructive">{blocker}</span>}
        <Button onClick={onContinue} disabled={continueDisabled}>{continueLabel} <ArrowRight /></Button>
      </div>
    </div>
  );
}

function PlanDrop({ children, empty }: { children: ReactNode; empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: "plan" });
  return (
    <div ref={setNodeRef} className={cn("min-h-40 rounded-xl border-2 border-dashed p-3 transition", isOver ? "border-primary bg-secondary" : "border-border")}>
      {empty && <div className="grid h-36 place-items-center text-sm text-muted-foreground">Drop actions here to build your plan</div>}
      {children}
    </div>
  );
}

function LibraryCard({ b, used, suggested, trial, open, onToggle, onAdd }: { b: BlockRow; used: boolean; suggested: boolean; trial: boolean; open: boolean; onToggle: () => void; onAdd: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `lib:${b.block_id}`, disabled: used });
  const detailsId = `action-details-${b.block_id}`;
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="group"
      aria-label={b.name}
      className={cn(
        "rounded-xl border bg-card p-2 transition",
        used ? "opacity-60" : "cursor-grab hover:border-primary active:cursor-grabbing",
        suggested && "border-primary ring-1 ring-primary",
        isDragging && "opacity-30",
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5">
        <GripVertical className="size-4 shrink-0 text-muted-foreground" />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={`${open ? "Hide" : "Show"} details for ${b.name}`}
          className="flex min-w-0 items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggle}
        >
          <span className="min-w-0">
            {(suggested || used || (trial && !used)) && <span className="mb-1 flex flex-wrap gap-1">{suggested && <Pill tone="ok">Fits next</Pill>}{used && <Pill>in plan</Pill>}{trial && !used && <Pill tone="warn">New combination</Pill>}</span>}
            <span className="block text-sm font-semibold leading-snug">{b.name}</span>
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {!used ? (
          <Button size="icon" variant="ghost" className="size-7 shrink-0" onPointerDown={(e) => e.stopPropagation()} onClick={onAdd} aria-label={`Add ${b.name}`}>
            <Plus />
          </Button>
        ) : <span className="size-7" aria-hidden="true" />}
      </div>
      {open && (
        <div id={detailsId} className="ml-6 border-t px-1 pb-1 pt-2">
          {b.objective && <p className="text-xs leading-relaxed text-muted-foreground">{b.objective}</p>}
          <div className="mt-2 text-xs text-muted-foreground">{b.actor} · {b.duration_minutes} min</div>
          {b.evidence_strength && <div className="mt-2"><Pill tone="soft" {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill></div>}
        </div>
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

            {!eligible && <Pill tone="bad">not available</Pill>}
            {b?.evidence_strength && <Pill tone="soft" {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>}
          </div>
          <div className="font-bold">{b?.name ?? "Action"}</div>
          {b?.objective && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{b.objective}</p>}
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
