// Cooked Books — UI. Loads today's precomputed puzzle (data/YYYY-MM-DD.json) or generates it on-device.
// Packs (?pack=ID&i=N) are extra ledgers from a pack file the player loads; they live in localStorage, apart from daily stats.
import { hydrate as hydrateWith, daily, cellName, EPOCH, findHint } from './engine/engine.js';
import { UI } from './theme.js';
const hydrate = (q) => hydrateWith(q, UI.vocab);

const $ = (s) => document.querySelector(s);
const COLS = 'ABCDEFGH';
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (key, n) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const keyOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = (key) => new Date(key + 'T12:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

// ---------- storage ----------
const LS = 'cooked-books:v1';
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || { games: {}, seenHelp: false }; } catch { return { games: {}, seenHelp: false }; } };
const save = (s) => { try { localStorage.setItem(LS, JSON.stringify(s)); } catch {} };
let store = load();

// ---------- state ----------
const params = new URLSearchParams(location.search);
const pd = params.get('d');
const dateKey = pd && /^\d{4}-\d{2}-\d{2}$/.test(pd) && pd >= EPOCH && pd <= todayKey() ? pd : todayKey();
const isArchive = dateKey !== todayKey();
const dayHref = (key) => (key === todayKey() ? location.pathname : `?d=${key}`);

// ---------- packs ----------
const PACK_LS = 'cooked-books:pack:';
// Packs on sale. An empty url keeps the entry hidden; scripts/set-pack-url.mjs fills it in on release day.
// SHOP-BEGIN
const SHOP = [
  { id: '1', title: 'Pack 1 · Back Office', blurb: '50 new 7×7 ledgers with hints · pay what you want, from $1', url: 'https://buy.polar.sh/polar_cl_IRbb0EwDs5l2vvWRK0tQRq9XiW6OQfCMfJNu7336LTE' },
  { id: '2', title: 'Pack 2 · Off the Books', blurb: '50 new 7×7 ledgers, forgery count not given, with hints · pay what you want, from $1', url: '' },
];
// SHOP-END
const loadPack = (id) => { try { const p = JSON.parse(localStorage.getItem(PACK_LS + id)); return p && Array.isArray(p.puzzles) ? p : null; } catch { return null; } };
const packIds = () => Object.keys(localStorage).filter((k) => k.startsWith(PACK_LS)).map((k) => k.slice(PACK_LS.length)).sort((a, b) => a - b);
const packHref = (id, i) => `?pack=${id}&i=${i}`;
const qPack = params.get('pack'), qIdx = Number(params.get('i') || 1);
const pack = qPack && /^\d+$/.test(qPack) ? loadPack(qPack) : null;
const inPack = !!pack && Number.isInteger(qIdx) && qIdx >= 1 && qIdx <= pack.puzzles.length;
const packMissing = !!qPack && !inPack; // link to a pack that isn't loaded on this device: fall back to today, open the packs dialog
const gameKey = inPack ? `${qPack}:${qIdx}` : dateKey;
const book = () => (inPack ? (store.packGames ||= {}) : store.games);
const isAway = isArchive || inPack; // not today's ledger
let P = null; // hydrated puzzle
let G = null; // game record for this date
let selected = -1;

async function loadPuzzle(key) {
  if (inPack) return hydrate(pack.puzzles[qIdx - 1]);
  try {
    const r = await fetch(`data/${key}.json`, { cache: 'force-cache' });
    if (r.ok) return hydrate(await r.json());
  } catch {}
  return hydrate(daily(key));
}

function initGame() {
  G = book()[gameKey];
  if (!G) {
    G = { judged: {}, order: [], mistakes: 0, wrong: {}, startedAt: Date.now(), finishedAt: null, activeMs: 0 };
    for (const i of P.revealed) G.judged[i] = true; // pre-audited (not counted in order)
    book()[gameKey] = G; save(store);
  } else if (!G.finishedAt && G.activeMs == null) { G.activeMs = 0; save(store); } // in progress from before the active timer: count from now
  clockRun();
}

// ---------- timer ----------
// Like the NYT Mini, the clock only runs while the page is visible: a ledger opened in the morning and finished at lunch
// shows the minutes spent on it, not the hours. G.activeMs is the saved total; runFrom is when the current visible stretch began.
// Games finished before the active timer have no activeMs and keep their old wall-clock time (finishedAt − startedAt).
let runFrom = null;
function clockCommit() {
  if (runFrom == null || !G || G.finishedAt || G.activeMs == null) { runFrom = null; return; }
  const now = Date.now(); G.activeMs += Math.max(0, now - runFrom); runFrom = now;
}
function clockRun() { if (G && !G.finishedAt && G.activeMs != null && document.visibilityState === 'visible' && runFrom == null) runFrom = Date.now(); }
// Leaving the page writes only this game's clock, into what is stored now: another tab may have played since this one
// loaded, or the storage may have been cleared, and writing this tab's whole store back would undo that.
function clockPause() {
  if (runFrom == null) return;
  clockCommit(); runFrom = null;
  const fresh = load(), g = (inPack ? fresh.packGames : fresh.games)?.[gameKey];
  if (g && !g.finishedAt && G.activeMs > (g.activeMs || 0)) { g.activeMs = G.activeMs; save(fresh); }
}
document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? clockRun() : clockPause()));
window.addEventListener('pagehide', clockPause);

// ---------- rendering ----------
function render() {
  const n = P.n, N = n * n;
  if (hintNow && G.judged[hintNow.cell]) hintNow = null; // the hinted entry is judged: drop its marks
  document.documentElement.style.setProperty('--n', n);
  $('#puzzle-no').textContent = inPack ? `Pack ${qPack}` : `#${P.number}`;
  $('#puzzle-date').textContent = inPack ? `${qIdx} / ${pack.puzzles.length}` : fmtDate(dateKey);
  $('#archive-tag').textContent = inPack ? 'pack' : 'archive';
  $('#archive-tag').classList.toggle('hidden', !isAway);
  // Pack rule "Unknown count" (puzzle.hideCount): the forgery count stays hidden until every entry is judged
  const kHidden = !!P.hideCount && Object.keys(G.judged).length < N;
  $('#k-total').textContent = kHidden ? '?' : P.K;
  $('#k-total').title = kHidden ? UI.countHidden : '';
  let found = 0; for (const i in G.judged) if (P.cells[i].forged) found++;
  $('#k-found').textContent = found;
  $('#mistakes').textContent = G.mistakes;
  $('#col-labels').innerHTML = [...Array(n)].map((_, c) => `<div>${COLS[c]}</div>`).join('');
  $('#row-labels').innerHTML = [...Array(n)].map((_, r) => `<div>${r + 1}</div>`).join('');
  const board = $('#board');
  if (board.children.length !== N) {
    board.innerHTML = '';
    for (let i = 0; i < N; i++) {
      const b = document.createElement('button');
      b.className = 'cell'; b.dataset.i = i;
      b.innerHTML = `<span class="tag">${cellName(n, i)}</span><span class="amt">${P.cells[i].amount.toLocaleString('en-US')}</span><span class="stamp"></span>`;
      b.addEventListener('click', () => select(i));
      board.appendChild(b);
    }
  }
  for (let i = 0; i < N; i++) {
    const el = board.children[i]; const c = P.cells[i]; const j = G.judged[i];
    el.classList.toggle('genuine', !!j && !c.forged);
    el.classList.toggle('forged', !!j && c.forged);
    el.classList.toggle('wrong-once', !!G.wrong[i]);
    el.classList.toggle('selected', i === selected);
    el.classList.toggle('why', !!hintNow && hintNow.notes.includes(i));
    el.querySelector('.stamp').innerHTML = j ? `<span>${c.forged ? UI.stamp.bad : UI.stamp.good}</span>` : '';
    el.tabIndex = i === Math.max(0, selected) ? 0 : -1; // one tab stop on the board (roving tabindex); arrows move it
    let dot = el.querySelector('.note-dot'); if (j && !dot) { dot = document.createElement('span'); dot.className = 'note-dot'; el.appendChild(dot); } if (!j && dot) dot.remove();
  }
  board.classList.toggle('finished', !!G.finishedAt || Object.keys(G.judged).length === N);
  renderHint();
  renderPanel();
  renderNotes();
  if (Object.keys(G.judged).length === N) finish();
}

function highlightRefs(i) {
  const board = $('#board');
  for (const el of board.children) el.classList.remove('ref', 'ref-self');
  if (i < 0 || !G.judged[i]) return;
  for (const r of P.cells[i].clue.refs) if (r !== i) board.children[r].classList.add('ref');
  board.children[i].classList.add('ref-self');
}

// what the outlines say in colour, said in words too: the blue outline (named in the open note) and the amber hint marks.
// The selected audited entry is described by its note (#pc-note), so arrowing onto it reads the note without leaving the board.
function labelCells() {
  const board = $('#board'), n = P.n, by = selected >= 0 && G.judged[selected] ? cellName(n, selected) : '';
  for (let i = 0; i < n * n; i++) {
    const el = board.children[i], c = P.cells[i], j = G.judged[i];
    let s = `${cellName(n, i)}, ${UI.value(c.amount)}, ${j ? (c.forged ? UI.aria.bad : UI.aria.good) : UI.aria.open}`;
    if (by && el.classList.contains('ref')) s += ', ' + UI.aria.ref(by);
    if (hintNow && hintNow.cell === i) s += ', ' + UI.aria.hintFor;
    if (el.classList.contains('why')) s += ', ' + UI.aria.hintFrom;
    el.setAttribute('aria-label', s);
    if (i === selected && j) el.setAttribute('aria-describedby', 'pc-note'); else el.removeAttribute('aria-describedby');
  }
}

function renderPanel() {
  const empty = $('#panel-empty'), pc = $('#panel-cell');
  if (selected < 0) { empty.classList.remove('hidden'); pc.classList.add('hidden'); highlightRefs(-1); labelCells(); return; }
  empty.classList.add('hidden'); pc.classList.remove('hidden');
  const c = P.cells[selected]; const j = G.judged[selected];
  $('#pc-name').textContent = cellName(P.n, selected);
  $('#pc-amount').textContent = c.amount.toLocaleString('en-US');
  const st = $('#pc-status'); st.className = 'pc-status ' + (j ? (c.forged ? 'forged' : 'genuine') : '');
  st.textContent = j ? (c.forged ? UI.status.bad : UI.status.good) : UI.status.open;
  const note = $('#pc-note');
  if (j) { note.className = 'pc-note'; note.innerHTML = `“${c.clue.text}” <span class="${c.forged ? 'lie' : 'truth'}">${c.forged ? UI.verdict.lie : UI.verdict.truth}</span>`; }
  else { note.className = 'pc-note sealed'; note.textContent = UI.sealed; }
  $('#pc-judge').classList.toggle('hidden', !!j);
  $('#pc-hint').classList.toggle('hidden', !(j && hintShown === selected));
  highlightRefs(selected);
  labelCells();
}

function renderNotes() {
  const list = $('#notes-list'); list.innerHTML = '';
  const open = Object.keys(G.judged).map(Number).sort((a, b) => a - b);
  $('#notes-count').textContent = `(${open.length})`;
  for (const i of open) {
    const c = P.cells[i];
    const li = document.createElement('li');
    li.className = c.forged ? 'forged' : 'genuine'; if (i === selected) li.classList.add('active'); if (hintNow?.notes.includes(i)) li.classList.add('why');
    li.innerHTML = `<span class="who">${cellName(P.n, i)}</span><span class="what">${c.clue.text}</span><span class="sr-only"> ${c.forged ? UI.verdict.lie : UI.verdict.truth}</span>`; // the verdict in words: on screen it is only colour and a strike-through
    li.addEventListener('click', () => select(i));
    list.appendChild(li);
  }
}

// first-time hint: explain the blue reference outlines for the first few notes a player opens
const HINT_MAX = 3;
let hintShown = -1;
const hasRefs = (i) => P.cells[i].clue.refs.some((r) => r !== i);
function maybeHint(i) {
  if (i >= 0 && G.judged[i] && hasRefs(i) && (store.refHints || 0) < HINT_MAX && hintShown !== i) { hintShown = i; store.refHints = (store.refHints || 0) + 1; save(store); }
  else if (i !== hintShown) hintShown = -1;
}
function select(i) { selected = i; maybeHint(i); render(); }

// pack hints: point at an entry that can be proven now and the open notes that prove it (not the answer).
// Each new hinted entry is logged in G.hints and shows in the result; asking again for the same entry is free.
let hintNow = null;
const hintsUsed = () => (G.hints || []).length;
function askHint() {
  if (!inPack || G.finishedAt || Object.keys(G.judged).length === P.n * P.n) return;
  const h = findHint(P, Object.keys(G.judged));
  if (!h) return;
  const last = (G.hints ||= []).at(-1);
  if (!last || last.i !== h.cell) { G.hints.push({ i: h.cell, at: Date.now() }); save(store); }
  hintNow = h; selected = h.cell; render();
}
function renderHint() {
  const row = $('#hint-row'), done = !!G.finishedAt || Object.keys(G.judged).length === P.n * P.n;
  row.classList.toggle('hidden', !inPack || (done && !hintsUsed()));
  $('#btn-hint').classList.toggle('hidden', done);
  const msg = $('#hint-msg'), used = hintsUsed();
  if (hintNow) {
    const who = hintNow.notes.map((j) => cellName(P.n, j));
    const from = who.length ? `the note${who.length > 1 ? 's' : ''} of ${who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who.at(-1) : who[0]}` : '';
    msg.innerHTML = `<b>${cellName(P.n, hintNow.cell)}</b> can be proven now from ${from}${from && hintNow.count ? ' and ' : ''}${hintNow.count ? UI.hintCount(P.K) : ''}.${who.length ? ` ${who.length > 1 ? 'Those notes have' : 'That note has'} a dotted frame.` : ''}`;
  } else msg.textContent = used ? `Hints used: ${used}.` : UI.hintIntro;
}

function judge(forged) {
  if (selected < 0 || G.judged[selected] || G.finishedAt) return;
  const c = P.cells[selected];
  const el = $('#board').children[selected];
  if (c.forged === forged) {
    G.judged[selected] = true; G.order.push({ i: selected, ok: !G.wrong[selected] });
  } else {
    G.mistakes++; G.wrong[selected] = true;
    el.classList.remove('mistake'); void el.offsetWidth; el.classList.add('mistake');
    // binary choice: a wrong answer reveals the truth, counted as a mistake
    G.judged[selected] = true; G.order.push({ i: selected, ok: false });
  }
  clockCommit(); save(store);
  maybeHint(selected);
  render();
  // screen readers: say the verdict and the note just opened (the board's colours and the shake are visual only)
  const name = cellName(P.n, selected), real = c.forged ? UI.aria.bad : UI.aria.good;
  let say = `${G.wrong[selected] ? `${UI.aria.wrong}: ${name} is ${real}` : `${name}: ${real}`}. “${c.clue.text}” ${c.forged ? UI.verdict.lie : UI.verdict.truth}.`;
  if (G.finishedAt) say += ` ${UI.doneTitle(G.mistakes)}`;
  $('#sr-live').textContent = say;
}

function moveSel(dr, dc) {
  const n = P.n;
  if (selected < 0) select(0);
  else {
    const r = Math.floor(selected / n) + dr, c = (selected % n) + dc;
    if (r >= 0 && r < n && c >= 0 && c < n) select(r * n + c);
  }
  $('#board').children[selected].focus(); // keyboard and screen-reader users follow the selection
}

// ---------- finish / share ----------
function emojiGrid() {
  const n = P.n; let out = '';
  for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) { const i = r * n + c; out += P.revealed.includes(i) ? '⬜' : G.wrong[i] ? '🟥' : (G.hints || []).some((h) => h.i === i) ? '🟨' : '🟩'; } out += '\n'; }
  return out.trimEnd();
}
function elapsed() { const ms = G.activeMs == null ? (G.finishedAt || Date.now()) - G.startedAt : G.activeMs + (runFrom != null && !G.finishedAt ? Date.now() - runFrom : 0); const s = Math.max(1, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
// The link in the share text. Inside an embed (the itch.io iframe) location is a CDN address nobody can open,
// so off the canonical host we share the canonical page instead (each build sets <link rel=canonical>).
function shareUrl() {
  const here = location.origin + location.pathname;
  try {
    const c = new URL(document.querySelector('link[rel=canonical]').href);
    return c.hostname === location.hostname || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? here : c.href;
  } catch { return here; }
}
function shareText() {
  const url = shareUrl();
  const title = inPack ? `${UI.name} Pack ${qPack} · ${qIdx}/${pack.puzzles.length}` : `${UI.name} #${P.number}${isArchive ? ' (archive)' : ''}`;
  const hints = hintsUsed() ? ` · ${hintsUsed()} hint${hintsUsed() === 1 ? '' : 's'}` : '';
  return `${title} — ${G.mistakes === 0 ? UI.clean : UI.mistakes(G.mistakes)}${hints} · ${elapsed()}\n${emojiGrid()}\n${url}`;
}
function finish() {
  if (!G.finishedAt) { clockCommit(); runFrom = null; G.finishedAt = Date.now(); save(store); }
  $('#done').classList.remove('hidden');
  $('#done-title').textContent = UI.doneTitle(G.mistakes);
  $('#share-grid').textContent = emojiGrid();
  $('#done-summary').textContent = `${UI.found(P.K)} in ${elapsed()}. ` + (inPack ? `Hints: ${hintsUsed()}. Pack ${qPack}: ${packSolved(qPack)} of ${pack.puzzles.length} solved.` : `Streak: ${streak().current}.`);
  $('#done-missed').classList.toggle('hidden', G.mistakes === 0);
  $('#done-next').classList.toggle('hidden', isAway);
  if (!isAway) tickNext();
  $('#done-today').classList.toggle('hidden', !isAway);
  if (inPack) {
    const more = qIdx < pack.puzzles.length;
    $('#link-archive').classList.toggle('hidden', !more);
    if (more) { $('#link-archive').href = packHref(qPack, qIdx + 1); $('#link-archive').textContent = UI.nextPack; }
  } else {
    const prev = dateKey > EPOCH ? addDays(dateKey, -1) : null;
    $('#link-archive').classList.toggle('hidden', !prev);
    if (prev) $('#link-archive').href = dayHref(prev);
  }
  // One line after the daily ledger, only once a pack is on sale and not yet loaded (nothing shows before release day).
  const offer = inPack ? null : SHOP.find((x) => /^https:\/\//.test(x.url) && !packIds().includes(x.id));
  $('#done-pack').classList.toggle('hidden', !offer);
  $('#done-pack').innerHTML = offer ? `<span>Want more? <b>${escHtml(offer.title)}</b> — ${escHtml(offer.blurb)}.</span> <a href="${escHtml(offer.url)}" target="_blank" rel="noopener">Get it →</a>` : '';
  $('#pc-judge').classList.add('hidden');
  if (!finish.scrolled) { finish.scrolled = true; $('#done').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
}
// Live countdown to the next daily ledger (local midnight; DST-safe because it builds the date, not +24h).
// At zero it turns into a link to the new ledger instead of reloading on its own.
function tickNext() {
  const el = $('#done-next');
  const now = new Date();
  const left = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
  if (todayKey() !== dateKey) {
    clearInterval(tickNext.timer); tickNext.timer = null;
    el.innerHTML = `<a href="${location.pathname}" id="done-new">${UI.newDaily(P.number + 1)}</a>`;
    return;
  }
  const s = Math.max(0, Math.ceil(left / 1000));
  const hms = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':');
  if (!$('#done-count')) el.innerHTML = `${UI.nextDaily} <span id="done-count" class="count"></span> <span class="muted">(midnight, your local time)</span>`;
  $('#done-count').textContent = hms;
  $('#done-count').setAttribute('aria-label', `${Math.floor(s / 3600)} hours ${Math.floor(s / 60) % 60} minutes`);
  if (!tickNext.timer) tickNext.timer = setInterval(tickNext, 1000);
}
function streak() {
  const keys = Object.keys(store.games).filter((k) => store.games[k].finishedAt).sort();
  const onDay = keys.filter((k) => keyOf(store.games[k].finishedAt) === k); // archive play doesn't count toward streaks
  let cur = 0, best = 0, prev = null;
  for (const k of onDay) { if (prev && addDays(prev, 1) === k) cur++; else cur = 1; best = Math.max(best, cur); prev = k; }
  if (prev && prev !== todayKey() && prev !== addDays(todayKey(), -1)) cur = 0;
  return { current: cur, best, played: keys.length, perfect: keys.filter((k) => store.games[k].mistakes === 0).length };
}
async function share() {
  const text = shareText();
  if (navigator.share) { try { await navigator.share({ text }); recordShare(); return; } catch {} }
  await copy();
}
// Copy: the async clipboard first; embeds without clipboard-write permission fall back to execCommand,
// and if that fails too the full text is shown selected so the player can copy it by hand.
async function copy() {
  const text = shareText(); let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {}
  if (!ok) {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  const btn = $('#btn-copy');
  if (ok) { btn.textContent = 'Copied!'; setTimeout(() => (btn.textContent = 'Copy'), 1500); recordShare(); return; }
  const grid = $('#share-grid'); grid.textContent = text;
  const r = document.createRange(); r.selectNodeContents(grid); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  btn.textContent = /Mac|iP/.test(navigator.platform) ? 'Press ⌘C' : 'Press Ctrl+C';
}
const packSolved = (id) => Object.entries(store.packGames || {}).filter(([k, g]) => k.startsWith(id + ':') && g.finishedAt).length;

// A pack file: { format: 'cooked-books-pack', id, title, puzzles: [puzzle JSON, same shape as data/*.json] }.
// Every note is checked against the stored answer so a damaged file can't load an unsolvable ledger.
function checkPack(p) {
  if (!p || p.format !== 'cooked-books-pack' || !/^\d+$/.test(String(p.id)) || !Array.isArray(p.puzzles) || !p.puzzles.length) return UI.packNotOurs;
  for (const [k, q] of p.puzzles.entries()) {
    try {
      const h = hydrate(q); const a = h.cells.map((c) => c.forged);
      if (!(h.n >= 3 && h.n <= 8 && h.cells.length === h.n * h.n && a.filter(Boolean).length === h.K && h.cells.every((c) => c.clue && c.clue.eval(a) === !c.forged))) throw 0;
    } catch { return UI.packDamaged(k + 1); }
  }
  return '';
}
function escHtml(t) { return String(t).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`); }
function renderPacks(msg = '') {
  const ids = packIds();
  $('#packs-list').innerHTML = ids.map((id) => {
    const p = loadPack(id); if (!p) return '';
    const n = p.puzzles.length, solved = packSolved(id);
    let next = 1; while (next <= n && store.packGames?.[`${id}:${next}`]?.finishedAt) next++;
    const esc = escHtml(p.title || `Pack ${id}`);
    const go = solved ? (next > n ? 'Replay' : 'Continue') : 'Start';
    const rule = p.puzzles.some((q) => q && q.hideCount) ? UI.packRule : '';
    return `<li><b>${esc}</b> <span class="small">${solved} / ${n} solved${rule}</span> <a href="${packHref(id, next > n ? 1 : next)}" aria-label="${go} ${esc}">${go} →</a></li>`;
  }).join('');
  $('#packs-none').classList.toggle('hidden', ids.length > 0);
  const sale = SHOP.filter((x) => /^https:\/\//.test(x.url) && !ids.includes(x.id));
  $('#packs-shop').innerHTML = sale.map((x) => `<li><b>${escHtml(x.title)}</b> <span class="small">${escHtml(x.blurb)}</span> <a href="${escHtml(x.url)}" target="_blank" rel="noopener" aria-label="Get it: ${escHtml(x.title)}">Get it →</a></li>`).join('');
  $('#packs-shop').classList.toggle('hidden', !sale.length);
  $('#packs-soon').classList.toggle('hidden', SHOP.some((x) => /^https:\/\//.test(x.url)));
  $('#packs-msg').textContent = msg;
}
// Start a dialog at its heading. showModal() alone focuses the first link, which on a small phone opened the rules scrolled
// past their start. Done here, not with the autofocus attribute: browsers block that (with a console error) inside embeds.
function openDialog(sel) { const d = $(sel); for (const x of d.querySelectorAll('details')) x.open = false; d.showModal(); d.querySelector('h2').focus({ preventScroll: true }); d.scrollTop = 0; }
function openPacks(msg) { renderPacks(msg); openDialog('#dlg-packs'); }
async function importPack(file) {
  let p = null;
  try { p = JSON.parse(await file.text()); } catch {}
  const err = checkPack(p);
  if (err) { renderPacks(err); return; }
  try { localStorage.setItem(PACK_LS + p.id, JSON.stringify({ format: p.format, id: p.id, title: p.title, puzzles: p.puzzles })); }
  catch { renderPacks('Your browser refused to store the pack (storage full or disabled).'); return; }
  renderPacks(UI.packLoaded(p.title || `Pack ${p.id}`, p.puzzles.length));
}

function recordShare() { store.shares = (store.shares || 0) + 1; save(store); }

// ---------- wiring ----------
$('#btn-genuine').addEventListener('click', () => judge(false));
$('#btn-forged').addEventListener('click', () => judge(true));
$('#btn-share').addEventListener('click', share);
$('#btn-hint-ok').addEventListener('click', () => { store.refHints = HINT_MAX; save(store); hintShown = -1; render(); });
$('#btn-copy').addEventListener('click', copy);
$('#btn-hint').addEventListener('click', askHint);
for (const el of document.querySelectorAll('.link-packs')) el.addEventListener('click', (e) => { e.preventDefault(); document.querySelector('dialog[open]')?.close(); openPacks(); });
$('#pack-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importPack(f); e.target.value = ''; });
$('#btn-help').addEventListener('click', () => openDialog('#dlg-help'));
// Mistakes per solve (2026-12-15): Wordle's guess distribution, with mistakes as the "guesses". Daily and archive solves, not packs.
// Buckets 0..4 and 5+; the bar of the daily ledger on screen (if solved) is highlighted.
function distribution() {
  const counts = [0, 0, 0, 0, 0, 0];
  for (const g of Object.values(store.games)) if (g.finishedAt) counts[Math.min(5, g.mistakes | 0)]++;
  const max = Math.max(...counts);
  const el = $('#st-dist');
  if (!max) return;
  const now = !inPack && G && G.finishedAt && store.games[dateKey] === G ? Math.min(5, G.mistakes | 0) : -1;
  el.innerHTML = counts.map((c, i) => `<div class="row${i === now ? ' now' : ''}" role="listitem" aria-label="${i === 5 ? '5 or more mistakes' : i === 1 ? '1 mistake' : `${i} mistakes`}: ${c}"><span>${i === 5 ? '5+' : i}</span><span class="bar" style="width:${Math.max(8, Math.round((c / max) * 100))}%">${c}</span></div>`).join('');
}
$('#btn-stats').addEventListener('click', () => { const s = streak(); $('#st-played').textContent = s.played; $('#st-perfect').textContent = s.perfect; $('#st-streak').textContent = s.current; $('#st-best').textContent = s.best; distribution(); openDialog('#dlg-stats'); });
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowup') { e.preventDefault(); moveSel(-1, 0); }
  else if (k === 'arrowdown') { e.preventDefault(); moveSel(1, 0); }
  else if (k === 'arrowleft') { e.preventDefault(); moveSel(0, -1); }
  else if (k === 'arrowright') { e.preventDefault(); moveSel(0, 1); }
  else if (k === 'g') judge(false);
  else if (k === 'f') judge(true);
  else if (k === 'h') askHint();
  else if (k === 'escape') select(-1);
  else if (k === '[' && !$('#nav-prev').hidden) location.href = $('#nav-prev').href;
  else if (k === ']' && !$('#nav-next').hidden) location.href = $('#nav-next').href;
});

function renderNav() {
  const prev = $('#nav-prev'), next = $('#nav-next');
  if (inPack) {
    prev.hidden = qIdx <= 1; if (!prev.hidden) prev.href = packHref(qPack, qIdx - 1);
    next.hidden = qIdx >= pack.puzzles.length; if (!next.hidden) next.href = packHref(qPack, qIdx + 1);
    prev.title = UI.navPack.prev; next.title = UI.navPack.next;
    return;
  }
  prev.hidden = dateKey <= EPOCH; if (!prev.hidden) prev.href = dayHref(addDays(dateKey, -1));
  next.hidden = !isArchive; if (!next.hidden) next.href = dayHref(addDays(dateKey, 1));
}

// in-play copy from the theme (index.html carries the same words for no-JS readers and search)
for (const el of document.querySelectorAll('[data-ui]')) el.textContent = UI.screen[el.dataset.ui];
for (const el of document.querySelectorAll('[data-ui-html]')) el.innerHTML = UI.screen[el.dataset.uiHtml];
for (const el of document.querySelectorAll('[data-ui-title]')) el.title = UI.screen[el.dataset.uiTitle];
for (const el of document.querySelectorAll('[data-ui-aria]')) el.setAttribute('aria-label', UI.screen[el.dataset.uiAria]);

(async () => {
  renderNav();
  P = await loadPuzzle(dateKey);
  initGame();
  render();
  if (!store.seenHelp) { store.seenHelp = true; save(store); openDialog('#dlg-help'); }
  else if (packMissing) openPacks(`${pack ? UI.packNoSuch(qPack, params.get('i')) : 'That pack isn\'t loaded on this device'}. Load its pack file below, or pick a loaded pack.`);
  // Offline: register the service worker (not when embedded, e.g. on itch.io) and keep the ledgers a week either side of today in its cache (one request a day once filled)
  if ('serviceWorker' in navigator && window.top === window) {
    try {
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      if (navigator.serviceWorker.controller) for (let n = -7; n <= 7; n++) {
        const u = `data/${addDays(todayKey(), n)}.json`;
        if (addDays(todayKey(), n) >= EPOCH && !(await caches.match(u))) fetch(u).catch(() => {});
      }
    } catch {}
  }
})();
