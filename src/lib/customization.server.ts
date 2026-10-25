import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { configPayloadSchema, diffConfig, EMPTY_CONFIG, publishIssues, validateImage, type ConfigPayload, type MediaSlot } from "./customization.rules";

const db = () => supabaseAdmin as unknown as { from: (t: string) => any; rpc: (f: string, a: unknown) => any; storage: typeof supabaseAdmin.storage };

async function published(): Promise<{ version: number; payload: ConfigPayload } | null> {
  const { data, error } = await db().from("app_config_versions").select("version,payload").order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Could not read the published configuration.");
  return data ? { version: data.version, payload: configPayloadSchema.parse(data.payload) } : null;
}

export async function workspace(userId: string) {
  const [pub, draft, versions, media] = await Promise.all([
    published(),
    db().from("app_config_drafts").select("payload,updated_at").eq("user_id", userId).maybeSingle(),
    db().from("app_config_versions").select("id,version,summary,status,restored_from,author_id,created_at").order("version", { ascending: false }).limit(50),
    db().from("app_media_assets").select("id,slot,mime,size_bytes,alt,created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  if (draft.error || versions.error || media.error) throw new Error("Could not load customization data.");
  const authors = [...new Set((versions.data ?? []).map((v: any) => v.author_id))];
  const { data: names } = authors.length ? await db().from("profiles").select("id,full_name").in("id", authors) : { data: [] };
  const nameOf = new Map((names ?? []).map((n: any) => [n.id, n.full_name]));
  return {
    published: pub,
    draft: draft.data ? { payload: configPayloadSchema.parse(draft.data.payload), updatedAt: draft.data.updated_at as string } : null,
    versions: (versions.data ?? []).map((v: any) => ({ ...v, author: nameOf.get(v.author_id) ?? "Developer" })),
    media: media.data ?? [],
  };
}

export async function saveDraft(userId: string, payload: ConfigPayload) {
  const { error } = await db().from("app_config_drafts").upsert({ user_id: userId, payload, updated_at: new Date().toISOString() });
  if (error) throw new Error("Could not save the draft.");
  return { ok: true };
}
export async function discardDraft(userId: string) {
  const { error } = await db().from("app_config_drafts").delete().eq("user_id", userId);
  if (error) throw new Error("Could not discard the draft.");
  return { ok: true };
}

async function checkMedia(p: ConfigPayload) {
  const ids = Object.values(p.media).map(m => m.assetId);
  if (!ids.length) return;
  const { data } = await db().from("app_media_assets").select("id").in("id", ids);
  if ((data ?? []).length !== new Set(ids).size) throw new Error("An image in this configuration no longer exists.");
}

export async function publishDraft(userId: string) {
  const { data } = await db().from("app_config_drafts").select("payload").eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("There is no saved draft to publish.");
  const issues = publishIssues(data.payload);
  if (issues.length) throw new Error(issues.join(" "));
  const payload = configPayloadSchema.parse(data.payload);
  await checkMedia(payload);
  const before = (await published())?.payload ?? EMPTY_CONFIG;
  const summary = diffConfig(before, payload);
  if (!summary.length) throw new Error("The draft has no changes compared with the live version.");
  const { data: version, error } = await db().rpc("publish_app_config", { p_actor: userId, p_payload: payload, p_summary: summary, p_restored_from: null });
  if (error) throw new Error("Publishing failed. Nothing was changed.");
  return { version: version as number, summary };
}

export async function restoreVersion(userId: string, version: number) {
  // Version 0 means the built-in defaults (no overrides).
  const { data } = version === 0 ? { data: { payload: EMPTY_CONFIG } } : await db().from("app_config_versions").select("payload").eq("version", version).maybeSingle();
  if (!data) throw new Error("That version does not exist.");
  const payload = configPayloadSchema.parse(data.payload);
  await checkMedia(payload);
  const before = (await published())?.payload ?? EMPTY_CONFIG;
  const summary = [version === 0 ? "Reset to built-in defaults" : `Restored version ${version}`, ...diffConfig(before, payload)];
  const { data: v, error } = await db().rpc("publish_app_config", { p_actor: userId, p_payload: payload, p_summary: summary, p_restored_from: version });
  if (error) throw new Error("Restore failed. Nothing was changed.");
  return { version: v as number };
}

export async function uploadMedia(userId: string, slot: MediaSlot, mime: string, base64: string, alt: string) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const problem = validateImage(bytes, mime);
  if (problem) throw new Error(problem);
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const path = `${slot}/${crypto.randomUUID()}.${ext}`;
  const up = await db().storage.from("branding").upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) throw new Error("Upload failed.");
  const id = crypto.randomUUID();
  const { error } = await db().from("app_media_assets").insert({ id, slot, path, url: `/api/public/branding/${id}`, mime, size_bytes: bytes.length, alt, uploaded_by: userId });
  if (error) throw new Error("Could not record the image.");
  return { assetId: id };
}

/** Serves only images referenced by the published config or an existing asset row; never exposes storage paths. */
export async function readMedia(id: string) {
  const { data } = await db().from("app_media_assets").select("path,mime").eq("id", id).maybeSingle();
  if (!data) return null;
  const file = await db().storage.from("branding").download(data.path);
  if (file.error || !file.data) return null;
  return { body: await file.data.arrayBuffer(), mime: data.mime as string };
}
