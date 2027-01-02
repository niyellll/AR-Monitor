import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const write = (name, data) => writeFile(new URL(name, root), data);
const theme = await read('server/ops.css');
const tools = await read('server/ops.js');
const html = (await read('AR-Monitor.html'))
  .replace('</head>', () => '<style>' + theme + '</style></head>')
  .replace(' AR Monitor</a>', ' <span><strong>AR Monitor</strong><small>Piutang salesman</small></span></a>')
  .replace('</header>', '<nav class="ops-nav" aria-label="Navigasi laporan"><a href="#ringkasan" aria-current="page"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"><path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"/></svg>Dashboard</a><a href="#filter"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>Filter laporan</a><a href="#prioritas"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"><path d="M5 21V4h15l-4 5 4 5H5"/></svg>Prioritas penagihan</a><a href="#daftar-piutang"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"><path d="M4 4h16v16H4z M4 9h16M4 14h16M10 9v11"/></svg>Daftar piutang</a></nav></header>')
  .replace('<section class="section"><div class="heading"><h2>Prioritas', '<section class="section" id="prioritas"><div class="heading"><h2>Prioritas')
  .replace(/<\/body>\s*<\/html>\s*$/, () => '<script>' + tools + '</script></body></html>');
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
