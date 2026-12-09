import { readFile } from 'node:fs/promises';
import {
  allowLogin, authenticate, changePassword, createAccount, endSession, listAccounts, readSession, resetPassword, sessionAge, startSession,
} from '../server/store.mjs';

const minChangedPasswordLength = 6;
const minAdminPasswordLength = 12;
const dashboard = new URL('../dist-server/AR-Monitor.html', import.meta.url);
const userPattern = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

function redirect(res, path) {
  res.writeHead(303, { Location: path }).end();
}

async function usersPage(res, message = '', status = 200, resetTarget = '') {
  const accounts = (await listAccounts()).filter(account => userPattern.test(account.username));
  const target = accounts.find(account => account.username === resetTarget && account.role === 'user');
  const rows = accounts.map(account => `
<tr><th scope="row">${account.username}</th><td>${account.role === 'admin' ? 'Admin' : 'Pengguna'}</td>
<td>${account.must_change_password ? 'Wajib ganti kata sandi' : 'Aktif'}</td>
<td>${account.role === 'user' ? `<a href="/users?reset=${encodeURIComponent(account.username)}" aria-label="Reset kata sandi ${account.username}">Reset kata sandi</a>` : '—'}</td></tr>`).join('');
  const controls = target ? `
<h2>Reset kata sandi</h2>
<p>Buat kata sandi sementara untuk <strong>${target.username}</strong>. Sesi akun tersebut akan berakhir. Pengguna wajib mengganti kata sandi saat masuk kembali.</p>
<form method="post" action="/users">
<input type="hidden" name="reset" value="${target.username}">
<label>Kata sandi sementara<input type="password" name="password" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<label>Ulangi kata sandi sementara<input type="password" name="confirmPassword" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<button>Reset kata sandi</button></form>
<p><a href="/users">Batal</a></p>` : `
<h2>Tambah pengguna</h2>
<form method="post" action="/users">
<label>Nama pengguna<input name="username" autocomplete="off" maxlength="32" required></label>
<label>Kata sandi<input type="password" name="password" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<button>Simpan pengguna</button></form>`;
  return formPage(res, 'users', message, status, '', { content: `
<section>${controls}</section>
<section aria-labelledby="users-heading">
<h2 id="users-heading">Daftar pengguna (${accounts.length})</h2>
<div class="table-wrap"><table><thead><tr><th scope="col">Nama pengguna</th><th scope="col">Akses</th><th scope="col">Status kata sandi</th><th scope="col">Tindakan</th></tr></thead>
<tbody>${rows}</tbody></table></div>
</section>` });
}

function formPage(res, page, message = '', status = 200, username = '', { content, temporary = false } = {}) {
  const login = page === 'login';
  const changing = page === 'password';
  const saved = page === 'password-saved';
  const users = page === 'users';
  const accountName = userPattern.test(username) ? username : '';
  const title = login ? 'Masuk ke AR Monitor' : changing ? 'Ubah kata sandi' : saved ? 'Kata sandi berhasil diubah' : 'Kelola pengguna';
  const action = login ? 'Masuk' : changing ? 'Simpan kata sandi' : 'Simpan pengguna';
  const passwordHint = login ? '' : `<small>Gunakan minimal ${temporary ? minAdminPasswordLength : minChangedPasswordLength} karakter.</small>`;
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · GPP</title><link rel="icon" href="/gpp-logo.png">
<style>
*{box-sizing:border-box}body{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;min-height:100dvh;margin:0;padding:20px;background:#eaf0f3;color:#143740;font:16px system-ui,sans-serif}
main{width:min(100%,440px);padding:32px;border:1px solid #cddce2;border-radius:18px;background:white;box-shadow:0 18px 56px #14374016}
img{object-fit:contain}h1{margin:12px 0 24px;font-size:clamp(1.5rem,6vw,2rem)}form,label{display:grid;gap:8px}form{gap:16px}form+form{margin-top:16px}input{min-width:0}
.password-visibility{background:transparent;color:#155566;padding:0;text-align:left;justify-self:start;font-size:.9em}
input,button{padding:11px 12px;border-radius:8px;font:inherit}input{border:1px solid #a8bec8}button{background:#143740;color:white;border:0;font-weight:700;cursor:pointer}
small{color:#425d68}.message{padding:10px;border-radius:8px;background:#edf5f7}a{color:#155566}
main.wide{width:min(100%,860px)}section+section{margin-top:30px}h2{font-size:1.15rem}section form{max-width:420px}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;text-align:left}th,td{padding:10px 12px;border-bottom:1px solid #dce5e8}thead{background:#edf5f7}tr:hover td,tr:hover th[scope=row]{background:#f4f9fa}
button,a,input{transition:background-color .18s,border-color .18s,box-shadow .18s}button:hover{background:#225263}.password-visibility:hover{background:#edf5f7}input:focus-visible,a:focus-visible,button:focus-visible{outline:2px solid #247b8c;outline-offset:3px}button:disabled{cursor:wait;opacity:.8}
@keyframes reveal{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}@keyframes spin{to{transform:rotate(1turn)}}
main,.message,.success-mark{animation:reveal .22s ease-out}.pending button[type=submit]::before{content:'';display:inline-block;width:.75em;height:.75em;margin-right:.5em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}
@media(prefers-reduced-motion:reduce){*,*::before{animation:none!important;transition:none!important}}
.success-mark{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:#dff5e6;color:#17653a;font-size:30px;margin-top:14px}.success-link{display:block;text-align:center;margin-top:24px;padding:12px;background:#143740;color:white;border-radius:8px;font-weight:700;text-decoration:none}
</style>
<main${users ? ' class="wide"' : ''}><img src="/gpp-logo.png" width="92" height="50" alt="GPP">${saved ? '<span class="success-mark" aria-hidden="true">✓</span>' : ''}<h1>${title}</h1>
${message ? `<p class="message" role="${status >= 400 ? 'alert' : 'status'}">${message}</p>` : ''}
${temporary ? '<p>Ganti kata sandi sementara untuk melanjutkan ke AR Monitor.</p>' : ''}
${saved ? `<p role="status">Kata sandi untuk <strong>${accountName}</strong> sudah tersimpan. Masuk kembali dengan kata sandi baru.</p>
<a class="success-link" href="/login?username=${encodeURIComponent(accountName)}">Masuk dengan kata sandi baru</a>` : content ?? `
<form method="post" action="/${page}">
${changing
  ? '<label>Kata sandi lama<input type="password" name="currentPassword" autocomplete="current-password" maxlength="128" required></label>'
  : `<label>Nama pengguna<input name="username" autocomplete="${login ? 'username' : 'off'}" value="${accountName}" maxlength="32" required></label>`}
<label>${changing ? 'Kata sandi baru' : 'Kata sandi'}<input type="password" name="password" id="account-password" autocomplete="${login ? 'current-password' : 'new-password'}" maxlength="128" required>${passwordHint}</label>
${changing ? '<label>Ulangi kata sandi baru<input type="password" name="confirmPassword" autocomplete="new-password" maxlength="128" required></label><small>Setelah disimpan, masuk kembali dengan kata sandi baru.</small>' : ''}
${login ? '<button type="button" class="password-visibility" aria-controls="account-password" hidden>Tampilkan kata sandi</button>' : ''}
<button>${action}</button></form>
${login ? '<script>const toggle = document.querySelector(".password-visibility"); const field = document.getElementById("account-password"); toggle.hidden = false; toggle.addEventListener("click", () => { const show = field.type === "password"; field.type = show ? "text" : "password"; toggle.textContent = show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"; });</script>' : ''}
`}${temporary ? '<form method="post" action="/logout"><button>Keluar</button></form>' : login || saved ? '' : '<p><a href="/">Kembali ke AR Monitor</a></p>'}</main>
<script>
document.querySelectorAll('form[method=post]').forEach(form => {
  const button = form.querySelector('button:not([type=button])');
  const label = button.textContent;
  button.type = 'submit';
  form.addEventListener('submit', () => {
    form.classList.add('pending');
    form.setAttribute('aria-busy', 'true');
    button.disabled = true;
    button.textContent = 'Memproses…';
  });
  window.addEventListener('pageshow', () => {
    form.classList.remove('pending');
    form.removeAttribute('aria-busy');
    button.disabled = false;
    button.textContent = label;
  });
});
</script></html>`);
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
        const account = await readSession(token);
        if (account) return redirect(res, account.must_change_password ? '/password' : '/');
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
            return redirect(res, authenticated.must_change_password ? '/password' : '/');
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
      const temporary = Boolean(account.must_change_password);
      const passwordPage = (message, status) => formPage(res, 'password', message, status, '', { temporary });
      const minLength = temporary ? minAdminPasswordLength : minChangedPasswordLength;
      if (!post) return passwordPage();
      const data = await form(req);
      const current = data?.get('currentPassword') ?? '';
      const password = data?.get('password') ?? '';
      if (!current || current.length > 128) return passwordPage('Masukkan kata sandi lama.', 400);
      if (password.length < minLength || password.length > 128 || password.trim().toLowerCase() === account.username || !password.trim() || password.trim() === current.trim()) return passwordPage(`Gunakan kata sandi baru sepanjang ${minLength}–128 karakter yang berbeda dari nama pengguna dan kata sandi lama.`, 400);
      if (password !== data.get('confirmPassword')) return passwordPage('Konfirmasi kata sandi baru belum cocok.', 400);
      const ip = req.headers['x-vercel-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? 'unknown';
      if (!await allowLogin(`password:${account.username}:${ip}`)) return passwordPage('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
      if (!await changePassword(account.username, current, password)) return passwordPage('Kata sandi lama salah atau sudah berubah. Silakan coba lagi.', 401);
      res.setHeader('Set-Cookie', cookie('', 0));
      return formPage(res, 'password-saved', '', 200, account.username);
    }
    if (account.must_change_password) return redirect(res, '/password');
    if (path === '/users') {
      if (account.role !== 'admin') return res.writeHead(403).end('Menu ini khusus admin.');
      if (!post) return await usersPage(res, '', 200, url.searchParams.get('reset'));
      const data = await form(req);
      const reset = data?.get('reset') ?? '';
      const username = reset || data?.get('username')?.trim().toLowerCase() || '';
      const password = data?.get('password') ?? '';
      if (!userPattern.test(username)) return await usersPage(res, 'Nama pengguna harus terdiri dari 3–32 karakter. Gunakan huruf, angka, titik, garis tengah, atau garis bawah.', 400);
      if (password.length < minAdminPasswordLength || password.length > 128 || password.trim().toLowerCase() === username || !password.trim()) {
        return await usersPage(res, `Pilih kata sandi sepanjang ${minAdminPasswordLength}–128 karakter yang berbeda dari nama pengguna.`, 400, reset);
      }
      if (reset) {
        if (password !== data.get('confirmPassword')) return await usersPage(res, 'Konfirmasi kata sandi sementara belum cocok.', 400, reset);
        if (!await resetPassword(username, password)) return await usersPage(res, 'Akun pengguna untuk reset tidak ditemukan.', 404);
        return await usersPage(res, 'Kata sandi sementara berhasil disimpan. Sesi sebelumnya sudah berakhir.');
      }
      if (!await createAccount(username, password)) return await usersPage(res, 'Nama pengguna sudah digunakan.', 409);
      return await usersPage(res, 'Pengguna berhasil ditambahkan.');
    }
    if (post || !['/', '/AR-Monitor.html', '/api/index'].includes(path)) return res.writeHead(404).end();
    const html = (await readFile(dashboard, 'utf8'))
      .replace('src="gpp-logo.png"', 'src="/gpp-logo.png"')
      .replace('href="gpp-logo.png"', 'href="/gpp-logo.png"')
      .replace('<small>Monitoring piutang penjualan</small><!-- account-nav -->', `<nav class="account-nav" aria-label="Akun"><a class="btn" href="/password">Ubah kata sandi</a>${account.role === 'admin' ? '<a class="btn" href="/users">Kelola pengguna</a>' : ''}<form method="post" action="/logout"><button class="btn danger">Keluar</button></form></nav>`);
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  } catch (error) {
    console.error('AR Monitor request failed', error.code ?? error.name);
    if (path === '/password' && post) return formPage(res, 'password', 'Perubahan belum dapat dikonfirmasi. Coba lagi sebentar.', 503);
    return res.writeHead(503).end('Layanan akun sedang tidak tersedia. Coba lagi sebentar.');
  }
}
