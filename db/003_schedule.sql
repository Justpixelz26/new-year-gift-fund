-- Calls the worker once a minute. Replace both values, and never commit the real secret.
select vault.create_secret('<CRON_SECRET>', 'nygf_cron_secret');
select cron.schedule('nygf-tick', '* * * * *', $$
  select net.http_get(url := '<SITE_ORIGIN>/api/cron',
    headers := jsonb_build_object('authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'nygf_cron_secret')),
    timeout_milliseconds := 58000);
$$);
