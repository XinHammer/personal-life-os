import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = await mkdtemp(join(tmpdir(), 'life-os-'));
const port = 18000 + Math.floor(Math.random() * 20000);
const child = spawn(process.execPath, ['dist/server.js'], {
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(port),
    OWNER_PASSWORD: 'test-password',
    SESSION_SECRET: 'a'.repeat(48),
    AGENT_READONLY_TOKEN: 'read-only-test',
    DATA_DIR: dir
  },
  stdio: 'ignore'
});

const base = `http://127.0.0.1:${port}`;
let cookie = '';

try {
  let up = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(base + '/login');
      if (r.status === 200) {
        assert.match(r.headers.get('content-type') ?? '', /^text\/html\b/i, '/login must return text/html');
        up = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(up, 'server starts');

  for (const path of ['/', '/life', '/guide']) {
    const r = await fetch(base + path, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /\/login/);
  }

  let r = await fetch(base + '/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'password=test-password',
    redirect: 'manual'
  });
  assert.equal(r.status, 302);
  cookie = r.headers.get('set-cookie').split(';')[0];

  for (const path of ['/', '/life', '/guide']) {
    r = await fetch(base + path, { headers: { cookie }, redirect: 'manual' });
    assert.equal(r.status, 200);
  }

  r = await fetch(base + '/api/life/toggle', {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ habit: 1 })
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).checked, true);

  r = await fetch(base + '/api/guide?q=Root%20Cause&tier=core', { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.ok((await r.json()).prompts.some((p) => p.title === 'Read-only Root Cause Investigation'));

  r = await fetch(base + '/api/guide/favorite', {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'read-only-root-cause' })
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).favorite, true);

  for (const path of ['/api/agent/life/summary', '/api/agent/guide/summary']) {
    assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await fetch(base + path, { headers: { authorization: 'Bearer read-only-test' } })).status, 200);
  }

  r = await fetch(base + '/api/guide/favorite', {
    method: 'POST',
    headers: { authorization: 'Bearer read-only-test', 'content-type': 'application/json' },
    body: '{}'
  });
  assert.ok([401, 403].includes(r.status));

  r = await fetch(base + '/api/agent/life/summary', {
    method: 'POST',
    headers: { authorization: 'Bearer read-only-test', 'content-type': 'application/json' },
    body: '{}'
  });
  assert.equal(r.status, 403);

  console.log('HTTP smoke checks passed: auth, HTML login, pages, toggle, search, favorite, read-only API isolation.');
} finally {
  child.kill();
  await once(child, 'exit').catch(() => {});
  await rm(dir, { recursive: true, force: true });
}
