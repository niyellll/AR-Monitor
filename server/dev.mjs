import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
process.env.AR_LOCAL_DEMO = '1';
const { default: handler } = await import('../api/index.js');
const logo = await readFile(new URL('../gpp-logo.png', import.meta.url));
createServer((req, res) => {
  if (req.url === '/gpp-logo.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(logo);
  return handler(req, res);
}).listen(process.env.PORT || 3017, '127.0.0.1');
