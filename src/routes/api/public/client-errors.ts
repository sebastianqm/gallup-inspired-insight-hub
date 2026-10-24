import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {sanitizeBrowserReport} from '@/lib/checks.rules';

// Client-side error reports. Public because the browser may report before it
// has a valid session. Public ingestion retains only sanitized technical
// categories/frames, never raw messages or credentials; reads are Dev-only.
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
        const origin=request.headers.get('origin');
        if(!origin||origin!==new URL(request.url).origin)return new Response('Same-origin reports only',{status:403});
        if(Number(request.headers.get('content-length')??0)>12000)return new Response('Payload too large',{status:413});
        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }
        const parsed = reportSchema.safeParse(raw);
        if (!parsed.success) return new Response("Invalid payload", { status: 400 });
        const r = parsed.data;
        const safe=sanitizeBrowserReport(r);
        try{
          const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
          const recent=await supabaseAdmin.from('browser_error_events').select('id',{count:'exact',head:true}).gte('created_at',new Date(Date.now()-60000).toISOString());
          const duplicate=await supabaseAdmin.from('browser_error_events').select('id').eq('fingerprint',safe.fingerprint).gte('created_at',new Date(Date.now()-60000).toISOString()).limit(1);
          if(!recent.error&&!duplicate.error&&(recent.count??0)<60&&!duplicate.data?.length)await supabaseAdmin.from('browser_error_events').insert(safe);
        }catch{console.error('[client-error] durable capture unavailable');}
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
