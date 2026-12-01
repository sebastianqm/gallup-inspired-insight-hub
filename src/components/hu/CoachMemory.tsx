import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, FileText, Mic, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { addCoachAudio, addCoachNote, forgetCoachMemory, listCoachMemory } from "@/lib/coach-memory.functions";

const TEXT_EXT = /\.(txt|md|vtt|srt|csv)$/i;

/** Notes, transcripts and audio the manager shares; the Coach keeps them as context until asked to forget. */
export function CoachMemory() {
  const qc = useQueryClient();
  const list = useServerFn(listCoachMemory);
  const addNote = useServerFn(addCoachNote);
  const addAudio = useServerFn(addCoachAudio);
  const forget = useServerFn(forgetCoachMemory);
  const items = useQuery({ queryKey: ["coach-memory"], queryFn: () => list() });
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const done = (msg: string) => { void qc.invalidateQueries({ queryKey: ["coach-memory"] }); toast.success(msg); };
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
  const note = useMutation({ mutationFn: (v: { kind: "note" | "transcript"; title: string; content: string }) => addNote({ data: v }), onSuccess: () => { setText(""); setTitle(""); done("Saved. Your coach will keep it in mind."); }, onError: err });
  const audio = useMutation({ mutationFn: (f: File) => { const fd = new FormData(); fd.append("file", f); return addAudio({ data: fd }); }, onSuccess: () => done("Audio transcribed and saved for your coach."), onError: err });
  const drop = useMutation({ mutationFn: (v: { id?: string; all?: boolean }) => forget({ data: v }), onSuccess: () => done("Forgotten. Your coach won't use it again."), onError: err });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.type.startsWith("audio/") || f.type.startsWith("video/")) audio.mutate(f);
    else if (TEXT_EXT.test(f.name) || f.type.startsWith("text/")) note.mutate({ kind: "transcript", title: f.name, content: (await f.text()).slice(0, 50000) });
    else toast.error("Use a text file (.txt, .md, .vtt, .srt) or an audio file.");
    if (fileRef.current) fileRef.current.value = "";
  };
  const n = items.data?.length ?? 0;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button size="sm" variant="outline" className="shrink-0 rounded-full bg-card" help="Share notes, meeting transcripts or audio. Your coach remembers them until you ask it to forget."><BookOpen /> Notes{n ? ` · ${n}` : ""}</Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-display">What your coach remembers</SheetTitle>
          <SheetDescription>Share notes, transcripts or audio from your conversations. Only you and your coach use them. Ask "forget this" in the chat, or remove any item here.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4">
          <Input placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Note title" />
          <Textarea rows={5} placeholder="Paste a note or a meeting transcript…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Note for the coach" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!text.trim() || note.isPending} onClick={() => note.mutate({ kind: text.length > 600 ? "transcript" : "note", title: title || text.slice(0, 40), content: text })}><FileText /> Save note</Button>
            <Button size="sm" variant="outline" disabled={audio.isPending || note.isPending} onClick={() => fileRef.current?.click()}>{audio.isPending ? <><Mic className="animate-pulse" /> Transcribing…</> : <><Upload /> Upload file or audio</>}</Button>
            <input ref={fileRef} type="file" hidden accept="audio/*,video/mp4,video/webm,.txt,.md,.vtt,.srt,text/*" onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>
        </div>
        <div className="mt-6 space-y-2 px-4 pb-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">Saved · {n}</p>
            {n > 0 && <button type="button" className="text-xs font-semibold text-destructive hover:underline" onClick={() => window.confirm("Forget everything you shared with the coach?") && drop.mutate({ all: true })}>Forget all</button>}
          </div>
          {items.isPending && <div className="h-16 animate-pulse rounded-xl bg-muted" />}
          {n === 0 && !items.isPending && <p className="text-sm text-muted-foreground">Nothing saved yet.</p>}
          {items.data?.map((m) => (
            <div key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border bg-background p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{m.kind === "audio" ? "🎙️ " : m.kind === "transcript" ? "📝 " : ""}{m.title || "Note"}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">{m.preview}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{new Date(m.createdAt).toLocaleDateString()}</p>
              </div>
              <Button size="icon" variant="ghost" aria-label={`Forget ${m.title}`} onClick={() => drop.mutate({ id: m.id })}><Trash2 /></Button>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
