
'use strict';
/* ==================================================================
   Trading Journal — single-file dashboard
   Data in: Notion markdown exports (tables or per-page property
   blocks) and CSV/TSV. Everything is computed client-side; nothing
   is uploaded anywhere.
   ================================================================== */

/* ---------------------------- helpers ---------------------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONF = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const pad = n => String(n).padStart(2, '0');
const dkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const mkey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
const mlabel = k => { const [y, m] = k.split('-'); return MONF[+m - 1] + ' ' + y; };
const mshort = k => { const [y, m] = k.split('-'); return MON[+m - 1] + " '" + y.slice(2); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sum = a => a.reduce((x, y) => x + y, 0);
const uniq = a => [...new Set(a)];
/* Monday-based weekday index 0..6 */
const dowIdx = d => (d.getDay() + 6) % 7;

function fmtR(v, zero = '0R') {
  if (v == null || !isFinite(v)) return '—';
  if (Math.abs(v) < 0.005) return zero;
  return (v > 0 ? '+' : '-') + Math.abs(v).toFixed(2) + 'R';
}
function fmtR1(v) {
  if (v == null || !isFinite(v)) return '—';
  return (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(1) + 'R';
}
function pct(v, d = 1) { return v == null || !isFinite(v) ? '—' : v.toFixed(d) + '%'; }
function money(v) {
  const n = Math.abs(v);
  const s = n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k'
    : n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return (v < 0 ? '-$' : '$') + s;
}
const rCls = v => Math.abs(v) < 0.005 ? 'flat-t' : v > 0 ? 'pos-t' : 'neg-t';
const wrCls = v => !isFinite(v) ? 'dim-t' : v >= 50 ? 'pos-t' : v >= 40 ? 'amber-t' : 'neg-t';
const cardTone = v => Math.abs(v) < 0.005 ? '' : v > 0 ? ' pos' : ' neg';
/* ---------------------------- icons ---------------------------- */
const ICONS = {
  ledger: '<rect x="2.5" y="3" width="15" height="14" rx="2"/><path d="M2.5 7.5h15M7.5 7.5V17M12.5 7.5V17"/>',
  monthly: '<rect x="2.5" y="4" width="15" height="13" rx="2"/><path d="M2.5 8h15M6.5 2.5v3M13.5 2.5v3"/>',
  calendar: '<path d="M2.5 14.5l4-5 3.5 2.5 3-5.5 4.5 3.5"/>',
  rr: '<path d="M2.5 15l4.5-6 3 2 3.5-6.5 4 4"/><path d="M2.5 17.5h15"/>',
  analysis: '<circle cx="5" cy="14" r="1.7"/><circle cx="10" cy="8.5" r="1.7"/><circle cx="15.5" cy="11.5" r="1.7"/><path d="M6.3 12.9l2.4-2.8M11.4 9.4l2.8 1.5"/>',
  performance: '<path d="M2.5 16.5l4-6.5 3.5 3 3.5-7 4 5.5"/><path d="M2.5 16.5h15"/>',
  sessions: '<path d="M3 5.5h14M3 10h9.5M3 14.5h5.5"/>',
  heatmap: '<rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.4"/><rect x="11" y="2.5" width="6.5" height="6.5" rx="1.4"/><rect x="2.5" y="11" width="6.5" height="6.5" rx="1.4"/><rect x="11" y="11" width="6.5" height="6.5" rx="1.4"/>',
  projection: '<circle cx="10" cy="10" r="7.5"/><path d="M10 6v4.3l3 1.8"/>',
  trades: '<rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.4"/><rect x="11" y="2.5" width="6.5" height="6.5" rx="1.4"/><rect x="2.5" y="11" width="6.5" height="6.5" rx="1.4"/><rect x="11" y="11" width="6.5" height="6.5" rx="1.4"/>'
};
const VIEWS = [
  { id: 'ledger', label: 'Ledger', group: 'Views' },
  { id: 'monthly', label: 'Monthly', group: 'Views' },
  { id: 'calendar', label: 'Calendar', group: 'Views' },
  { id: 'rr', label: 'RR Chart', group: 'Views' },
  { id: 'analysis', label: 'Analysis', group: 'Views' },
  { id: 'performance', label: 'Performance', group: 'Views' },
  { id: 'sessions', label: 'Sessions', group: 'Views' },
  { id: 'heatmap', label: 'Heatmap', group: 'Views' },
  { id: 'projection', label: 'Projection', group: 'Planning' },
  { id: 'trades', label: 'Trades', group: 'Planning' }
];

/* ---------------------------- state ---------------------------- */
const S = {
  trades: [],
  source: 'demo',
  loadNote: '',
  view: 'monthly',
  month: null,
  scope: { monthly: 'all', ledger: 'all', analysis: 'all', performance: 'all', sessions: 'all', heatmap: 'all', trades: 'all' },
  rrMode: 'both',
  range: null,
  sort: { key: 'date', dir: -1 },
  q: '',
  tradeMonth: 'all',
  proj: null
};
/* =================================================================
   DEMO DATASET
   Reproduces the reference figures exactly for All-trades:
   Feb 5 / Mar 34 / Apr 30 / May 49 / Jun 21 = 139 trades,
   20W 71L 48BE, net +1.50R — and June's day-by-day ledger.
   Replaced entirely the moment you upload a real export.
   ================================================================= */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
/* n values with organic jitter that sum to exactly T (2dp) */
function splitTotal(n, T, rng) {
  if (n <= 0) return [];
  const w = []; for (let i = 0; i < n; i++) w.push(0.55 + rng() * 0.9);
  const ws = sum(w);
  let out = w.map(x => Math.round(T * x / ws * 100) / 100);
  const diff = Math.round((T - sum(out)) * 100) / 100;
  out[0] = Math.round((out[0] + diff) * 100) / 100;
  return out;
}
function shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* [year, month0, trades, W, L, BE, netR, goodCount] */
const MONTH_SPEC = [
  [2026, 1, 5, 0, 4, 1, -3.00, 3],
  [2026, 2, 34, 3, 20, 11, -8.84, 15],
  [2026, 3, 30, 6, 15, 9, 1.74, 14],
  [2026, 4, 49, 8, 22, 19, 5.72, 25]
];
/* June, day -> R values (sums match the Ledger screenshot day for day) */
const JUNE_DAYS = [
  [1, [6.10, -1.00]], [2, [-1.00, 0, 0]], [3, [0]], [4, [-1.00, -1.00]], [5, [0]],
  [8, [-1.00, 0]], [15, [0]], [16, [-1.00]], [17, [0, 0]], [18, [5.80, -1.00]],
  [19, [-1.00, -1.00]], [26, [3.98, -1.00]]
];
const SYMBOLS = ['NAS100', 'US30', 'SPX500', 'GER40', 'UK100'];
const SETUPS = ['Liquidity sweep', 'FVG retest', 'Break & retest', 'OB continuation', 'Turtle soup', 'Session open drive'];
const MISTAKES = ['Early entry', 'No confirmation', 'Moved stop', 'Oversized', 'Chased entry', 'Revenge trade', 'Late entry', 'Ignored HTF bias'];
const SESSIONS = [
  { name: 'Asia', h: [2, 7] }, { name: 'London', h: [8, 11] },
  { name: 'New York AM', h: [12, 15] }, { name: 'New York PM', h: [16, 20] }
];
function weekdaysOf(y, m) {
  const out = []; const d = new Date(y, m, 1);
  while (d.getMonth() === m) { const w = d.getDay(); if (w >= 1 && w <= 5) out.push(new Date(d.getTime())); d.setDate(d.getDate() + 1); }
  return out;
}
/* spread R values across ~60% of the month's weekdays, 1-3 per day */
function spreadOverDays(vals, days, rng) {
  const nDays = clamp(Math.round(days.length * 0.62), 1, days.length);
  const picked = shuffled(days, rng).slice(0, nDays).sort((a, b) => a - b);
  const out = []; let i = 0;
  while (i < vals.length) {
    for (const d of picked) {
      if (i >= vals.length) break;
      const k = 1 + Math.floor(rng() * 2.4);
      for (let j = 0; j < k && i < vals.length; j++) out.push({ d: new Date(d.getTime()), r: vals[i++] });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}
/* Flag exactly goodCount trades as rule-compliant. A good trade can still
   lose, so the split is drawn per outcome class at realistic rates rather
   than simply "the biggest winners were the good ones". */
const GOOD_RATE = { W: 0.90, L: 0.324, BE: 0.583 };
function markGood(items, goodCount, rng) {
  const klass = it => it.r > 0.005 ? 'W' : it.r < -0.005 ? 'L' : 'BE';
  const bucket = { W: [], L: [], BE: [] };
  items.forEach((it, i) => bucket[klass(it)].push(i));
  const want = {}; let total = 0;
  for (const k of ['W', 'L', 'BE']) { want[k] = Math.round(bucket[k].length * GOOD_RATE[k]); total += want[k]; }
  let d = clamp(goodCount, 0, items.length) - total;
  while (d !== 0) {
    let moved = false;
    for (const k of ['BE', 'L', 'W']) {
      if (d > 0 && want[k] < bucket[k].length) { want[k]++; d--; moved = true; }
      else if (d < 0 && want[k] > 0) { want[k]--; d++; moved = true; }
      if (d === 0) break;
    }
    if (!moved) break;
  }
  const good = new Set();
  for (const k of ['W', 'L', 'BE']) for (const i of shuffled(bucket[k], rng).slice(0, want[k])) good.add(i);
  return items.map((it, i) => ({ ...it, good: good.has(i) }));
}
function demoTrade(item, rng, n) {
  const ses = SESSIONS[Math.floor(rng() * SESSIONS.length)];
  const hour = ses.h[0] + Math.floor(rng() * (ses.h[1] - ses.h[0] + 1));
  const min = [0, 5, 15, 20, 30, 45, 50][Math.floor(rng() * 7)];
  const d = new Date(item.d.getFullYear(), item.d.getMonth(), item.d.getDate(), hour, min);
  const bad = !item.good;
  const mist = bad ? shuffled(MISTAKES, rng).slice(0, 1 + Math.floor(rng() * 2)) : [];
  const r = Math.round(item.r * 100) / 100;
  return {
    id: 'd' + n, date: d, hasTime: true,
    symbol: SYMBOLS[Math.floor(rng() * SYMBOLS.length)],
    direction: rng() < 0.52 ? 'Long' : 'Short',
    session: ses.name,
    setup: SETUPS[Math.floor(rng() * SETUPS.length)],
    r, outcome: r > 0.005 ? 'W' : r < -0.005 ? 'L' : 'BE',
    good: item.good, mistakes: mist, tags: [], notes: ''
  };
}
function buildDemo() {
  const rng = mulberry32(20260601);
  const out = []; let n = 0;
  for (const [y, m, total, W, L, BE, net, goodN] of MONTH_SPEC) {
    let losses, wins;
    if (W === 0) { losses = splitTotal(L, net, rng); wins = []; }
    else {
      losses = splitTotal(L, -L * 0.96, rng);
      wins = splitTotal(W, Math.round((net - sum(losses)) * 100) / 100, rng);
    }
    const vals = shuffled([...wins, ...losses, ...new Array(BE).fill(0)], rng);
    let items = spreadOverDays(vals, weekdaysOf(y, m), rng);
    items = markGood(items, goodN, rng);
    for (const it of items) out.push(demoTrade(it, rng, n++));
  }
  const jvals = [];
  for (const [day, rs] of JUNE_DAYS) for (const r of rs) jvals.push({ d: new Date(2026, 5, day), r });
  for (const it of markGood(jvals, 12, rng)) out.push(demoTrade(it, rng, n++));
  return out.sort((a, b) => a.date - b.date);
}

/* =================================================================
   PARSER — Notion markdown exports + CSV/TSV
   ================================================================= */
const FIELD_ALIASES = {
  date: ['date', 'day', 'trade date', 'entry date', 'entrydate', 'opened', 'open date', 'datetime', 'date time', 'timestamp', 'created', 'created time', 'date & time', 'when'],
  r: ['r', 'rr', 'r multiple', 'rmultiple', 'r multiplier', 'r result', 'result r', 'net r', 'netr', 'r value', 'rvalue', 'risk reward', 'risk:reward', 'r:r', 'r/r', 'pnl r', 'p&l r', 'r score', 'rscore', 'reward', 'r gained', 'r earned', 'total r', 'realized rr', 'realised rr', 'realized r', 'realised r', 'realized r:r', 'realised r:r', 'realizedrr', 'realisedrr'],
  outcome: ['outcome', 'result', 'status', 'w/l', 'win/loss', 'winloss', 'wl', 'trade result', 'verdict', 'win loss'],
  symbol: ['symbol', 'instrument', 'pair', 'market', 'ticker', 'asset', 'index', 'product', 'name'],
  direction: ['direction', 'side', 'bias', 'position', 'long/short', 'long short', 'trade type', 'order type', 'buy/sell'],
  session: ['session', 'killzone', 'kill zone', 'market session', 'trading session', 'time of day', 'window'],
  setup: ['setup', 'strategy', 'model', 'pattern', 'entry model', 'entry type', 'playbook', 'system', 'setup type'],
  good: ['good', 'good trade', 'a+', 'a+ setup', 'valid', 'valid trade', 'rule compliant', 'followed plan', 'followed rules', 'plan followed', 'quality', 'checklist', 'by the book', 'high quality', 'is good', 'confluence', 'rules followed'],
  mistakes: ['mistake', 'mistakes', 'error', 'errors', 'rule break', 'rule breaks', 'rules broken', 'issue', 'issues', 'what went wrong', 'deviation', 'deviations', 'entry breach', 'entry breaches', 'management breach', 'management breaches', 'breach', 'breaches', 'emotion', 'emotions', 'emotional', 'emotional state', 'psychology', 'mental'],
  tags: ['tags', 'tag', 'labels', 'label', 'category', 'categories', 'type'],
  notes: ['notes', 'note', 'comment', 'comments', 'journal', 'review', 'lesson', 'lessons', 'reflection', 'description', 'thoughts'],
  time: ['entry time', 'entrytime', 'trade time', 'time entered'],
  grade: ['grade', 'trade grade', 'grading', 'letter grade', 'a grade'],
  class: ['class', 'asset class', 'assetclass', 'trade class', 'market class', 'instrument class'],
  risk: ['risk', 'risk %', 'risk percent', 'risk amount', 'risked', 'size', 'position size', 'lots', 'contracts', 'stop size'],
  pnl: ['pnl', 'p&l', 'p/l', 'profit', 'profit/loss', 'net', 'net pnl', 'net p&l', 'amount', 'profit $', 'usd', 'gain', 'realised', 'realized']
};
function normKey(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/[‘’“”'"`*]/g, '')
    .replace(/[^a-z0-9%+&:/ ]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function fieldFor(header) {
  const n = normKey(header);
  if (!n) return null;
  for (const f in FIELD_ALIASES) if (FIELD_ALIASES[f].includes(n)) return f;
  for (const f in FIELD_ALIASES) for (const a of FIELD_ALIASES[f]) {
    if (a.length < 4) continue;
    if (n === a || n.startsWith(a + ' ') || n.endsWith(' ' + a) || n.includes(' ' + a + ' ')) return f;
  }
  if (/(^| )r($| )/.test(n) && /(multiple|value|result|net|total|gain)/.test(n)) return 'r';
  return null;
}
/* --- markdown tables --- */
function splitMdRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map(c => c.replace(/\\\|/g, '|').trim());
}
function parseMdTables(text) {
  const lines = text.split(/\r?\n/); const tables = []; let i = 0;
  const isSep = l => /^\s*\|?[\s:\-|]+\|[\s:\-|]*$/.test(l) && l.includes('-');
  while (i < lines.length) {
    if (/^\s*\|/.test(lines[i]) && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = splitMdRow(lines[i]); i += 2; const body = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { body.push(splitMdRow(lines[i])); i++; }
      if (body.length) tables.push({ head, body });
    } else i++;
  }
  return tables;
}
/* --- delimited text --- */
function sniffDelim(text) {
  const l = text.split(/\r?\n/).find(x => x.trim()) || '';
  const c = (l.match(/,/g) || []).length, t = (l.match(/\t/g) || []).length, s = (l.match(/;/g) || []).length;
  return t > c && t > s ? '\t' : s > c ? ';' : ',';
}
function parseDelim(text, delim) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); f = ''; rows.push(row); row = []; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}
/* --- Notion per-page export: "Property: value" lines under a heading --- */
function parsePropBlocks(text) {
  const parts = text.split(/\n(?=#{1,3}\s)/);
  const out = [];
  for (const part of parts) {
    const rec = {}; let hits = 0;
    for (const raw of part.split(/\r?\n/)) {
      const line = raw.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').trim();
      const m = line.match(/^\*{0,2}([A-Za-z][A-Za-z0-9 _%&/:+#.'-]{0,42}?)\*{0,2}\s*[:：]\s*(.+)$/);
      if (!m) continue;
      const f = fieldFor(m[1]);
      if (!f) continue;
      const v = m[2].replace(/^\*+|\*+$/g, '').trim();
      rec[f] = rec[f] ? rec[f] + ', ' + v : v;
      hits++;
    }
    if (hits >= 2 && (rec.date || rec.r != null)) out.push(rec);
  }
  return out;
}
/* --- value coercion --- */
function parseNum(v) {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s || /^(n\/a|na|-|—|–|none|null|tbd)$/i.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s.replace(/[^\d\-+.,]/g, ''));
  s = s.replace(/[()]/g, '').replace(/[^0-9.,+\-]/g, '');
  const dot = s.lastIndexOf('.'), com = s.lastIndexOf(',');
  if (com > dot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  s = s.replace(/(?!^)[+\-]/g, '');
  if (s === '' || s === '-' || s === '+' || s === '.') return null;
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}
const MONTH_RE = { jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11 };
function parseTime(s) {
  const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (!m) return null;
  let h = +m[1]; const mi = +m[2]; const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return [clamp(h, 0, 23), clamp(mi, 0, 59)];
}
// Numeric dates like 03/07/2026 are ambiguous. Default M/D/Y (Notion's US-locale
// export), but let each import vote: an unambiguous day>12 anywhere in the batch
// settles it, and failing that we pick whichever reading lands the ambiguous dates
// inside the span of the dates we *could* read for certain.
let DATE_ORDER = 'mdy';
const NUM_DATE_RE = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/;
const TEXT_DATE_RE = /(\d{4})-\d{1,2}-\d{1,2}|[A-Za-z]{3,9}\.?\s+\d{1,2}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}/;
function detectDateOrder(values) {
  let dmy = 0, mdy = 0;
  const amb = [], known = [];
  for (const v of values) {
    const s = String(v == null ? '' : v).split(/\s*(?:→|->|–|—)\s*/)[0].trim();
    if (!s) continue;
    const m = s.match(NUM_DATE_RE);
    if (!m || TEXT_DATE_RE.test(s)) {
      const d = parseDate(s);
      if (d) known.push(d.getTime());
      continue;
    }
    if (+m[1] > 12) { dmy++; known.push(numDate(m, 'dmy')); }
    else if (+m[2] > 12) { mdy++; known.push(numDate(m, 'mdy')); }
    else amb.push(m);
  }
  if (dmy !== mdy) return (DATE_ORDER = dmy > mdy ? 'dmy' : 'mdy');
  if (amb.length && known.length) {
    const pad = 45 * 864e5;
    const lo = Math.min(...known) - pad, hi = Math.max(...known) + pad;
    let inD = 0, inM = 0;
    for (const m of amb) {
      const d = numDate(m, 'dmy'), n = numDate(m, 'mdy');
      if (d >= lo && d <= hi) inD++;
      if (n >= lo && n <= hi) inM++;
    }
    if (inD !== inM) return (DATE_ORDER = inD > inM ? 'dmy' : 'mdy');
  }
  return DATE_ORDER;
}
function numDate(m, order) {
  let y = +m[3];
  if (y < 100) y += y < 70 ? 2000 : 1900;
  const dd = order === 'dmy' ? +m[1] : +m[2], mm = order === 'dmy' ? +m[2] : +m[1];
  return new Date(y, mm - 1, dd).getTime();
}
function parseDate(v) {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.split(/\s*(?:→|->|–|—)\s*/)[0].trim();          // Notion date ranges
  const t = parseTime(s) || [0, 0];
  let m;
  if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)))
    return new Date(+m[1], +m[2] - 1, +m[3], t[0], t[1]);
  if ((m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(\d{4})/))) {
    const mo = MONTH_RE[m[1].toLowerCase()];
    if (mo != null) return new Date(+m[3], mo, +m[2], t[0], t[1]);
  }
  if ((m = s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?\s*,?\s*(\d{4})/))) {
    const mo = MONTH_RE[m[2].toLowerCase()];
    if (mo != null) return new Date(+m[3], mo, +m[1], t[0], t[1]);
  }
  if ((m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
    const a = +m[1], b = +m[2];
    let y = +m[3], dd, mm;
    if (y < 100) y += y < 70 ? 2000 : 1900;
    if (a > 12) { dd = a; mm = b; }
    else if (b > 12) { dd = b; mm = a; }
    else if (DATE_ORDER === 'dmy') { dd = a; mm = b; }
    else { dd = b; mm = a; }
    return new Date(y, mm - 1, dd, t[0], t[1]);
  }
  if ((m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})\b/))) {        // no year → assume current
    const mo = MONTH_RE[m[1].toLowerCase()];
    if (mo != null) return new Date(new Date().getFullYear(), mo, +m[2], t[0], t[1]);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function parseOutcome(v, r) {
  const s = normKey(v);
  if (s) {
    if (/^(be|b e|breakeven|break even|scratch|flat|even|neutral|nil)/.test(s)) return 'BE';
    if (/^(w|win|winner|won|tp|target|profit|good)/.test(s)) return 'W';
    if (/^(l|loss|lose|lost|loser|sl|stop|stopped|bad)/.test(s)) return 'L';
  }
  if (r != null) return r > 0.005 ? 'W' : r < -0.005 ? 'L' : 'BE';
  return 'BE';
}
function parseGood(raw, mistakes) {
  if (raw != null && String(raw).trim() !== '') {
    const t = String(raw).trim();
    if (/^(✓|✔|☑|✅|yes|y|true|1|x)$/i.test(t)) return true;
    if (/^(✗|✘|☐|❌|no|n|false|0)$/i.test(t)) return false;
    const s = normKey(t);
    if (/^(good|a\+|a|valid|clean|high|great|excellent|pass|ok|on)$/.test(s)) return true;
    if (/^(bad|poor|invalid|b|c|d|e|f|low|fail|off)$/.test(s)) return false;
    if (/\b(good|a\+|valid|followed|compliant|clean|by the book|high quality)\b/.test(s)) return true;
    if (/\b(bad|broke|break|invalid|revenge|fomo|impulse|tilt|poor|not followed)\b/.test(s)) return false;
  }
  const mv = String(mistakes == null ? '' : mistakes).trim();
  if (mv && !/^(none|no|n\/a|na|-|—|–|nil|0)$/i.test(mv)) return false;
  return true;
}
function splitList(v) {
  if (v == null) return [];
  return String(v).split(/[,;|/]|\s{2,}/).map(x => x.replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').trim())
    .filter(x => x && !/^(none|n\/a|na|nil|0|-)$/i.test(x));
}
/* headers -> {colIndex: field} */
function mapHeaders(head) {
  const map = {}; const used = new Set();
  // pass 1: exact canonical names win (e.g. a "Date" property must beat Notion's
  // "Created time" / "Last edited time" system columns that alias to the same field)
  const prim = {};
  for (const f in FIELD_ALIASES) prim[f] = FIELD_ALIASES[f][0];
  head.forEach((h, i) => {
    const n = normKey(h);
    for (const f in prim) {
      if (!used.has(f) && n === prim[f]) { map[i] = f; used.add(f); break; }
    }
  });
  // pass 2: fall back to the loose alias table for everything still unclaimed.
  // 'mistakes' is allowed to claim several columns so breach/emotion columns
  // can all be folded into the one field.
  head.forEach((h, i) => {
    if (map[i] != null) return;
    const f = fieldFor(h);
    if (f && (f === 'mistakes' || !used.has(f))) { map[i] = f; if (f !== 'mistakes') used.add(f); }
  });
  return map;
}
function rowsToRecords(head, body) {
  const map = mapHeaders(head);
  if (!Object.keys(map).length) return [];
  const recs = [];
  for (const row of body) {
    const rec = {}; let any = false;
    for (const i in map) {
      const v = (row[i] == null ? '' : String(row[i])).trim();
      if (v === '') continue;
      rec[map[i]] = rec[map[i]] ? rec[map[i]] + ', ' + v : v; any = true;
    }
    if (any) recs.push(rec);
  }
  return recs;
}
let TID = 0;
function recordToTrade(rec) {
  const date = parseDate(rec.date);
  const et = rec.time != null ? parseTime(String(rec.time)) : null;
  if (date && et) date.setHours(et[0], et[1]);
  let r = parseNum(rec.r);
  if (r == null && rec.outcome != null && parseNum(rec.outcome) != null) r = parseNum(rec.outcome);
  if (r == null) {
    const p = parseNum(rec.pnl), k = parseNum(rec.risk);
    if (p != null && k != null && Math.abs(k) > 1e-9) r = p / Math.abs(k);
  }
  if (!date) return null;
  if (r == null) r = 0;
  r = Math.round(r * 100) / 100;
  const mistakes = splitList(rec.mistakes);
  const outcome = parseOutcome(rec.outcome, r);
  const dirRaw = normKey(rec.direction);
  const direction = /short|sell|bear|down/.test(dirRaw) ? 'Short' : /long|buy|bull|up/.test(dirRaw) ? 'Long' : (rec.direction ? String(rec.direction).trim() : '—');
  return {
    id: 't' + (TID++), date,
    hasTime: !!et || !!(rec.date && parseTime(String(rec.date))),
    symbol: (rec.symbol || '—').trim().slice(0, 28),
    direction, session: (rec.session || '—').trim().slice(0, 24),
    setup: (rec.setup || '—').trim().slice(0, 40),
    grade: (rec.grade || '—').trim().slice(0, 12),
    tclass: (rec.class || '').trim().slice(0, 24),
    r, outcome, good: parseGood(rec.good, rec.mistakes),
    mistakes, tags: splitList(rec.tags), notes: (rec.notes || '').slice(0, 400)
  };
}
/* One text blob -> records. Tries md tables, then delimited, then prop blocks. */
function extractRecords(text, name) {
  const recs = [];
  for (const t of parseMdTables(text)) recs.push(...rowsToRecords(t.head, t.body));
  if (recs.length) return recs;
  if (/\.(csv|tsv|txt)$/i.test(name) || /^[^\n]*[,;\t][^\n]*\n/.test(text)) {
    const rows = parseDelim(text, sniffDelim(text));
    if (rows.length > 1) {
      // find the header row within the first few lines
      for (let h = 0; h < Math.min(4, rows.length - 1); h++) {
        const r = rowsToRecords(rows[h], rows.slice(h + 1));
        if (r.length) { recs.push(...r); break; }
      }
    }
  }
  if (recs.length) return recs;
  return parsePropBlocks(text);
}
function ingest(files) {
  const all = []; let recCount = 0, skipped = 0;
  const recs = [];
  for (const f of files) recs.push(...extractRecords(f.text, f.name));
  recCount = recs.length;
  DATE_ORDER = 'mdy';
  detectDateOrder(recs.map(r => r.date));
  for (const rec of recs) {
    const t = recordToTrade(rec);
    if (t) all.push(t); else skipped++;
  }
  // de-duplicate identical rows exported twice (e.g. .md + .csv of one DB).
  // Key on the full normalized record (incl. time-of-day) so two *different*
  // trades taken on the same date are never merged as duplicates.
  const seen = new Set(); const out = [];
  for (const t of all) {
    const k = [
      dkey(t.date), 'T' + pad(t.date.getHours()) + pad(t.date.getMinutes()),
      t.symbol, t.direction, t.session, t.setup, t.r.toFixed(2), t.outcome,
      t.good ? '1' : '0', t.mistakes.join(','), t.tags.join(','), t.notes
    ].map(x => String(x).toLowerCase().trim()).join('~');
    if (seen.has(k)) continue;
    seen.add(k); out.push(t);
  }
  out.sort((a, b) => a.date - b.date);
  return { trades: out, records: recCount, skipped, dupes: all.length - out.length, dateOrder: DATE_ORDER };
}

/* =================================================================
   AGGREGATION
   ================================================================= */
function scoped(list, scope) {
  if (scope === 'good') return list.filter(t => t.good);
  if (scope === 'bad') return list.filter(t => !t.good);
  return list;
}
function stats(list) {
  let w = 0, l = 0, be = 0, net = 0, gross = 0, lost = 0, best = -Infinity, worst = Infinity;
  for (const t of list) {
    net += t.r;
    if (t.outcome === 'W') { w++; gross += t.r; }
    else if (t.outcome === 'L') { l++; lost += t.r; }
    else be++;
    if (t.r > best) best = t.r;
    if (t.r < worst) worst = t.r;
  }
  const n = list.length;
  return {
    n, w, l, be, net: Math.round(net * 1e6) / 1e6,
    avg: n ? net / n : 0,
    wrAll: n ? w / n * 100 : NaN,
    wrWL: (w + l) ? w / (w + l) * 100 : NaN,
    gross, lost, pf: lost < 0 ? Math.abs(gross / lost) : (gross > 0 ? Infinity : 0),
    best: n ? best : 0, worst: n ? worst : 0
  };
}
/* every month between the first and last trade, inclusive */
function monthKeys() {
  if (!S.trades.length) return [];
  const a = S.trades[0].date, b = S.trades[S.trades.length - 1].date;
  const out = []; const d = new Date(a.getFullYear(), a.getMonth(), 1);
  const end = new Date(b.getFullYear(), b.getMonth(), 1);
  while (d <= end) { out.push(mkey(d)); d.setMonth(d.getMonth() + 1); }
  return out;
}
const inMonth = (list, k) => list.filter(t => mkey(t.date) === k);
function groupBy(list, fn) {
  const m = new Map();
  for (const t of list) {
    const k = fn(t);
    const keys = Array.isArray(k) ? k : [k];
    for (const kk of keys) {
      if (kk == null || kk === '') continue;
      if (!m.has(kk)) m.set(kk, []);
      m.get(kk).push(t);
    }
  }
  return m;
}
function byDay(list) {
  const m = new Map();
  for (const t of list) { const k = dkey(t.date); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
  return m;
}
/* Monday-start weeks covering a whole month */
function weeksOfMonth(k) {
  const [y, m] = k.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(first.getTime());
  start.setDate(1 - dowIdx(first));
  const weeks = [];
  const last = new Date(y, m, 0);
  while (start <= last) {
    const days = [];
    for (let i = 0; i < 7; i++) { const d = new Date(start.getTime()); d.setDate(start.getDate() + i); days.push(d); }
    weeks.push(days);
    start.setDate(start.getDate() + 7);
  }
  return weeks;
}
function maxDrawdown(list) {
  let peak = 0, cum = 0, dd = 0;
  for (const t of list) { cum += t.r; if (cum > peak) peak = cum; dd = Math.min(dd, cum - peak); }
  return dd;
}
function streaks(list) {
  let cw = 0, cl = 0, bw = 0, bl = 0;
  for (const t of list) {
    if (t.outcome === 'W') { cw++; cl = 0; bw = Math.max(bw, cw); }
    else if (t.outcome === 'L') { cl++; cw = 0; bl = Math.max(bl, cl); }
  }
  return { win: bw, loss: bl };
}
/* =================================================================
   SHARED UI BUILDERS
   ================================================================= */
function card(label, value, opts = {}) {
  const tone = opts.tone || '';
  const vcls = opts.vcls || '';
  return `<div class="card${tone}">
    <div class="card-l">${esc(label)}</div>
    <div class="card-v ${vcls}${opts.small ? ' sm' : ''}">${value}</div>
    ${opts.sub ? `<div class="card-s">${opts.sub}</div>` : ''}
  </div>`;
}
function seg(name, items, active) {
  return `<div class="seg" data-seg="${name}">` + items.map(([v, l]) =>
    `<button data-v="${v}" class="${v === active ? 'on' : ''}">${esc(l)}</button>`).join('') + `</div>`;
}
function monthPills(active, keys) {
  return (keys || monthKeys()).map(k =>
    `<button class="pill${k === active ? ' on' : ''}" data-month="${k}">${MON[+k.split('-')[1] - 1]}</button>`).join('');
}
function wlBadges(s) {
  return `<span class="bdg w">${s.w}W</span><span class="bdg l">${s.l}L</span><span class="bdg b">${s.be}BE</span>`;
}
function wrCell(v) {
  const p = isFinite(v) ? clamp(v, 0, 100) : 0;
  const col = !isFinite(v) ? '#333' : v >= 50 ? 'var(--green)' : v >= 40 ? 'var(--amber)' : 'var(--red)';
  return `<span class="track"><i style="width:${p}%;background:${col}"></i></span>
    <span class="m ${wrCls(v)}">${pct(v)}</span>`;
}
function barRow(name, value, maxAbs, text, colour) {
  const w = maxAbs ? Math.abs(value) / maxAbs * 50 : 0;
  const pos = value >= 0;
  const col = colour || (pos ? 'var(--green)' : 'var(--red)');
  return `<div class="brow"><div class="bn" title="${esc(name)}">${esc(name)}</div>
    <div class="btrack"><div class="bmid" style="left:50%"></div>
    <i style="${pos ? 'left:50%' : `right:50%`};width:${w}%;background:${col};opacity:.8"></i></div>
    <div class="bval ${rCls(value)}">${text}</div></div>`;
}
function barRowSimple(name, value, max, text, colour) {
  const w = max ? clamp(value / max * 100, 0, 100) : 0;
  return `<div class="brow"><div class="bn" title="${esc(name)}">${esc(name)}</div>
    <div class="btrack"><i style="left:0;width:${w}%;background:${colour || 'var(--blue)'};opacity:.75"></i></div>
    <div class="bval dim-t">${text}</div></div>`;
}
function emptyBox(msg) { return `<div class="tw"><div class="empty">${esc(msg)}</div></div>`; }
function heatColour(v, maxAbs) {
  if (!maxAbs || Math.abs(v) < 0.005) return '#141414';
  const a = clamp(Math.abs(v) / maxAbs, 0.12, 1);
  return v > 0 ? `rgba(43,217,107,${(0.16 + a * 0.74).toFixed(3)})`
    : `rgba(240,74,68,${(0.16 + a * 0.74).toFixed(3)})`;
}
/* =================================================================
   VIEW: MONTHLY
   ================================================================= */
const scopeName = s => s === 'good' ? 'Good trades' : s === 'bad' ? 'Bad trades' : 'All trades';

function viewMonthly() {
  const sc = S.scope.monthly;
  const keys = monthKeys();
  const k = S.month && keys.includes(S.month) ? S.month : keys[keys.length - 1];
  const list = scoped(S.trades, sc);
  const cur = inMonth(list, k);
  const st = stats(cur);
  let h = `<h1>Monthly stats</h1>
  <div class="bar">${seg('monthly', [['good', 'Good trades'], ['all', 'All trades']], sc)}${monthPills(k, keys)}</div>
  <div class="lab">${esc(mlabel(k))} snapshot · ${esc(scopeName(sc))}</div>
  <div class="cards">
    ${card('Trades', st.n)}
    ${card('W/L/BE', `${st.w}·${st.l}·${st.be}`)}
    ${card('Win rate', pct(st.wrAll), { vcls: 'amber-t', sub: isFinite(st.wrWL) ? pct(st.wrWL) + ' W/L only' : '—' })}
    ${card('Net R', fmtR(st.net), { vcls: rCls(st.net), tone: cardTone(st.net) })}
    ${card('Avg R', fmtR(st.avg), { vcls: rCls(st.avg) })}
  </div>
  <div class="lab">All months</div>
  <div class="tw"><table><thead><tr>
    <th>Month</th><th>Trades</th><th>W / L / BE</th><th>Win rate (W/L)</th>
    <th class="r">Net R</th><th class="r">Avg R</th></tr></thead><tbody>`;
  const last = keys[keys.length - 1];
  for (const mk of keys) {
    const ms = stats(inMonth(list, mk));
    h += `<tr data-month="${mk}" style="cursor:pointer">
      <td class="nowrap"><b>${esc(mshort(mk))}</b>${mk === last ? '<span class="now">&#8592; now</span>' : ''}</td>
      <td class="m">${ms.n}</td>
      <td class="nowrap">${ms.n ? wlBadges(ms) : '<span class="dim-t m">—</span>'}</td>
      <td class="nowrap">${ms.n ? wrCell(ms.wrWL) : '<span class="dim-t m">—</span>'}</td>
      <td class="r m ${rCls(ms.net)}">${ms.n ? fmtR(ms.net) : '—'}</td>
      <td class="r m ${rCls(ms.avg)}">${ms.n ? fmtR(ms.avg) : '—'}</td></tr>`;
  }
  const tot = stats(list);
  h += `<tr class="sum"><td>Cumulative</td><td class="m">${tot.n}</td>
    <td class="nowrap">${wlBadges(tot)}</td><td class="m dim-t">—</td>
    <td class="r m ${rCls(tot.net)}">${fmtR(tot.net)}</td>
    <td class="r m ${rCls(tot.avg)}">${fmtR(tot.avg)}</td></tr>`;
  return h + '</tbody></table></div>';
}
/* =================================================================
   VIEW: LEDGER
   ================================================================= */
function dayCell(days, list, dim) {
  const dm = byDay(list);
  return days.map(d => {
    const t = dm.get(dkey(d)) || [];
    const wknd = dowIdx(d) >= 5;
    if (dim(d)) return `<div class="cell void${wknd ? ' wknd' : ''}"><div class="cd">${d.getDate()}</div></div>`;
    if (!t.length) return `<div class="cell${wknd ? ' wknd' : ''}"><div class="cd">${d.getDate()}</div></div>`;
    const net = sum(t.map(x => x.r));
    const dots = t.slice(0, 12).map(x =>
      `<i class="dot ${x.outcome === 'W' ? 'w' : x.outcome === 'L' ? 'l' : ''}"></i>`).join('');
    return `<div class="cell act" title="${esc(dkey(d))} · ${fmtR(net)} · ${t.length} trade${t.length > 1 ? 's' : ''}">
      <div class="cd">${d.getDate()}</div>
      <div class="cv ${rCls(net)}">${fmtR(net)}</div>
      <div class="cn">${t.length} trade${t.length > 1 ? 's' : ''}</div>
      <div class="dots">${dots}</div></div>`;
  }).join('');
}
function weekTotalCell(days, list, label) {
  const set = new Set(days.map(dkey));
  const t = list.filter(x => set.has(dkey(x.date)));
  const st = stats(t);
  return `<div class="cell tot">
    ${label ? `<div class="cd">${esc(label)}</div>` : ''}
    <div class="cv ${rCls(st.net)}">${fmtR(st.net, '0.00R')}</div>
    <div class="cn">${st.n} trade${st.n === 1 ? '' : 's'}</div>
    ${st.n ? `<div class="cwr">${isFinite(st.wrWL) ? Math.round(st.wrWL) + '% W/L' : '—'}</div>`
      : '<div class="cwr dim-t">—</div>'}</div>`;
}
function viewLedger() {
  const sc = S.scope.ledger;
  const keys = monthKeys();
  const k = S.month && keys.includes(S.month) ? S.month : keys[keys.length - 1];
  const all = inMonth(S.trades, k);
  const list = scoped(all, sc);
  const mm = +k.split('-')[1] - 1;
  const showWknd = all.some(t => dowIdx(t.date) >= 5);
  const nCols = showWknd ? 7 : 5;
  const weeks = weeksOfMonth(k);
  const st = stats(list);
  const dm = byDay(list);
  const dayNets = [...dm.values()].map(v => sum(v.map(x => x.r)));
  const gt = stats(all.filter(t => t.good)), bd = stats(all.filter(t => !t.good)), at = stats(all);
  let h = `<h1>Ledger &middot; ${esc(mlabel(k))}</h1>
  <div class="sub">Daily R breakdown by day</div>
  <div class="bar">${seg('ledger', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}
    ${monthPills(k, keys)}
    <button class="pill ico" data-step="-1" title="Previous month">&#8592;</button>
    <button class="pill ico" data-step="1" title="Next month">&#8594;</button></div>
  <div class="led"><div class="led-grid">
    <div class="wk-head" style="grid-template-columns:repeat(${nCols},1fr) 190px">
      ${DOW.slice(0, nCols).map(d => `<div>${d}</div>`).join('')}<div>Weekly total</div></div>
    <div class="grid" style="grid-template-columns:repeat(${nCols},1fr) 190px">`;
  for (const w of weeks) {
    h += dayCell(w.slice(0, nCols), list, d => d.getMonth() !== mm);
    h += weekTotalCell(w, list, '');
  }
  h += `</div></div>`;
  h += `<div class="aside">
    <div class="aside-l">${esc(mlabel(k))}</div>
    <div class="aside-l sm" style="margin-top:0;color:var(--text-2)">${esc(scopeName(sc))}</div>
    <div class="kv"><span>Net R</span><b class="${rCls(st.net)}">${fmtR(st.net)}</b></div>
    <div class="kv"><span>Trades</span><b>${st.n}</b></div>
    <div class="kv"><span>W/L/BE</span><b>${st.w}/${st.l}/${st.be}</b></div>
    <div class="kv"><span>WR (all)</span><b class="${wrCls(st.wrAll)}">${pct(st.wrAll)}</b></div>
    <div class="kv"><span>WR (W/L)</span><b class="${wrCls(st.wrWL)}">${pct(st.wrWL)}</b></div>
    <div class="kv"><span>Avg R</span><b class="${rCls(st.avg)}">${fmtR(st.avg)}</b></div>
    <div class="hr"></div>
    <div class="aside-l">Month totals</div>
    <div class="kv"><span>All trades</span><b>${at.n}</b></div>
    <div class="kv"><span>Good</span><b class="pos-t">${gt.n}</b></div>
    <div class="kv"><span>Bad</span><b class="neg-t">${bd.n}</b></div>
    <div class="kv"><span>All net R</span><b class="${rCls(at.net)}">${fmtR(at.net)}</b></div>
    <div class="hr"></div>
    <div class="kv"><span>Best day</span><b class="${rCls(Math.max(0, ...dayNets))}">${dayNets.length ? fmtR(Math.max(...dayNets)) : '—'}</b></div>
    <div class="kv"><span>Worst day</span><b class="${rCls(Math.min(0, ...dayNets))}">${dayNets.length ? fmtR(Math.min(...dayNets)) : '—'}</b></div>
    <div class="kv"><span>Active days</span><b>${dm.size}</b></div>
    <div class="hr"></div>
    <div class="kv"><span>Profit factor</span><b class="${st.pf >= 1 ? 'pos-t' : 'neg-t'}">${isFinite(st.pf) ? st.pf.toFixed(2) : st.pf ? '&#8734;' : '—'}</b></div>
    <div class="kv"><span>Best trade</span><b class="${rCls(st.best)}">${st.n ? fmtR(st.best) : '—'}</b></div>
    <div class="kv"><span>Worst trade</span><b class="${rCls(st.worst)}">${st.n ? fmtR(st.worst) : '—'}</b></div>
  </div></div>`;
  return h;
}

/* =================================================================
   VIEW: CALENDAR — every month stacked, Mon..Sun + weekly column
   ================================================================= */
function viewCalendar() {
  const sc = S.scope.ledger;
  const list = scoped(S.trades, sc);
  let h = `<h1>Calendar</h1><div class="sub">Every month at a glance &middot; dots are individual trades</div>
    <div class="bar">${seg('ledger', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}</div>`;
  const keys = monthKeys();
  if (!keys.length) return h + emptyBox('No trades loaded.');
  for (const k of keys) {
    const mm = +k.split('-')[1] - 1;
    const ms = stats(inMonth(list, k));
    h += `<div class="cal-m"><div class="cal-t">${esc(mlabel(k))}
      <span class="mono-sm" style="margin-left:12px">${ms.n} trades &middot;
      <span class="${rCls(ms.net)}">${fmtR(ms.net)}</span></span></div>
      <div class="wk-head" style="grid-template-columns:repeat(7,1fr) 200px">
        ${DOW.map(d => `<div>${d}</div>`).join('')}<div>Weekly</div></div>
      <div class="grid" style="grid-template-columns:repeat(7,1fr) 200px">`;
    for (const w of weeksOfMonth(k)) {
      h += dayCell(w, list, d => d.getMonth() !== mm);
      const lab = MON[w[0].getMonth()] + ' ' + w[0].getDate() + '–' + MON[w[4].getMonth()] + ' ' + w[4].getDate();
      h += weekTotalCell(w, list, lab);
    }
    h += `</div></div>`;
  }
  return h;
}
/* =================================================================
   VIEW: RR CHART — cumulative R equity curve with drag-to-analyse
   ================================================================= */
let RRGeo = null, RRDrag = null;

function curveOf(list, t0) {
  let c = 0; const pts = [{ t: t0, v: 0, tr: null }];
  for (const t of list) { c += t.r; pts.push({ t: t.date.getTime(), v: c, tr: t }); }
  return pts;
}
function viewRR() {
  const mode = S.rrMode;
  let h = `<h1>RR Equity Curve</h1>
  <div class="sub">Cumulative R over time &middot; click &amp; drag to analyse a range</div>
  <div class="bar">${seg('rr', [['good', 'Good trades'], ['all', 'All trades'], ['both', 'Both']], mode)}
    <span class="hint" id="rrHint">Drag on chart to select a period</span>
    ${S.range ? '<button class="pill" data-clear-range="1">Clear selection</button>' : ''}</div>
  <div class="chart-box" id="rrBox"><svg id="rrSvg"></svg><div class="tip" id="rrTip"></div></div>
  <div id="rrCards"></div>`;
  return h;
}
function rangeLabel() {
  if (!S.range) return 'Full period';
  const a = new Date(S.range[0]), b = new Date(S.range[1]);
  const f = d => MON[d.getMonth()] + ' ' + d.getDate() + ' ' + d.getFullYear();
  return f(a) + ' → ' + f(b);
}
function rrFiltered(list) {
  if (!S.range) return list;
  return list.filter(t => t.date.getTime() >= S.range[0] && t.date.getTime() <= S.range[1]);
}
function renderRRCards() {
  const box = $('#rrCards'); if (!box) return;
  const g = rrFiltered(S.trades.filter(t => t.good));
  const a = rrFiltered(S.trades);
  const gs = stats(g), as = stats(a);
  const blk = (name, s) => `
    ${card(name + ' · Net R', fmtR(s.net), { vcls: rCls(s.net), tone: cardTone(s.net), sub: s.n + ' trades' })}
    ${card(name + ' · Win rate', pct(s.wrAll), { vcls: 'amber-t', sub: `${s.w}W · ${s.l}L · ${s.be}BE` })}
    ${card(name + ' · Avg R', fmtR(s.avg), { vcls: rCls(s.avg), sub: isFinite(s.pf) ? 'PF ' + s.pf.toFixed(2) : 'PF ∞' })}`;
  box.innerHTML = `<div class="lab">${esc(rangeLabel())}</div>
    <div class="cards">${blk('Good trades', gs)}${blk('All trades', as)}</div>`;
  const hint = $('#rrHint');
  if (hint) hint.textContent = S.range ? `${a.length} trades in selection` : 'Drag on chart to select a period';
}
function drawRR() {
  const box = $('#rrBox'), svg = $('#rrSvg');
  if (!box || !svg || !S.trades.length) { if (svg) svg.innerHTML = ''; return; }
  const W = Math.max(560, box.clientWidth - 40), H = 420;
  const L = 62, R = 18, T = 18, B = 34;
  const pw = W - L - R, ph = H - T - B;
  const t0 = S.trades[0].date.getTime(), t1 = Math.max(t0 + 864e5, S.trades[S.trades.length - 1].date.getTime());
  const series = [];
  if (S.rrMode === 'good' || S.rrMode === 'both')
    series.push({ key: 'good', pts: curveOf(S.trades.filter(t => t.good), t0), col: 'var(--green)', dash: '', area: true });
  if (S.rrMode === 'all' || S.rrMode === 'both')
    series.push({ key: 'all', pts: curveOf(S.trades, t0), col: 'var(--red)', dash: S.rrMode === 'both' ? '5 4' : '', area: S.rrMode === 'all' });
  let lo = 0, hi = 0;
  for (const s of series) for (const p of s.pts) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
  const span = Math.max(1, hi - lo); lo -= span * 0.10; hi += span * 0.10;
  const x = t => L + (t - t0) / (t1 - t0) * pw;
  const y = v => T + (hi - v) / (hi - lo) * ph;
  RRGeo = { L, R, T, B, W, H, pw, ph, t0, t1, x, y, series };
  let g = `<defs><linearGradient id="gGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#2bd96b" stop-opacity=".26"/>
    <stop offset="100%" stop-color="#2bd96b" stop-opacity="0"/></linearGradient>
    <linearGradient id="rGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#f04a44" stop-opacity=".2"/>
    <stop offset="100%" stop-color="#f04a44" stop-opacity="0"/></linearGradient></defs>`;
  /* alternating month bands + x labels */
  const d = new Date(t0); d.setDate(1); d.setHours(0, 0, 0, 0);
  let i = 0, lastLabel = -999, xLabels = '';
  while (d.getTime() < t1) {
    const nx = new Date(d.getTime()); nx.setMonth(nx.getMonth() + 1);
    const a = clamp(x(Math.max(d.getTime(), t0)), L, L + pw);
    const b = clamp(x(Math.min(nx.getTime(), t1)), L, L + pw);
    if (i % 2 === 1 && b > a) g += `<rect class="band" x="${a.toFixed(1)}" y="${T}" width="${(b - a).toFixed(1)}" height="${ph}"/>`;
    const mid = (a + b) / 2;
    if (mid - lastLabel > 58 && b - a > 14) {
      xLabels += `<text class="ax" x="${mid.toFixed(1)}" y="${H - B + 20}" text-anchor="middle">${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</text>`;
      lastLabel = mid;
    }
    d.setMonth(d.getMonth() + 1); i++;
  }
  /* y gridlines + labels */
  for (let k = 0; k <= 4; k++) {
    const v = hi - (hi - lo) * k / 4, yy = y(v);
    g += `<line class="gl" x1="${L}" y1="${yy.toFixed(1)}" x2="${L + pw}" y2="${yy.toFixed(1)}"/>
      <text class="ax" x="${L - 12}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end">${fmtR1(v)}</text>`;
  }
  if (lo < 0 && hi > 0) g += `<line class="zl" x1="${L}" y1="${y(0).toFixed(1)}" x2="${L + pw}" y2="${y(0).toFixed(1)}"/>`;
  g += xLabels;
  /* series */
  for (const s of series) {
    if (s.pts.length < 2) continue;
    const dd = s.pts.map((p, j) => (j ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    if (s.area) {
      const base = y(clamp(0, lo, hi)).toFixed(1);
      g += `<path d="${dd} L${x(s.pts[s.pts.length - 1].t).toFixed(1)} ${base} L${x(s.pts[0].t).toFixed(1)} ${base} Z"
        fill="url(#${s.key === 'good' ? 'gGrad' : 'rGrad'})" stroke="none"/>`;
    }
    g += `<path d="${dd}" fill="none" stroke="${s.col}" stroke-width="1.9"
      stroke-linejoin="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
  }
  /* selection + crosshair + hit area */
  g += `<rect class="sel" id="rrSel" x="0" y="${T}" width="0" height="${ph}" style="display:none"/>
    <line class="cross" id="rrCross" x1="0" y1="${T}" x2="0" y2="${T + ph}" style="display:none"/>
    <rect class="hit" id="rrHit" x="${L}" y="${T}" width="${pw}" height="${ph}"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('height', H);
  svg.innerHTML = g;
  if (S.range) showSel(x(S.range[0]), x(S.range[1]));
  wireRR();
}
function showSel(a, b) {
  const el = $('#rrSel'); if (!el) return;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  el.setAttribute('x', lo.toFixed(1));
  el.setAttribute('width', Math.max(0, hi - lo).toFixed(1));
  el.style.display = '';
}
function wireRR() {
  const svg = $('#rrSvg'), hit = $('#rrHit'), tip = $('#rrTip'), cross = $('#rrCross');
  if (!svg || !hit || !RRGeo) return;
  const px = ev => {
    const r = svg.getBoundingClientRect();
    return clamp((ev.clientX - r.left) / r.width * RRGeo.W, RRGeo.L, RRGeo.L + RRGeo.pw);
  };
  const toT = p => RRGeo.t0 + (p - RRGeo.L) / RRGeo.pw * (RRGeo.t1 - RRGeo.t0);
  hit.addEventListener('mousedown', ev => { RRDrag = { a: px(ev) }; showSel(RRDrag.a, RRDrag.a); ev.preventDefault(); });
  hit.addEventListener('mousemove', ev => {
    const p = px(ev);
    if (RRDrag) { RRDrag.b = p; showSel(RRDrag.a, p); }
    if (cross) { cross.setAttribute('x1', p.toFixed(1)); cross.setAttribute('x2', p.toFixed(1)); cross.style.display = ''; }
    if (tip) {
      const t = toT(p); const rows = [];
      for (const s of RRGeo.series) {
        let last = s.pts[0];
        for (const q of s.pts) { if (q.t <= t) last = q; else break; }
        rows.push(`<span style="color:${s.key === 'good' ? '#2bd96b' : '#f04a44'}">${s.key === 'good' ? 'Good' : 'All'}</span> ${fmtR(last.v, '0.00R')}`);
      }
      const dt = new Date(t);
      tip.innerHTML = `<div style="color:#8a8a8a">${MON[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}</div>` + rows.join('<br>');
      tip.style.opacity = '1';
      const r = svg.getBoundingClientRect();
      const left = (p / RRGeo.W) * r.width;
      tip.style.left = clamp(left + 14, 8, r.width - 150) + 'px';
      tip.style.top = '26px';
    }
  });
  hit.addEventListener('mouseleave', () => {
    if (tip) tip.style.opacity = '0';
    if (cross) cross.style.display = 'none';
  });
  const finish = ev => {
    if (!RRDrag) return;
    const a = RRDrag.a, b = RRDrag.b == null ? a : RRDrag.b;
    RRDrag = null;
    if (Math.abs(b - a) < 6) {
      S.range = null;
      const el = $('#rrSel'); if (el) el.style.display = 'none';
    } else {
      S.range = [toT(Math.min(a, b)), toT(Math.max(a, b))];
      showSel(a, b);
    }
    renderRRCards();
    const bar = $('#rrHint');
    if (bar && bar.parentElement) {
      const btn = bar.parentElement.querySelector('[data-clear-range]');
      if (S.range && !btn) {
        const b2 = document.createElement('button');
        b2.className = 'pill'; b2.dataset.clearRange = '1'; b2.textContent = 'Clear selection';
        bar.parentElement.appendChild(b2);
      } else if (!S.range && btn) btn.remove();
    }
  };
  window.addEventListener('mouseup', finish);
  hit.addEventListener('mouseup', finish);
}

/* =================================================================
   VIEW: ANALYSIS
   ================================================================= */
function breakdownTable(map, title, keyLabel) {
  const rows = [...map.entries()].map(([k, v]) => ({ k, s: stats(v) }))
    .sort((a, b) => b.s.net - a.s.net);
  if (!rows.length) return `<div class="box"><div class="box-t">${esc(title)}</div>
    <div class="box-s">Nothing recorded for this field.</div></div>`;
  let h = `<div class="box p0"><div style="padding:20px 22px 0"><div class="box-t">${esc(title)}</div>
    <div class="box-s">${rows.length} distinct value${rows.length > 1 ? 's' : ''}</div></div>
    <table><thead><tr><th>${esc(keyLabel)}</th><th class="r">N</th><th>W/L/BE</th>
    <th class="r">WR</th><th class="r">Net R</th><th class="r">Avg R</th></tr></thead><tbody>`;
  for (const { k, s } of rows) {
    h += `<tr><td>${esc(k)}</td><td class="r m">${s.n}</td>
      <td class="nowrap">${wlBadges(s)}</td>
      <td class="r m ${wrCls(s.wrWL)}">${pct(s.wrWL, 0)}</td>
      <td class="r m ${rCls(s.net)}">${fmtR(s.net)}</td>
      <td class="r m ${rCls(s.avg)}">${fmtR(s.avg)}</td></tr>`;
  }
  return h + '</tbody></table></div>';
}
function histogramBox(list) {
  if (!list.length) return '';
  const step = 0.5;
  const lo = Math.floor(Math.min(...list.map(t => t.r)) / step) * step;
  const hi = Math.ceil(Math.max(...list.map(t => t.r)) / step) * step;
  const buckets = new Map();
  for (let v = lo; v < hi + 1e-9; v += step) buckets.set(Math.round(v * 100) / 100, 0);
  for (const t of list) {
    const b = Math.round(clamp(Math.floor(t.r / step) * step, lo, hi) * 100) / 100;
    buckets.set(b, (buckets.get(b) || 0) + 1);
  }
  const max = Math.max(...buckets.values());
  let h = `<div class="box"><div class="box-t">R distribution</div>
    <div class="box-s">How results cluster, in 0.5R buckets</div>
    <div style="display:flex;align-items:flex-end;gap:3px;height:180px">`;
  for (const [b, n] of buckets) {
    const pctH = max ? Math.max(n ? 3 : 0, n / max * 100) : 0;
    const col = b >= 0 ? 'rgba(43,217,107,.55)' : 'rgba(240,74,68,.55)';
    h += `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%"
      title="${b.toFixed(1)}R to ${(b + step).toFixed(1)}R · ${n} trade${n === 1 ? '' : 's'}">
      <div style="height:${pctH}%;background:${col};border-radius:3px 3px 0 0;border-top:1px solid ${b >= 0 ? '#2bd96b' : '#f04a44'}"></div></div>`;
  }
  h += `</div><div style="display:flex;justify-content:space-between;margin-top:8px" class="mono-sm">
    <span>${fmtR1(lo)}</span><span>0R</span><span>${fmtR1(hi)}</span></div></div>`;
  return h;
}
function viewAnalysis() {
  const sc = S.scope.analysis;
  const list = scoped(S.trades, sc);
  const good = S.trades.filter(t => t.good), bad = S.trades.filter(t => !t.good);
  const gs = stats(good), bs = stats(bad);
  let h = `<h1>Analysis</h1><div class="sub">What is actually making and losing the R</div>
    <div class="bar">${seg('analysis', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}</div>
    <div class="lab">Discipline split</div>
    <div class="cards">
      ${card('Good trades', gs.n, { sub: fmtR(gs.net) + ' net' })}
      ${card('Bad trades', bs.n, { sub: fmtR(bs.net) + ' net' })}
      ${card('Good · net R', fmtR(gs.net), { vcls: rCls(gs.net), tone: cardTone(gs.net), sub: 'avg ' + fmtR(gs.avg) })}
      ${card('Bad · net R', fmtR(bs.net), { vcls: rCls(bs.net), tone: cardTone(bs.net), sub: 'avg ' + fmtR(bs.avg) })}
      ${card('Cost of bad trades', fmtR(-bs.net), { vcls: rCls(-bs.net), sub: bs.n ? pct(bs.n / S.trades.length * 100) + ' of trades' : '—' })}
      ${card('Good win rate', pct(gs.wrWL), { vcls: 'amber-t', sub: 'W/L basis' })}
    </div>
    <div class="lab">${esc(scopeName(sc))} &middot; breakdowns</div>
    <div class="grid2 wide">
      ${breakdownTable(groupBy(list, t => t.setup || '—'), 'By setup', 'Setup')}
      ${histogramBox(list)}
    </div>
    <div class="lab">Mistakes &amp; tags</div>
    <div class="grid2 wide">
      ${breakdownTable(groupBy(list, t => t.mistakes.length ? t.mistakes : ['No mistake logged']), 'By mistake', 'Mistake')}
      ${breakdownTable(groupBy(list, t => t.tags.length ? t.tags : ['Untagged']), 'By tag', 'Tag')}
    </div>`;
  return h;
}
/* =================================================================
   VIEW: PERFORMANCE
   ================================================================= */
function viewPerformance() {
  const sc = S.scope.performance;
  const list = scoped(S.trades, sc);
  const st = stats(list);
  const sk = streaks(list);
  const dd = maxDrawdown(list);
  const dayMap = byDay(list);
  const dayNets = [...dayMap.values()].map(v => sum(v.map(x => x.r)));
  const greenDays = dayNets.filter(v => v > 0.005).length;
  const byDow = new Map(DOW.map(d => [d, []]));
  for (const t of list) byDow.get(DOW[dowIdx(t.date)]).push(t);
  const dowStats = [...byDow.entries()].map(([k, v]) => ({ k, s: stats(v) }));
  const maxDow = Math.max(0.01, ...dowStats.map(x => Math.abs(x.s.net)));
  const dirStats = [...groupBy(list, t => t.direction || '—').entries()].map(([k, v]) => ({ k, s: stats(v) }));
  const maxDir = Math.max(0.01, ...dirStats.map(x => Math.abs(x.s.net)));
  let h = `<h1>Performance</h1><div class="sub">Edge quality, consistency and where the R comes from</div>
    <div class="bar">${seg('performance', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}</div>
    <div class="lab">${esc(scopeName(sc))} &middot; full period</div>
    <div class="cards">
      ${card('Net R', fmtR(st.net), { vcls: rCls(st.net), tone: cardTone(st.net), sub: st.n + ' trades' })}
      ${card('Expectancy', fmtR(st.avg), { vcls: rCls(st.avg), sub: 'per trade' })}
      ${card('Profit factor', isFinite(st.pf) ? st.pf.toFixed(2) : (st.pf ? '∞' : '—'), { vcls: st.pf >= 1 ? 'pos-t' : 'neg-t', sub: `${fmtR(st.gross)} / ${fmtR(st.lost)}` })}
      ${card('Max drawdown', fmtR(dd), { vcls: rCls(dd), sub: 'peak to trough' })}
      ${card('Best trade', fmtR(st.best), { vcls: rCls(st.best), sub: 'worst ' + fmtR(st.worst) })}
      ${card('Win streak', sk.win, { vcls: 'pos-t', sub: 'loss streak ' + sk.loss })}
    </div>
    <div class="lab">Daily consistency</div>
    <div class="cards">
      ${card('Active days', dayMap.size, { sub: greenDays + ' green days' })}
      ${card('Green day rate', pct(dayMap.size ? greenDays / dayMap.size * 100 : NaN), { vcls: 'amber-t' })}
      ${card('Avg day', fmtR(dayNets.length ? sum(dayNets) / dayNets.length : 0), { vcls: rCls(dayNets.length ? sum(dayNets) / dayNets.length : 0) })}
      ${card('Best day', fmtR(dayNets.length ? Math.max(...dayNets) : 0), { vcls: 'pos-t' })}
      ${card('Worst day', fmtR(dayNets.length ? Math.min(...dayNets) : 0), { vcls: 'neg-t' })}
      ${card('Trades / active day', dayMap.size ? (st.n / dayMap.size).toFixed(1) : '—', { vcls: 'dim-t' })}
    </div>
    <div class="lab">Where the R comes from</div>
    <div class="grid2">
      <div class="box"><div class="box-t">By weekday</div><div class="box-s">Net R per day of week</div>
        <div class="bars">${dowStats.map(({ k, s }) => barRow(k, s.net, maxDow, `${fmtR(s.net)} · ${s.n}`)).join('')}</div></div>
      <div class="box"><div class="box-t">By direction</div><div class="box-s">Long versus short bias</div>
        <div class="bars">${dirStats.map(({ k, s }) => barRow(k, s.net, maxDir, `${fmtR(s.net)} · ${s.n}`)).join('')}</div></div>
    </div>
    <div class="lab">By instrument</div>
    ${breakdownTable(groupBy(list, t => t.symbol || '—'), 'Instruments', 'Symbol')}`;
  return h;
}
/* =================================================================
   VIEW: SESSIONS
   ================================================================= */
function viewSessions() {
  const sc = S.scope.sessions;
  const list = scoped(S.trades, sc);
  const map = groupBy(list, t => t.session || '—');
  const rows = [...map.entries()].map(([k, v]) => ({ k, s: stats(v) })).sort((a, b) => b.s.net - a.s.net);
  const maxNet = Math.max(0.01, ...rows.map(r => Math.abs(r.s.net)));
  const hasTime = list.some(t => t.hasTime);
  const hourMap = new Map();
  for (const t of list) { const hh = t.date.getHours(); if (!hourMap.has(hh)) hourMap.set(hh, []); hourMap.get(hh).push(t); }
  const hours = [...hourMap.keys()].sort((a, b) => a - b);
  const maxHour = Math.max(0.01, ...hours.map(hh => Math.abs(stats(hourMap.get(hh)).net)));
  let h = `<h1>Sessions</h1><div class="sub">Which part of the day is paying, and which is not</div>
    <div class="bar">${seg('sessions', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}</div>
    <div class="lab">${esc(scopeName(sc))} &middot; per session</div>
    <div class="cards">${rows.slice(0, 6).map(({ k, s }) =>
    card(k, fmtR(s.net), { vcls: rCls(s.net), tone: cardTone(s.net), small: true, sub: `${s.n} trades · ${pct(s.wrWL, 0)} W/L` })).join('') || emptyBox('No session field found.')}</div>
    <div class="lab">Session detail</div>
    ${breakdownTable(map, 'By session', 'Session')}
    <div class="lab">Net R by session</div>
    <div class="box"><div class="bars">${rows.map(({ k, s }) =>
      barRow(k, s.net, maxNet, `${fmtR(s.net)} · ${s.n}`)).join('') || '<div class="empty">—</div>'}</div></div>`;
  if (hasTime && hours.length) {
    h += `<div class="lab">By hour of day</div>
      <div class="box"><div class="box-t">Entry hour</div><div class="box-s">Local clock time on the export</div>
      <div class="bars">${hours.map(hh => {
      const s = stats(hourMap.get(hh));
      return barRow(pad(hh) + ':00', s.net, maxHour, `${fmtR(s.net)} · ${s.n}`);
    }).join('')}</div></div>`;
  }
  return h;
}

/* =================================================================
   VIEW: HEATMAP
   ================================================================= */
function viewHeatmap() {
  const sc = S.scope.heatmap;
  const list = scoped(S.trades, sc);
  let h = `<h1>Heatmap</h1><div class="sub">Every trading day coloured by net R</div>
    <div class="bar">${seg('heatmap', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}</div>`;
  if (!list.length) return h + emptyBox('No trades in this selection.');
  const dm = byDay(list);
  const nets = new Map(); let maxAbs = 0;
  for (const [k, v] of dm) { const n = sum(v.map(x => x.r)); nets.set(k, n); maxAbs = Math.max(maxAbs, Math.abs(n)); }
  const first = S.trades[0].date, last = S.trades[S.trades.length - 1].date;
  const start = new Date(first.getFullYear(), first.getMonth(), first.getDate());
  start.setDate(start.getDate() - dowIdx(start));
  const cols = [];
  for (let d = new Date(start.getTime()); d <= last; d.setDate(d.getDate() + 7)) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const dd = new Date(d.getTime()); dd.setDate(d.getDate() + i);
      week.push(dd);
    }
    cols.push(week);
  }
  let months = '', cells = '', lastMon = -1;
  for (const week of cols) {
    const m = week[0].getMonth();
    months += `<div class="hm-mon" style="width:13px">${m !== lastMon ? MON[m] : ''}</div>`;
    if (m !== lastMon) lastMon = m;
    let col = '';
    for (const d of week) {
      const inRange = d >= start && d <= last;
      if (!inRange) { col += `<div class="hm-c off"></div>`; continue; }
      const k = dkey(d);
      const n = nets.get(k);
      const t = dm.get(k) || [];
      col += `<div class="hm-c" style="background:${heatColour(n || 0, maxAbs)}"
        title="${k} · ${n == null ? 'no trades' : fmtR(n) + ' · ' + t.length + ' trade' + (t.length > 1 ? 's' : '')}"></div>`;
    }
    cells += `<div class="hm-col">${col}</div>`;
  }
  h += `<div class="lab">${esc(scopeName(sc))} &middot; daily net R</div>
    <div class="box"><div class="hm-wrap">
      <div class="hm-lab">${DOW.map((d, i) => `<div>${i % 2 === 0 ? d : ''}</div>`).join('')}</div>
      <div><div class="hm" style="margin-bottom:3px">${months.replace(/hm-mon/g, 'hm-mon')}</div>
      <div class="hm">${cells}</div></div>
    </div>
    <div class="legend"><span>Losing</span>
      ${[-1, -0.6, -0.25, 0, 0.25, 0.6, 1].map(f => `<i style="background:${heatColour(f * maxAbs, maxAbs)}"></i>`).join('')}
      <span>Winning</span><span style="margin-left:14px">scale ±${maxAbs.toFixed(2)}R</span></div></div>`;
  /* weekday x month matrix */
  const keys = monthKeys();
  const cellsMx = [];
  let mxMax = 0;
  for (const dw of DOW) for (const mk of keys) {
    const v = sum(list.filter(t => DOW[dowIdx(t.date)] === dw && mkey(t.date) === mk).map(t => t.r));
    cellsMx.push(v); mxMax = Math.max(mxMax, Math.abs(v));
  }
  h += `<div class="lab">Weekday &times; month</div><div class="box scroll-x">
    <div class="mx" style="grid-template-columns:46px repeat(${keys.length}, minmax(64px,1fr))">
      <div></div>${keys.map(k => `<div class="mx-h">${mshort(k)}</div>`).join('')}`;
  DOW.forEach((dw, i) => {
    h += `<div class="mx-r">${dw}</div>`;
    keys.forEach((mk, j) => {
      const v = cellsMx[i * keys.length + j];
      h += `<div class="mx-c" style="background:${heatColour(v, mxMax)};border-color:transparent"
        title="${dw} · ${mlabel(mk)}">${Math.abs(v) < 0.005 ? '·' : fmtR1(v)}</div>`;
    });
  });
  return h + '</div></div>';
}
/* =================================================================
   VIEW: PROJECTION
   ================================================================= */
function projDefaults() {
  const keys = monthKeys();
  const all = stats(S.trades), good = stats(S.trades.filter(t => t.good));
  const perMonth = keys.length ? S.trades.length / keys.length : 20;
  return {
    basis: 'all', balance: 10000, risk: 1, tpm: Math.max(1, Math.round(perMonth)),
    months: 12, compound: true,
    avgAll: all.avg, avgGood: good.avg,
    wrAll: all.wrAll, wrGood: good.wrAll
  };
}
function projectionRows(p) {
  const num = (v, d = 0) => (isFinite(+v) ? +v : d);
  const avg = num(p.basis === 'good' ? p.avgGood : p.avgAll);
  p.balance = clamp(num(p.balance), 0, 1e12);
  p.risk = clamp(num(p.risk), 0, 100);
  const perTrade = p.risk / 100 * avg;
  const months = clamp(Math.round(num(p.months)) || 1, 1, 120);
  p.tpm = clamp(Math.round(num(p.tpm)) || 1, 1, 1000);
  const rows = []; let bal = p.balance, cumR = 0;
  for (let m = 1; m <= months; m++) {
    const prev = bal;
    if (p.compound) bal = bal * Math.pow(1 + perTrade, p.tpm);
    else bal = bal + p.balance * perTrade * p.tpm;
    cumR += avg * p.tpm;
    rows.push({ m, prev, bal, gain: bal - prev, cumR });
  }
  return { rows, avg, perTrade };
}
function renderProjOut() {
  const box = $('#projOut'); if (!box) return;
  const p = S.proj;
  const { rows, avg } = projectionRows(p);
  const end = rows.length ? rows[rows.length - 1].bal : p.balance;
  const totalR = rows.length ? rows[rows.length - 1].cumR : 0;
  const growth = p.balance ? (end / p.balance - 1) * 100 : 0;
  const W = 100, pts = rows.map((r, i) => ({ x: i / Math.max(1, rows.length - 1), y: r.bal }));
  const ys = [p.balance, ...pts.map(q => q.y)];
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const sp = Math.max(1e-6, hi - lo);
  const path = [{ x: 0, y: p.balance }, ...pts].map((q, i) =>
    (i ? 'L' : 'M') + (q.x * W).toFixed(2) + ' ' + (100 - (q.y - lo) / sp * 92 - 4).toFixed(2)).join(' ');
  let h = `<div class="lab">Projected outcome</div><div class="cards">
    ${card('Ending balance', money(end), { vcls: rCls(end - p.balance), tone: cardTone(end - p.balance), small: true, sub: rows.length + ' months' })}
    ${card('Total growth', (growth >= 0 ? '+' : '') + growth.toFixed(1) + '%', { vcls: rCls(growth), small: true })}
    ${card('R accumulated', fmtR(totalR), { vcls: rCls(totalR), small: true, sub: p.tpm * rows.length + ' trades' })}
    ${card('Expectancy used', fmtR(avg), { vcls: rCls(avg), small: true, sub: p.basis === 'good' ? 'good trades' : 'all trades' })}
    ${card('Per-trade move', (p.risk / 100 * avg * 100).toFixed(2) + '%', { vcls: rCls(avg), small: true, sub: p.risk + '% risk' })}
    ${card('Win rate assumed', pct(p.basis === 'good' ? p.wrGood : p.wrAll), { vcls: 'amber-t', small: true, sub: 'historic' })}
  </div>
  <div class="lab">Balance curve</div>
  <div class="box"><svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:200px;display:block">
    <path d="${path}" fill="none" stroke="${end >= p.balance ? '#2bd96b' : '#f04a44'}" stroke-width="0.6" vector-effect="non-scaling-stroke"/>
  </svg><div class="mono-sm" style="display:flex;justify-content:space-between;margin-top:8px">
    <span>${money(p.balance)}</span><span>${money(end)}</span></div></div>
  <div class="lab">Month by month</div><div class="tw"><table><thead><tr>
    <th>Month</th><th class="r">Start</th><th class="r">Gain</th><th class="r">End</th>
    <th class="r">Cum R</th></tr></thead><tbody>`;
  for (const r of rows) {
    h += `<tr><td class="m">${r.m}</td><td class="r m dim-t">${money(r.prev)}</td>
      <td class="r m ${rCls(r.gain)}">${(r.gain >= 0 ? '+' : '-') + money(Math.abs(r.gain)).replace('-', '')}</td>
      <td class="r m">${money(r.bal)}</td><td class="r m ${rCls(r.cumR)}">${fmtR(r.cumR)}</td></tr>`;
  }
  box.innerHTML = h + '</tbody></table></div>';
}
function viewProjection() {
  if (!S.proj) S.proj = projDefaults();
  else Object.assign(S.proj, {
    avgAll: stats(S.trades).avg, avgGood: stats(S.trades.filter(t => t.good)).avg,
    wrAll: stats(S.trades).wrAll, wrGood: stats(S.trades.filter(t => t.good)).wrAll
  });
  const p = S.proj;
  return `<h1>Projection</h1>
  <div class="sub">Forward model built from your own expectancy &middot; not a promise</div>
  <div class="bar">${seg('proj', [['good', 'Good trades basis'], ['all', 'All trades basis']], p.basis)}</div>
  <div class="grid2 wide" style="margin-top:22px">
    <div id="projOut"></div>
    <div class="box">
      <div class="box-t">Assumptions</div><div class="box-s">Edit anything; the model updates live</div>
      <div class="field"><label>Starting balance</label>
        <input type="number" id="pBal" value="${p.balance}" min="0" step="500"></div>
      <div class="field"><label>Risk per trade (%)</label>
        <input type="number" id="pRisk" value="${p.risk}" min="0.1" max="10" step="0.25"></div>
      <div class="field"><label>Trades per month</label>
        <input type="number" id="pTpm" value="${p.tpm}" min="1" max="500" step="1"></div>
      <div class="field"><label>Months to project</label>
        <input type="number" id="pMon" value="${p.months}" min="1" max="60" step="1"></div>
      <div class="field"><label>Position sizing</label>
        <select id="pComp">
          <option value="1"${p.compound ? ' selected' : ''}>Compounding (risk % of current balance)</option>
          <option value="0"${!p.compound ? ' selected' : ''}>Fixed (risk % of starting balance)</option>
        </select></div>
      <div class="hr"></div>
      <div class="kv"><span>Historic avg R (all)</span><b class="${rCls(p.avgAll)}">${fmtR(p.avgAll)}</b></div>
      <div class="kv"><span>Historic avg R (good)</span><b class="${rCls(p.avgGood)}">${fmtR(p.avgGood)}</b></div>
      <div class="kv"><span>Trades on record</span><b>${S.trades.length}</b></div>
      <div class="kv"><span>Months on record</span><b>${monthKeys().length}</b></div>
    </div>
  </div>`;
}
function wireProjection() {
  const p = S.proj; if (!p) return;
  const bind = (id, key, num) => {
    const el = $(id); if (!el) return;
    el.addEventListener('input', () => {
      const v = num ? parseFloat(el.value) : el.value;
      p[key] = num ? (isFinite(v) ? v : 0) : v;
      renderProjOut();
    });
  };
  bind('#pBal', 'balance', true); bind('#pRisk', 'risk', true);
  bind('#pTpm', 'tpm', true); bind('#pMon', 'months', true);
  const c = $('#pComp');
  if (c) c.addEventListener('change', () => { p.compound = c.value === '1'; renderProjOut(); });
  renderProjOut();
}
/* =================================================================
   VIEW: TRADES — raw searchable ledger
   ================================================================= */
const TRADE_COLS = [
  ['date', 'Date', t => t.date.getTime()],
  ['symbol', 'Symbol', t => t.symbol],
  ['direction', 'Dir', t => t.direction],
  ['session', 'Session', t => t.session],
  ['setup', 'Setup', t => t.setup],
  ['grade', 'Grade', t => t.grade],
  ['r', 'R', t => t.r],
  ['outcome', 'Result', t => ({ W: 0, BE: 1, L: 2 }[t.outcome])],
  ['good', 'Quality', t => (t.good ? 0 : 1)],
  ['mistakes', 'Mistakes / tags', t => t.mistakes.join(',')]
];
function viewTrades() {
  const sc = S.scope.trades;
  let list = scoped(S.trades, sc);
  if (S.tradeMonth !== 'all') list = list.filter(t => mkey(t.date) === S.tradeMonth);
  const q = S.q.trim().toLowerCase();
  if (q) list = list.filter(t => [t.symbol, t.direction, t.session, t.setup, t.notes,
    t.mistakes.join(' '), t.tags.join(' '), dkey(t.date), t.outcome].join(' ').toLowerCase().includes(q));
  const col = TRADE_COLS.find(c => c[0] === S.sort.key) || TRADE_COLS[0];
  list = list.slice().sort((a, b) => {
    const va = col[2](a), vb = col[2](b);
    if (va < vb) return -S.sort.dir; if (va > vb) return S.sort.dir; return a.date - b.date;
  });
  const st = stats(list);
  const keys = monthKeys();
  let h = `<h1>Trades</h1><div class="sub">Every row from the export, exactly as parsed</div>
  <div class="bar">${seg('trades', [['good', 'Good trades'], ['bad', 'Bad trades'], ['all', 'All trades']], sc)}
    <select id="tMonth" style="width:auto;min-width:150px">
      <option value="all"${S.tradeMonth === 'all' ? ' selected' : ''}>All months</option>
      ${keys.map(k => `<option value="${k}"${S.tradeMonth === k ? ' selected' : ''}>${mlabel(k)}</option>`).join('')}
    </select>
    <input type="text" id="tQ" placeholder="Search symbol, setup, session, mistake…" value="${esc(S.q)}" style="width:280px">
    <span class="spacer"></span>
    <span class="hint">${st.n} rows · <span class="${rCls(st.net)}">${fmtR(st.net)}</span> · ${pct(st.wrWL, 0)} W/L</span>
  </div>
  <div class="tw" style="margin-top:22px"><table><thead><tr>`;
  for (const [k, label] of TRADE_COLS) {
    const on = S.sort.key === k;
    h += `<th class="sortable${k === 'r' ? ' r' : ''}" data-sort="${k}">${esc(label)}${on ? (S.sort.dir === 1 ? ' ↑' : ' ↓') : ''}</th>`;
  }
  h += `</tr></thead><tbody>`;
  if (!list.length) h += `<tr><td colspan="10"><div class="empty">No trades match this filter.</div></td></tr>`;
  for (const t of list) {
    const tm = t.hasTime ? ' ' + pad(t.date.getHours()) + ':' + pad(t.date.getMinutes()) : '';
    h += `<tr><td class="m nowrap">${dkey(t.date)}<span class="dim-t">${tm}</span></td>
      <td class="m">${esc(t.symbol)}</td><td>${esc(t.direction)}</td>
      <td class="dim-t">${esc(t.session)}</td><td>${esc(t.setup)}</td>
      <td class="dim-t">${esc(t.grade || '—')}</td>
      <td class="r m ${rCls(t.r)}">${fmtR(t.r)}</td>
      <td><span class="bdg ${t.outcome === 'W' ? 'w' : t.outcome === 'L' ? 'l' : 'b'}">${t.outcome}</span></td>
      <td><span class="q ${t.good ? 'g' : 'b'}">${t.good ? 'Good' : 'Bad'}</span></td>
      <td>${t.mistakes.map(m => `<span class="tag bad">${esc(m)}</span>`).join('')}
          ${t.tags.map(m => `<span class="tag">${esc(m)}</span>`).join('')}</td></tr>`;
  }
  return h + '</tbody></table></div>';
}
/* =================================================================
   SHELL — nav, router, wiring
   ================================================================= */
function sourceLabel() {
  if (!S.trades.length) return 'no data loaded';
  const cls = uniq(S.trades.map(t => t.tclass)).filter(s => s && s !== '—');
  const syms = uniq(S.trades.map(t => t.symbol)).filter(s => s && s !== '—');
  const idxLike = /NAS|US30|SPX|SP500|GER|DAX|UK1|FTSE|DJI|NDX|NIK|JP225|ES|NQ|YM|INDEX|IND/i;
  const what = cls.length === 1 ? cls[0].charAt(0).toUpperCase() + cls[0].slice(1)
    : cls.length > 1 ? cls.length + ' classes'
      : !syms.length ? 'trades'
        : syms.length === 1 ? syms[0].toLowerCase()
          : syms.every(s => idxLike.test(s)) ? 'indices'
            : syms.length + ' symbols';
  const yrs = uniq(S.trades.map(t => t.date.getFullYear())).sort();
  return what + ' · ' + (yrs.length === 1 ? yrs[0] : yrs[0] + '–' + yrs[yrs.length - 1]);
}
function renderNav() {
  const nav = $('#nav');
  let h = '', group = '';
  for (const v of VIEWS) {
    if (v.group !== group) { group = v.group; h += `<div class="nav-lab">${esc(group)}</div>`; }
    h += `<div class="nav-i${S.view === v.id ? ' on' : ''}" data-view="${v.id}">
      <svg viewBox="0 0 20 20">${ICONS[v.id]}</svg><span>${esc(v.label)}</span></div>`;
  }
  nav.innerHTML = h;
}
function renderSide() {
  $('#sideSub').textContent = sourceLabel();
  const note = $('#dropNote');
  note.textContent = S.loadNote;
  note.className = 'drop-note ' + (S.loadNote.startsWith('!') ? 'err' : 'ok');
  const keys = monthKeys();
  const span = keys.length ? MON[+keys[0].split('-')[1] - 1] + '–' + MON[+keys[keys.length - 1].split('-')[1] - 1] : '—';
  $('#foot').innerHTML = S.trades.length
    ? `${S.trades.length} trades &middot; ${span}<br>${S.source === 'demo'
      ? 'sample data' : 'your export'} &middot; <a data-act="reset">${S.source === 'demo' ? 'clear' : 'load sample'}</a>`
    : `<a data-act="reset">load sample data</a>`;
}
const VIEW_FN = {
  ledger: viewLedger, monthly: viewMonthly, calendar: viewCalendar, rr: viewRR,
  analysis: viewAnalysis, performance: viewPerformance, sessions: viewSessions,
  heatmap: viewHeatmap, projection: viewProjection, trades: viewTrades
};
function render() {
  renderNav(); renderSide();
  const m = $('#main');
  if (!S.trades.length) {
    m.innerHTML = `<h1>Trading Journal</h1>
      <div class="sub">Drop a Notion markdown export (or a CSV) into the panel on the left to begin.</div>
      <div class="lab">What it reads</div>
      <div class="box" style="max-width:720px">
        <div class="box-t">Accepted shapes</div>
        <div class="box-s">All parsing happens in this page — nothing is uploaded.</div>
        <div class="kv"><span>Notion database → Markdown</span><b class="pos-t">table rows</b></div>
        <div class="kv"><span>Notion pages → Markdown</span><b class="pos-t">Property: value</b></div>
        <div class="kv"><span>CSV / TSV export</span><b class="pos-t">header row</b></div>
        <div class="hr"></div>
        <div class="kv"><span>Needed columns</span><b>Date, R</b></div>
        <div class="kv"><span>Used if present</span><b>Outcome, Symbol</b></div>
        <div class="kv"><span></span><b>Direction, Session</b></div>
        <div class="kv"><span></span><b>Setup, Mistakes, Tags</b></div>
      </div>`;
    return;
  }
  m.innerHTML = (VIEW_FN[S.view] || viewMonthly)();
  if (S.view === 'rr') { drawRR(); renderRRCards(); }
  if (S.view === 'projection') wireProjection();
  if (S.view === 'trades') wireTrades();
}
function setSeg(name, v) {
  if (name === 'rr') { S.rrMode = v; }
  else if (name === 'proj') { if (S.proj) S.proj.basis = v; }
  else if (name in S.scope) { S.scope[name] = v; }
  render();
}
function stepMonth(delta) {
  const keys = monthKeys();
  if (!keys.length) return;
  const cur = S.month && keys.includes(S.month) ? keys.indexOf(S.month) : keys.length - 1;
  S.month = keys[clamp(cur + delta, 0, keys.length - 1)];
  render();
}
function wireTrades() {
  const q = $('#tQ');
  if (q) q.addEventListener('input', () => {
    S.q = q.value;
    const pos = q.selectionStart;
    render();
    const nq = $('#tQ');
    if (nq) { nq.focus(); nq.setSelectionRange(pos, pos); }
  });
  const mo = $('#tMonth');
  if (mo) mo.addEventListener('change', () => { S.tradeMonth = mo.value; render(); });
}
document.addEventListener('click', ev => {
  const nav = ev.target.closest('.nav-i');
  if (nav) { S.view = nav.dataset.view; S.range = null; $('#main').scrollTop = 0; render(); return; }
  const segBtn = ev.target.closest('.seg button');
  if (segBtn) { setSeg(segBtn.closest('.seg').dataset.seg, segBtn.dataset.v); return; }
  const pill = ev.target.closest('button.pill[data-month]');
  if (pill) { S.month = pill.dataset.month; render(); return; }
  const step = ev.target.closest('[data-step]');
  if (step) { stepMonth(+step.dataset.step); return; }
  const row = ev.target.closest('tr[data-month]');
  if (row) { S.month = row.dataset.month; S.view = 'ledger'; render(); return; }
  const sortTh = ev.target.closest('th[data-sort]');
  if (sortTh) {
    const k = sortTh.dataset.sort;
    if (S.sort.key === k) S.sort.dir *= -1; else S.sort = { key: k, dir: k === 'date' ? -1 : 1 };
    render(); return;
  }
  if (ev.target.closest('[data-clear-range]')) { S.range = null; render(); return; }
  const act = ev.target.closest('[data-act="reset"]');
  if (act) {
    if (S.source === 'demo') { S.trades = []; S.source = 'none'; S.loadNote = ''; }
    else { S.trades = buildDemo(); S.source = 'demo'; S.loadNote = '✓ sample data'; }
    try { localStorage.removeItem('tj.v1'); } catch (e) { }
    S.month = null; S.range = null; render(); return;
  }
});
document.addEventListener('keydown', ev => {
  if (/input|select|textarea/i.test(ev.target.tagName)) return;
  if (ev.key === 'ArrowLeft') { stepMonth(-1); }
  else if (ev.key === 'ArrowRight') { stepMonth(1); }
});
let rzT = null;
window.addEventListener('resize', () => {
  if (S.view !== 'rr') return;
  clearTimeout(rzT); rzT = setTimeout(() => { drawRR(); }, 120);
});
/* =================================================================
   FILE LOADING + PERSISTENCE
   ================================================================= */
const readFile = f => new Promise(res => {
  const r = new FileReader();
  r.onload = () => res({ name: f.name, text: String(r.result || '') });
  r.onerror = () => res({ name: f.name, text: '' });
  r.readAsText(f);
});
async function loadFiles(fileList) {
  const files = [...fileList].filter(f => /\.(md|markdown|csv|tsv|txt)$/i.test(f.name) || f.type.startsWith('text'));
  if (!files.length) { S.loadNote = '! no .md / .csv files found'; renderSide(); return; }
  S.loadNote = 'reading ' + files.length + ' file' + (files.length > 1 ? 's' : '') + '…';
  renderSide();
  const blobs = await Promise.all(files.map(readFile));
  TID = 0;
  const res = ingest(blobs);
  if (!res.trades.length) {
    S.loadNote = '! parsed 0 trades — need a Date and an R column';
    renderSide();
    return;
  }
  S.trades = res.trades;
  S.source = 'file';
  S.month = null; S.range = null; S.proj = null;
  const bits = ['✓ ' + res.trades.length + ' trades loaded'];
  if (res.dupes) bits.push(res.dupes + ' dupes merged');
  if (res.skipped) bits.push(res.skipped + ' rows skipped');
  if (res.dateOrder === 'dmy') bits.push('d/m/y dates');
  S.loadNote = bits.join(' · ');
  save();
  render();
}
function save() {
  try {
    localStorage.setItem('tj.v1', JSON.stringify({
      v: 1, note: S.loadNote,
      t: S.trades.map(t => [t.date.getTime(), t.hasTime ? 1 : 0, t.symbol, t.direction,
        t.session, t.setup, t.r, t.outcome, t.good ? 1 : 0, t.mistakes, t.tags, t.notes,
        t.grade, t.tclass])
    }));
  } catch (e) { /* quota or private mode — in-memory only */ }
}
function load() {
  try {
    const raw = localStorage.getItem('tj.v1');
    if (!raw) return false;
    const o = JSON.parse(raw);
    if (!o || !Array.isArray(o.t) || !o.t.length) return false;
    S.trades = o.t.map((a, i) => ({
      id: 's' + i, date: new Date(a[0]), hasTime: !!a[1], symbol: a[2], direction: a[3],
      session: a[4], setup: a[5], r: a[6], outcome: a[7], good: !!a[8],
      mistakes: a[9] || [], tags: a[10] || [], notes: a[11] || '',
      grade: a[12] || '', tclass: a[13] || ''
    })).sort((x, y) => x.date - y.date);
    S.source = 'file';
    S.loadNote = o.note || '✓ ' + S.trades.length + ' trades restored';
    return true;
  } catch (e) { return false; }
}
/* ---------------------------- drop zone ---------------------------- */
(function wireDrop() {
  const drop = $('#drop'), input = $('#fileInput');
  drop.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { if (input.files.length) loadFiles(input.files); input.value = ''; });
  const stop = ev => { ev.preventDefault(); ev.stopPropagation(); };
  ['dragenter', 'dragover'].forEach(e => {
    drop.addEventListener(e, ev => { stop(ev); drop.classList.add('over'); });
    document.addEventListener(e, stop);
  });
  ['dragleave', 'drop'].forEach(e =>
    drop.addEventListener(e, ev => { stop(ev); drop.classList.remove('over'); }));
  const onDrop = ev => {
    stop(ev);
    drop.classList.remove('over');
    const dt = ev.dataTransfer;
    if (dt && dt.files && dt.files.length) loadFiles(dt.files);
  };
  drop.addEventListener('drop', onDrop);
  document.addEventListener('drop', onDrop);
})();

/* ---------------------------- boot ---------------------------- */
if (!load()) {
  S.trades = buildDemo();
  S.source = 'demo';
  S.loadNote = '✓ ' + S.trades.length + ' trades · sample data';
}
S.view = 'monthly';
render();
