-- An area account is a non-admin user with a branch and no SR.
-- Existing accounts retain their assigned scope.
begin;
alter table ar_monitor.accounts
  drop constraint ar_monitor_sales_scope_pair,
  add constraint ar_monitor_sales_scope_pair check (
    (branch_code is null and sales_code is null) or
    (role = 'user' and branch_code is not null and
     branch_code ~ '^[A-Z0-9][A-Z0-9_.-]{0,31}$' and
     (sales_code is null or sales_code ~ '^[A-Z0-9][A-Z0-9_.-]{0,31}$'))
  );
commit;
