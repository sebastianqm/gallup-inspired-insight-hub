CREATE TABLE public.coach_greetings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 session_id text NOT NULL,
 block_id text NOT NULL,
 request_key text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('initial','welcome_back')),
 language text NOT NULL CHECK (language IN ('en','es')),
 content text NOT NULL DEFAULT '',
 trace_id uuid NOT NULL DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id, session_id, block_id, request_key)
);
GRANT ALL ON public.coach_greetings TO service_role;
REVOKE ALL ON public.coach_greetings FROM anon, authenticated;
ALTER TABLE public.coach_greetings ENABLE ROW LEVEL SECURITY;
CREATE INDEX coach_greetings_user_recent ON public.coach_greetings (user_id, created_at DESC);
COMMENT ON TABLE public.coach_greetings IS 'Assistant-only greeting history and durable deduplication; never consumes a coach turn.';