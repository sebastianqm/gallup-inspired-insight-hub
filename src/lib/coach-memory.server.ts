import { db } from "./huddle.server";
import { memoryForContext, type ForgetScope } from "./coach-memory.rules";

export async function coachMemory(userId: string | null, teamId: string) {
  if (!userId) return [];
  const { data } = await db.from("coach_memory").select("title, kind, content, created_at, forgotten_at").eq("user_id", userId).eq("team_id", teamId).is("forgotten_at", null).order("created_at", { ascending: false }).limit(20);
  return memoryForContext(data ?? []);
}

export async function listMemory(userId: string, teamId: string) {
  const { data } = await db.from("coach_memory").select("memory_id, title, kind, created_at, content").eq("user_id", userId).eq("team_id", teamId).is("forgotten_at", null).order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((m) => ({ id: m.memory_id, title: m.title, kind: m.kind, createdAt: m.created_at, preview: m.content.slice(0, 160) }));
}

export async function saveMemory(userId: string, teamId: string, kind: "note" | "transcript" | "audio", title: string, content: string) {
  const { error } = await db.from("coach_memory").insert({ user_id: userId, team_id: teamId, kind, title: title.slice(0, 120), content: content.slice(0, 50000) });
  if (error) throw new Error("Could not save it for the coach.");
}

/** Marks items forgotten so the Coach never uses them again. */
export async function forgetMemory(userId: string, teamId: string, scope: ForgetScope | { id: string }) {
  const now = new Date().toISOString();
  let q = db.from("coach_memory").update({ forgotten_at: now }).eq("user_id", userId).eq("team_id", teamId).is("forgotten_at", null);
  if (typeof scope === "object") q = q.eq("memory_id", scope.id);
  else if (scope === "last") {
    const { data } = await db.from("coach_memory").select("memory_id").eq("user_id", userId).eq("team_id", teamId).is("forgotten_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!data) return 0;
    q = q.eq("memory_id", data.memory_id);
  }
  const { data } = await q.select("memory_id");
  return data?.length ?? 0;
}

export async function transcribe(file: File) {
  const { transcribeAudio } = await import("@lovable.dev/ai-gateway");
  const r = await transcribeAudio({ model: "openai/gpt-transcribe", file });
  return (r as { text?: string }).text ?? "";
}
