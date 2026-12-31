-- Posts for the project's X account, written by the owner. Each goes out once, at or after its time.
create table nygf.outbox (
  id bigint generated always as identity primary key,
  body text not null check (length(body) between 1 and 2000),
  image text check (image ~ '^/post/[a-z0-9-]+\.(jpg|png)$'),  -- a picture on this site
  post_at timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting','sending','sent','failed')),
  post_id text,
  error text
);
grant select, update on nygf.outbox to nygf_app;
