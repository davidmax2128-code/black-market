-- Replace the old customer-facing catalog with the current product.
-- Products with existing orders are unpublished instead of deleted so order history
-- and referential integrity are preserved.
UPDATE public.products
SET is_published = FALSE,
    updated_at = NOW()
WHERE slug NOT IN ('website-creation', 'exe-application', 'ppt-making');

INSERT INTO public.products (slug, name, description, price_cents, is_published)
VALUES
  ('website-creation', 'Website Creation', 'Custom website creation service.', 25000, TRUE),
  ('exe-application', 'EXE Application', 'Custom executable application creation.', 20000, TRUE),
  ('ppt-making', 'PPT Making', 'Professional PowerPoint presentation creation.', 10000, TRUE)
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_cents = EXCLUDED.price_cents,
  is_published = EXCLUDED.is_published,
  updated_at = NOW();

DELETE FROM public.products p
WHERE p.slug NOT IN ('website-creation', 'exe-application', 'ppt-making')
  AND NOT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.product_id = p.id
  );
