import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const write = (name, data) => writeFile(new URL(name, root), data);
const html = await read('AR-Monitor.html');
const vendor = html.match(/<script id="ar-vendors">([\s\S]*?)<\/script>/);
const pdfStart = vendor?.[1].indexOf('/** @license\n *\n * jsPDF -');
const marker = 'const arVendorPaths = null;';
if (!vendor || !(pdfStart > 0) || !html.includes(marker)) {
  throw new Error('Cannot locate the dashboard vendor libraries or paths.');
}

await mkdir(new URL('public/assets/', root), { recursive: true });
await mkdir(new URL('dist-server/', root), { recursive: true });
const paths = {};
for (const [kind, source] of Object.entries({
  xlsx: vendor[1].slice(0, pdfStart),
  pdf: vendor[1].slice(pdfStart),
})) {
  const script = source.replace(/^\/\/# sourceMappingURL=.*$/gm, '');
  const hash = createHash('sha256').update(script).digest('hex').slice(0, 16);
  paths[kind] = `/assets/ar-${kind}-${hash}.js`;
  await write('public' + paths[kind], script);
}
await write('dist-server/AR-Monitor.html', html.replace(vendor[0], '').replace(marker,
  () => `const arVendorPaths = ${JSON.stringify(paths)};`));
await copyFile(new URL('gpp-logo.png', root), new URL('public/gpp-logo.png', root));
