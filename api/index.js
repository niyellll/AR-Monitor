import { readFile } from 'node:fs/promises';
import {
  allowLogin, authenticate, changePassword, createAccount, endSession, readSession, sessionAge, startSession,
} from '../server/store.mjs';

const minChangedPasswordLength = 6;
const dashboard = new URL('../dist-server/AR-Monitor.html', import.meta.url);
const userPattern = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

function redirect(res, path) {
  res.writeHead(303, { Location: path }).end();
}

function formPage(res, page, message = '', status = 200, username = '') {
  const login = page === 'login';
  const changing = page === 'password';
  const saved = page === 'password-saved';
  const accountName = userPattern.test(username) ? username : '';
  const title = login ? 'Masuk ke AR Monitor' : changing ? 'Ubah kata sandi' : saved ? 'Kata sandi berhasil diubah' : 'Tambah pengguna';
  const action = login ? 'Masuk' : changing ? 'Simpan kata sandi' : 'Simpan pengguna';
  const passwordHint = login ? '' : `<small>Gunakan minimal ${changing ? minChangedPasswordLength : 12} karakter.</small>`;
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · GPP</title><link rel="icon" href="/gpp-logo.png">
<style>
*{box-sizing:border-box}body{display:grid;place-items:center;min-height:100dvh;margin:0;padding:20px;background:#eaf0f3;color:#143740;font:16px system-ui,sans-serif}
main{width:min(100%,440px);padding:32px;border:1px solid #cddce2;border-radius:18px;background:white;box-shadow:0 18px 56px #14374016}
img{object-fit:contain}h1{margin:12px 0 24px;font-size:clamp(1.5rem,6vw,2rem)}form,label{display:grid;gap:8px}form{gap:16px}
.password-visibility{background:transparent;color:#155566;padding:0;text-align:left;justify-self:start;font-size:.9em}
input,button{padding:11px 12px;border-radius:8px;font:inherit}input{border:1px solid #a8bec8}button{background:#143740;color:white;border:0;font-weight:700;cursor:pointer}
small{color:#425d68}.message{padding:10px;border-radius:8px;background:#edf5f7}a{color:#155566}
.success-mark{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:#dff5e6;color:#17653a;font-size:30px;margin-top:14px}.success-link{display:block;text-align:center;margin-top:24px;padding:12px;background:#143740;color:white;border-radius:8px;font-weight:700;text-decoration:none}
</style>
<main><img src="/gpp-logo.png" width="92" height="50" alt="GPP">${saved ? '<span class="success-mark" aria-hidden="true">✓</span>' : ''}<h1>${title}</h1>
${message ? `<p class="message" role="${status >= 400 ? 'alert' : 'status'}">${message}</p>` : ''}
${saved ? `<p role="status">Kata sandi untuk <strong>${accountName}</strong> sudah tersimpan. Masuk kembali dengan kata sandi baru.</p>
<a class="success-link" href="/login?username=${encodeURIComponent(accountName)}">Masuk dengan kata sandi baru</a>` : `
<form method="post" action="/${page}">
${changing
  ? '<label>Kata sandi lama<input type="password" name="currentPassword" autocomplete="current-password" maxlength="128" required></label>'
  : `<label>Nama pengguna<input name="username" autocomplete="${login ? 'username' : 'off'}" value="${accountName}" maxlength="32" required></label>`}
<label>${changing ? 'Kata sandi baru' : 'Kata sandi'}<input type="password" name="password" id="account-password" autocomplete="${login ? 'current-password' : 'new-password'}" maxlength="128" required>${passwordHint}</label>
${changing ? '<label>Ulangi kata sandi baru<input type="password" name="confirmPassword" autocomplete="new-password" maxlength="128" required></label><small>Setelah disimpan, masuk kembali dengan kata sandi baru.</small>' : ''}
${login ? '<button type="button" class="password-visibility" aria-controls="account-password" hidden>Tampilkan kata sandi</button>' : ''}
<button>${action}</button></form>
${login ? '<script>const toggle = document.querySelector(".password-visibility"); const field = document.getElementById("account-password"); toggle.hidden = false; toggle.addEventListener("click", () => { const show = field.type === "password"; field.type = show ? "text" : "password"; toggle.textContent = show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"; });</script>' : ''}
${login ? '' : '<p><a href="/">Kembali ke AR Monitor</a></p>'}`}</main></html>`);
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
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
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
        return formPage(res, 'login', '', 200, url.searchParams.get('username') ?? '');
      }
      const data = await form(req);
      const username = data?.get('username')?.trim().toLowerCase() ?? '';
      const password = data?.get('password') ?? '';
      if (userPattern.test(username) && password.length > 0 && password.length <= 128) {
        const ip = req.headers['x-vercel-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? 'unknown';
        if (!await allowLogin(ip)) return formPage(res, 'login', 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
        const authenticated = await authenticate(username, password)
          ?? (password.trim() && password.trim() !== password ? await authenticate(username, password.trim()) : null);
        if (authenticated) {
          const session = await startSession(authenticated);
          if (session) {
            await endSession(token);
            res.setHeader('Set-Cookie', cookie(session, sessionAge));
            return redirect(res, '/');
          }
        }
      }
      return formPage(res, 'login', 'Nama pengguna atau kata sandi salah.', 401, username);
    }

    const account = await readSession(token);
    if (!account) return redirect(res, '/login');
    if (path === '/logout' && post) {
      await endSession(token);
      res.setHeader('Set-Cookie', cookie('', 0));
      return redirect(res, '/login');
    }
    if (path === '/password') {
      if (!post) return formPage(res, 'password');
      const data = await form(req);
      const current = data?.get('currentPassword') ?? '';
      const password = data?.get('password') ?? '';
      if (!current || current.length > 128) return formPage(res, 'password', 'Masukkan kata sandi lama.', 400);
      if (password.length < minChangedPasswordLength || password.length > 128 || password.trim().toLowerCase() === account.username || password === current) return formPage(res, 'password', `Gunakan kata sandi baru sepanjang ${minChangedPasswordLength}–128 karakter yang berbeda dari nama pengguna dan kata sandi lama.`, 400);
      if (password !== data.get('confirmPassword')) return formPage(res, 'password', 'Konfirmasi kata sandi baru belum cocok.', 400);
      const ip = req.headers['x-vercel-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? 'unknown';
      if (!await allowLogin(`password:${account.username}:${ip}`)) return formPage(res, 'password', 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
      if (!await changePassword(account.username, current, password)) return formPage(res, 'password', 'Kata sandi lama salah atau sudah berubah. Silakan coba lagi.', 401);
      res.setHeader('Set-Cookie', cookie('', 0));
      return formPage(res, 'password-saved', '', 200, account.username);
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
      .replace('<small>Monitoring piutang penjualan</small><!-- account-nav -->', `<nav class="account-nav" aria-label="Akun"><a href="/password">Ubah kata sandi</a>${account.role === 'admin' ? '<a href="/users">Tambah pengguna</a>' : ''}<form method="post" action="/logout"><button>Keluar</button></form></nav>`);
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  } catch (error) {
    console.error('AR Monitor request failed', error.code ?? error.name);
    if (path === '/password' && post) return formPage(res, 'password', 'Perubahan belum dapat dikonfirmasi. Coba lagi sebentar.', 503);
    return res.writeHead(503).end('Layanan akun sedang tidak tersedia. Coba lagi sebentar.');
  }
}
