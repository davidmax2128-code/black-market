ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_path TEXT,
  ADD COLUMN IF NOT EXISTS short_description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS features JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS requirements TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS customer_instructions TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_days INTEGER CHECK (delivery_days IS NULL OR delivery_days > 0),
  ADD COLUMN IF NOT EXISTS previous_work_samples JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.product_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  delivery_days INTEGER CHECK (delivery_days IS NULL OR delivery_days > 0),
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.product_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_packages_select_published ON public.product_packages;
CREATE POLICY product_packages_select_published ON public.product_packages
  FOR SELECT TO authenticated
  USING (
    is_published = TRUE
    OR public.has_permission('products:manage')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS product_packages_manage ON public.product_packages;
CREATE POLICY product_packages_manage ON public.product_packages
  FOR ALL TO authenticated
  USING (
    public.has_permission('products:manage')
    OR public.is_super_admin_aal2()
  )
  WITH CHECK (
    public.has_permission('products:manage')
    OR public.is_super_admin_aal2()
  );

CREATE INDEX IF NOT EXISTS product_packages_product_published_sort
  ON public.product_packages (product_id, is_published, sort_order);
