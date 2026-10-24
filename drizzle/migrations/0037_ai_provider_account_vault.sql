CREATE TABLE public.ai_provider_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 provider text NOT NULL CHECK (provider IN ('openai','anthropic','google')),
 label text NOT NULL,
 account_type text NOT NULL CHECK (account_type IN ('personal','business')),
 credential_ciphertext text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL,
 updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.ai_provider_accounts TO service_role;
REVOKE ALL ON public.ai_provider_accounts FROM anon, authenticated;
ALTER TABLE public.ai_provider_accounts ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.ai_provider_accounts IS 'Server-only encrypted provider credential vault. Developer authorization required before access. Never export ciphertext or credentials.';