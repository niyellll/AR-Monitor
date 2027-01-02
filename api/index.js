import { readFile } from 'node:fs/promises';
import {
  allowLogin, assignSalesScope, authenticate, changePassword, createAccount, endSession, listAccounts, readSalesReport, readSession, resetPassword, saveSalesReport, sessionAge, startSession,
} from '../server/store.mjs';
import { areaScope, reportLimit, salesScope, validateSalesReport } from '../server/report.mjs';

const minChangedPasswordLength = 6;
const minAdminPasswordLength = 12;
const dashboard = new URL('../dist-server/AR-Monitor.html', import.meta.url);
const userPattern = /^[a-z0-9][a-z0-9_.-]{2,31}$/;

function redirect(res, path) {
  res.writeHead(303, { Location: path }).end();
}

async function usersPage(res, message = '', status = 200, resetTarget = '', scopeTarget = '') {
  const accounts = (await listAccounts()).filter(account => userPattern.test(account.username));
  const target = accounts.find(account => account.username === resetTarget && account.role === 'user');
  const assignment = accounts.find(account => account.username === scopeTarget && account.role === 'user');
  const scopeLabel = account => {
    const scope = salesScope(account.branch_code, account.sales_code);
    if (scope) return `Sales · ${scope.branch_code} / ${scope.sales_code}`;
    const area = account.sales_code == null && areaScope(account.branch_code);
    return area ? `Area · ${area.branch_code}` : 'Belum ditetapkan';
  };
  const scopeFields = (branch = '', sales = '', area = false) => `
<label>Jenis akses<select name="access"><option value="sales">Sales</option><option value="area"${area ? ' selected' : ''}>Area</option></select></label>
<p>Area dapat unggah dan terbitkan AR untuk satu cabang. Sales hanya melihat laporan untuk cabang dan SR miliknya.</p>
<label>Kode cabang<input name="branch" value="${branch}" maxlength="32" required></label>
<label data-sales-field>Kode SR (khusus sales)<input name="sales" value="${sales}" maxlength="32"></label>`;
  const rows = accounts.map(account => `
<tr${(assignment ?? target)?.username === account.username ? ' class="is-editing"' : ''}><th scope="row">${account.username}</th><td>${account.role === 'admin' ? 'Admin' : scopeLabel(account)}</td>
<td class="account-status">${account.must_change_password ? 'Wajib ganti kata sandi' : 'Aktif'}</td>
<td>${account.role === 'user' ? `<a class="table-action" data-open-editor href="/users?reset=${encodeURIComponent(account.username)}#user-editor" aria-controls="user-editor" aria-label="Reset kata sandi ${account.username}"${target?.username === account.username ? ' aria-current="true"' : ''}>Reset kata sandi</a> <a class="table-action" data-edit-access href="/users?scope=${encodeURIComponent(account.username)}#user-editor" aria-controls="user-editor" aria-label="Atur akses ${account.username}"${assignment?.username === account.username ? ' aria-current="true"' : ''}>Atur akses</a>` : '—'}</td></tr>`).join('');
  const assigned = assignment && (salesScope(assignment.branch_code, assignment.sales_code) ||
    (assignment.sales_code == null && areaScope(assignment.branch_code)));
  const controls = assignment ? `
<h2 id="user-editor-heading" tabindex="-1">Atur akses <strong>${assignment.username}</strong></h2>
<form method="post" action="/users">
<input type="hidden" name="scopeAccount" value="${assignment.username}">
${scopeFields(assigned?.branch_code, assigned?.sales_code ?? '', Boolean(assigned && assigned.sales_code == null))}
<button>Simpan akses</button></form><p><a href="/users" data-close-access>Batal</a></p>` : target ? `
<h2 id="user-editor-heading" tabindex="-1">Reset kata sandi</h2>
<p>Buat kata sandi sementara untuk <strong>${target.username}</strong>. Sesi akun tersebut akan berakhir. Pengguna wajib mengganti kata sandi saat masuk kembali.</p>
<form method="post" action="/users">
<input type="hidden" name="reset" value="${target.username}">
<label>Kata sandi sementara<input type="password" name="password" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<label>Ulangi kata sandi sementara<input type="password" name="confirmPassword" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<button>Reset kata sandi</button></form>
<p><a href="/users" data-close-access>Batal</a></p>` : `
<h2 id="user-editor-heading" tabindex="-1">Tambah pengguna</h2>
<form method="post" action="/users">
<label>Nama pengguna<input name="username" autocomplete="off" maxlength="32" required></label>
${scopeFields()}
<label>Kata sandi<input type="password" name="password" autocomplete="new-password" minlength="${minAdminPasswordLength}" maxlength="128" required></label>
<button>Simpan pengguna</button></form>`;
  return formPage(res, 'users', message, status, '', { content: `
<div class="users-layout">
<div class="editor-column">
<p id="editor-status" class="editor-status" role="status"></p>
<section id="user-editor" class="user-editor${assignment || target ? ' is-editing' : ''}" aria-labelledby="user-editor-heading">${controls}</section>
</div>
<section class="user-list" aria-labelledby="users-heading">
<h2 id="users-heading">Daftar pengguna (${accounts.length})</h2>
<div class="table-wrap" role="region" aria-labelledby="users-heading" tabindex="0"><table><thead><tr><th scope="col">Nama pengguna</th><th scope="col">Akses</th><th scope="col">Status kata sandi</th><th scope="col">Tindakan</th></tr></thead>
<tbody>${rows}</tbody></table></div>
</section>
</div>` });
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
@import url("https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap");
*{box-sizing:border-box}
body{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;min-height:100dvh;margin:0;padding:16px;background:#f3f6f8;color:#143740;font:14px/1.45 system-ui,sans-serif}
main{width:min(100%,400px);padding:24px;border:1px solid #dce5e8;border-radius:12px;background:white;box-shadow:0 4px 18px #1437400c}
.account-heading{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.account-heading img{object-fit:contain;flex:none}
h1{margin:0;font-size:clamp(1.15rem,4vw,1.5rem);line-height:1.2;letter-spacing:-.02em}
h2{font-size:15px;margin:0 0 10px}
form,label{display:grid}
form{gap:10px}
form+form{margin-top:12px}
label[hidden]{display:none}
label{gap:4px;font-size:13px;font-weight:650}
input,select,button,.table-action,.success-link{min-height:34px;padding:5px 10px;border-radius:7px;font:inherit;transition:background-color .18s,border-color .18s}
input,select{width:100%;min-width:0;border:1px solid #b8cbd1;color:inherit;background:white}
button,.success-link{border:1px solid #08695c;background:#08695c;color:white;font-size:13px;font-weight:650;cursor:pointer}
button:not(:disabled):hover,.success-link:hover{border-color:#075b50;background:#075b50}
button:disabled{cursor:wait;opacity:.8}
button.password-visibility{justify-self:start;border-color:transparent;background:transparent;color:#155566}
button.password-visibility:hover{border-color:transparent;background:#edf5f7}
small{color:#425d68;font-size:12px;font-weight:400}
a{color:#155566}
:where(input,select,a,button,[tabindex]):focus-visible{outline:2px solid #247b8c;outline-offset:2px}
.message{margin:0 0 14px;padding:8px 10px;border:1px solid #d8e8eb;border-radius:7px;background:#edf5f7}
.message[role=alert]{color:#8e2930;border-color:#f2d7da;background:#fff5f5}
main.wide{width:min(100%,980px);align-self:start;margin-top:clamp(0px,3vh,24px)}
.users-layout{display:grid;grid-template-columns:minmax(0,238px) minmax(0,1fr);gap:20px;align-items:start}
.user-editor{padding:12px;border:1px solid #dce5e8;border-radius:8px;background:#f8fafb}
.user-editor{scroll-margin-top:16px}
.user-editor.is-editing{border-color:#319587;background:#effaf7;box-shadow:0 0 0 3px #08695c1a}
.user-editor.is-editing h2 strong{color:#08695c}
.editor-status{color:#08695c;margin:0}
.editor-status:not(:empty){margin:0 0 8px}
.editor-status:not(:empty)::before{content:'';display:inline-block;width:.75em;height:.75em;margin-right:.45em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}
.users-layout tr.is-editing,.users-layout tr.is-editing:hover{background:#e5f5f0}
.table-action[aria-current],.table-action[data-loading]{border-color:#08695c;background:#08695c;color:white}
.user-editor button{justify-self:start}
.user-editor p{margin:0 0 10px}
.user-editor form+p,.account-back{margin:14px 0 0}
.table-wrap{overflow:auto;border:1px solid #dce5e8;border-radius:8px}
table{border-collapse:collapse;width:100%;text-align:left;font-size:13px}
th,td{padding:7px 9px;border-bottom:1px solid #e7eef0}
thead{background:#edf5f7}
tbody tr:last-child>*{border-bottom:0}
tbody tr:hover{background:#f6fafb}
th[scope=row],.account-status{overflow-wrap:anywhere}
.table-action,.success-link{display:inline-flex;align-items:center;text-decoration:none}
.table-action{min-height:28px;padding:3px 7px;white-space:nowrap;border:1px solid #cbdade;background:#fff;font-size:12px}
.table-action:hover{background:#edf5f7}
.success-mark{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#dff5e6;color:#17653a;font-size:20px}
.success-link{justify-content:center}
main:not(.wide),.message,.user-editor.is-editing{animation:reveal .22s ease-out}
.pending button[type=submit]::before{content:'';display:inline-block;width:.75em;height:.75em;margin-right:.5em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}
@keyframes reveal{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
@keyframes spin{to{transform:rotate(1turn)}}
@media(max-width:740px){
  .users-layout{grid-template-columns:minmax(0,1fr);gap:14px}
}
@media(max-width:560px){
  body{padding:12px}
  main{padding:14px}
  input,button,.table-action,.success-link{min-height:44px}
  th,td{padding-inline:6px}
  td .table-action{white-space:normal}
}
@media(prefers-reduced-motion:reduce){
  main,.message,.user-editor.is-editing,.editor-status::before,.pending button[type=submit]::before{animation:none}
  input,button,.table-action,.success-link{transition:none}
}
body,input,button,select{font-family:"Plus Jakarta Sans",Arial,sans-serif}body{background:#f2f6f7;color:#163137}main{border-radius:16px;border-color:#dce7e9;box-shadow:0 6px 25px #143b430e;padding:clamp(18px,3vw,32px)}.account-heading{border-bottom:1px solid #dce7e9;padding-bottom:16px}input,select,button,.table-action,.success-link{border-radius:9px}button,.success-link,button:not(:disabled):hover,.table-action[aria-current],.table-action[data-loading]{border-color:#08695c;background:#08695c}input:focus,select:focus{outline-color:#08695c}
</style>
<main${users ? ' class="wide"' : ''}><header class="account-heading"><img src="/gpp-logo.png" width="56" height="31" alt="GPP">${saved ? '<span class="success-mark" aria-hidden="true">✓</span>' : ''}<h1>${title}</h1></header>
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
`}${temporary ? '<form method="post" action="/logout"><button>Keluar</button></form>' : login || saved ? '' : '<p class="account-back"><a href="/">Kembali ke AR Monitor</a></p>'}</main>
<script>
function prepareForms(root) {
  root.querySelectorAll('form[method=post]').forEach(form => {
    const button = form.querySelector('button:not([type=button])');
    const label = button.textContent;
    button.type = 'submit';
    button.dataset.readyLabel = label;
    form.addEventListener('submit', () => {
      form.classList.add('pending');
      form.setAttribute('aria-busy', 'true');
      button.disabled = true;
      button.textContent = 'Memproses…';
    });
    const access = form.querySelector('[name=access]');
    const salesField = form.querySelector('[data-sales-field]');
    if (!access || !salesField) return;
    const sales = salesField.querySelector('input');
    function updateSalesField() {
      const area = access.value === 'area';
      salesField.hidden = sales.disabled = area;
      sales.required = !area;
    }
    access.addEventListener('change', updateSalesField);
    updateSalesField();
  });
}
prepareForms(document);
window.addEventListener('pageshow', () => {
  document.querySelectorAll('form.pending').forEach(form => {
    form.classList.remove('pending');
    form.removeAttribute('aria-busy');
    const button = form.querySelector('button[type=submit]');
    button.disabled = false;
    button.textContent = button.dataset.readyLabel;
  });
});
const usersLayout = document.querySelector('.users-layout');
if (usersLayout) {
  let pending;
  let editor = document.getElementById('user-editor');
  const status = document.getElementById('editor-status');
  const actions = [...usersLayout.querySelectorAll('[data-edit-access],[data-open-editor]')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  async function showAccess(url, updateHistory) {
    pending?.abort();
    const request = pending = new AbortController();
    const destination = new URL(url);
    const selected = actions.find(link => link.search === destination.search);
    actions.forEach(link => link.toggleAttribute('data-loading', link === selected));
    const username = destination.searchParams.get('scope');
    status.textContent = username ? 'Membuka akses ' + username + '…' : destination.searchParams.has('reset') ? 'Membuka reset kata sandi…' : 'Memuat form…';
    editor.inert = true;
    editor.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, {signal:request.signal, cache:'no-store'});
      if (!response.ok || response.redirected) throw new Error('Form tidak tersedia');
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const next = page.getElementById('user-editor');
      if (request.signal.aborted) return;
      if (!next) throw new Error('Form tidak tersedia');
      prepareForms(next);
      editor.replaceWith(next);
      editor = next;
      actions.forEach(link => {
        if (link === selected) link.setAttribute('aria-current','true');
        else link.removeAttribute('aria-current');
        link.closest('tr').classList.toggle('is-editing', link.closest('tr') === selected?.closest('tr'));
      });
      if (updateHistory && location.href !== url) history.pushState({accessEditor:true}, '', url);
      status.textContent = '';
      editor.querySelector('h2').focus({preventScroll:true});
      editor.scrollIntoView({block:'nearest',behavior:reducedMotion.matches ? 'instant' : 'smooth'});
    } catch {
      if (!request.signal.aborted) location.assign(url);
    } finally {
      if (pending === request) {
        editor.inert = false;
        editor.removeAttribute('aria-busy');
        actions.forEach(link => link.removeAttribute('data-loading'));
        status.textContent = '';
        pending = undefined;
      }
    }
  }
  usersLayout.addEventListener('click', event => {
    const link = event.target.closest('[data-edit-access],[data-open-editor],[data-close-access]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void showAccess(link.href, true);
  });
  window.addEventListener('popstate', () => void showAccess(location.href, false));
}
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

async function reportBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) return null;
  if (Number(req.headers['content-length']) > reportLimit) return null;
  if (req.body !== undefined) {
    const text = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    return Buffer.byteLength(text) <= reportLimit ? JSON.parse(text) : null;
  }
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > reportLimit) return null;
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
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
    const area = account.role === 'user' && account.sales_code == null && areaScope(account.branch_code);
    if (path === '/report') {
      if (post) {
        if (account.role !== 'admin' && !area) return res.writeHead(403).end('Akun ini tidak memiliki akses terbitkan laporan.');
        const report = validateSalesReport(await reportBody(req).catch(() => null));
        if (!report) return res.writeHead(400).end('Data atau ukuran laporan tidak valid.');
        if (area && (report.branch_code !== area.branch_code || !await saveSalesReport(report, token))) {
          return res.writeHead(403).end('Akun area hanya dapat menerbitkan laporan untuk cabang yang ditetapkan.');
        }
        if (!area) await saveSalesReport(report);
        return res.writeHead(204).end();
      }
      const scope = account.role === 'user' && salesScope(account.branch_code, account.sales_code);
      if (!scope) return res.writeHead(403).end('Akses SR belum ditetapkan oleh admin.');
      const rows = await readSalesReport(account, token);
      return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(rows));
    }
    if (path === '/users') {
      if (account.role !== 'admin') return res.writeHead(403).end('Menu ini khusus admin.');
      if (!post) return await usersPage(res, '', 200, url.searchParams.get('reset'), url.searchParams.get('scope'));
      const data = await form(req);
      const scopeAccount = data?.get('scopeAccount') ?? '';
      const access = data?.get('access') ?? 'sales';
      const scope = access === 'area' ? areaScope(data?.get('branch')) :
        access === 'sales' ? salesScope(data?.get('branch'), data?.get('sales')) : null;
      if (scopeAccount) {
        if (!userPattern.test(scopeAccount) || !scope) return await usersPage(res, 'Masukkan kode cabang yang valid dan kode SR untuk akun sales.', 400, '', scopeAccount);
        if (!await assignSalesScope(scopeAccount, scope)) return await usersPage(res, 'Akun pengguna tidak ditemukan.', 404);
        return await usersPage(res, 'Akses tersimpan. Sesi lama telah diakhiri.');
      }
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
      if (!scope) return await usersPage(res, 'Masukkan kode cabang yang valid dan kode SR untuk akun sales.', 400);
      if (!await createAccount(username, password, scope)) return await usersPage(res, 'Nama pengguna sudah digunakan.', 409);
      return await usersPage(res, 'Pengguna berhasil ditambahkan.');
    }
    if (post || !['/', '/AR-Monitor.html', '/api/index'].includes(path)) return res.writeHead(404).end();
    const html = (await readFile(dashboard, 'utf8'))
      .replace('src="gpp-logo.png"', 'src="/gpp-logo.png"')
      .replace('href="gpp-logo.png"', 'href="/gpp-logo.png"')
      .replace('<!-- account-nav -->', `<span hidden id="ar-account-mode" data-mode="${account.role === 'admin' ? 'admin' : area ? 'area' : 'sales'}" data-branch="${area ? area.branch_code : ''}"></span><details class="account-menu"><summary>Akun</summary><nav class="account-nav" aria-label="Akun"><a class="btn" href="/password">Ubah kata sandi</a>${account.role === 'admin' ? '<a class="btn" href="/users">Kelola pengguna</a>' : ''}<form method="post" action="/logout"><button class="btn danger">Keluar</button></form></nav></details>`);
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  } catch (error) {
    console.error('AR Monitor request failed', error.code ?? error.name);
    if (path === '/password' && post) return formPage(res, 'password', 'Perubahan belum dapat dikonfirmasi. Coba lagi sebentar.', 503);
    return res.writeHead(503).end('Layanan akun sedang tidak tersedia. Coba lagi sebentar.');
  }
}
