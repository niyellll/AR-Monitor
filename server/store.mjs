import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { getCACertificates } from 'node:tls';
import pg from 'pg';

const derive = promisify(scrypt);
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const digest = await derive(password, salt, 64);
  return salt + ':' + digest.toString('hex');
}

const databaseUrl = process.env.AR_DATABASE_URL && new URL(process.env.AR_DATABASE_URL);
// pg connection-string SSL parameters override an explicit ssl object.
if (databaseUrl) databaseUrl.searchParams.delete('sslmode');
const database = databaseUrl && new pg.Pool({
  connectionString: databaseUrl.href,
  ssl: {
    ca: [...getCACertificates('default'), readFileSync(new URL('./supabase-prod-ca-2021.crt', import.meta.url), 'utf8')],
    rejectUnauthorized: true,
  },
  max: 2,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 5000,
});
database?.on('error', () => console.error('AR Monitor database connection interrupted'));

const local = process.env.AR_LOCAL_DEMO === '1' && !process.env.VERCEL;
const demoAccounts = new Map();
const demoSessions = new Map();
const demoReports = new Map();
const demoReady = local && Promise.all(['user123', 'admin123'].map(async username => {
  demoAccounts.set(username, {
    username,
    role: username === 'admin123' ? 'admin' : 'user',
    password_hash: await passwordHash(username),
  });
}));

function ensureConfigured() {
  if (!database && !local) throw new Error('Account storage unavailable');
}

export async function authenticate(username, password) {
  ensureConfigured();
  await demoReady;
  const account = database
    ? (await database.query('select username, role, password_hash, must_change_password from ar_monitor.accounts where username = $1', [username])).rows[0]
    : demoAccounts.get(username);
  const expected = account?.password_hash ?? '00000000000000000000000000000000:' + '00'.repeat(64);
  const actual = await passwordHash(password, expected.split(':')[0]);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(actual)) && account ? account : null;
}

const digest = token => createHash('sha256').update(token).digest('hex');
export const sessionAge = 8 * 60 * 60;

async function inTransaction(work) {
  const client = await database.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export async function startSession(account) {
  const { username, password_hash } = account;
  const token = randomBytes(32).toString('hex');
  const key = digest(token);
  const expires = new Date(Date.now() + sessionAge * 1000);
  if (database) {
    const inserted = await inTransaction(async client => {
      const match = await client.query(
        'select username from ar_monitor.accounts where username = $1 and password_hash = $2 for share',
        [username, password_hash]
      );
      if (!match.rowCount) return false;
      await client.query('insert into ar_monitor.sessions (token_hash,username,expires_at) values ($1,$2,$3)', [key, username, expires]);
      return true;
    });
    if (!inserted) return null;
    await database.query('delete from ar_monitor.sessions where expires_at <= now()');
  } else {
    if (demoAccounts.get(username)?.password_hash !== password_hash) return null;
    demoSessions.set(key, { username, expires });
  }
  return token;
}

export async function changePassword(username, currentPassword, newPassword) {
  const account = await authenticate(username, currentPassword);
  if (!account) return false;
  return replacePassword(username, newPassword, account.password_hash);
}

export async function resetPassword(username, newPassword) {
  return replacePassword(username, newPassword);
}

async function replacePassword(username, newPassword, previousHash) {
  const newHash = await passwordHash(newPassword);
  const temporary = previousHash === undefined;
  if (database) return inTransaction(async client => {
    const updated = await client.query(
      `update ar_monitor.accounts
       set password_hash = $1, must_change_password = $2
       where username = $3 and
         (($4::text is null and role = 'user') or password_hash = $4)`,
      [newHash, temporary, username, previousHash ?? null]
    );
    if (!updated.rowCount) return false;
    await client.query('delete from ar_monitor.sessions where username = $1', [username]);
    return true;
  });
  const account = demoAccounts.get(username);
  if (!account || (temporary ? account.role !== 'user' : account.password_hash !== previousHash)) return false;
  demoAccounts.set(username, { ...account, password_hash: newHash, must_change_password: temporary });
  for (const [key, session] of demoSessions) {
    if (session.username === username) demoSessions.delete(key);
  }
  return true;
}

export async function readSession(token) {
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) return null;
  ensureConfigured();
  const key = digest(token);
  if (database) return (await database.query(
    'select a.username, a.role, a.must_change_password, a.branch_code, a.sales_code from ar_monitor.sessions s join ar_monitor.accounts a using (username) where s.token_hash = $1 and s.expires_at > now()',
    [key]
  )).rows[0] ?? null;
  const session = demoSessions.get(key);
  if (!session || session.expires <= new Date()) return null;
  return demoAccounts.get(session.username);
}

export async function endSession(token) {
  if (!token) return;
  const key = digest(token);
  if (database) await database.query('delete from ar_monitor.sessions where token_hash = $1', [key]);
  else demoSessions.delete(key);
}

export async function listAccounts() {
  ensureConfigured();
  await demoReady;
  if (database) return (await database.query(
    'select username, role, must_change_password, branch_code, sales_code from ar_monitor.accounts order by username'
  )).rows;
  return [...demoAccounts.values()].map(({ username, role, must_change_password, branch_code, sales_code }) => ({
    username, role, must_change_password, branch_code, sales_code,
  })).sort((left, right) => left.username.localeCompare(right.username));
}

export async function createAccount(username, password, scope) {
  const password_hash = await passwordHash(password);
  if (database) return (await database.query(
    "insert into ar_monitor.accounts (username, role, password_hash, branch_code, sales_code) values ($1, 'user', $2, $3, $4) on conflict (username) do nothing",
    [username, password_hash, scope.branch_code, scope.sales_code]
  )).rowCount === 1;
  if (demoAccounts.has(username)) return false;
  demoAccounts.set(username, { username, role: 'user', password_hash, ...scope });
  return true;
}

export async function allowLogin(ip) {
  if (!database) return true;
  // Keep buckets small and shared across function instances.
  const result = await database.query(`
    insert into ar_monitor.login_limits (client, attempts, expires_at)
    values ($1, 1, now() + interval '10 minutes')
    on conflict (client) do update set
      attempts = case when ar_monitor.login_limits.expires_at <= now() then 1 else least(ar_monitor.login_limits.attempts + 1, 16) end,
      expires_at = case when ar_monitor.login_limits.expires_at <= now() then excluded.expires_at else ar_monitor.login_limits.expires_at end
    returning attempts`, [digest(ip)]);
  if (result.rows[0].attempts === 1) await database.query('delete from ar_monitor.login_limits where expires_at <= now()');
  return result.rows[0].attempts <= 15;
}

export async function assignSalesScope(username, scope) {
  if (database) return inTransaction(async client => {
    const result = await client.query(
      "update ar_monitor.accounts set branch_code = $2, sales_code = $3 where username = $1 and role = 'user'",
      [username, scope.branch_code, scope.sales_code]
    );
    if (!result.rowCount) return false;
    await client.query('delete from ar_monitor.sessions where username = $1', [username]);
    return true;
  });
  const account = demoAccounts.get(username);
  if (!account || account.role !== 'user') return false;
  demoAccounts.set(username, { ...account, ...scope });
  for (const [key, session] of demoSessions) if (session.username === username) demoSessions.delete(key);
  return true;
}

export async function readSalesReport(account, token) {
  if (database) return (await database.query(`
    select r.rows from ar_monitor.sessions s join ar_monitor.accounts a using (username)
    join ar_monitor.sales_reports r on r.branch_code = a.branch_code and r.sales_code = a.sales_code
    where s.token_hash = $1 and s.expires_at > now() and a.role = 'user' and not a.must_change_password
  `, [digest(token)])).rows[0]?.rows ?? [];
  return demoReports.get(JSON.stringify([account.branch_code, account.sales_code])) ?? [];
}

export async function saveSalesReport(report, areaToken) {
  const {branch_code, sales_code, rows} = report;
  if (database) {
    const params = [branch_code, sales_code, JSON.stringify(rows)];
    const source = areaToken ? `
      select $1, $2, $3::jsonb
        from ar_monitor.sessions s join ar_monitor.accounts a using (username)
       where s.token_hash = $4 and s.expires_at > now() and a.role = 'user'
         and not a.must_change_password and a.sales_code is null and a.branch_code = $1
       for share of a` : 'values ($1,$2,$3::jsonb)';
    if (areaToken) params.push(digest(areaToken));
    const result = await database.query(`
      insert into ar_monitor.sales_reports (branch_code,sales_code,rows) ${source}
      on conflict (branch_code,sales_code) do update set rows=excluded.rows, updated_at=now()
    `, params);
    return result.rowCount === 1;
  }
  if (areaToken) {
    const account = await readSession(areaToken);
    if (account?.role !== 'user' || account.must_change_password ||
        account.sales_code != null || account.branch_code !== branch_code) return false;
  }
  demoReports.set(JSON.stringify([branch_code,sales_code]),rows);
  return true;
}
