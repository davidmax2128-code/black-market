ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS telegram_link TEXT,
  ADD COLUMN IF NOT EXISTS language_preference TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS telegram_notifications BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS service_type TEXT NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN IF NOT EXISTS service_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0);

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS course_code TEXT,
  ADD COLUMN IF NOT EXISTS course_name TEXT,
  ADD COLUMN IF NOT EXISTS course_slot TEXT,
  ADD COLUMN IF NOT EXISTS service_name TEXT,
  ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  ADD COLUMN IF NOT EXISTS payment_source TEXT NOT NULL DEFAULT 'WALLET';

CREATE TABLE IF NOT EXISTS public.wallet_accounts (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('DEPOSIT','ORDER_PAYMENT','REFUND','ADJUSTMENT')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','COMPLETED','REJECTED','CANCELLED')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  reference TEXT,
  utr TEXT,
  proof_path TEXT,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_created
  ON public.wallet_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  bank_account_name TEXT NOT NULL,
  bank_account_number TEXT NOT NULL,
  bank_ifsc TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','COMPLETED')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'INFO',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_notifications_user
  ON public.customer_notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'DELIVERY',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_ratings (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'GENERAL',
  rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REFUND' CHECK (status IN ('PENDING_REFUND','PENDING_ADMIN','COMPLETED','CANCELLED')),
  refund_request_id UUID REFERENCES public.refund_requests(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

INSERT INTO public.products (slug, name, description, price_cents)
VALUES
  ('academic-assignment', 'Academic Assignment Support', 'Structured support for assignments and academic deliverables.', 250000),
  ('course-project', 'Course Project Support', 'End-to-end support for course projects and presentations.', 450000),
  ('document-editing', 'Document Editing & Formatting', 'Professional editing, formatting, and review support.', 150000)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.wallet_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY wallet_accounts_own ON public.wallet_accounts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY wallet_transactions_own ON public.wallet_transactions FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY wallet_deposit_own ON public.wallet_transactions FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND transaction_type = 'DEPOSIT' AND status = 'PENDING');
CREATE POLICY refund_requests_own ON public.refund_requests FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND status = 'PENDING');
CREATE POLICY notifications_own ON public.customer_notifications FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY order_history_own ON public.order_status_history FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()));
CREATE POLICY order_messages_own ON public.order_messages FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid())) WITH CHECK (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()));
CREATE POLICY order_files_own ON public.order_files FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()));
CREATE POLICY order_ratings_own ON public.order_ratings FOR ALL TO authenticated USING (customer_id = auth.uid()) WITH CHECK (customer_id = auth.uid());
CREATE POLICY feedback_own ON public.customer_feedback FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY deletion_request_own ON public.account_deletion_requests FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.create_customer_order_from_wallet(
  p_product_id UUID,
  p_service_type TEXT,
  p_service_details JSONB,
  p_discount_cents INTEGER DEFAULT 0
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_product public.products%ROWTYPE;
  v_amount INTEGER;
  v_order_id UUID;
  v_invoice_number TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = p_product_id AND is_published = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found.';
  END IF;

  v_amount := GREATEST(v_product.price_cents - COALESCE(p_discount_cents, 0), 0);
  IF (SELECT balance_cents FROM public.wallet_accounts WHERE user_id = v_user_id) < v_amount THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  INSERT INTO public.orders (
    customer_id, product_id, amount_cents, status, service_type, service_details, discount_cents
  ) VALUES (
    v_user_id, p_product_id, v_amount, 'PAID', p_service_type, COALESCE(p_service_details, '{}'::jsonb), COALESCE(p_discount_cents, 0)
  ) RETURNING id INTO v_order_id;

  v_invoice_number := 'NEX-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_order_id::text, 1, 8));

  INSERT INTO public.invoices (
    order_id, customer_id, invoice_number, amount_cents, status, course_code,
    course_name, course_slot, service_name, discount_cents, payment_source
  ) VALUES (
    v_order_id, v_user_id, v_invoice_number, v_amount, 'PAID',
    p_service_details->>'courseCode', p_service_details->>'courseName',
    p_service_details->>'courseSlot', v_product.name, COALESCE(p_discount_cents, 0), 'WALLET'
  );

  UPDATE public.wallet_accounts
  SET balance_cents = balance_cents - v_amount, updated_at = NOW()
  WHERE user_id = v_user_id;

  INSERT INTO public.wallet_transactions (
    user_id, transaction_type, status, amount_cents, reference, order_id,
    metadata
  ) VALUES (
    v_user_id, 'ORDER_PAYMENT', 'COMPLETED', v_amount, v_invoice_number,
    v_order_id, jsonb_build_object('service', v_product.name)
  );

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (v_order_id, 'PAID', 'Paid from customer wallet.');

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (v_user_id, 'Order created', 'Your order has been created and is awaiting assignment.', 'ORDER');

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER) TO authenticated;

GRANT SELECT ON public.wallet_accounts TO authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;
GRANT INSERT ON public.wallet_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.refund_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.customer_notifications TO authenticated;
GRANT SELECT ON public.order_status_history TO authenticated;
GRANT SELECT, INSERT ON public.order_messages TO authenticated;
GRANT SELECT ON public.order_files TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.order_ratings TO authenticated;
GRANT INSERT ON public.customer_feedback TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.account_deletion_requests TO authenticated;

GRANT ALL ON TABLE public.wallet_accounts TO service_role;
GRANT ALL ON TABLE public.wallet_transactions TO service_role;
GRANT ALL ON TABLE public.refund_requests TO service_role;
GRANT ALL ON TABLE public.customer_notifications TO service_role;
GRANT ALL ON TABLE public.order_status_history TO service_role;
GRANT ALL ON TABLE public.order_messages TO service_role;
GRANT ALL ON TABLE public.order_files TO service_role;
GRANT ALL ON TABLE public.order_ratings TO service_role;
GRANT ALL ON TABLE public.customer_feedback TO service_role;
GRANT ALL ON TABLE public.account_deletion_requests TO service_role;
