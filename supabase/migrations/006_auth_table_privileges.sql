-- Supabase creates tables with PostgreSQL privileges that do not automatically
-- include the API roles. Grant only the capabilities required by the app.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT SELECT ON public.role_permissions TO authenticated;

GRANT ALL ON TABLE public.profiles TO service_role;
GRANT ALL ON TABLE public.user_roles TO service_role;
GRANT ALL ON TABLE public.role_permissions TO service_role;
GRANT ALL ON TABLE public.employee_profiles TO service_role;
GRANT ALL ON TABLE public.customer_profiles TO service_role;
GRANT ALL ON TABLE public.staff_invitations TO service_role;
GRANT ALL ON TABLE public.mfa_security_events TO service_role;
GRANT ALL ON TABLE public.mfa_recovery_codes TO service_role;
GRANT ALL ON TABLE public.login_events TO service_role;
GRANT ALL ON TABLE public.active_sessions TO service_role;
GRANT ALL ON TABLE public.audit_logs TO service_role;
GRANT ALL ON TABLE public.security_alerts TO service_role;
GRANT ALL ON TABLE public.account_recovery_requests TO service_role;
GRANT ALL ON TABLE public.products TO service_role;
GRANT ALL ON TABLE public.orders TO service_role;
GRANT ALL ON TABLE public.invoices TO service_role;
GRANT ALL ON TABLE public.financial_transactions TO service_role;
GRANT ALL ON TABLE public.hr_payroll_records TO service_role;
GRANT ALL ON TABLE public.hr_leave_records TO service_role;
GRANT ALL ON TABLE public.worker_projects TO service_role;
GRANT ALL ON TABLE public.worker_deliverables TO service_role;
GRANT ALL ON TABLE public.support_tickets TO service_role;

GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
