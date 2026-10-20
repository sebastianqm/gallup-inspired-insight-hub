import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Send, ChevronDown } from "lucide-react";
import { chat } from "@/lib/huddle.functions";
import { useApp } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Pill } from "./kit";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string; agent?: string | undefined; sql?: string | undefined; rows?: Record<string, string | number | boolean | null>[] | undefined; traceId?: string | null | undefined };

export const EXAMPLES = [
  "Which Q12 item is lowest for my team this quarter?",
  "Why was REC_02 recommended, and what is the evidence?",
  "Help me prepare the Specific Recognition 1:1.",
];

function Markdownish({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {text.split("\n").filter(Boolean).map((line, i) => {
        const html = line
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
          .replace(/^[-*]\s+/, "• ");
        return <p key={i} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}

function ResultTable({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return null;
  const cols = Object.keys(rows[0]!);
  return (
    <div className="mt-2 max-h-48 overflow-auto rounded-md border bg-background">
      <table className="w-full text-xs">
        <thead className="bg-muted">
          <tr>{cols.map((c) => <th key={c} className="px-2 py-1 text-left font-semibold">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(0, 20).map((r, i) => (
            <tr key={i} className="border-t">{cols.map((c) => <td key={c} className="px-2 py-1 tabular-nums">{String(r[c] ?? "—")}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ChatPanel({ coachMode = false, className }: { coachMode?: boolean; className?: string }) {
  const { teamId, role, blockId, sessionId } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: (message: string) =>
      chat({ data: { message, sessionId, teamId, role, blockId, ...(coachMode ? { forceAgent: "coach" as const } : {}) } }),
    onSuccess: (r) => setMsgs((m) => [...m, { role: "assistant", content: r.answer, agent: r.agent, sql: r.sql ?? undefined, rows: r.rows ?? undefined, traceId: r.traceId }]),
    onError: (e) => setMsgs((m) => [...m, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong.", agent: "error" }]),
  });
  const submit = (m: string) => {
    if (!m.trim() || send.isPending) return;
    setMsgs((x) => [...x, { role: "user", content: m }]);
    setText("");
    send.mutate(m);
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex-1 space-y-3 overflow-y-auto p-1">
        {!msgs.length && <p className="text-sm text-muted-foreground">Ask about your team's scores, why a block was recommended, or how to run a block.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={cn("rounded-xl px-3 py-2", m.role === "user" ? "ml-8 bg-primary text-primary-foreground" : "mr-4 border bg-card")}>
            {m.agent && m.role === "assistant" && <Pill className="mb-1">{m.agent} agent</Pill>}
            {m.role === "user" ? <p className="text-sm">{m.content}</p> : <Markdownish text={m.content} />}
            {m.sql && (
              <details className="mt-2 text-xs">
                <summary className="flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground"><ChevronDown className="size-3" /> SQL</summary>
                <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 font-mono">{m.sql}</pre>
              </details>
            )}
            {m.rows && <ResultTable rows={m.rows} />}
            {m.traceId && <div className="mt-1 font-mono text-[10px] text-muted-foreground">trace {m.traceId}</div>}
          </div>
        ))}
        {send.isPending && <div className="mr-4 animate-pulse rounded-xl border bg-card px-3 py-2 text-sm text-muted-foreground">Thinking…</div>}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(text); }}>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(text); } }}
          placeholder={coachMode ? "Ask the coach about this block…" : "Ask HuddleUp…"}
          rows={2}
          className="min-h-0 resize-none"
        />
        <Button type="submit" size="icon" disabled={send.isPending} aria-label="Send"><Send /></Button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EXAMPLES.map((e) => (
          <button key={e} type="button" onClick={() => submit(e)} className="rounded-full border bg-card px-2.5 py-1 text-left text-xs hover:bg-secondary">{e}</button>
        ))}
      </div>
    </div>
  );
}
