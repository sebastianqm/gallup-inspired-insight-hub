import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
async function scope(ctx: Ctx) {
  await (await import("./access.server")).requireAccess(ctx, "module:coach");
  const { data: p } = await ctx.supabase.from("profiles").select("team_id").eq("id", ctx.userId).maybeSingle();
  if (!p?.team_id) throw new Error("Only managers with a team can share notes with the coach.");
  return p.team_id;
}

export const listCoachMemory = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => { const team = await scope(context); return (await import("./coach-memory.server")).listMemory(context.userId, team); });

export const addCoachNote = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ kind: z.enum(["note", "transcript"]), title: z.string().max(200), content: z.string().min(1).max(50000) }))
  .handler(async ({ data, context }) => { const team = await scope(context); await (await import("./coach-memory.server")).saveMemory(context.userId, team, data.kind, data.title, data.content); return { ok: true }; });

export const addCoachAudio = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Expected an audio file.");
    return z.object({ file: z.instanceof(File).refine((f) => f.size > 0 && f.size <= 25 * 1024 * 1024, "Audio must be under 25 MB.") }).parse({ file: d.get("file") });
  })
  .handler(async ({ data, context }) => {
    const team = await scope(context);
    const m = await import("./coach-memory.server");
    let text = "";
    try { text = await m.transcribe(data.file); } catch (e) { console.error("transcription failed", e); throw new Error("Could not transcribe that audio. Try again or paste a transcript."); }
    if (!text.trim()) throw new Error("No speech was found in that audio.");
    await m.saveMemory(context.userId, team, "audio", data.file.name, text);
    return { ok: true, chars: text.length };
  });

export const forgetCoachMemory = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid().optional(), all: z.boolean().optional() }))
  .handler(async ({ data, context }) => { const team = await scope(context); return { forgotten: await (await import("./coach-memory.server")).forgetMemory(context.userId, team, data.all ? "all" : data.id ? { id: data.id } : "last") }; });
