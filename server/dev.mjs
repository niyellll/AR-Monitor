import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
process.env.AR_LOCAL_DEMO = '1';
const { default: handler } = await import('../api/index.js');
const logo = await readFile(new URL('../gpp-logo.png', import.meta.url));
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (/^\/assets\/ar-(?:xlsx|pdf|workbook)-[0-9a-f]{16}\.js$/.test(pathname)) {
    try {
      const script = await readFile(new URL('../public' + pathname, import.meta.url));
      return res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=31536000, immutable',
      }).end(script);
    } catch (error) {
      return res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  }
  if (req.url === '/gpp-logo.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(logo);
  return handler(req, res);
}).listen(process.env.PORT || 3017, '127.0.0.1');
