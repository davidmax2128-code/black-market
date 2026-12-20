# Customer Contact and Financial Access

## Customer phone lifecycle

- Email/password registration requires an international phone number. The API
  validates and normalizes it to E.164 and stores it as pending, never verified.
- Google sign-in may create an account without a phone number; the customer
  must add and verify a number at `/customer/profile` before placing a paid
  order or submitting a development request.
- Twilio Verify is used when all server-only `TWILIO_*` values are configured.
  Otherwise the contact remains visibly pending and cannot pass the order gate.
- A replacement number does not replace the current verified phone until its
  verification succeeds. Requests expire after ten minutes, have a 60-second
  resend cooldown, a five-message rolling 24-hour limit per customer and phone
  number, and at most five verification attempts.

## Portal visibility

- Customers can view and update only their own phone information.
- Super Admin can view verified and pending customer numbers, contact history,
  order history, and project history at `/admin/customers`.
- Finance can view verified numbers and related order/payment statuses at
  `/finance/customers`. Pending numbers and contact history are not returned.
- Workers have no directory access. The assigned-project API exposes only that
  project's customer contact details and logs the access. The project query
  requires the worker to remain the currently assigned worker.
- Customer contact tables use RLS; worker access is provided only through the
  assignment-scoped server API. Finance's direct contact-table policy only
  exposes verified contact rows.
- Paid order creation is checked by both the customer API and a database
  trigger, so the authenticated order RPC cannot bypass phone verification.
- Order-row SELECT is limited to the owning customer, Finance, and Super Admin.
  Internal financial tables remain inaccessible to ordinary authenticated
  users; customer-facing order and invoice views remain owner-scoped.

## Deployment

Apply `supabase/migrations/021_customer_contact_management.sql` after the
existing migrations, then configure the server-side Twilio Verify variables.
The migration preserves legacy phone values as pending and clears the old
unverified field. No production migration or deployment is performed by this
change.
