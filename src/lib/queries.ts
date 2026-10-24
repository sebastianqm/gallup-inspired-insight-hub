import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const must = <T,>(r: { data: T | null; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export const teamsQ = queryOptions({
  queryKey: ["teams"],
  queryFn: async () => must(await supabase.from("teams").select("*").order("team_id")),
});
export const itemsQ = queryOptions({
  queryKey: ["q12_items"],
  queryFn: async () => must(await supabase.from("q12_items").select("*").order("item_id")),
});
export const wavesQ = queryOptions({
  queryKey: ["waves"],
  queryFn: async () => must(await supabase.from("survey_waves").select("*").order("wave_date")),
});
export const scoresQ = (teamId?: string) =>
  queryOptions({
    queryKey: ["scores", teamId ?? "all"],
    queryFn: async () => {
      let q = supabase.from("team_q12_scores").select("*");
      if (teamId) q = q.eq("team_id", teamId);
      return must(await q);
    },
  });
export const blocksQ = queryOptions({
  queryKey: ["blocks"],
  queryFn: async () => must(await supabase.from("blocks").select("*").order("block_id")),
});
export const edgesQ = queryOptions({
  queryKey: ["edges"],
  queryFn: async () => must(await supabase.from("block_edges").select("*")),
});
export const sourcesQ = queryOptions({
  queryKey: ["sources"],
  queryFn: async () => must(await supabase.from("sources").select("*").order("source_id")),
});
export const signalQ = (teamId: string) =>
  queryOptions({
    queryKey: ["signal", teamId],
    queryFn: async () =>
      must(await supabase.from("signals").select("*").eq("team_id", teamId).order("computed_at", { ascending: false }).limit(1)),
  });
export const plansQ = (teamId: string) =>
  queryOptions({
    queryKey: ["plans", teamId],
    queryFn: async () =>
      must(
        await supabase
          .from("plans")
          .select("*, plan_blocks(*), outcomes(*), events(*)")
          .eq("team_id", teamId)
          .order("created_at", { ascending: false }),
      ),
  });
export const tracesQ = (term: string) =>
  queryOptions({
    queryKey: ["traces", term],
    queryFn: async () => {
      let q = supabase.from("traces").select("*").order("created_at", { ascending: false }).limit(25);
      if (term) {
        if (!/^[a-zA-Z0-9_-]+$/.test(term)) throw new Error("Enter a valid trace or plan identifier.");
        q = q.or(`trace_id.eq.${term},plan_id.eq.${term}`);
      }
      return must(await q);
    },
  });
