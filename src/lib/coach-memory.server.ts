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
  // Azure only: Lovable AI is never used. Needs a transcription deployment (whisper / gpt-4o-transcribe) on the Azure connection.
  const { data } = await db.from("ai_provider_accounts").select("id,endpoint,api_version").eq("provider", "azure").eq("enabled", true).order("updated_at", { ascending: false }).limit(1);
  const a = data?.[0];
  const deployment = process.env["AZURE_TRANSCRIBE_DEPLOYMENT"];
  if (!a?.endpoint || !deployment) throw new Error("Audio needs a transcription model on your Azure connection. Paste the transcript as text for now.");
  const { credentialForAccount } = await import("./provider-account.server");
  const key = await credentialForAccount(a.id);
  const form = new FormData(); form.append("file", file);
  const base = a.endpoint.replace(/\/+$/, "").replace(/\/openai.*$/, "");
  const r = await fetch(`${base}/openai/deployments/${encodeURIComponent(deployment)}/audio/transcriptions?api-version=${a.api_version ?? "2024-06-01"}`, { method: "POST", headers: { "api-key": key }, body: form });
  if (!r.ok) throw new Error(`Azure could not transcribe this audio (${r.status}).`);
  return ((await r.json()) as { text?: string }).text ?? "";
}
