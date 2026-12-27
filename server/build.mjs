import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const write = (name, data) => writeFile(new URL(name, root), data);
const html = await read('AR-Monitor.html');
const vendor = html.match(/<script id="ar-vendors">([\s\S]*?)<\/script>/);
const pdfStart = vendor?.[1].indexOf('/** @license\n *\n * jsPDF -');
const parser = html.match(/\/\/ BEGIN WORKBOOK PARSER\n([\s\S]*?)\/\/ END WORKBOOK PARSER/);
const marker = 'const arVendorPaths = null;';
if (!vendor || !parser || !(pdfStart > 0) || !html.includes(marker)) {
  throw new Error('Cannot locate the dashboard vendor libraries or paths.');
}

await mkdir(new URL('public/assets/', root), { recursive: true });
await mkdir(new URL('dist-server/', root), { recursive: true });
const paths = {};
async function writeAsset(kind, script) {
  const hash = createHash('sha256').update(script).digest('hex').slice(0, 16);
  paths[kind] = `/assets/ar-${kind}-${hash}.js`;
  await write('public' + paths[kind], script);
}
const stripSourceMap = source => source.replace(/^\/\/# sourceMappingURL=.*$/gm, '');
await writeAsset('xlsx', stripSourceMap(vendor[1].slice(0, pdfStart)));
await writeAsset('pdf', stripSourceMap(vendor[1].slice(pdfStart)));
await writeAsset('workbook', `importScripts(${JSON.stringify(paths.xlsx)});
${parser[1]}
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ rows: parseWorkbook(data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'File tidak dapat dibaca.' });
  }
};
`);
await write('dist-server/AR-Monitor.html', html.replace(vendor[0], '').replace(marker,
  () => `const arVendorPaths = ${JSON.stringify(paths)};`));
await copyFile(new URL('gpp-logo.png', root), new URL('public/gpp-logo.png', root));

if (process.env.VERCEL_ENV !== 'preview' || !process.env.CP190_CHECK_URL) throw Error('Preview configuration required');
const { default: pg } = await import('pg');
const { getCACertificates } = await import('node:tls');
const client = new pg.Client({connectionString:process.env.CP190_CHECK_URL,
  ssl:{rejectUnauthorized:true,ca:[...getCACertificates('default'),await read('server/supabase-prod-ca-2021.crt')]},
  connectionTimeoutMillis:10000,statement_timeout:5000});
try {
  await client.connect();
  await client.query('BEGIN READ ONLY');
  const {rows:[probe]} = await client.query("select current_user as actor,count(*)::int n from ar_monitor.accounts");
  if(probe.actor !== 'gpro_ar_monitor' || probe.n !== 10) throw Error('unexpected target');
  await client.query('ROLLBACK');
  console.log('CP190 verified BASE01 role and account count');
} catch(e) {throw Error('CP190 database probe failed: '+(e.code||'target mismatch'))}
finally {await client.end()}
