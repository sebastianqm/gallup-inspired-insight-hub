import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { managerFirstName } from "./coach-greeting.rules";
import { daysBetween, isFollowUpBlock, localNow, pickCoachStep, plainDate, plainDuration, plainStrength, planSteps, type CoachLang } from "./coach-conversation.rules";

const AREAS: Record<string, [string, string]> = {
  Q01: ["Clear expectations", "Expectativas claras"], Q02: ["Materials and equipment", "Materiales y equipo"], Q03: ["Using strengths", "Usar las fortalezas"], Q04: ["Recognition", "Reconocimiento"],
  Q05: ["Feeling cared for", "Sentirse valorado"], Q06: ["Development", "Desarrollo"], Q07: ["Opinions count", "Las opiniones cuentan"], Q08: ["Purpose", "Propósito"],
  Q09: ["Commitment to quality", "Compromiso con la calidad"], Q10: ["Close relationships", "Relaciones cercanas"], Q11: ["Progress conversations", "Conversaciones sobre el progreso"], Q12: ["Learning and growth", "Aprendizaje y crecimiento"],
};
export const areaName = (item: string | null | undefined, lang: CoachLang) => (item && AREAS[item]?.[lang === "es" ? 1 : 0]) || (lang === "es" ? "tu área de enfoque" : "your focus area");

/** Everything the Coach may say about the plan, built in code from the database for one manager. */
export async function buildCoachPlanContext(input: { teamId: string; userId: string | null; blockId: string | null; timeZone?: string | null; lang: CoachLang }) {
  const { lang } = input;
  const now = localNow(input.timeZone, lang);
  const [{ data: profile }, { data: team }, { data: plans }] = await Promise.all([
    input.userId ? db.from("profiles").select("full_name").eq("id", input.userId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("teams").select("name, department").eq("team_id", input.teamId).maybeSingle(),
    db.from("plans").select("plan_id, status, focus_item, follow_up_date, created_at, plan_blocks(block_id, replaced_by_block_id, position, due_date, decision, completion_status, completed_at), events(block_id, event_type)").eq("team_id", input.teamId).eq("is_simulated", false).in("status", ["accepted", "in_progress"]).order("created_at", { ascending: false }),
  ]);
  const live = (p: NonNullable<typeof plans>[number]) => (p.plan_blocks ?? []).filter((x) => x.decision !== "removed");
  const idOf = (x: { block_id: string; replaced_by_block_id: string | null }) => x.replaced_by_block_id ?? x.block_id;
  const all = plans ?? [];
  const plan = (input.blockId && !isFollowUpBlock(input.blockId) ? all.find((p) => live(p).some((x) => idOf(x) === input.blockId)) : undefined)
    ?? all.find((p) => p.status === "in_progress") ?? all[0] ?? null;
  const rows = plan ? live(plan) : [];
  const ids = [...new Set(rows.map(idOf))];
  const { data: blocks } = ids.length ? await db.from("blocks").select("block_id, name, q12_item, objective, actor, instructions, duration_minutes, cadence, measurement, risk_notes, evidence_strength").in("block_id", ids) : { data: [] as never[] };
  const byId = new Map((blocks ?? []).map((b) => [b.block_id, b]));
  const completed = new Set((plan?.events ?? []).filter((e) => e.event_type === "completed").map((e) => e.block_id));
  const steps = planSteps(rows.map((r) => ({ block_id: idOf(r), name: byId.get(idOf(r))?.name ?? idOf(r), position: r.position, due_date: r.due_date, done: r.completion_status === "completed" || !!r.completed_at || completed.has(idOf(r)) })), plan?.follow_up_date ?? null, now.date, lang);
  // A selected step outside the active plans is still coached (it is an approved block the manager picked).
  if (input.blockId && !isFollowUpBlock(input.blockId) && !ids.includes(input.blockId)) {
    const { data: extra } = await db.from("blocks").select("block_id, name, q12_item, objective, actor, instructions, duration_minutes, cadence, measurement, risk_notes, evidence_strength").eq("block_id", input.blockId).maybeSingle();
    if (extra) byId.set(extra.block_id, extra);
  }
  const selectedOk = !!input.blockId && !isFollowUpBlock(input.blockId) && byId.has(input.blockId);
  const currentId = selectedOk ? input.blockId! : pickCoachStep(steps);
  const picked = !selectedOk;
  const cur = currentId ? byId.get(currentId) ?? null : null;
  const curStep = steps.find((s) => s.block_id === currentId) ?? null;
  // Latest visible score for the focus area (pulse waves first, then survey waves); hidden under 5 respondents.
  const focusItem = plan?.focus_item ?? cur?.q12_item ?? null;
  let score: Record<string, unknown> | string = lang === "es" ? "sin puntaje disponible" : "no score available";
  if (focusItem) {
    const { data: sc } = await db.from("team_q12_scores").select("wave_id, mean_score, favorable_pct, respondents, suppressed").eq("team_id", input.teamId).eq("item_id", focusItem);
    const latest = [...(sc ?? [])].sort((a, b) => (String(a.wave_id)[0] === String(b.wave_id)[0] ? String(b.wave_id).localeCompare(String(a.wave_id)) : String(a.wave_id).startsWith("W") ? -1 : 1))[0];
    if (latest) score = latest.suppressed || Number(latest.respondents) < 5 ? (lang === "es" ? "oculto (menos de 5 respuestas)" : "hidden (fewer than 5 responses)") : { average_out_of_5: Number(latest.mean_score), percent_favorable: latest.favorable_pct === null ? null : Number(latest.favorable_pct) };
  }
  const planLabel = areaName(focusItem, lang);
  const context = {
    manager_first_name: managerFirstName(profile?.full_name) ?? (lang === "es" ? "no disponible (no uses un nombre)" : "not available (do not use a name)"),
    team: team?.name ?? null,
    department: team?.department ?? null,
    local_now: { weekday: now.weekday, date: now.plain_date, time_24h: now.time, time_12h: now.time_12h, time_zone: now.time_zone },
    all_active_plans: all.map((p) => ({ focus_area: areaName(p.focus_item, lang), status: p.status === "in_progress" ? (lang === "es" ? "en curso" : "in progress") : (lang === "es" ? "aceptado" : "accepted") })),
    plan: plan ? { focus_area: planLabel, status: plan.status === "in_progress" ? (lang === "es" ? "en curso" : "in progress") : (lang === "es" ? "aceptado" : "accepted"), latest_team_score: score } : (lang === "es" ? "sin plan activo" : "no active plan"),
    steps: steps.map((s) => ({ step: s.step, name: s.name, status: s.status, due: plainDate(s.due_date, lang), overdue: s.overdue, automatic: s.automatic, ...(s.automatic ? { note: lang === "es" ? "Automático: explícalo si preguntan, nunca lo entrenes." : "Automatic: explain it if asked, never coach it." } : {}) })),
    current_step: cur ? {
      name: cur.name, step_number: curStep?.step ?? null, status: curStep?.status ?? null, due: plainDate(curStep?.due_date ?? null, lang), overdue: curStep?.overdue ?? false,
      days_until_due: curStep?.due_date ? daysBetween(now.date, curStep.due_date) : null,
      chosen_by_coach: picked, objective: cur.objective, who_does_it: cur.actor, instructions: cur.instructions, risks: cur.risk_notes, how_it_is_measured: cur.measurement,
      duration: plainDuration(cur.duration_minutes, lang), cadence: cur.cadence, evidence_strength: plainStrength(cur.evidence_strength, lang),
    } : null,
  };
  // Numbers the Coach may say: every context value plus date/time parts in plain form.
  const dateParts = [now.date, ...steps.map((s) => s.due_date ?? "")].flatMap((d) => d ? d.slice(0, 10).split("-").map(Number) : []);
  const timeParts = [now.hour, now.hour % 12 || 12, Number(now.time.split(":")[1])];
  const agenda = { planLabel, stepName: cur?.name ?? null, due: curStep?.due_date ? plainDate(curStep.due_date, lang) : null, overdue: curStep?.overdue ?? false, picked, plans: all.map((p) => areaName(p.focus_item, lang)) };
  return { context, plansOverview: context.all_active_plans.map((p) => p.focus_area), extraNumbers: [...dateParts, ...timeParts, ...steps.map((s) => s.step), all.length], block: cur, planId: plan?.plan_id ?? null, planBlockIds: ids, currentId, agenda, firstName: managerFirstName(profile?.full_name), now };
}
