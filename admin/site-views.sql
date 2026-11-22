-- Page views for the Joyciee website. Run once in the Supabase SQL editor.
create table if not exists site_views (
  id bigint generated always as identity primary key,
  site text not null default 'joyciee',
  viewed_at timestamptz not null default now(),
  device_type text,
  os text,
  browser text,
  screen text,
  language text,
  timezone text,
  visitor_id text,
  returning_visitor boolean not null default false,
  referrer text
);
create index if not exists site_views_site_time on site_views (site, viewed_at desc);

-- Only the admin server (service role) touches this; no public policies on purpose.
alter table site_views enable row level security;
