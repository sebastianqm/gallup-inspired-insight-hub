CREATE TABLE public.coach_memory (
  memory_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  team_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('note','transcript','audio')),
  title text NOT NULL DEFAULT '',
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  forgotten_at timestamptz
);
GRANT ALL ON public.coach_memory TO service_role;
REVOKE ALL ON public.coach_memory FROM anon, authenticated;
ALTER TABLE public.coach_memory ENABLE ROW LEVEL SECURITY;
CREATE INDEX coach_memory_user_idx ON public.coach_memory (user_id, team_id, created_at DESC);