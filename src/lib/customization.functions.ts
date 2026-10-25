import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { configPayloadSchema, IMAGE_TYPES, MEDIA_SLOTS, plainText } from "./customization.rules";

const guard = async (ctx: Parameters<typeof import("./access.server").requireDeveloper>[0]) => {
  const a = await import("./access.server");
  await a.requireDeveloper(ctx);
  await a.requireAccess(ctx, "module:customize");
};

export const getCustomization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await guard(context);
  return (await import("./customization.server")).workspace(context.userId);
});
export const saveCustomizationDraft = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(configPayloadSchema).handler(async ({ context, data }) => {
  await guard(context);
  return (await import("./customization.server")).saveDraft(context.userId, data);
});
export const discardCustomizationDraft = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await guard(context);
  return (await import("./customization.server")).discardDraft(context.userId);
});
export const publishCustomization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await guard(context);
  return (await import("./customization.server")).publishDraft(context.userId);
});
export const restoreCustomization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ version: z.number().int().nonnegative() })).handler(async ({ context, data }) => {
  await guard(context);
  return (await import("./customization.server")).restoreVersion(context.userId, data.version);
});
export const uploadBrandImage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ slot: z.enum(MEDIA_SLOTS), mime: z.enum(IMAGE_TYPES), base64: z.string().max(3_000_000), alt: plainText(150) }))
  .handler(async ({ context, data }) => {
    await guard(context);
    return (await import("./customization.server")).uploadMedia(context.userId, data.slot, data.mime, data.base64, data.alt);
  });
