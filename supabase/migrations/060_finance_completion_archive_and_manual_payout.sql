ALTER TABLE public.project_completion_submissions
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS project_completion_finance_archive
  ON public.project_completion_submissions(archived_at, submitted_at DESC);

CREATE OR REPLACE FUNCTION public.archive_finance_completion_submissions(
  p_submission_ids UUID[],
  p_archived BOOLEAN,
  p_actor_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF COALESCE(public.get_user_role(p_actor_id), '') <> 'FINANCE'
     OR NOT COALESCE(public.is_account_active(p_actor_id), FALSE) THEN
    RAISE EXCEPTION 'Active Finance access is required to manage completion records.';
  END IF;
  IF p_archived IS NULL OR (NOT p_archived AND p_submission_ids IS NULL) THEN
    RAISE EXCEPTION 'A valid archive action and submission set are required.';
  END IF;

  UPDATE public.project_completion_submissions
  SET archived_at = CASE WHEN p_archived THEN NOW() ELSE NULL END,
      archived_by = CASE WHEN p_archived THEN p_actor_id ELSE NULL END,
      updated_at = NOW()
  WHERE (p_submission_ids IS NULL OR id = ANY(p_submission_ids))
    AND (
      (p_archived AND archived_at IS NULL)
      OR (NOT p_archived AND archived_at IS NOT NULL)
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;

  INSERT INTO public.finance_audit_logs(
    actor_id, action, entity_type, details
  )
  VALUES (
    p_actor_id,
    CASE WHEN p_archived THEN 'FINANCE_COMPLETIONS_ARCHIVED' ELSE 'FINANCE_COMPLETIONS_RESTORED' END,
    'PROJECT_COMPLETION_SUBMISSION',
    jsonb_build_object(
      'count', v_count,
      'submission_ids', p_submission_ids,
      'all_active', p_archived AND p_submission_ids IS NULL
    )
  );

  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.archive_finance_completion_submissions(UUID[], BOOLEAN, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_finance_completion_submissions(UUID[], BOOLEAN, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.record_worker_payout_paid(
  p_payout_id UUID,
  p_actor_id UUID,
  p_provider_reference TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payout public.worker_payouts%ROWTYPE;
  v_reference TEXT := trim(COALESCE(p_provider_reference, ''));
BEGIN
  IF COALESCE(public.get_user_role(p_actor_id), '') <> 'FINANCE'
     OR NOT COALESCE(public.is_account_active(p_actor_id), FALSE) THEN
    RAISE EXCEPTION 'Active Finance access is required to record a payout.';
  END IF;
  IF length(v_reference) < 3 OR length(v_reference) > 200 THEN
    RAISE EXCEPTION 'A transfer reference between 3 and 200 characters is required.';
  END IF;

  SELECT * INTO v_payout
  FROM public.worker_payouts
  WHERE id = p_payout_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout record not found.';
  END IF;
  IF v_payout.worker_id = p_actor_id THEN
    RAISE EXCEPTION 'A worker cannot record their own payout as paid.';
  END IF;
  IF v_payout.status = 'PAID' AND v_payout.provider_reference = v_reference THEN
    RETURN v_payout.id;
  END IF;
  IF v_payout.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Only an independently approved payout can be recorded as paid.';
  END IF;

  UPDATE public.worker_payouts
  SET status = 'PAID',
      provider_reference = v_reference,
      paid_at = NOW(),
      updated_at = NOW()
  WHERE id = v_payout.id;

  IF v_payout.compensation_claim_id IS NOT NULL THEN
    UPDATE public.worker_compensation_claims
    SET status = 'PAID', paid_at = NOW(), updated_at = NOW()
    WHERE id = v_payout.compensation_claim_id
      AND status = 'APPROVED';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The approved compensation claim could not be marked paid.';
    END IF;
  END IF;

  INSERT INTO public.finance_audit_logs(
    actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_actor_id,
    'WORKER_PAYOUT_RECORDED_PAID',
    'WORKER_PAYOUT',
    v_payout.id,
    jsonb_build_object(
      'worker_id', v_payout.worker_id,
      'amount_cents', v_payout.amount_cents,
      'currency', v_payout.currency,
      'provider_reference', v_reference
    )
  );

  RETURN v_payout.id;
END;
$$;
REVOKE ALL ON FUNCTION public.record_worker_payout_paid(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_worker_payout_paid(UUID, UUID, TEXT)
  TO service_role;
