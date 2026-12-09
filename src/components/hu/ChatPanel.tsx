import { coachHandoff } from "@/lib/coach-handoff.rules";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, FileText, Send, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { chat, coachDraftNote, endCoachSession, saveBlockRecord } from "@/lib/huddle.functions";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "./kit";
import { CoachPortrait } from "./CoachPortrait";
import { analystGreeting, coachGreeting } from "@/lib/coach-greeting.functions";
import { AnalystPortrait, TypingWithFace, useAnalyst } from "./AnalystPortrait";
import { replyFace } from "@/lib/analyst-portrait";
import { welcomeBackDue } from "@/lib/coach-greeting.rules";
import { cn } from "@/lib/utils";
import {scrollChatEnd} from '@/lib/chat-scroll';
import { chartFromRows, chartLayoutRequest, stripCodeBlocks, type ChartLayout } from "@/lib/chat-chart.rules";
import { ResultChart } from "./ResultChart";
import ReactMarkdown from "react-markdown";
import { chatLocale, humanColumn, humanValue, visibleResultColumns, type ChatLocale } from "@/lib/chat-presentation.rules";

type Row = Record<string, string | number | boolean | null>;
type Src = { source_id: string; citation: string; url: string | null; read_in_full: boolean };
type Card = { block_id: string | null; insight: string; evidence: string; source_ids: string[]; explanation: string; coverage: "supported" | "partial" | "none"; sources: Src[] };
export type ChatResult = {
  answer: string;
  agent: string;
  traceId: string;
  route: string;
  reasonCode: string;
  payload: {
    status?: string;
    sql?: string | null;
    columns?: string[];
    rows?: Row[];
    items?: Card[];
    note?: string;
    packetSources?: { source_id: string; origin: string }[];
    scores?: Row[];
    stage?: "prepare" | "run" | "record";
    turn?: number;
    turnLimit?: number;
    blockId?: string;
    blockName?: string;
    otherBlocks?: { block_id: string; name: string }[];
    analyst?: { name: string; agent: "data" | "evidence"; answer: string; payload: ChatResult["payload"] };
  };
};
type Msg = { role: "user" | "assistant"; content: string; at?: string; greetingId?: string; face?: "coach" | "analyst"; question?: string; r?: ChatResult; error?: boolean; chartLayout?: ChartLayout; notice?: "join" | "leave"; who?: string };

export const EXAMPLES = [
  "Which Q12 item is lowest for my team?",
  "How did my team's recognition score change by the 12-week pulse?",
  "Why was REC_02 recommended, and what is the evidence?",
  "Did the recognition blocks work for my team?",
];
export const COACH_EXAMPLES = ["Help me prepare this 1:1.", "What if they just say thanks and go quiet?", "I'm done, how do I log it?"];

export async function askHuddle(input: { message: string; sessionId: string; blockId: string | null; forceAgent?: "coach" | "evidence_plan"; timeZone?: string }): Promise<ChatResult> {
  const r = await chat({ data: { ...input } });
  return JSON.parse(r.json) as ChatResult;
}

function Markdownish({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 break-words text-sm leading-relaxed [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_a]:underline"><ReactMarkdown>{text}</ReactMarkdown></div>
  );
}

function ResultTable({ columns, rows, locale }: { columns: string[]; rows: Row[]; locale: ChatLocale }) {
  if (!rows.length) return null;
  const visible = visibleResultColumns(columns);
  return (
    <div className="mt-3 max-h-72 overflow-auto rounded-md border bg-background">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted"><tr>{visible.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold">{humanColumn(c, locale)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t align-top">{visible.map((c) => <td key={c} className="min-w-24 px-3 py-2 tabular-nums"><span className="block max-w-64 whitespace-pre-line break-words">{humanValue(c, r[c], locale, r).replace(/ → /g, "\n→ ")}</span></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const coverageTone = { supported: "ok", partial: "warn", none: "bad" } as const;
const coverageLabel = { supported: "Supported", partial: "Partial", none: "No approved evidence" } as const;

export function EvidenceCards({ items, note, packetSources, scores, traceId, simple = false, actionNames = {} }: { items: Card[]; note?: string | undefined; packetSources?: { source_id: string; origin: string }[] | undefined; scores?: Row[] | undefined; traceId?: string | undefined; simple?: boolean; actionNames?: Record<string, string> }) {
  return (
    <div className="mt-2 space-y-2">
      {items.map((it, i) => (
        <div key={i} className="rounded-lg border bg-background p-3 text-sm">
          <div className="mb-1 flex items-center justify-between gap-2">
            {it.block_id ? <span className={simple ? "text-sm font-semibold text-primary" : "font-mono text-xs font-semibold text-primary"}>{simple ? actionNames[it.block_id] ?? "Recommended action" : it.block_id}</span> : <span />}
            <Pill tone={coverageTone[it.coverage]}>{coverageLabel[it.coverage]}</Pill>
          </div>
          <p><span className="font-semibold">Insight:</span> {it.insight}</p>
          {it.evidence && <p><span className="font-semibold">Evidence:</span> {it.evidence}</p>}
          <p>
            <span className="font-semibold">Source:</span>{" "}
            {it.sources.length
              ? it.sources.map((s) => (
                  <span key={s.source_id} className="mr-2">
                    {!simple && `[${s.source_id}] `}{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.citation}</a> : s.citation}
                    {!s.read_in_full && <span className="text-muted-foreground"> (summary only)</span>}
                  </span>
                ))
              : <span className="text-muted-foreground">None</span>}
          </p>
          <p><span className="font-semibold">Explanation:</span> {it.explanation}</p>
        </div>
      ))}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {!simple && (packetSources?.length || scores?.length) && (
        <details className="text-xs">
          <summary className="flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground"><ChevronDown className="size-3" /> How this was built</summary>
          <div className="mt-1 space-y-1 rounded bg-muted p-2 font-mono">
            {packetSources?.map((p) => <div key={p.source_id}>{p.source_id} · {p.origin}</div>)}
            {scores?.map((s) => <div key={String(s["block_id"])}>{String(s["block_id"])} · relevance {String(s["score_relevance"])} · evidence {String(s["score_evidence"])} · effort {String(s["score_effort"])} · learned {String(s["score_learned"])} · final {String(s["score_final"])}</div>)}
            {traceId && <div>trace {traceId}</div>}
          </div>
        </details>
      )}
    </div>
  );
}

function TraceLabel({ agent, traceId }: { agent: string; traceId: string }) {
  return (
    <Link to="/audit" search={{ q: traceId }} className="mt-1.5 inline-block font-mono text-[10px] text-muted-foreground hover:underline">
      {agent} · {traceId.slice(0, 8)}
    </Link>
  );
}

export function ChatPanel({ coachMode = false, className, initial, onReply }: { coachMode?: boolean; className?: string; initial?: string; onReply?: (question: string, answer: string) => void }) {
  const { blockId, setBlockId, sessionId, newSession } = useApp();
  const storeKey = `huddleup-chat:${coachMode ? "coach" : "main"}:${sessionId}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const loadedKey = useRef<string | null>(null);
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  const [greetingPending, setGreetingPending] = useState(false);
  const greetingChecked = useRef<string | null>(null);
  // Conversations survive navigation/reload; they are cleared only by "Clear" or sign-out.
  useEffect(() => {
    if (sessionId === "ssr") return;
    try { const raw = localStorage.getItem(storeKey); setMsgs(raw ? (JSON.parse(raw) as Msg[]) : []); } catch { setMsgs([]); }
    loadedKey.current = storeKey;
    setRestoredKey(storeKey);
  }, [storeKey, sessionId]);
  useEffect(() => {
    if (loadedKey.current !== storeKey || restoredKey !== storeKey) return;
    try { localStorage.setItem(storeKey, JSON.stringify(msgs)); } catch { /* storage full */ }
  }, [msgs, storeKey, restoredKey]);
  useEffect(() => {
    if (initial || sessionId === "ssr" || restoredKey !== storeKey || greetingChecked.current === storeKey) return;
    greetingChecked.current = storeKey;
    const last = msgs[msgs.length - 1];
    if (last && !welcomeBackDue(last.at ?? null)) return;
    let disposed = false;
    setGreetingPending(true);
    const base = { sessionId, language: navigator.language, localHour: new Date().getHours(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, kind: last ? "welcome_back" as const : "initial" as const };
    // Agents always speak first: if the greeting service fails, show a short local greeting.
    const localGreeting = () => {
      const es = navigator.language.toLowerCase().startsWith("es");
      return coachMode
        ? (es ? "¡Hola! Soy tu coach de IA. ¿Quieres que hablemos de cómo va tu equipo o prefieres preparar un plan o un paso concreto?" : "Hi! I'm your AI coach. Would you like to talk about how your team is doing, or get ready for a specific plan or step?")
        : (es ? "¡Hola! Soy tu analista de IA. ¿Qué te gustaría saber de tu equipo hoy?" : "Hi! I'm your AI analyst. What would you like to know about your team today?");
    };
    const addLocal = () => { if (!disposed && !last) setMsgs(current => current.length ? current : [{ role: "assistant", content: localGreeting(), at: new Date().toISOString(), greetingId: "local", face: coachMode ? "coach" : "analyst" }]); };
    void (coachMode ? coachGreeting({ data: { ...base, blockId: blockId ?? null } }) : analystGreeting({ data: base })).then(result => {
      if (disposed) return;
      if (!result.greeting) { addLocal(); return; }
      const greeting = result.greeting;
      setMsgs(current => current.some(m => m.greetingId === greeting.traceId) ? current : [...current, { role: "assistant", content: greeting.content, at: greeting.at, greetingId: greeting.traceId, face: coachMode ? "coach" : "analyst" }]);
    }).catch(() => { addLocal(); }).finally(() => { if (!disposed) setGreetingPending(false); });
    return () => { disposed = true; };
  }, [coachMode, blockId, sessionId, restoredKey, storeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState("");
  const [coach, setCoach] = useState<{ stage: "prepare" | "run" | "record"; turn: number; limit: number; name: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [pendingFace, setPendingFace] = useState<"coach" | "analyst" | null>(null);
  const early = useRef<{ present: boolean; done: Promise<void> } | null>(null);
  const [typingFace, setTypingFace] = useState<"coach" | "analyst" | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // Browser extensions/polyfills may return a value; never register it as an effect cleanup.
    scrollChatEnd(endRef.current);
  }, [msgs]);

  const send = useMutation({
    mutationFn: (v: { message: string; force?: "evidence_plan" }) =>
      askHuddle({ message: v.message, sessionId, blockId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(coachMode ? { forceAgent: "coach" as const } : v.force ? { forceAgent: v.force } : {}) }),
    onMutate: (v) => {
      // Human pacing: when the Coach will need data, it invites the analyst right away, while the answer is still being prepared.
      early.current = null;
      if (!coachMode || !coachHandoff(v.message, msgs)) { setPendingFace(coachMode ? "coach" : "analyst"); return; }
      const at = new Date().toISOString();
      const nm = analyst.name;
      const es = /[áéíóúñ¿¡]|\b(c[oó]mo|qu[eé]|mi|equipo|encuesta)\b/i.test(v.message);
      const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)]!;
      const lastJoin = msgs.map(x => x.notice).lastIndexOf("join"), lastLeave = msgs.map(x => x.notice).lastIndexOf("leave");
      const present = lastJoin > lastLeave, rejoin = lastLeave >= 0;
      const steps: Msg[] = present ? [] : [
        { role: "assistant", face: "coach", at, content: es ? pick([`Buena pregunta. Déjame invitar a ${nm} a la conversación, que tiene los datos de tu equipo.`, `Para esto conviene tener los números reales. ${nm}, ¿nos acompañas un momento?`]) : pick([`Good question. Let me bring ${nm} into the conversation; they have your team's numbers.`, `This one needs real data. ${nm}, could you join us for a moment?`]) },
        { role: "assistant", notice: "join", who: nm, at, content: es ? `${nm} ${rejoin ? "volvió a" : "se unió a"} la conversación` : `${nm} ${rejoin ? "rejoined" : "joined"} the conversation` },
        { role: "assistant", face: "analyst", at, content: es ? pick(rejoin ? ["¡Acá estoy de nuevo! 👋 Déjame ver…", "De vuelta. A ver qué dicen los números…"] : ["¡Hola! 👋 Déjame mirar los datos.", "¡Hey! Dame un segundo que lo busco."]) : pick(rejoin ? ["Back again! 👋 Let me check…", "I'm back. Let's see what the numbers say…"] : ["Hi! 👋 Let me take a look at the data.", "Hi there! Give me a sec to pull it up."]) },
      ];
      // The analyst says what they are checking, so the wait feels like a person looking things up.
      steps.push({ role: "assistant", face: "analyst", at, content: es ? pick(["Estoy revisando la encuesta de tu equipo… 🔎", "Busco los números, un momentito…", "Ya lo estoy mirando, dame unos segundos."]) : pick(["Looking through your team's survey… 🔎", "Pulling up the numbers, one moment…", "On it, give me a few seconds."]) });
      setPendingFace("coach");
      early.current = { present: true, done: (async () => { for (let q = 0; q < steps.length; q++) {
        await new Promise((res) => setTimeout(res, q === 0 ? 900 : steps[q]!.notice ? 500 : 1100));
        setMsgs((m) => [...m, steps[q]!]);
        setPendingFace(q === 0 ? null : "analyst");
      }
      setPendingFace("analyst"); })() };
    },
    onSuccess: async (r, v) => {
      const at = new Date().toISOString();
      const a = r.payload.analyst;
      const wasEarly = early.current;
      if (wasEarly) await wasEarly.done;
      const es = /[áéíóúñ¿¡]|\b(c[oó]mo|qu[eé]|mi|equipo|encuesta)\b/i.test(v.message);
      const invites = es
        ? [`Buena pregunta. Déjame invitar a ${a?.name} a la conversación, que tiene los datos de tu equipo.`, `Para esto conviene tener los números reales. ${a?.name}, ¿nos acompañas un momento?`, `Voy a sumar a ${a?.name}, nuestro analista; él o ella mira los datos y luego yo te ayudo a llevarlo a la acción.`]
        : [`Good question. Let me bring ${a?.name} into the conversation; they have your team's numbers.`, `This one needs real data. ${a?.name}, could you join us for a moment?`, `I'll pull in ${a?.name}, our analyst, to check the data, and then we'll turn it into action together.`];
      const inviteMsg: Msg[] = a ? [{ role: "assistant", content: invites[Math.floor(Math.random() * invites.length)]!, at, face: "coach" }] : [];
      // Presence: the analyst joins like a person, and leaves casually after two coach turns without being needed.
      const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)]!;
      const lastJoin = msgs.map(x => x.notice).lastIndexOf("join"), lastLeave = msgs.map(x => x.notice).lastIndexOf("leave");
      const present = lastJoin > lastLeave;
      const name = a?.name ?? [...msgs].reverse().find(x => x.notice === "join")?.who ?? "";
      const rejoin = a && lastLeave >= 0;
      const joinMsg: Msg[] = a && !present ? [{ role: "assistant", notice: "join", who: a.name, content: es ? `${a.name} ${rejoin ? "volvió a" : "se unió a"} la conversación` : `${a.name} ${rejoin ? "rejoined" : "joined"} the conversation`, at }] : [];
      const hello: Msg[] = a && !present ? [{ role: "assistant", face: "analyst", content: es ? pick(rejoin ? ["¡Acá estoy de nuevo! 👋 Déjame ver…", "Hola otra vez, reviso al tiro.", "De vuelta. A ver qué dicen los números…"] : ["¡Hola! 👋 Déjame mirar los datos.", "Hola, aquí estoy. Reviso rapidito.", "¡Hey! Dame un segundo que lo busco."]) : pick(rejoin ? ["Back again! 👋 Let me check…", "Hey again, looking now.", "I'm back. Let's see what the numbers say…"] : ["Hi! 👋 Let me take a look at the data.", "Hey, here I am. Checking quickly.", "Hi there! Give me a sec to pull it up."]), at }] : [];
      const coachTurnsSinceAnalyst = (() => { let n = 0; for (let k = msgs.length - 1; k > lastJoin; k--) { if (msgs[k]!.face === "analyst") break; if (msgs[k]!.r?.agent === "coach") n++; } return n; })();
      const leave: Msg[] = !a && present && coachTurnsSinceAnalyst >= 1 ? [
        { role: "assistant", face: "analyst", content: es ? pick(["Bueno, los dejo conversar 🙂 Cualquier cosa me llaman y me uno de nuevo.", "Me salgo un ratito. Si necesitan datos, me avisan y vuelvo.", "Los dejo tranquilos. ¡Cualquier cosa me uno de nuevo!"]) : pick(["Okay, I'll let you two chat 🙂 Just call me if you need me again.", "I'll step out for now. Need numbers? I'll hop back in.", "Leaving you to it. Ping me anytime and I'll rejoin!"]), at },
        { role: "assistant", notice: "leave", who: name, content: es ? `${name} salió de la conversación` : `${name} left the conversation`, at },
      ] : [];
      const analystMsg: Msg[] = a ? [...inviteMsg, ...joinMsg, ...hello, { role: "assistant", content: a.answer, at, question: v.message, face: "analyst", r: { answer: a.answer, agent: a.agent, traceId: r.traceId, route: a.agent, reasonCode: "coach_handoff", payload: a.payload } }] : [];
      // Reveal one message at a time, with the speaker "typing" before each, like a live chat.
      const analystAnswer = analystMsg.filter((x) => x.r);
      // Always retain the actual speaker, including direct data results from older server responses.
      const reply: Msg = { role: "assistant", content: r.answer, at, question: v.message, r, face: replyFace(r.agent) };
      // An early-invited analyst who found nothing useful says so briefly and steps out, so the Coach never thanks them for data.
      const emptyHanded: Msg[] = wasEarly && !a ? [
        { role: "assistant", face: "analyst", at, content: es ? "Aquí no tengo datos que sumar; los dejo con el coach 🙂" : "Nothing in the data to add here; I'll leave you with the coach 🙂" },
        { role: "assistant", notice: "leave", who: name || analyst.name, at, content: es ? `${name || analyst.name} salió de la conversación` : `${name || analyst.name} left the conversation` },
      ] : [];
      const queue: Msg[] = wasEarly ? [...analystAnswer, ...emptyHanded, reply] : [...analystMsg, reply, ...leave];
      setPendingFace(null);
      setRevealing(true);
      for (let q = 0; q < queue.length; q++) {
        const next = queue[q]!;
        if (q > 0 || wasEarly) {
          setTypingFace(next.notice ? null : faceFor(next));
          await new Promise((res) => setTimeout(res, next.notice ? 500 : Math.min(2200, 700 + next.content.length * 12)));
        }
        setMsgs((m) => [...m, next]);
      }
      setTypingFace(null);
      setRevealing(false);
      onReply?.(v.message, [a?.answer ?? "", r.answer].join(" "));
      inputRef.current?.focus();
      if (r.agent === "coach" && r.payload.stage) setCoach({ stage: r.payload.stage, turn: r.payload.turn ?? 0, limit: r.payload.turnLimit ?? 12, name: r.payload.blockName ?? "" });
    },
    onSettled: () => setPendingFace(null),
    onError: (e) => setMsgs((m) => [...m, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong.", error: true }]),
  });
  const end = useMutation({
    mutationFn: () => endCoachSession({ data: { sessionId } }),
    onSuccess: () => { setCoach(null); setMsgs([]); newSession(); toast.success("Coaching session ended."); },
  });
  const draft = useMutation({
    mutationFn: () => coachDraftNote({ data: { sessionId, blockId: blockId! } }),
    onSuccess: (r) => setNote(r.note),
    onError: (e) => toast.error(e.message),
  });
  const save = useMutation({
    mutationFn: () => saveBlockRecord({ data: { blockId: blockId!, note: note ?? "" } }),
    onSuccess: () => { setNote(null); toast.success("Saved. The block is marked completed."); },
    onError: (e) => toast.error(e.message),
  });
  const submit = (m: string, force?: "evidence_plan") => {
    if (!m.trim() || send.isPending || greetingPending || revealing) return;
    const layout = !force && !coachMode ? chartLayoutRequest(m) : null;
    if (layout) {
      const index = msgs.reduce((last, msg, i) => msg.r?.agent === "data" && msg.r.payload.status === "answered" && chartFromRows(msg.r.payload.columns ?? [], msg.r.payload.rows ?? []) ? i : last, -1);
      if (index >= 0) {
        setMsgs((items) => items.map((item, i) => i === index ? { ...item, chartLayout: layout } : item));
        setText("");
        return;
      }
    }
    setMsgs((x) => [...x, { role: "user", content: m, at: new Date().toISOString() }]);
    setText("");
    inputRef.current?.focus();
    send.mutate({ message: m, ...(force ? { force } : {}) });
  };
  const sentInitial = useRef(false);
  useEffect(() => {
    if (initial && !sentInitial.current) { sentInitial.current = true; submit(initial); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const showCoach = coachMode || coach;
  const analyst = useAnalyst();
  const faceFor = (m: Msg) => m.face ?? (coachMode ? "coach" : replyFace(m.r?.agent));
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {showCoach && coach && (!coachMode || blockId) && (
        <div className="mb-2 rounded-lg border bg-secondary p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Coaching: {blockId} {coach.name}</span>
            <Button help="End this coaching session and clear its current conversation from this panel." size="sm" variant="ghost" className="h-7" onClick={() => end.mutate()} disabled={end.isPending}><Square className="size-3" /> End session</Button>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {(["prepare", "run", "record"] as const).map((s) => <Pill key={s} tone={coach.stage === s ? "navy" : "soft"}>{s[0]!.toUpperCase() + s.slice(1)}</Pill>)}
            <span className="ml-auto text-muted-foreground">Turn {coach.turn} of {coach.limit}</span>
          </div>
          {coach.stage === "record" && note === null && (
            <Button help="Generate a follow-up note you can review and edit before saving." size="sm" variant="outline" className="mt-2 h-7" onClick={() => draft.mutate()} disabled={draft.isPending}><FileText className="size-3" /> {draft.isPending ? "Drafting…" : "Draft follow-up note"}</Button>
          )}
          {note !== null && (
            <div className="mt-2 space-y-1.5">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
              <div className="flex gap-2">
                <Button help="Save this note and record the selected block as completed." size="sm" className="h-7" onClick={() => save.mutate()} disabled={save.isPending || !note.trim()}>Save and mark completed</Button>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => setNote(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="flex-1 space-y-3 overflow-y-auto p-1">
        {!msgs.length && <p className="text-sm text-muted-foreground">{coachMode ? "" : greetingPending ? "" : `${analyst.name} can answer questions about your team's scores, why a block was recommended, or how to run a block.`}</p>}
        {!msgs.length && !coachMode && !greetingPending && <div className="flex items-center gap-3 rounded-xl bg-mint p-3 text-mint-foreground"><AnalystPortrait className="size-12" label={false} /><div><b className="block font-display">{analyst.name} · AI analyst</b><span className="text-xs">Ask me anything about your team.</span></div></div>}
        {msgs.map((m, i) => {
          const p = m.r?.payload;
          const locale = chatLocale(m.question ?? m.content);
          if (m.notice) return <div key={i} className="my-1 flex justify-center"><span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{m.content}</span></div>;
          return (
            <div key={i} className={cn("min-w-0 rounded-lg px-3 py-2", m.role === "user" ? "ml-8 bg-primary text-primary-foreground" : "mr-1", m.error && "text-destructive")}>
              {m.role === "assistant" && !m.error && <div className="mb-2">{faceFor(m) === "coach" ? <CoachPortrait /> : <AnalystPortrait />}</div>}
              {m.role === "user" ? <p className="text-sm">{m.content}</p> : m.r?.agent === "evidence" && p?.items?.length ? null : <Markdownish text={stripCodeBlocks(m.content)} />}
              {m.r?.agent === "data" && p?.status === "answered" && (
                <>
                  {(() => { const spec = chartFromRows(p.columns ?? [], p.rows ?? [], locale); return spec ? <ResultChart spec={spec} locale={locale} layout={m.chartLayout ?? "dual"} /> : null; })()}
                  <ResultTable columns={p.columns ?? []} rows={p.rows ?? []} locale={locale} />
                  {p.sql && (
                    <details className="mt-2 text-xs">
                      <summary className="flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground"><ChevronDown className="size-3" /> Query used</summary>
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono">{p.sql}</pre>
                    </details>
                  )}
                  <div className="mt-1 text-[11px] text-muted-foreground">Numbers come from the database. Trace: {m.r.traceId}</div>
                </>
              )}
              {m.r?.agent === "data" && p?.status === "not_a_data_question" && (
                <Button size="sm" variant="outline" className="mt-2 h-7" onClick={() => submit(m.question ?? "")}>Ask the evidence agent</Button>
              )}
              {m.r?.agent === "evidence" && p?.items && <EvidenceCards items={p.items} note={p.note} packetSources={p.packetSources} scores={p.scores} traceId={m.r.traceId} />}
              {m.r?.agent === "coach" && !!p?.otherBlocks?.length && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {p.otherBlocks.map((b) => <Button key={b.block_id} size="sm" variant="outline" className="h-7" onClick={() => setBlockId(b.block_id)}>{b.block_id} {b.name}</Button>)}
                </div>
              )}
              {m.r && <TraceLabel agent={m.r.agent} traceId={m.r.traceId} />}
            </div>
          );
        })}
        {greetingPending && <TypingWithFace face={coachMode ? <CoachPortrait /> : <AnalystPortrait />} />}
        {typingFace && <TypingWithFace face={typingFace === "coach" ? <CoachPortrait /> : <AnalystPortrait />} />}
        {send.isPending && pendingFace && !typingFace && <TypingWithFace face={pendingFace === "coach" ? <CoachPortrait /> : <AnalystPortrait />} />}
        <div ref={endRef} />
      </div>
      {msgs.length > 0 && (
        <div className="mt-2 flex justify-end">
          <Button help="Clear this conversation. The agents will start fresh." size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setMsgs([]); localStorage.removeItem(storeKey); newSession(); }}><Trash2 className="size-3" /> Clear conversation</Button>
        </div>
      )}
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(text); }}>
        <Textarea
          ref={inputRef}
          autoFocus
          disabled={greetingPending}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(text); } }}
          placeholder={coachMode ? "Talk with the coach…" : `Ask ${analyst.name} about your team…`}
          rows={2}
          maxLength={1000}
          className="min-h-0 resize-none"
        />
        <Button type="submit" size="icon" disabled={send.isPending || greetingPending || revealing} aria-label="Send"><Send /></Button>
      </form>
      {!msgs.length && <div className="mt-2 flex flex-wrap gap-1.5">
        {(coachMode ? COACH_EXAMPLES : EXAMPLES).map((e) => (
          <Button key={e} type="button" variant="outline" onClick={() => submit(e)} className="h-auto whitespace-normal px-2.5 py-1 text-left text-xs">{e}</Button>
        ))}
      </div>}
    </div>
  );
}
