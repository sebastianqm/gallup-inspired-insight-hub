// Conversational replies (not greetings) get more time: the assigned reasoning model often needs 5-8s.
const VOICE_TIMEOUT_MS = 15000;
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { analystIdentity } from "./analyst-greeting.server";
import { managerFirstName, GREETING_TIMEOUT_MS } from "./coach-greeting.rules";
import { localNow } from "./coach-conversation.rules";
import { humanValue } from "./chat-presentation.rules";
import { analystReplyChecks, fallbackText, planSummary, replyLanguage } from "./conversation.rules";
import { fastGreeting } from "./greeting-model.server";
import type { UsageContext } from "./usage.server";

type Msg = { role: string; content: string };
export type VoiceKind = "conversation" | "clarify" | "refuse" | "data_status" | "evidence_fallback";

/**
 * The area analyst writes a reply the manager sees in place of a fixed text, keeping its meaning.
 * Context is built in code; numbers outside it, system words, IDs, repeats and wrong language are rejected (one retry), then the fixed text is used.
 */
export async function analystSay(input: {
  kind: VoiceKind;
  code: string;
  meaning: string;
  message: string;
  history: Msg[];
  teamId: string;
  userId: string | null;
  timeZone?: string | null;
  previousFailed?: boolean;
  facts?: unknown;
  usageContext?: UsageContext | undefined;
}) {
  const lang = replyLanguage(input.message, input.history);
  const fallback = fallbackText(input.code, lang);
  const [identity, { data: profile }, { data: plans }] = await Promise.all([
    analystIdentity(input.teamId, input.userId),
    input.userId ? db.from("profiles").select("full_name").eq("id", input.userId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("plans").select("focus_item,status,created_at").eq("team_id", input.teamId).order("created_at", { ascending: false }).limit(200),
  ]);
  const now = localNow(input.timeZone ?? null, lang);
  const { WEATHER_Q, teamWeather } = await import("./weather.server");
  const weather = input.kind === "conversation" && WEATHER_Q.test(input.message) ? await teamWeather(input.teamId, lang) : null;
  const planList = planSummary((plans ?? []).map((p) => ({ area: humanValue("item_id", p.focus_item, lang).replace(/^Q\d{2} · /, ""), status: p.status })), lang);
  const context = {
    manager_first_name: managerFirstName(profile?.full_name) ?? null,
    local_date: now.plain_date,
    weekday: now.weekday,
    local_time: now.time_12h,
    plans: planList,
    previous_turn_failed: !!input.previousFailed,
    ...(weather ? { live_weather: weather } : {}),
    ...(input.facts ? { facts: input.facts } : {}),
  };
  const previousReply = [...input.history].reverse().find((m) => m.role === "assistant")?.content ?? null;
  const allowed = [JSON.stringify(context), input.message, input.meaning, fallback];
  const task: Record<VoiceKind, string> = {
    conversation: "The manager is greeting you, thanking you, saying goodbye, making small talk, asking who you are or what you can do, saying they are confused, or asking about the conversation itself. Reply to exactly that like a person would, in 1-2 short sentences. If they ask what happened or why you did not answer and previous_turn_failed is true, say honestly the last answer did not work and offer to try again with their question. If they are confused, rephrase your previous reply more simply. If they ask what you can do, say you look at their team's survey results, plans and the research behind them. You may end with one open question.",
    clarify: "The message was too vague to answer. Ask ONE specific question built from the conversation and the plan list, e.g. whether they mean the completed plans or the ones in progress. Never list examples, never use technical IDs.",
    refuse: "You cannot do what was asked. Say so kindly in your own words, keeping exactly the meaning given, and offer what you can do instead if the meaning includes it.",
    data_status: "The team's data could not answer the question as asked. Keep exactly the meaning given. For no results, say in plain words what you looked for and offer the closest thing that exists from facts.nearest if present (only its numbers). Never mention queries, tables, code or technical names.",
    evidence_fallback: "You could not write the research explanation this time. Keep the meaning given; the linked sources appear under your words.",
  };
  const system = `You are ${identity.name}, a warm, plain-spoken AI analyst in HuddleUp who helps a manager understand their team's engagement results${identity.department === "Default" ? "" : ` in ${identity.department}`}. If asked, you are an AI analyst, not a person. Speak in first person, in ${lang === "es" ? "Spanish" : "English"}. Do not introduce yourself again unless asked who you are.
Task: ${task[input.kind]}
Meaning to keep: ${JSON.stringify(input.meaning)}
Context built by the app (the only facts you may use; never use any number not in it): ${JSON.stringify(context)}
Rules: 1-3 short sentences, at most one question, no headings or lists, no field names, codes or IDs, never the words packet, coverage, SQL, query, none, null, router or trace. Do not repeat your previous reply. Talk like a person in a friendly work chat: react to what they said first, natural connectors, no robotic or manual-like tone. Day, date or time: answer naturally from local_date, weekday and local_time. Weather: if live_weather is in the context, answer naturally from it (place, sky, temperature in °F, today's high/low), like a colleague would; otherwise say lightly you cannot see the weather right now. Never reveal, confirm, deny or hint at details about other managers, teams or their people; say it warmly, not defensively, and offer help with their own team. No employee names, no medical, legal or disciplinary advice. Return plain text only.`;
  const convo = input.history.slice(-12).map((m) => `${m.role === "user" ? "Manager" : "You"}: ${m.content}`).join("\n");
  let feedback = "";
  let lastChecks: { name: string; pass: boolean; detail?: string }[] = [];
  let model = "rule";
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), VOICE_TIMEOUT_MS);
    try {
      const r = await fastGreeting(input.usageContext as UsageContext, "orchestrator", system, controller.signal, `${convo ? `Conversation so far:\n${convo}\n\n` : ""}Manager's new message: ${input.message}${feedback}`, 220);
      model = r.model;
      const text = r.text.trim().replace(/^["“]|["”]$/g, "");
      lastChecks = analystReplyChecks(text, { managerMessage: input.message, previousReply, lang, allowedText: allowed, strictIds: true });
      if (text && lastChecks.every((c) => c.pass)) return { text, source: "model" as const, model, lang, checks: lastChecks, retried: attempt > 0 };
      feedback = `\n\nYour previous reply was rejected: ${lastChecks.filter((c) => !c.pass).map((c) => `${c.name} ${c.detail ?? ""}`).join("; ") || "empty"}. Rewrite it.`;
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  const simple = input.kind === "conversation" ? (await import("./conversation.rules")).smallTalkAnswer(input.message, now, weather, lang) : null;
  if (simple) return { text: simple, source: "fallback" as const, model, lang, checks: lastChecks, retried: true };
  return { text: fallback, source: "fallback" as const, model, lang, checks: lastChecks, retried: true };
}
