import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
export function useLiveUpdates(queryKey: string) {
  const qc = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { if (timer) return; timer = setTimeout(() => { timer = undefined; void qc.invalidateQueries({ queryKey: [queryKey] }); }, 300); };
    const channel = supabase.channel(`dev-live-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "journey_events" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "agent_usage" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_audit" }, refresh).subscribe();
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [qc, queryKey]);
}