ALTER TABLE public.active_sessions
  ADD COLUMN IF NOT EXISTS passkey_verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.finance_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  sign_count BIGINT NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
  transports TEXT[] NOT NULL DEFAULT '{}',
  device_type TEXT NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  display_name TEXT NOT NULL DEFAULT 'Finance passkey',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_finance_passkeys_user
  ON public.finance_passkeys (user_id, created_at);

ALTER TABLE public.finance_passkeys ENABLE ROW LEVEL SECURITY;

CREATE POLICY finance_passkeys_select_self ON public.finance_passkeys
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.finance_passkeys FROM anon, authenticated;
GRANT SELECT ON TABLE public.finance_passkeys TO authenticated;
GRANT ALL ON TABLE public.finance_passkeys TO service_role;

CREATE TABLE IF NOT EXISTS public.finance_passkey_challenges (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  challenge_type TEXT NOT NULL
    CHECK (challenge_type IN ('REGISTRATION', 'AUTHENTICATION')),
  challenge TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, challenge_type)
);

ALTER TABLE public.finance_passkey_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_passkey_challenges FROM anon, authenticated;
GRANT ALL ON TABLE public.finance_passkey_challenges TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_finance_passkey_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = NEW.user_id
      AND role = 'FINANCE'
  ) THEN
    RAISE EXCEPTION 'Finance passkeys require a Finance account';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_finance_passkey_role()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_finance_passkey_role
  BEFORE INSERT OR UPDATE OF user_id
  ON public.finance_passkeys
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_finance_passkey_role();

CREATE TRIGGER trg_finance_passkey_challenge_role
  BEFORE INSERT OR UPDATE OF user_id
  ON public.finance_passkey_challenges
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_finance_passkey_role();
