import { generateResponse } from "@lovable.dev/ai-gateway";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { coachPortrait } from "./coach-portrait";
import { fallbackGreeting, greetingIsFresh, greetingLanguage, managerFirstName, GREETING_TIMEOUT_MS, welcomeBackDue } from "./coach-greeting.rules";
import { liveAgent, runLive } from "./agent-production.server";
import { meterCall } from "./usage.server";

export async function coachIdentity(teamId: string, userId: string | null) {
  const [{ data: team }, { data: roles }] = await Promise.all([
    db.from("teams").select("department").eq("team_id", teamId).maybeSingle(),
    userId ? db.from("user_roles").select("role").eq("user_id", userId) : Promise.resolve({ data: [] }),
  ]);
  const role = roles?.some(r => r.role === "developer") ? "Developer" : roles?.some(r => r.role === "hr") ? "HR" : "Manager";
  return coachPortrait(team?.department, role);
}

/** Separate assistant event: never opens a coaching session or increments its turns. */
export async function generateCoachGreeting(input: { userId: string; teamId: string; sessionId: string; blockId: string; language: string; localHour: number; kind: "initial" | "welcome_back" }) {
  const [{ data: profile }, identity, { data: block }, { data: recent }, { data: lastQuestion }, { data: latest }] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", input.userId).maybeSingle(),
    coachIdentity(input.teamId, input.userId),
    db.from("blocks").select("name").eq("block_id", input.blockId).maybeSingle(),
    db.from("coach_greetings").select("content").eq("user_id", input.userId).neq("content", "").order("created_at", { ascending: false }).limit(5),
    db.from("chat_messages").select("content").like("session_id", `${input.userId}:%`).eq("team_id", input.teamId).eq("role", "user").not("block_id", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("chat_messages").select("id,created_at").eq("session_id", input.sessionId).eq("team_id", input.teamId).eq("block_id", input.blockId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!block) throw new Error("Choose an available block first.");
  if (input.kind === "welcome_back" && !welcomeBackDue(latest?.created_at ?? null)) return { greeting: null };
  const requestKey = input.kind === "initial" ? "initial" : `back:${latest?.id ?? "empty"}`;
  const language = greetingLanguage(lastQuestion?.content ?? null, input.language);
  const firstName = managerFirstName(profile?.full_name);
  const previous = (recent ?? []).map(r => r.content);
  const traceId = crypto.randomUUID();
  const claim = await db.from("coach_greetings").insert({ user_id: input.userId, session_id: input.sessionId, block_id: input.blockId, request_key: requestKey, kind: input.kind, language, trace_id: traceId }).select("id").single();
  if (claim.error) {
    if (claim.error.code !== "23505") throw new Error("Could not start the Coach greeting.");
    const { data } = await db.from("coach_greetings").select("content,trace_id,created_at").eq("user_id", input.userId).eq("session_id", input.sessionId).eq("block_id", input.blockId).eq("request_key", requestKey).maybeSingle();
    return { greeting: data?.content ? { content: data.content, traceId: data.trace_id, at: data.created_at } : null };
  }
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), GREETING_TIMEOUT_MS);
  let content = "", model = "fallback_pool", source = "fallback";
  try {
    const work = (async () => {
      const live = await liveAgent("coach");
      const prompt = `Write only a natural ${input.kind === "welcome_back" ? "one-line welcome back; do not introduce yourself again" : "opening greeting, 1–3 short sentences, introduce yourself once by name as an AI coach"} in ${language === "es" ? "Spanish" : "English"}. End with an open question. You are ${identity.name}, a warm, direct AI coach for ${identity.department}. Never claim to be human or to have held a real job. Manager first name: ${firstName ?? "not available; do not use a name"}. Optional context: local hour ${input.localHour}, selected block ${JSON.stringify(block.name)}. Use at most one context detail. Do not give coaching instructions, invent facts, use numbers or employee names. Avoid opening words AND sentence structure of ALL these previous greetings: ${JSON.stringify(previous)}. Return plain text, no JSON.`;
      const result = await meterCall({ userId: input.userId, sessionId: input.sessionId, traceId }, "coach", live ? (live.config.credential === "lovable" ? "lovable_gateway" : live.config.provider) : "lovable_gateway", async () => {
        if (live) return runLive(live, prompt, [{ role: "user", content: "Greet me now." }], controller.signal);
        const r = await generateResponse({ model: "openai/gpt-6-astra", input: [{ role: "system", content: prompt }, { role: "user", content: "Greet me now." }], reasoning: { effort: "low" } }, { signal: controller.signal, maxRetries: 0, runId: traceId });
        const text = r.output.filter(item => item.type === "message").flatMap(item => item.content).filter(part => part.type === "output_text").map(part => part.text).join("");
        return { text, model: r.model ?? "openai/gpt-6-astra", usage: { input: r.usage?.input_tokens ?? null, output: r.usage?.output_tokens ?? null, cached: r.usage?.input_tokens_details?.cached_tokens ?? null } };
      });
      return result;
    })();
    const timeout = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("greeting_deadline")), { once: true }));
    const result = await Promise.race([work, timeout]);
    const candidate = result.text.trim();
    if (candidate.length <= 650 && candidate.endsWith("?") && greetingIsFresh(candidate, previous) && !/\d/.test(candidate) && !/\b(real person|human colleague|i have worked|i worked|soy una persona|he trabajado)\b/i.test(candidate)) {
      content = candidate; model = result.model; source = "model";
    }
  } catch { /* Deadline or provider failure: one fallback, never replay inference. */ }
  finally { clearTimeout(deadline); }
  if (!content) content = fallbackGreeting(language, identity.name, firstName, previous, input.kind === "welcome_back");
  const at = new Date().toISOString();
  await db.from("traces").insert({ trace_id: traceId, request_type: "coach_greeting", inputs: { user_id: input.userId, team_id: input.teamId, session_id: input.sessionId, kind: input.kind, language }, module_calls: [{ module: "coach", kind: input.kind, source, model, turn_increment: 0 }], validator_results: [{ name: "no_recent_repeat", pass: greetingIsFresh(content, previous) }], model_version: model });
  const saved = await db.from("chat_messages").insert({ session_id: input.sessionId, team_id: input.teamId, block_id: input.blockId, role: "assistant", agent: "coach_greeting", content, trace_id: traceId });
  if (saved.error) throw new Error("Could not save the Coach greeting.");
  await db.from("coach_greetings").update({ content, created_at: at }).eq("id", claim.data.id);
  return { greeting: { content, traceId, at } };
}