// Cooked Books — the words the game screen shows (2026-12-13). The engine only knows "bad/good cells";
// the theme (ledger audit) lives here and in engine.js LEDGER (note text). To reskin: copy this file, change the words,
// keep the keys (tests/uitheme.mjs checks the shape and that no ledger word is left on screen).
// Not here on purpose: storage keys and the pack file format (changing them would drop players' progress and packs),
// SHOP product names in app.js (scripts/set-pack-url.mjs edits them), and the static copy in index.html.
import { LEDGER } from './engine/engine.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const UI = {
  name: 'Cooked Books',
  vocab: LEDGER, // note text: one/many/bad/good/value
  value: (v) => `$${v}`, // a cell's number as read aloud (aria-label)
  stamp: { bad: 'FORGED', good: 'OK' }, // printed on a judged cell
  status: { bad: 'FORGED', good: 'GENUINE', open: 'not audited' }, // selected cell panel
  aria: { bad: 'forged', good: 'genuine', open: 'not audited', wrong: 'Mistake', ref: (by) => `named in the note of ${by}`, hintFor: 'hint: can be proven now', hintFrom: 'hint: use this note' }, // cell aria-label suffixes; wrong = spoken before a misjudged entry; ref = the blue outline, hintFor/hintFrom = the amber marks
  verdict: { lie: '— a lie', truth: '— true' },
  sealed: 'Note sealed until audited.',
  countHidden: 'The number of forgeries is not given in this ledger',
  hintCount: (k) => `the forgery count (${k})`,
  hintIntro: 'Stuck? A hint shows an entry you can prove next and the notes that prove it. Hints are counted in your result.',
  clean: 'clean audit ✓', // share text
  mistakes: (n) => plural(n, 'mistake', 'mistakes'),
  doneTitle: (m) => (m === 0 ? 'Clean audit.' : `Audit complete — ${plural(m, 'mistake', 'mistakes')}.`),
  found: (k) => `${k} forgeries found`,
  nextPack: 'Next pack ledger →',
  newDaily: (no) => `Ledger #${no} is open →`,
  nextDaily: 'Next ledger in',
  navPack: { prev: 'Previous pack ledger ( [ )', next: 'Next pack ledger ( ] )' },
  packRule: ' · forgery count not given',
  packLoaded: (title, n) => `Loaded “${title}” — ${n} ledgers.`,
  packNotOurs: 'This is not a Cooked Books pack file.',
  packDamaged: (k) => `Ledger ${k} in this pack is damaged.`,
  packNoSuch: (id, i) => `Pack ${id} has no ledger ${i}`,
  // in-play copy that index.html also carries (no-JS and search see the HTML; app.js swaps in these at start).
  // Keys match data-ui / data-ui-title / data-ui-aria / data-ui-html in index.html.
  screen: {
    name: 'Cooked Books',
    navPrev: 'Previous ledger', navPrevTitle: 'Previous ledger ( [ )',
    navNext: 'Next ledger', navNextTitle: 'Next ledger ( ] )',
    kLabel: 'forged in this ledger',
    board: 'Ledger',
    panelEmpty: 'Tap an entry. Audited entries show their note. Genuine entries tell the truth, forged ones lie.',
    refHint: 'The entries this note talks about are outlined in <b class="sel">blue</b> on the ledger.',
    judgeGood: 'Genuine', judgeBad: 'Forged',
    missedKey: 'Dashed frames on the board mark the entries you misjudged.',
    today: 'Today\'s ledger →',
    prevDaily: '← Previous ledger',
  },
};
