import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { analystPortrait } from "./analyst-portrait";
import { greetingIsFresh, greetingLanguage, managerFirstName, GREETING_TIMEOUT_MS, welcomeBackDue } from "./coach-greeting.rules";
import { ANALYST_GREETING_KEY, analystFallbackGreeting, factSentence, greetingNumbersSupported } from "./analyst-greeting.rules";
import { latestWave } from "./conversation.rules";
import { fastGreeting } from "./greeting-model.server";

export async function analystIdentity(teamId: string, userId: string | null) {
  const [{ data: team }, { data: roles }] = await Promise.all([
    db.from("teams").select("department").eq("team_id", teamId).maybeSingle(),
    userId ? db.from("user_roles").select("role").eq("user_id", userId) : Promise.resolve({ data: [] }),
  ]);
  const role = roles?.some(r => r.role === "developer") ? "Developer" : roles?.some(r => r.role === "hr") ? "HR" : "Manager";
  return analystPortrait(team?.department, role);
}

/** Separate assistant event for Ask HuddleUp: never stored as a manager question. */
export async function generateAnalystGreeting(input: { userId: string; teamId: string; sessionId: string; language: string; localHour: number; kind: "initial" | "welcome_back" }) {
  const [{ data: profile }, identity, { data: recent }, { data: lastQuestion }, { data: latest }, plans, { data: wave }] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", input.userId).maybeSingle(),
    analystIdentity(input.teamId, input.userId),
    db.from("coach_greetings").select("content").eq("user_id", input.userId).eq("block_id", ANALYST_GREETING_KEY).neq("content", "").order("created_at", { ascending: false }).limit(5),
    db.from("chat_messages").select("content").like("session_id", `${input.userId}:%`).eq("team_id", input.teamId).eq("role", "user").is("block_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("chat_messages").select("id,created_at").eq("session_id", input.sessionId).eq("team_id", input.teamId).is("block_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("plans").select("plan_id", { count: "exact", head: true }).eq("team_id", input.teamId).eq("status", "in_progress").eq("is_simulated", false),
    db.from("team_q12_scores").select("wave_id,item_id").eq("team_id", input.teamId).limit(1000),
  ]);
  if (input.kind === "welcome_back" && !welcomeBackDue(latest?.created_at ?? null)) return { greeting: null };
  const requestKey = input.kind === "initial" ? "initial" : `back:${latest?.id ?? "empty"}`;
  const language = greetingLanguage(lastQuestion?.content ?? null, input.language);
  const firstName = managerFirstName(profile?.full_name);
  const previous = (recent ?? []).map(r => r.content);
  const fact = input.kind === "initial" ? factSentence(language, { plansInProgress: plans.error ? null : plans.count, latestWave: null, wave: latestWave((wave ?? []) as { wave_id: string; item_id: string }[]) }) : null;
  const traceId = crypto.randomUUID();
  const claim = await db.from("coach_greetings").insert({ user_id: input.userId, session_id: input.sessionId, block_id: ANALYST_GREETING_KEY, request_key: requestKey, kind: input.kind, language, trace_id: traceId }).select("id").single();
  if (claim.error) {
    if (claim.error.code !== "23505") throw new Error("Could not start the analyst greeting.");
    const { data } = await db.from("coach_greetings").select("content,trace_id,created_at").eq("user_id", input.userId).eq("session_id", input.sessionId).eq("block_id", ANALYST_GREETING_KEY).eq("request_key", requestKey).maybeSingle();
    return { greeting: data?.content ? { content: data.content, traceId: data.trace_id, at: data.created_at } : null };
  }
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), GREETING_TIMEOUT_MS);
  let content = "", model = "fallback_pool", source = "fallback";
  try {
    const prompt = `Write only a natural ${input.kind === "welcome_back" ? "one-line welcome back; do not introduce yourself again" : "opening greeting, 1–3 short sentences, introduce yourself once by name as an AI analyst"} in ${language === "es" ? "Spanish" : "English"}. End with an open question. You are ${identity.name}, a warm, plain-spoken AI analyst who helps a manager understand team results${identity.department === "Default" ? "" : ` in ${identity.department}`}. Never claim to be human. Manager first name: ${firstName ?? "not available; do not use a name"}. Optional context: local hour ${input.localHour}${fact ? `, verified fact you may restate exactly: ${JSON.stringify(fact)}` : ""}. Use at most one context detail. Never use any number that is not in the verified fact; no employee names, no advice. Avoid opening words AND sentence structure of ALL these previous greetings: ${JSON.stringify(previous)}. Return plain text, no JSON.`;
    const work = fastGreeting({ userId: input.userId, sessionId: input.sessionId, traceId }, "orchestrator", prompt, controller.signal);
    const timeout = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("greeting_deadline")), { once: true }));
    const result = await Promise.race([work, timeout]);
    const candidate = result.text.trim();
    if (candidate.length <= 650 && candidate.endsWith("?") && greetingIsFresh(candidate, previous) && greetingNumbersSupported(candidate, fact) && !/\b(real person|human colleague|soy una persona)\b/i.test(candidate)) {
      content = candidate; model = result.model; source = "model";
    }
  } catch { /* Deadline or provider failure: one fallback, never replay inference. */ }
  finally { clearTimeout(deadline); }
  if (!content) content = analystFallbackGreeting(language, identity.name, firstName, previous, fact, input.kind === "welcome_back");
  const at = new Date().toISOString();
  await db.from("traces").insert({ trace_id: traceId, request_type: "analyst_greeting", inputs: { user_id: input.userId, team_id: input.teamId, session_id: input.sessionId, kind: input.kind, language, fact }, module_calls: [{ module: "analyst", kind: input.kind, source, model, question_increment: 0 }], validator_results: [{ name: "no_recent_repeat", pass: greetingIsFresh(content, previous) }, { name: "numbers_from_database", pass: greetingNumbersSupported(content, fact) }], model_version: model });
  const saved = await db.from("chat_messages").insert({ session_id: input.sessionId, team_id: input.teamId, block_id: null, role: "assistant", agent: "analyst_greeting", content, trace_id: traceId });
  if (saved.error) throw new Error("Could not save the analyst greeting.");
  await db.from("coach_greetings").update({ content, created_at: at }).eq("id", claim.data.id);
  return { greeting: { content, traceId, at } };
}
