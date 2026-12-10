import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../AR-Monitor.html', import.meta.url), 'utf8');
const parser = source.match(/\/\/ BEGIN WORKBOOK PARSER\n([\s\S]*?)\/\/ END WORKBOOK PARSER/)[1];
const parse = vm.runInNewContext(parser + '\nreadRows');
const cells = values => values.map(v => ({v}));

test('missing salesperson names preserve rows and use a name only from the same scope', () => {
  const rows = parse([
    cells(['cabang','sls','slsname','custname','age','amount','balance','invoice']),
    cells(['030','SRA','Ayu','Customer',1,20,10,'00001']),
    cells(['030','SRA','','Customer',2,20,10,'00002']),
    cells(['040','SRA','','Customer',3,20,10,'00003']),
  ]);
  assert.equal(rows.length,3);
  assert.equal(rows[1].SLSNAME,'Ayu');
  assert.equal(rows[2].SLSNAME,'SRA');
  assert.equal(rows[1].INVOICE,'00002');
});

test('legacy workbook without a name or invoice header keeps the SR and an empty invoice', () => {
  const rows = parse([
    cells(['cabang','sls','custname','age','amount','balance']),
    cells(['030','SRA','Customer',1,20,10]),
  ]);
  assert.equal(rows[0].SLSNAME,'SRA');
  assert.equal(rows[0].INVOICE,'');
});

test('invoice is included in report table and export columns', () => {
  const exportCode=source.slice(source.indexOf('const exportHeaders ='),source.indexOf('async function exportReport('));
  const exportValues=vm.runInNewContext(exportCode+'\nexportValues',{finalBalance:r=>r.BALANCE,paymentStatus:()=>'Belum lunas'});
  const values=exportValues({SLS:'SRA',SLSNAME:'Ayu',CUSTNAME:'Customer',INVOICE:'00002',AGE:3,AMOUNT:20,BALANCE:10});
  assert.equal(values[3],'00002');
  assert.match(source,/<th>No\. Faktur<\/th>/);
  assert.match(source,/ref:'A6:H'/);
});
