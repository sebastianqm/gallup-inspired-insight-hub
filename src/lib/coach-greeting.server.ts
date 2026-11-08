import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { coachPortrait } from "./coach-portrait";
import { greetingIsFresh, greetingLanguage, GREETING_TIMEOUT_MS, welcomeBackDue } from "./coach-greeting.rules";
import { agendaFallback } from "./coach-conversation.rules";
import { buildCoachPlanContext } from "./coach-plan-context.server";
import { unsupportedNumbers, valuesOf } from "./agents.rules";
import { fastGreeting } from "./greeting-model.server";
import { ANALYST_GREETING_KEY } from "./analyst-greeting.rules";

export async function coachIdentity(teamId: string, userId: string | null) {
  const [{ data: team }, { data: roles }] = await Promise.all([
    db.from("teams").select("department").eq("team_id", teamId).maybeSingle(),
    userId ? db.from("user_roles").select("role").eq("user_id", userId) : Promise.resolve({ data: [] }),
  ]);
  const role = roles?.some(r => r.role === "developer") ? "Developer" : roles?.some(r => r.role === "hr") ? "HR" : "Manager";
  return coachPortrait(team?.department, role);
}

/** Separate assistant event: never opens a coaching session or increments its turns. The greeting is the agenda. */
export async function generateCoachGreeting(input: { userId: string; teamId: string; sessionId: string; blockId: string | null; language: string; localHour: number; timeZone?: string | undefined; kind: "initial" | "welcome_back" }) {
  const [identity, { data: recent }, { data: lastQuestion }] = await Promise.all([
    coachIdentity(input.teamId, input.userId),
    db.from("coach_greetings").select("content").eq("user_id", input.userId).neq("block_id", ANALYST_GREETING_KEY).neq("content", "").order("created_at", { ascending: false }).limit(5),
    db.from("chat_messages").select("content").like("session_id", `${input.userId}:%`).eq("team_id", input.teamId).eq("role", "user").not("block_id", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const language = greetingLanguage(lastQuestion?.content ?? null, input.language);
  const plan = await buildCoachPlanContext({ teamId: input.teamId, userId: input.userId, blockId: input.blockId, timeZone: input.timeZone ?? null, lang: language });
  if (!plan.currentId) throw new Error("Choose an available plan step first.");
  const blockId = plan.currentId;
  const { data: latest } = await db.from("chat_messages").select("id,created_at").eq("session_id", input.sessionId).eq("team_id", input.teamId).eq("block_id", blockId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (input.kind === "welcome_back" && !welcomeBackDue(latest?.created_at ?? null)) return { greeting: null };
  const requestKey = input.kind === "initial" ? "initial" : `back:${latest?.id ?? "empty"}`;
  const firstName = plan.firstName;
  const previous = (recent ?? []).map(r => r.content);
  const traceId = crypto.randomUUID();
  const claim = await db.from("coach_greetings").insert({ user_id: input.userId, session_id: input.sessionId, block_id: blockId, request_key: requestKey, kind: input.kind, language, trace_id: traceId }).select("id").single();
  if (claim.error) {
    if (claim.error.code !== "23505") throw new Error("Could not start the Coach greeting.");
    const { data } = await db.from("coach_greetings").select("content,trace_id,created_at").eq("user_id", input.userId).eq("session_id", input.sessionId).eq("block_id", blockId).eq("request_key", requestKey).maybeSingle();
    return { greeting: data?.content ? { content: data.content, traceId: data.trace_id, at: data.created_at } : null };
  }
  const contextValues = [...valuesOf(plan.context), ...plan.extraNumbers];
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), GREETING_TIMEOUT_MS);
  let content = "", model = "fallback_pool", source = "fallback";
  const a = plan.agenda;
  try {
    const agenda = input.kind === "welcome_back"
      ? "Write one short welcome-back line (do not introduce yourself again) that names the next step and asks if they want to continue with it."
      : `Write 2 to 3 short sentences as an open, overview opening: say hello and your name once as an AI coach; give a light overview of their active plans (${JSON.stringify(plan.plansOverview)}), mentioning that the nearest pending step is ${JSON.stringify(a.stepName)}${a.due ? `, due ${a.due}${a.overdue ? " and already overdue" : ""}` : ""}; then ask one open question: do they want to just talk about how the team is going, or get ready for a specific plan or step? Do not push them into one step.`;
    const prompt = `${agenda} Language: ${language === "es" ? "Spanish" : "English"}. You are ${identity.name}, a warm, direct AI coach for ${identity.department}. Never claim to be human. Manager first name: ${firstName ?? "not available; do not use a name"}. Local time: ${plan.now.time_12h}, ${plan.now.weekday}. Use only numbers and dates from this context: ${JSON.stringify(plan.context.current_step ? { step: a.stepName, due: a.due } : {})}. Never show codes or field names. Avoid the opening words and structure of these previous greetings: ${JSON.stringify(previous)}. Return plain text, no JSON.`;
    const work = fastGreeting({ userId: input.userId, sessionId: input.sessionId, traceId }, "coach", prompt, controller.signal);
    const timeout = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("greeting_deadline")), { once: true }));
    const result = await Promise.race([work, timeout]);
    const candidate = result.text.trim();
    const sentences = candidate.split(/(?<=[.!?])\s+/).filter(Boolean).length;
    if (candidate.length <= 650 && candidate.endsWith("?") && sentences <= 4 && greetingIsFresh(candidate, previous) && unsupportedNumbers(candidate, contextValues).length === 0 && !/\b[a-z]+_[a-z_]+\b|\b[A-Z]{2,4}_\d{2}\b/.test(candidate) && (!a.stepName || candidate.toLowerCase().includes(a.stepName.toLowerCase())) && (!a.overdue || /overdue|past due|late|vencid|venci[oó]|atrasad|pas[oó] la fecha/i.test(candidate)) && !/\b(real person|human colleague|i have worked|i worked|soy una persona|he trabajado)\b/i.test(candidate)) {
      content = candidate; model = result.model; source = "model";
    }
  } catch { /* Deadline or provider failure: one fallback, never replay inference. */ }
  finally { clearTimeout(deadline); }
  if (!content) content = agendaFallback(language, identity.name, firstName, a, previous, input.kind === "welcome_back", Math.random(), greetingIsFresh);
  const at = new Date().toISOString();
  await db.from("traces").insert({ trace_id: traceId, request_type: "coach_greeting", inputs: { user_id: input.userId, team_id: input.teamId, session_id: input.sessionId, kind: input.kind, language, block_id: blockId, picked: a.picked }, module_calls: [{ module: "coach", kind: input.kind, source, model, turn_increment: 0 }], validator_results: [{ name: "no_recent_repeat", pass: greetingIsFresh(content, previous) }, { name: "numbers_from_context", pass: unsupportedNumbers(content, contextValues).length === 0 }], model_version: model });
  const saved = await db.from("chat_messages").insert({ session_id: input.sessionId, team_id: input.teamId, block_id: blockId, role: "assistant", agent: "coach_greeting", content, trace_id: traceId });
  if (saved.error) throw new Error("Could not save the Coach greeting.");
  await db.from("coach_greetings").update({ content, created_at: at }).eq("id", claim.data.id);
  return { greeting: { content, traceId, at } };
}
