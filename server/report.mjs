const code = /^[A-Z0-9][A-Z0-9_.-]{0,31}$/;
export const normalizeCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
export const reportLimit = 3_000_000;

export function salesScope(branch, sales) {
  const branch_code = normalizeCode(branch);
  const sales_code = normalizeCode(sales);
  return code.test(branch_code) && code.test(sales_code) ? { branch_code, sales_code } : null;
}

export function areaScope(branch) {
  const branch_code = normalizeCode(branch);
  return code.test(branch_code) ? { branch_code, sales_code: null } : null;
}

export function validateSalesReport(input) {
  if (!input || typeof input !== 'object') return null;
  const scope = salesScope(input.branch, input.sales);
  if (!scope || !Array.isArray(input.rows) || !input.rows.length || input.rows.length > 50000) return null;
  const rows = [];
  for (const row of input.rows) {
    if (!row || normalizeCode(row.CABANG) !== scope.branch_code || normalizeCode(row.SLS) !== scope.sales_code ||
        typeof row.SLSNAME !== 'string' || !row.SLSNAME.trim() || row.SLSNAME.length > 250 ||
        typeof row.CUSTNAME !== 'string' || !row.CUSTNAME.trim() || row.CUSTNAME.length > 2000 ||
        (row.INVOICE != null && (typeof row.INVOICE !== 'string' || row.INVOICE.length > 250)) ||
        !Number.isSafeInteger(row.AGE) || !Number.isFinite(row.AMOUNT) || !Number.isFinite(row.BALANCE)) return null;
    rows.push({CABANG:scope.branch_code,SLS:scope.sales_code,SLSNAME:row.SLSNAME,CUSTNAME:row.CUSTNAME,
      INVOICE:row.INVOICE?.trim() ?? '',AGE:row.AGE,AMOUNT:row.AMOUNT,BALANCE:row.BALANCE});
  }
  return { ...scope, rows };
}
