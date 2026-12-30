import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const root = process.cwd();
const skipDirs = new Set(['node_modules', '.git', 'dist', 'data']);
const textExts = new Set([
  '.ts', '.js', '.mjs', '.cjs', '.json', '.md', '.txt', '.html', '.css',
  '.svg', '.yml', '.yaml', '.webmanifest', '.example', '.gitignore', ''
]);

const textRules = [
  { name: 'windows-user-path', re: /[A-Za-z]:\\Users\\[^\s"'`]+/i },
  { name: 'posix-home-path', re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\// },
  { name: 'personal-email', re: /[A-Za-z0-9._%+-]+@(?:qq|163|126|gmail|outlook|hotmail|icloud|foxmail)\.com/i },
  { name: 'hardcoded-secret', re: /\b(?:ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]+)\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'powershell-json-escape', re: /\\u003[ce]|\\u0026|\\u0027/ }
];

const ipv4Re = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;
const allowedPngChunks = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
const forbiddenRuntimeFileRe = /^(?:\.env(?!\.example$).*|.*\.(?:sqlite|sqlite-wal|sqlite-shm|db|db-wal|db-shm))$/i;

function isAllowedIp(ip) {
  return (
    ip === '127.0.0.1' ||
    ip === '0.0.0.0' ||
    ip.startsWith('192.0.2.') ||
    ip.startsWith('198.51.100.') ||
    ip.startsWith('203.0.113.')
  );
}

function checkPngChunks(buf, relPath, failures) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) {
    failures.push(`${relPath}: invalid PNG signature`);
    return;
  }
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    if (!allowedPngChunks.has(type)) {
      failures.push(`${relPath}: disallowed PNG metadata chunk "${type}"`);
    }
    offset += 12 + length;
  }
}

let scanned = 0;
const failures = [];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.isDirectory()) {
      if (skipDirs.has(ent.name)) continue;
      await walk(join(dir, ent.name));
      continue;
    }

    const fullPath = join(dir, ent.name);
    const relPath = relative(root, fullPath).replace(/\\/g, '/');
    scanned++;

    if (forbiddenRuntimeFileRe.test(ent.name)) {
      failures.push(`${relPath}: forbidden local secret or runtime database file`);
      continue;
    }

    const ext = extname(ent.name).toLowerCase();
    if (ext === '.png') {
      checkPngChunks(await readFile(fullPath), relPath, failures);
      continue;
    }

    if (!textExts.has(ext) && ent.name !== 'Dockerfile' && ent.name !== 'LICENSE') {
      continue;
    }

    const content = await readFile(fullPath, 'utf8');
    if (relPath !== 'scripts/verify-clean.mjs') {
      for (const rule of textRules) {
        if (rule.re.test(content)) {
          failures.push(`${relPath}: matched rule "${rule.name}"`);
        }
      }
      if (relPath !== 'package-lock.json') {
        for (const m of content.matchAll(ipv4Re)) {
          const octets = m.slice(1).map(Number);
          if (octets.every((n) => n >= 0 && n <= 255) && !isAllowedIp(m[0])) {
            failures.push(`${relPath}: non-loopback IPv4 literal "${m[0]}"`);
          }
        }
      }
    }
  }
}

await walk(root);

if (failures.length > 0) {
  console.error('Clean repository verification failed:\n' + failures.map((x) => `  - ${x}`).join('\n'));
  process.exit(1);
}

console.log(`Clean repository verification passed: ${scanned} files scanned, 0 issues found.`);
