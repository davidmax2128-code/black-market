ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS price_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB;

CREATE TABLE IF NOT EXISTS public.customer_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL CHECK (provider IN ('RAZORPAY', 'MANUAL')),
  provider_order_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  verified_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customer_payments_capture_verified CHECK (
    status <> 'CAPTURED' OR verified_at IS NOT NULL
  )
);
CREATE INDEX IF NOT EXISTS customer_payments_customer_created
  ON public.customer_payments(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_payments_order
  ON public.customer_payments(order_id);
CREATE INDEX IF NOT EXISTS customer_payments_status_created
  ON public.customer_payments(status, created_at DESC);

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS payment_id UUID REFERENCES public.customer_payments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS price_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_payment_id_unique
  ON public.invoices(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('RAZORPAY')),
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payment_id UUID REFERENCES public.customer_payments(id) ON DELETE RESTRICT,
  payload_digest TEXT NOT NULL,
  processed_at TIMESTAMPTZ,
  processing_error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS public.payment_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.customer_payments(id) ON DELETE RESTRICT,
  provider_reference TEXT NOT NULL,
  expected_amount_cents INTEGER NOT NULL CHECK (expected_amount_cents > 0),
  provider_amount_cents INTEGER NOT NULL CHECK (provider_amount_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('MATCHED', 'MISMATCH', 'REVIEWED')),
  reconciled_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  note TEXT NOT NULL DEFAULT '',
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS payment_reconciliations_payment
  ON public.payment_reconciliations(payment_id, reconciled_at DESC);

ALTER TABLE public.refund_requests
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS payment_id UUID REFERENCES public.customer_payments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS evidence_path TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS provider_refund_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;
ALTER TABLE public.refund_requests
  DROP CONSTRAINT IF EXISTS refund_requests_status_check;
UPDATE public.refund_requests
SET status = CASE status
  WHEN 'PENDING' THEN 'REQUESTED'
  WHEN 'COMPLETED' THEN 'REFUNDED'
  ELSE status
END
WHERE status IN ('PENDING', 'COMPLETED');
ALTER TABLE public.refund_requests
  ADD CONSTRAINT refund_requests_status_check
  CHECK (status IN (
    'REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED',
    'REFUND_PROCESSING', 'REFUNDED', 'FAILED'
  ));
CREATE INDEX IF NOT EXISTS refund_requests_status_created
  ON public.refund_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.refund_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_request_id UUID NOT NULL REFERENCES public.refund_requests(id) ON DELETE RESTRICT,
  payment_id UUID NOT NULL REFERENCES public.customer_payments(id) ON DELETE RESTRICT,
  provider_refund_id TEXT UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'PROCESSING', 'COMPLETED', 'FAILED')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_code TEXT NOT NULL UNIQUE,
  account_name TEXT NOT NULL,
  account_type TEXT NOT NULL
    CHECK (account_type IN ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE', 'EQUITY')),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.financial_accounts(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL,
  source_id UUID NOT NULL,
  entry_type TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  idempotency_key TEXT NOT NULL UNIQUE,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS financial_ledger_account_occurred
  ON public.financial_ledger(account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS financial_ledger_source
  ON public.financial_ledger(source_type, source_id);

CREATE OR REPLACE FUNCTION public.prevent_financial_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger entries are immutable; record a correction instead.';
END;
$$;
REVOKE ALL ON FUNCTION public.prevent_financial_ledger_mutation()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS financial_ledger_immutable ON public.financial_ledger;
CREATE TRIGGER financial_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.financial_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_ledger_mutation();

CREATE TABLE IF NOT EXISTS public.gateway_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('RAZORPAY')),
  provider_settlement_id TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SETTLED', 'RECONCILED', 'MISMATCH')),
  provider_settled_at TIMESTAMPTZ,
  reconciled_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reconciled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_settlement_id)
);

CREATE TABLE IF NOT EXISTS public.business_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  incurred_on DATE NOT NULL,
  receipt_path TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PAID')),
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (approved_by IS NULL OR approved_by <> submitted_by)
);
CREATE INDEX IF NOT EXISTS business_expenses_status_date
  ON public.business_expenses(status, incurred_on DESC);

CREATE TABLE IF NOT EXISTS public.worker_compensation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  project_id UUID REFERENCES public.worker_projects(id) ON DELETE RESTRICT,
  compensation_model TEXT NOT NULL
    CHECK (compensation_model IN ('PROJECT', 'MILESTONE', 'HOURLY', 'DAILY', 'MONTHLY', 'CUSTOM')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  terms JSONB NOT NULL DEFAULT '{}'::JSONB,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_until DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  configured_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_until IS NULL OR effective_until >= effective_from),
  CHECK (approved_by IS NULL OR approved_by <> worker_id)
);
CREATE INDEX IF NOT EXISTS worker_compensation_rules_worker_active
  ON public.worker_compensation_rules(worker_id, active, effective_from DESC);

CREATE TABLE IF NOT EXISTS public.worker_compensation_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE RESTRICT,
  rule_id UUID REFERENCES public.worker_compensation_rules(id) ON DELETE RESTRICT,
  task_id UUID REFERENCES public.project_tasks(id) ON DELETE RESTRICT,
  milestone_id UUID REFERENCES public.project_milestones(id) ON DELETE RESTRICT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN (
      'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'AWAITING_APPROVAL',
      'APPROVED', 'REJECTED', 'PAID'
    )),
  finance_note TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (task_id IS NOT NULL OR milestone_id IS NOT NULL),
  CHECK (approved_by IS NULL OR approved_by <> worker_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS worker_comp_claim_task_unique
  ON public.worker_compensation_claims(worker_id, task_id)
  WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS worker_comp_claim_milestone_unique
  ON public.worker_compensation_claims(worker_id, milestone_id)
  WHERE milestone_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS worker_comp_claim_worker_status
  ON public.worker_compensation_claims(worker_id, status, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.worker_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  status TEXT NOT NULL DEFAULT 'AWAITING_FINANCE'
    CHECK (status IN (
      'PENDING_REVIEW', 'AWAITING_FINANCE', 'AWAITING_APPROVAL', 'APPROVED',
      'PROCESSING', 'PAID', 'FAILED', 'CANCELLED'
    )),
  prepared_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider_reference TEXT UNIQUE,
  failure_reason TEXT,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (prepared_by <> worker_id)
);
CREATE INDEX IF NOT EXISTS worker_payouts_worker_status
  ON public.worker_payouts(worker_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payout_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL REFERENCES public.worker_payouts(id) ON DELETE RESTRICT,
  approver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
  reason TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payout_id, approver_id)
);

CREATE OR REPLACE FUNCTION public.enforce_payout_approval_separation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_worker_id UUID;
  v_prepared_by UUID;
BEGIN
  SELECT worker_id, prepared_by
  INTO v_worker_id, v_prepared_by
  FROM public.worker_payouts
  WHERE id = NEW.payout_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout not found.';
  END IF;
  IF NEW.approver_id = v_worker_id OR NEW.approver_id = v_prepared_by THEN
    RAISE EXCEPTION 'Payout preparers and recipients cannot approve the payout.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_payout_approval_separation()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS payout_approval_separation ON public.payout_approvals;
CREATE TRIGGER payout_approval_separation
  BEFORE INSERT OR UPDATE ON public.payout_approvals
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payout_approval_separation();

CREATE TABLE IF NOT EXISTS public.worker_expense_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  project_id UUID REFERENCES public.worker_projects(id) ON DELETE RESTRICT,
  category TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  incurred_on DATE NOT NULL,
  description TEXT NOT NULL,
  receipt_path TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN (
      'SUBMITTED', 'UNDER_REVIEW', 'MORE_INFO_REQUIRED', 'APPROVED',
      'REJECTED', 'PAID'
    )),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (approved_by IS NULL OR approved_by <> worker_id)
);
CREATE INDEX IF NOT EXISTS worker_expense_claims_worker_status
  ON public.worker_expense_claims(worker_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.financial_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_ledger_entry_id UUID REFERENCES public.financial_ledger(id) ON DELETE RESTRICT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 5 AND 1000),
  prepared_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (approved_by IS NULL OR approved_by <> prepared_by)
);

CREATE TABLE IF NOT EXISTS public.finance_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_type TEXT,
  related_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_notifications_recipient_created
  ON public.finance_notifications(recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.finance_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_audit_logs_entity_created
  ON public.finance_audit_logs(entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.financial_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  refund_approval_threshold_cents INTEGER NOT NULL DEFAULT 0
    CHECK (refund_approval_threshold_cents >= 0),
  payout_approval_threshold_cents INTEGER NOT NULL DEFAULT 0
    CHECK (payout_approval_threshold_cents >= 0),
  gateway_checkout_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gateway_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_compensation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_compensation_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_expense_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.customer_payments,
  public.payment_events,
  public.payment_reconciliations,
  public.refund_transactions,
  public.financial_accounts,
  public.financial_ledger,
  public.gateway_settlements,
  public.business_expenses,
  public.worker_compensation_rules,
  public.worker_compensation_claims,
  public.worker_payouts,
  public.payout_approvals,
  public.worker_expense_claims,
  public.financial_adjustments,
  public.finance_notifications,
  public.finance_audit_logs,
  public.financial_settings
FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE
  public.customer_payments,
  public.payment_events,
  public.payment_reconciliations,
  public.refund_transactions,
  public.financial_accounts,
  public.financial_ledger,
  public.gateway_settlements,
  public.business_expenses,
  public.worker_compensation_rules,
  public.worker_compensation_claims,
  public.worker_payouts,
  public.payout_approvals,
  public.worker_expense_claims,
  public.financial_adjustments,
  public.finance_notifications,
  public.finance_audit_logs,
  public.financial_settings
TO service_role;

DROP POLICY IF EXISTS refund_requests_own ON public.refund_requests;
DROP POLICY IF EXISTS refund_requests_select_own ON public.refund_requests;
CREATE POLICY refund_requests_select_own ON public.refund_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY refund_requests_insert_own ON public.refund_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'REQUESTED');
REVOKE UPDATE, DELETE ON TABLE public.refund_requests FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.refund_requests TO authenticated;
GRANT ALL ON TABLE public.refund_requests TO service_role;
