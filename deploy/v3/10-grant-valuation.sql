-- V3: the dashboard and Shareholders page call business_valuation(), which 05 left without EXECUTE
-- for signed-in users ("permission denied for function business_valuation"). Safe to re-run.
grant execute on function public.business_valuation() to authenticated, service_role;
notify pgrst, 'reload schema';
