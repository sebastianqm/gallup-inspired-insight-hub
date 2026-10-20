CREATE TABLE public.coach_sessions (
  coach_session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  team_id text NOT NULL,
  plan_id text,
  block_id text NOT NULL,
  stage text NOT NULL DEFAULT 'prepare' CHECK (stage IN ('prepare','run','record')),
  turn_count int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  close_reason text CHECK (close_reason IN ('ended_by_user','block_changed','turn_limit','expired')),
  user_id uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_turn_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX coach_sessions_open_idx ON public.coach_sessions (session_id, status);
GRANT ALL ON public.coach_sessions TO service_role;
ALTER TABLE public.coach_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.chat_messages ADD COLUMN block_id text;

ALTER TABLE public.sources ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(citation,'') || ' ' || coalesce(summary,''))) STORED;
CREATE INDEX sources_tsv_idx ON public.sources USING gin (tsv);

CREATE OR REPLACE FUNCTION public.search_sources(q text, k int DEFAULT 5)
RETURNS TABLE (source_id text, citation text, url text, summary text, read_in_full boolean, rank real)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT s.source_id, s.citation, s.url, s.summary, s.read_in_full, ts_rank(s.tsv, websearch_to_tsquery('english', q)) AS rank
  FROM public.sources s
  WHERE coalesce(trim(q), '') <> '' AND s.tsv @@ websearch_to_tsquery('english', q)
  ORDER BY rank DESC LIMIT greatest(1, least(k, 20))
$$;
REVOKE EXECUTE ON FUNCTION public.search_sources(text, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_sources(text, int) TO service_role;