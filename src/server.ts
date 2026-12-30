import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = resolve(process.cwd());
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const password = process.env.OWNER_PASSWORD ?? '';
const secret = process.env.SESSION_SECRET ?? '';
const agentToken = process.env.AGENT_READONLY_TOKEN ?? '';
if (!password || password === 'change-this-before-sharing' || secret.length < 24) {
  throw new Error('Set OWNER_PASSWORD and a SESSION_SECRET of at least 24 characters in .env');
}

const dataDir = resolve(process.env.DATA_DIR ?? './data');
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, 'life-os.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS checkins(day TEXT NOT NULL, habit INTEGER NOT NULL, PRIMARY KEY(day, habit));
  CREATE TABLE IF NOT EXISTS favorites(id TEXT PRIMARY KEY);
`);

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

const sign = (v: string) => createHmac('sha256', secret).update(v).digest('base64url');

function cookies(req: IncomingMessage) {
  return Object.fromEntries(
    (req.headers.cookie ?? '')
      .split(';')
      .map((x) => x.trim().split('='))
      .filter((x) => x.length === 2)
  );
}

function safe(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function authenticated(req: IncomingMessage) {
  const raw = cookies(req).life_session;
  if (!raw) return false;
  const [value, sig] = raw.split('.');
  return !!value && !!sig && safe(sig, sign(value)) && value === 'owner';
}

function send(
  res: ServerResponse,
  status: number,
  body: string | object,
  headers: Record<string, string> = {}
) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    ...headers
  });
  res.end(data);
}

async function readBody(req: IncomingMessage) {
  let s = '';
  for await (const chunk of req) s += chunk;
  if (!s) return {};
  if ((req.headers['content-type'] ?? '').includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(s));
  }
  return JSON.parse(s);
}

function dayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TIME_ZONE ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function fullStreak() {
  let cursor = Date.parse(`${dayKey()}T00:00:00Z`);
  if (Number(db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE day=?').get(dayKey())?.n ?? 0) < 3) {
    cursor -= 86400000;
  }
  let days = 0;
  for (; days < 3660; days++) {
    const day = new Date(cursor - days * 86400000).toISOString().slice(0, 10);
    if (Number(db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE day=?').get(day)?.n ?? 0) < 3) break;
  }
  return days;
}

function loadIndex() {
  try {
    return JSON.parse(readFileSync(join(root, 'public', 'guide-index.json'), 'utf8')) as {
      prompts: any[];
      specs: any[];
    };
  } catch {
    return { prompts: [], specs: [] };
  }
}

function safeNext(nextPath: unknown) {
  return nextPath === '/guide' || nextPath === '/life' || nextPath === '/' ? nextPath : '/life';
}

function login(given: string, nextPath: unknown, res: ServerResponse) {
  if (!safe(given, password)) {
    return send(res, 401, 'Invalid password', { 'Cache-Control': 'no-store' });
  }
  const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return send(res, 302, '', {
    Location: safeNext(nextPath),
    'Set-Cookie': `life_session=owner.${sign('owner')}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secureFlag}`,
    'Cache-Control': 'no-store'
  });
}

function file(res: ServerResponse, filePath: string) {
  if (!existsSync(filePath)) return send(res, 404, { error: 'not found' });
  const ext = extname(filePath);
  res.writeHead(200, {
    'Content-Type': mime[ext] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-cache'
  });
  res.end(readFileSync(filePath));
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path === '/login' && method === 'GET') {
      const nextParam = safeNext(url.searchParams.get('next'));
      return send(
        res,
        200,
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · Personal Life OS</title><link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head><body><main class="login"><p class="eyebrow">PERSONAL LIFE OS</p><h1>Welcome back</h1><form method="post" action="/login"><input type="hidden" name="next" value="${nextParam}"><label>Password<input name="password" type="password" required autofocus></label><button>Sign in</button></form><p class="muted">Your data stays in your own SQLite file.</p></main></body></html>`,
        { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      );
    }

    if (path === '/login' && method === 'POST') {
      const data = await readBody(req);
      return login(data.password ?? '', data.next, res);
    }

    if (path === '/logout' && method === 'POST') {
      return send(res, 302, '', {
        'Set-Cookie': 'life_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0',
        Location: '/login'
      });
    }

    if (path.startsWith('/api/agent/')) {
      const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const validBearer = !!agentToken && safe(bearer, agentToken);
      if (method !== 'GET') {
        return send(res, validBearer ? 403 : 401, { error: 'read-only token' });
      }
      if (!validBearer) {
        return send(res, 401, { error: 'unauthorized' });
      }
      if (path === '/api/agent/life/summary') {
        return send(res, 200, {
          day: dayKey(),
          checkins: db.prepare('SELECT habit FROM checkins WHERE day=?').all(dayKey()),
          habits: ['Move for a few minutes', 'Make a nourishing choice', 'Close one open loop'],
          privacy: 'No account or payment identifiers are stored.'
        });
      }
      if (path === '/api/agent/guide/summary') {
        const ix = loadIndex();
        return send(res, 200, { prompts: ix.prompts.length, specs: ix.specs.length });
      }
      return send(res, 404, { error: 'not found' });
    }

    if (path.startsWith('/api/')) {
      if (!authenticated(req)) return send(res, 401, { error: 'sign in required' });
      if (path === '/api/life' && method === 'GET') {
        return send(res, 200, {
          day: dayKey(),
          checkins: db.prepare('SELECT habit FROM checkins WHERE day=?').all(dayKey()).map((r: any) => r.habit),
          streak: fullStreak()
        });
      }
      if (path === '/api/life/toggle' && method === 'POST') {
        const x = await readBody(req);
        const habit = Number(x.habit);
        if (!Number.isInteger(habit) || habit < 0 || habit > 2) {
          return send(res, 400, { error: 'invalid habit' });
        }
        const existing = db.prepare('SELECT 1 FROM checkins WHERE day=? AND habit=?').get(dayKey(), habit);
        if (existing) {
          db.prepare('DELETE FROM checkins WHERE day=? AND habit=?').run(dayKey(), habit);
        } else {
          db.prepare('INSERT INTO checkins(day, habit) VALUES(?, ?)').run(dayKey(), habit);
        }
        return send(res, 200, { day: dayKey(), habit, checked: !existing, streak: fullStreak() });
      }
      if (path === '/api/guide' && method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').toLocaleLowerCase();
        const tier = url.searchParams.get('tier') ?? 'all';
        const ix = loadIndex();
        const favorites = new Set(db.prepare('SELECT id FROM favorites').all().map((r: any) => r.id));
        return send(res, 200, {
          prompts: ix.prompts
            .filter(
              (p) =>
                (tier === 'all' || p.tier === tier) &&
                `${p.title} ${p.prompt} ${p.tags.join(' ')} ${p.scene}`.toLocaleLowerCase().includes(q)
            )
            .map((p) => ({ ...p, favorite: favorites.has(p.id) })),
          specs: ix.specs
        });
      }
      if (path === '/api/guide/favorite' && method === 'POST') {
        const x = await readBody(req);
        if (typeof x.id !== 'string' || !loadIndex().prompts.some((p) => p.id === x.id)) {
          return send(res, 400, { error: 'unknown prompt' });
        }
        const yes = db.prepare('SELECT 1 FROM favorites WHERE id=?').get(x.id);
        if (yes) db.prepare('DELETE FROM favorites WHERE id=?').run(x.id);
        else db.prepare('INSERT INTO favorites(id) VALUES(?)').run(x.id);
        return send(res, 200, { favorite: !yes });
      }
      return send(res, 405, { error: 'method not allowed' });
    }

    if (path === '/life' || path === '/guide' || path === '/') {
      if (!authenticated(req)) {
        return send(res, 302, '', { Location: '/login?next=' + encodeURIComponent(path) });
      }
      return file(res, join(root, 'public', 'index.html'));
    }

    if (
      path === '/manifest.webmanifest' ||
      path.startsWith('/assets/') ||
      path === '/style.css' ||
      path === '/app.js' ||
      path === '/guide-index.json'
    ) {
      return file(res, join(root, 'public', path.replace(/^\//, '')));
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'internal error' });
  }
});

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
server.listen(port, host, () => console.log(`Personal Life OS listening on http://${host}:${port}`));
