// Refresh the "Latest writing" list in README.md from content/Writing/*.md in ybmirz/public-notes.
// Zero dependencies (Node 20+). Skips drafts and the folder index. Usage: node .github/scripts/latest-writing.mjs
import fs from 'node:fs';

const REPO = process.env.NOTES_REPO || 'ybmirz/public-notes';
const BRANCH = process.env.NOTES_BRANCH || 'v4';
const DIR = 'content/Writing';
const SITE = 'https://notes.mirzahiday.at';
const LIMIT = Number(process.env.LIMIT || 5);
const headers = { 'User-Agent': 'profile-latest-writing', Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };

const list = await fetch(`https://api.github.com/repos/${REPO}/contents/${encodeURIComponent(DIR).replace(/%2F/g, '/')}?ref=${BRANCH}`, { headers });
if (!list.ok) throw new Error(`listing ${DIR}: HTTP ${list.status}`);
const files = (await list.json()).filter((f) => f.type === 'file' && f.name.endsWith('.md') && f.name !== 'index.md');

// Quartz slug: spaces → '-', keep most punctuation; '&' → '-and-', drop '?' and '#'.
const slug = (name) => name.replace(/\.md$/, '').replace(/&/g, '-and-').replace(/[?#%]/g, '').replace(/\s+/g, '-');
const field = (fm, k) => {
  const m = fm.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'));
  if (!m) return '';
  const v = m[1].trim();
  try { return v.startsWith('"') ? JSON.parse(v) : v.replace(/^'(.*)'$/, '$1'); } catch { return v.replace(/^"|"$/g, ''); }
};

const posts = [];
for (const f of files) {
  const raw = await (await fetch(f.download_url, { headers: { 'User-Agent': headers['User-Agent'] } })).text();
  const fm = (raw.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  if (/^draft:\s*true\s*$/m.test(fm)) continue;
  const date = field(fm, 'date');
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) continue;
  posts.push({ title: field(fm, 'title') || f.name.replace(/\.md$/, ''), date: date.slice(0, 10), kind: field(fm, 'source_kind'), url: `${SITE}/Writing/${encodeURI(slug(f.name))}` });
}
posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));

const icon = { article: '📰', newsletter: '✉️', book: '📖', paper: '🔬' };
const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const esc = (s) => s.replace(/[[\]]/g, '');
const lines = posts.slice(0, LIMIT).map((p) => `- ${icon[p.kind] ? icon[p.kind] + ' ' : ''}[${esc(p.title)}](${p.url}) · ${fmtDate(p.date)}`);
const block = lines.length ? lines.join('\n') : '- _nothing published yet_';

const readme = fs.readFileSync('README.md', 'utf8');
const re = /(<!--START_SECTION:writing-->\n)[\s\S]*?(\n<!--END_SECTION:writing-->)/;
if (!re.test(readme)) throw new Error('markers not found in README.md');
const next = readme.replace(re, `$1${block}$2`);
if (next !== readme) {
  fs.writeFileSync('README.md', next);
  console.log(`updated: ${lines.length} posts`);
} else console.log('no change');
