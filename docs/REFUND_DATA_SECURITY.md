# Refund bank-data access

Refund bank account name, number, and IFSC remain stored in `public.refund_requests` for the refund workflow. This deployment keeps those values in the existing columns rather than introducing encryption/key-management infrastructure.

Migration `023_distributed_rate_limits_and_financial_privacy.sql` revokes direct `SELECT` access on the base table from `PUBLIC`, `anon`, and `authenticated`, and exposes only the customer's own refund status through `customer_refund_request_status`. That view omits all bank-identifying fields. Server-side code using the Supabase service role can still read the base table; any future staff API or UI must mask the account number and must never return the raw number to a customer.

Apply the migration before releasing code that relies on the safe view or the distributed rate-limit RPC. Existing refund rows are not modified.

Before applying it, check for normalized duplicate payment references; the unique index intentionally fails rather than changing financial history:

```sql
SELECT lower(btrim(utr)) AS normalized_utr, count(*)
FROM public.wallet_transactions
WHERE utr IS NOT NULL AND btrim(utr) <> ''
GROUP BY lower(btrim(utr))
HAVING count(*) > 1;
```
