import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Client-side error reports. Public because the browser may report before it
// has a valid session (e.g. a boot-time render error). The handler only logs —
// no private data is read or returned, so there is nothing to protect.
const reportSchema = z.object({
  message: z.string().min(1).max(2000),
  stack: z.string().max(6000).optional(),
  path: z.string().max(500).optional(),
  userAgent: z.string().max(400).optional(),
  source: z.string().max(100).optional(),
});

export const Route = createFileRoute("/api/public/client-errors")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        const parsed = reportSchema.safeParse(raw);
        if (!parsed.success) return new Response("Invalid payload", { status: 400 });
        const r = parsed.data;
        console.error(
          `[client-error] source=${r.source ?? "unknown"} path=${r.path ?? "-"} ua=${r.userAgent ?? "-"}` +
            `\nmessage: ${r.message}` +
            (r.stack ? `\nstack: ${r.stack}` : ""),
        );
        return new Response(null, { status: 204 });
      },
    },
  },
});
