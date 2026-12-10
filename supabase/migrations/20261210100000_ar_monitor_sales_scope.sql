alter table ar_monitor.accounts
  add column if not exists branch_code text,
  add column if not exists sales_code text;

alter table ar_monitor.accounts
  add constraint ar_monitor_sales_scope_pair check (
    (branch_code is null and sales_code is null) or
    (branch_code is not null and sales_code is not null and
     branch_code ~ '^[A-Z0-9][A-Z0-9_.-]{0,31}$' and
     sales_code ~ '^[A-Z0-9][A-Z0-9_.-]{0,31}$' and role = 'user')
  );

create table ar_monitor.sales_reports (
  branch_code text not null,
  sales_code text not null,
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (branch_code, sales_code)
);

revoke all on ar_monitor.sales_reports from public, anon, authenticated;
grant select, insert, update on ar_monitor.sales_reports to ar_monitor_app;
grant insert (branch_code, sales_code), update (branch_code, sales_code)
  on ar_monitor.accounts to ar_monitor_app;
