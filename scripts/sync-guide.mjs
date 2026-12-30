import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

const root = process.cwd();

function parseMd(raw) {
  const clean = raw.replace(/^\uFEFF/, '');
  const match = clean.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) throw Error('Markdown file needs simple front matter');
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: match[2].trim() };
}

function esc(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

function markdown(md) {
  const lines = md.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.+)$/);
    if (h) {
      out.push(`<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^- (?:\[[ xX]\] )?/.test(line)) {
      const items = [];
      while (i < lines.length && /^- (?:\[[ xX]\] )?/.test(lines[i].trim())) {
        items.push(`<li>${esc(lines[i].trim().replace(/^- (?:\[[ xX]\] )?/, ''))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${esc(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^- (?:\[[ xX]\] )?/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      para.push(esc(lines[i].trim()));
      i++;
    }
    out.push(`<p>${para.join('<br>')}</p>`);
  }
  return out.join('\n');
}

const prompts = [];
for (const file of (await readdir(join(root, 'content/prompts'))).filter((x) => x.endsWith('.md')).sort()) {
  const { meta, body } = parseMd(await readFile(join(root, 'content/prompts', file), 'utf8'));
  if (!meta.title || !meta.tier || !meta.scene || !meta.tags) {
    throw Error(`Missing prompt metadata: ${file}`);
  }
  prompts.push({
    id: basename(file, '.md'),
    title: meta.title,
    tier: meta.tier,
    scene: meta.scene,
    tags: meta.tags.split(',').map((x) => x.trim()),
    prompt: body
  });
}

const specs = [];
for (const file of (await readdir(join(root, 'content/specs'))).filter((x) => x.endsWith('.md')).sort()) {
  const md = await readFile(join(root, 'content/specs', file), 'utf8');
  specs.push({
    id: basename(file, '.md').toLowerCase(),
    title: md.match(/^#\s+(.+)$/m)?.[1] ?? basename(file, '.md'),
    html: markdown(md)
  });
}

await mkdir(join(root, 'public'), { recursive: true });
await writeFile(join(root, 'public/guide-index.json'), JSON.stringify({ prompts, specs }, null, 2) + '\n');
console.log(`Indexed ${prompts.length} prompts and ${specs.length} specs.`);
