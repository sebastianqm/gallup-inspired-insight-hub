import { createFileRoute } from "@tanstack/react-router";

// Public branding images (logo, sign-in image). Read-only; serves only registered asset ids.
export const Route = createFileRoute("/api/public/branding/$assetId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^[0-9a-f-]{36}$/i.test(params.assetId)) return new Response("Not found", { status: 404 });
        const m = await (await import("@/lib/customization.server")).readMedia(params.assetId);
        if (!m) return new Response("Not found", { status: 404 });
        return new Response(m.body, { headers: { "content-type": m.mime, "cache-control": "public, max-age=86400, immutable", "x-content-type-options": "nosniff" } });
      },
    },
  },
});
