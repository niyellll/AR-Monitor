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
    ? (await database.query('select username, role, password_hash from ar_monitor.accounts where username = $1', [username])).rows[0]
    : demoAccounts.get(username);
  const expected = account?.password_hash ?? '00000000000000000000000000000000:' + '00'.repeat(64);
  const actual = await passwordHash(password, expected.split(':')[0]);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(actual)) && account ? account.username : null;
}

const digest = token => createHash('sha256').update(token).digest('hex');
export const sessionAge = 8 * 60 * 60;

export async function startSession(username) {
  const token = randomBytes(32).toString('hex');
  const key = digest(token);
  const expires = new Date(Date.now() + sessionAge * 1000);
  if (database) {
    await database.query('delete from ar_monitor.sessions where expires_at <= now()');
    await database.query('insert into ar_monitor.sessions (token_hash,username,expires_at) values ($1,$2,$3)', [key, username, expires]);
  } else demoSessions.set(key, { username, expires });
  return token;
}

export async function readSession(token) {
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) return null;
  ensureConfigured();
  const key = digest(token);
  if (database) return (await database.query(
    'select a.username, a.role from ar_monitor.sessions s join ar_monitor.accounts a using (username) where s.token_hash = $1 and s.expires_at > now()',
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

export async function createAccount(username, password) {
  const password_hash = await passwordHash(password);
  if (database) return (await database.query(
    "insert into ar_monitor.accounts (username, role, password_hash) values ($1, 'user', $2) on conflict (username) do nothing",
    [username, password_hash]
  )).rowCount === 1;
  if (demoAccounts.has(username)) return false;
  demoAccounts.set(username, { username, role: 'user', password_hash });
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
