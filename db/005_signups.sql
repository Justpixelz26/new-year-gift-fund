-- One sign-up covers every gift from then on. Coin holders are added when each gift closes, unless they've taken their wallet out here.
create table nygf.signups (
  wallet text primary key,
  registered_at timestamptz not null,
  consent jsonb,                           -- rules version, 18+, country. Never published. Null for a holder who only opted out.
  left_at timestamptz,
  check (consent is not null or left_at is not null)
);
grant select, insert, update on nygf.signups to nygf_app;
