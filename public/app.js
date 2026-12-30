const habits = ['Move for a few minutes', 'Make a nourishing choice', 'Close one open loop'];
let tier = 'all';
let debounce;
let undoItem = null;

const page = location.pathname === '/guide' ? 'guide' : 'life';
document.querySelectorAll('[data-page]').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
document.getElementById('life').hidden = page !== 'life';
document.getElementById('guide').hidden = page !== 'guide';

async function api(path, options = {}) {
  const r = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  if (r.status === 401) {
    location.href = '/login';
    throw Error('sign in required');
  }
  if (!r.ok) throw Error('Request failed');
  return r.json();
}

function updateStreak(days) {
  const el = document.getElementById('streak');
  if (el) el.textContent = `${days} day streak`;
}

async function loadLife() {
  const s = await api('/api/life');
  const root = document.getElementById('habits');
  root.innerHTML = '';
  habits.forEach((label, i) => {
    const done = s.checkins.includes(i);
    const b = document.createElement('button');
    b.className = 'habit' + (done ? ' done' : '');
    b.innerHTML = `<span class="check">${done ? '✓' : ''}</span><span>${label}</span>`;
    b.onclick = async () => {
      b.disabled = true;
      try {
        const x = await api('/api/life/toggle', { method: 'POST', body: JSON.stringify({ habit: i }) });
        b.classList.toggle('done', x.checked);
        b.querySelector('.check').textContent = x.checked ? '✓' : '';
        document.getElementById('count').textContent = `${root.querySelectorAll('.done').length} / 3`;
        if (typeof x.streak === 'number') updateStreak(x.streak);
      } finally {
        b.disabled = false;
      }
    };
    root.append(b);
  });
  document.getElementById('count').textContent = `${s.checkins.length} / 3`;
  if (typeof s.streak === 'number') updateStreak(s.streak);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function loadGuide() {
  const q = document.getElementById('search').value;
  const d = await api('/api/guide?q=' + encodeURIComponent(q) + '&tier=' + tier);
  const root = document.getElementById('prompts');
  root.innerHTML = '';
  for (const p of d.prompts) {
    const el = document.createElement('article');
    el.className = 'prompt';
    el.innerHTML = `<div class="prompt-top"><h3>${esc(p.title)}</h3><span class="tier-label">${esc(p.tier)}</span></div><p>${esc(p.prompt)}</p><div class="tags">${esc(p.scene)} · ${p.tags.map(esc).join(' · ')}</div><div class="prompt-actions"><button data-copy>Copy prompt</button><button class="fav" data-fav>${p.favorite ? '♥ Saved' : '♡ Save'}</button></div>`;
    el.querySelector('[data-copy]').onclick = async (e) => {
      await navigator.clipboard.writeText(p.prompt);
      const btn = e.currentTarget;
      btn.textContent = 'Copied ✓';
      setTimeout(() => (btn.textContent = 'Copy prompt'), 1400);
    };
    el.querySelector('[data-fav]').onclick = async (e) => {
      const btn = e.currentTarget;
      const x = await api('/api/guide/favorite', { method: 'POST', body: JSON.stringify({ id: p.id }) });
      btn.textContent = x.favorite ? '♥ Saved' : '♡ Save';
    };
    root.append(el);
  }
  const specs = document.getElementById('spec-list');
  specs.innerHTML = '';
  d.specs.forEach((s) => {
    const row = document.createElement('div');
    row.className = 'spec-row';
    row.innerHTML = `<span>${esc(s.title)}</span><button>Read →</button>`;
    row.querySelector('button').onclick = () => {
      const r = document.getElementById('reader');
      r.hidden = false;
      const bodyHtml = /^\s*<h1\b/i.test(s.html) ? s.html : `<h1>${esc(s.title)}</h1>${s.html}`;
      r.innerHTML = `<div class="reader-bar"><span class="eyebrow">SPEC READER</span><button id="close-reader" class="quiet">Close</button></div>${bodyHtml}`;
      r.querySelector('#close-reader').onclick = () => (r.hidden = true);
      r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    specs.append(row);
  });
}

if (page === 'life') {
  loadLife();
} else {
  loadGuide();
  if (location.hash === '#search') {
    document.getElementById('search')?.focus();
  }
}

document.getElementById('search').addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(loadGuide, 100);
});

document.querySelectorAll('[data-tier]').forEach((b) => {
  b.onclick = () => {
    tier = b.dataset.tier;
    document.querySelectorAll('[data-tier]').forEach((x) => x.classList.toggle('active', x === b));
    loadGuide();
  };
});

window.addEventListener('keydown', (e) => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    e.preventDefault();
    if (page === 'guide') {
      document.getElementById('search')?.focus();
    } else {
      location.href = '/guide#search';
    }
  }
});

const links = JSON.parse(localStorage.getItem('life-links') || '[]');
function renderLinks() {
  const root = document.getElementById('link-list');
  root.innerHTML = '';
  links.forEach((x, i) => {
    const row = document.createElement('div');
    row.className = 'saved-link';
    row.innerHTML = `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a><button class="quiet">Remove</button>`;
    row.querySelector('button').onclick = () => {
      undoItem = links.splice(i, 1)[0];
      localStorage.setItem('life-links', JSON.stringify(links));
      renderLinks();
      document.getElementById('undo').hidden = false;
    };
    root.append(row);
  });
}
renderLinks();

document.getElementById('add-link').onclick = () => {
  const labelEl = document.getElementById('link-label');
  const urlEl = document.getElementById('link-url');
  const label = labelEl.value.trim();
  const url = urlEl.value.trim();
  if (!label || !/^https?:\/\//.test(url)) return;
  links.push({ label, url });
  localStorage.setItem('life-links', JSON.stringify(links));
  labelEl.value = '';
  urlEl.value = '';
  renderLinks();
};

document.getElementById('undo').onclick = () => {
  if (undoItem) links.push(undoItem);
  undoItem = null;
  localStorage.setItem('life-links', JSON.stringify(links));
  renderLinks();
  document.getElementById('undo').hidden = true;
};
