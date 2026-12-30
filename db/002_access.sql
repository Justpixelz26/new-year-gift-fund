-- The app's own login. Set its password separately: alter role nygf_app with password '...';
do $$ begin if not exists (select 1 from pg_roles where rolname = 'nygf_app') then create role nygf_app login noinherit; end if; end $$;
alter role nygf_app set statement_timeout = '20s';
revoke all on schema nygf from public;
grant usage on schema nygf to nygf_app;
grant select, insert, update on all tables in schema nygf to nygf_app;
grant delete on nygf.nonces, nygf.sessions, nygf.rate_limits, nygf.jobs, nygf.snapshots to nygf_app;
-- History can be added to, never rewritten.
revoke update on nygf.admin_log, nygf.treasury_tx, nygf.entries from nygf_app;
grant usage on all sequences in schema nygf to nygf_app;
revoke execute on all functions in schema nygf from public;
grant execute on all functions in schema nygf to nygf_app;
