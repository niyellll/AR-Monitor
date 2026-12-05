import { readFile } from 'node:fs/promises';
import {
  allowLogin, authenticate, createAccount, endSession, readSession, sessionAge, startSession,
} from '../server/store.mjs';

const dashboard = new URL('../AR-Monitor.html', import.meta.url);
const userPattern = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

function redirect(res, path) {
  res.writeHead(303, { Location: path }).end();
}

function formPage(res, page, message = '', status = 200) {
  const login = page === 'login';
  const title = login ? 'Masuk ke AR Monitor' : 'Tambah pengguna';
  const action = login ? 'Masuk' : 'Simpan pengguna';
  const passwordHint = login ? '' : '<small>Gunakan minimal 12 karakter.</small>';
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · GPP</title><link rel="icon" href="/gpp-logo.png">
<style>
*{box-sizing:border-box}body{display:grid;place-items:center;min-height:100dvh;margin:0;padding:20px;background:#eaf0f3;color:#143740;font:16px system-ui,sans-serif}
main{width:min(100%,440px);padding:32px;border:1px solid #cddce2;border-radius:18px;background:white;box-shadow:0 18px 56px #14374016}
img{object-fit:contain}h1{margin:12px 0 24px;font-size:clamp(1.5rem,6vw,2rem)}form,label{display:grid;gap:8px}form{gap:16px}
input,button{padding:11px 12px;border-radius:8px;font:inherit}input{border:1px solid #a8bec8}button{background:#143740;color:white;border:0;font-weight:700;cursor:pointer}
small{color:#425d68}.message{padding:10px;border-radius:8px;background:#edf5f7}a{color:#155566}
</style>
<main><img src="/gpp-logo.png" width="92" height="50" alt="GPP"><h1>${title}</h1>
${message ? `<p class="message" role="status">${message}</p>` : ''}
<form method="post" action="/${page}">
<label>Nama pengguna<input name="username" autocomplete="${login ? 'username' : 'off'}" maxlength="32" required></label>
<label>Kata sandi<input type="password" name="password" autocomplete="${login ? 'current-password' : 'new-password'}" maxlength="128" required>${passwordHint}</label>
<button>${action}</button></form>
${login ? '' : '<p><a href="/">Kembali ke AR Monitor</a></p>'}</main></html>`);
}

async function form(req) {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) return null;
  if (typeof req.body === 'string') return new URLSearchParams(req.body);
  if (req.body && typeof req.body === 'object') return new URLSearchParams(req.body);
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > 4096) return null;
  }
  return new URLSearchParams(body);
}

function cookie(value, age) {
  const secure = process.env.AR_LOCAL_DEMO === '1' && !process.env.VERCEL ? '' : '; Secure';
  const name = secure ? '__Host-ar-session' : 'ar-session';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  const path = new URL(req.url, 'http://localhost').pathname;
  const post = req.method === 'POST';
  if (!post && req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  if (post) {
    const scheme = process.env.VERCEL ? 'https:' : 'http:';
    if (req.headers.origin !== `${scheme}//${req.headers.host}`) return res.writeHead(403).end('Akses ditolak.');
  }
  const token = req.headers.cookie?.match(/(?:^|;\s*)(?:__Host-)?ar-session=([a-f0-9]{64})(?:;|$)/)?.[1];
  try {
    if (path === '/login') {
      if (!post) {
        if (await readSession(token)) return redirect(res, '/');
        return formPage(res, 'login');
      }
      const data = await form(req);
      const username = data?.get('username')?.trim().toLowerCase() ?? '';
      const password = data?.get('password') ?? '';
      if (userPattern.test(username) && password.length > 0 && password.length <= 128) {
        const ip = req.headers['x-vercel-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? 'unknown';
        if (!await allowLogin(ip)) return formPage(res, 'login', 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
        const authenticated = await authenticate(username, password);
        if (authenticated) {
          await endSession(token);
          res.setHeader('Set-Cookie', cookie(await startSession(authenticated), sessionAge));
          return redirect(res, '/');
        }
      }
      return formPage(res, 'login', 'Nama pengguna atau kata sandi salah.', 401);
    }

    const account = await readSession(token);
    if (!account) return redirect(res, '/login');
    if (path === '/logout' && post) {
      await endSession(token);
      res.setHeader('Set-Cookie', cookie('', 0));
      return redirect(res, '/login');
    }
    if (path === '/users') {
      if (account.role !== 'admin') return res.writeHead(403).end('Menu ini khusus admin.');
      if (!post) return formPage(res, 'users');
      const data = await form(req);
      const username = data?.get('username')?.trim().toLowerCase() ?? '';
      const password = data?.get('password') ?? '';
      if (!userPattern.test(username)) return formPage(res, 'users', 'Nama pengguna harus 3–32 karakter. Gunakan huruf, angka, titik, garis tengah, atau garis bawah.', 400);
      if (password.length < 12 || password.length > 128 || password.trim().toLowerCase() === username) return formPage(res, 'users', 'Pilih kata sandi sepanjang 12–128 karakter yang berbeda dari nama pengguna.', 400);
      if (!await createAccount(username, password)) return formPage(res, 'users', 'Nama pengguna sudah digunakan.', 409);
      return formPage(res, 'users', 'Pengguna berhasil ditambahkan.');
    }
    if (post || !['/', '/AR-Monitor.html', '/api/index'].includes(path)) return res.writeHead(404).end();
    const html = (await readFile(dashboard, 'utf8'))
      .replace('src="gpp-logo.png"', 'src="/gpp-logo.png"')
      .replace('href="gpp-logo.png"', 'href="/gpp-logo.png"')
      .replace('<small>Monitoring piutang penjualan</small><!-- account-nav -->', `<nav class="account-nav" aria-label="Akun">${account.role === 'admin' ? '<a href="/users">Tambah pengguna</a>' : ''}<form method="post" action="/logout"><button>Keluar</button></form></nav>`);
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  } catch (error) {
    console.error('AR Monitor request failed', error.code ?? error.name);
    return res.writeHead(503).end('Layanan akun sedang tidak tersedia. Coba lagi sebentar.');
  }
}
