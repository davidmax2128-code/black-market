UPDATE public.products
SET price_cents = 0,
    updated_at = NOW()
WHERE slug = 'exe-application'
  AND price_cents <> 0;
