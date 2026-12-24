UPDATE public.profiles AS profile
SET account_status = 'ACTIVE',
    updated_at = NOW()
FROM public.customer_profiles AS customer
WHERE customer.user_id = profile.id
  AND profile.account_status = 'DEACTIVATED';

INSERT INTO public.user_roles (user_id, role, assigned_at, updated_at)
SELECT customer.user_id, 'CUSTOMER'::public.app_role, NOW(), NOW()
FROM public.customer_profiles AS customer
JOIN public.profiles AS profile ON profile.id = customer.user_id
WHERE profile.account_status = 'ACTIVE'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_roles AS role_row
    WHERE role_row.user_id = customer.user_id
  )
ON CONFLICT (user_id) DO NOTHING;
