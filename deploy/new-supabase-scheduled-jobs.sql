-- Edgy Outfit Finance Hub: scheduled jobs for the daily reminder email and the monthly valuation snapshot
-- (NOT TESTED against your database).
--
-- Do these in order:
-- 1. Deploy the app on Hostinger, so it has a public address.
-- 2. In Hostinger's environment variables, add: JOBS_CRON_SECRET (any long random text you make up),
--    RESEND_API_KEY (from resend.com, free plan is enough), and optionally
--    REMINDER_EMAIL_TO (comma separated; default is every admin email in Settings > Team)
--    and REMINDER_EMAIL_FROM (needs a domain you verified in Resend; default is Resend's test sender,
--    which can only deliver to the email you signed up to Resend with).
-- 3. Run this in your new Supabase project's SQL Editor (after new-supabase-setup.sql) with pg_net available
--    (Database -> Extensions). Replace YOUR_SITE_URL (your Hostinger address, no trailing slash) and YOUR_JOBS_SECRET
--    (the same text as JOBS_CRON_SECRET) below, then run this file once.
-- The secret is stored in the job text, which only database administrators can read.

create extension if not exists pg_net;

-- Daily at 08:00 Dhaka time (02:00 UTC): emails reminders, dues and low stock if there is anything to report.
select cron.unschedule('edgy-daily-reminder-email') where exists (select 1 from cron.job where jobname = 'edgy-daily-reminder-email');
select cron.schedule('edgy-daily-reminder-email', '0 2 * * *', $job$
  select net.http_post(
    url := 'YOUR_SITE_URL/api/public/send-reminders',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_JOBS_SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb)
$job$);

-- Every day at 00:10 UTC; the app saves at most one snapshot per month, so this lands on the 1st.
select cron.unschedule('edgy-monthly-valuation-snapshot') where exists (select 1 from cron.job where jobname = 'edgy-monthly-valuation-snapshot');
select cron.schedule('edgy-monthly-valuation-snapshot', '10 0 * * *', $job$
  select net.http_post(
    url := 'YOUR_SITE_URL/api/public/monthly-snapshot',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_JOBS_SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb)
$job$);

-- To test right away, run (after replacing the two values):
--   select net.http_post(url := 'YOUR_SITE_URL/api/public/send-reminders',
--     headers := jsonb_build_object('Authorization', 'Bearer YOUR_JOBS_SECRET'), body := '{}'::jsonb);
--   select * from net._http_response order by created desc limit 3;
