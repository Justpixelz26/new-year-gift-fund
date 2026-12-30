-- Community messages for the stream, and the permanent record of each midnight.
create table nygf.messages (
  id bigint generated always as identity primary key,
  name text not null check (length(name) <= 24),
  body text not null check (length(body) <= 100),
  city text not null,
  moment_id int not null,
  sender text not null,                    -- salted hash of the connection, only for limits. Never published.
  created_at timestamptz not null default now(),
  shows_at timestamptz not null,           -- a short hold, so a bad one can be removed before it airs
  removed_at timestamptz,
  removed_by text
);
create index messages_recent on nygf.messages(shows_at desc) where removed_at is null;
create index messages_sender on nygf.messages(sender, created_at desc);

create table nygf.celebrations (
  moment_id int primary key,
  at timestamptz not null,
  message_ids bigint[] not null,
  recorded_at timestamptz not null default now()
);
grant select, insert on nygf.messages to nygf_app;
grant update (removed_at, removed_by) on nygf.messages to nygf_app;
grant select, insert on nygf.celebrations to nygf_app;
grant usage on all sequences in schema nygf to nygf_app;
