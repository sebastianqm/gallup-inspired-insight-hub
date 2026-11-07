ALTER TABLE public.ai_provider_accounts DROP CONSTRAINT IF EXISTS ai_provider_accounts_provider_check;
ALTER TABLE public.ai_provider_accounts ADD CONSTRAINT ai_provider_accounts_provider_check CHECK (provider IN ('openai','anthropic','google','azure'));
ALTER TABLE public.ai_provider_accounts ADD COLUMN IF NOT EXISTS endpoint text;
ALTER TABLE public.ai_provider_accounts ADD COLUMN IF NOT EXISTS deployment text;
ALTER TABLE public.ai_provider_accounts ADD COLUMN IF NOT EXISTS api_version text;
ALTER TABLE public.ai_provider_accounts ADD COLUMN IF NOT EXISTS last_test_ok boolean;
ALTER TABLE public.ai_provider_accounts ADD COLUMN IF NOT EXISTS last_test_at timestamptz;
REVOKE ALL ON public.ai_provider_accounts FROM anon, authenticated;