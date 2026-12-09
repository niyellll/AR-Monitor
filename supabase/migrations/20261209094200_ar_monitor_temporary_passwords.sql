alter table ar_monitor.accounts
  add column if not exists must_change_password boolean not null default false;
