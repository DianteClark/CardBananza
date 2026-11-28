// SOLITAIRE (Klondike) — classic rules, no DOM.
// Build four foundations up by suit from Ace to King. Tableau columns build down in
// alternating colours (red: Hearts/Diamonds, black: Spades/Clubs). Only Kings fill empty columns.
import { fullDeck, shuffle, makeRng } from '../../shared/deck.js';

export const isRed = (c) => c.suit === 'H' || c.suit === 'D';
// Aces are rank 14 in the shared deck; in Solitaire they're low.
export const val = (c) => (c.rank === 14 ? 1 : c.rank);
export const SUIT_ORDER = ['H', 'D', 'S', 'C'];

export const SCORE = { wasteToTableau: 5, toFoundation: 10, flip: 5, foundationToTableau: -15, recycle: -50 };

export function newGame({ draw = 1, seed } = {}) {
  const rng = makeRng(seed ?? ((Math.random() * 2 ** 31) | 0));
  const deck = shuffle(fullDeck(), rng);
  const tableau = [];
  for (let i = 0; i < 7; i++) {
    const col = [];
    for (let j = 0; j <= i; j++) col.push({ card: deck.shift(), up: j === i });
    tableau.push(col);
  }
  return {
    draw, tableau,
    stock: deck,
    waste: [],
    foundations: { H: [], D: [], S: [], C: [] },
    moves: 0, score: 0, passes: 0,
    history: [],
    startedAt: Date.now(), endedAt: null, won: false,
  };
}

// ---------------------------------------------------------------- undo
function snapshot(g) {
  return JSON.stringify({
    t: g.tableau, s: g.stock, w: g.waste, f: g.foundations, m: g.moves, sc: g.score, p: g.passes,
  });
}
function push(g) {
  g.history.push(snapshot(g));
  if (g.history.length > 200) g.history.shift();
}
export function undo(g) {
  const s = g.history.pop();
  if (!s) return false;
  const d = JSON.parse(s);
  Object.assign(g, { tableau: d.t, stock: d.s, waste: d.w, foundations: d.f, moves: d.m + 1, score: d.sc - 2, passes: d.p });
  return true;
}

// ---------------------------------------------------------------- rules
export function canFoundation(g, card) {
  const f = g.foundations[card.suit];
  return val(card) === f.length + 1;
}
export function canTableau(g, card, col) {
  const c = g.tableau[col];
  if (!c.length) return val(card) === 13;
  const top = c[c.length - 1];
  return top.up && isRed(top.card) !== isRed(card) && val(top.card) === val(card) + 1;
}

// A source is { from: 'waste' } | { from: 'tableau', col, idx } | { from: 'foundation', suit }.
export function cardsAt(g, src) {
  if (src.from === 'waste') return g.waste.length ? [g.waste[g.waste.length - 1]] : [];
  if (src.from === 'foundation') { const f = g.foundations[src.suit]; return f.length ? [f[f.length - 1]] : []; }
  const col = g.tableau[src.col];
  if (!col[src.idx]?.up) return [];
  return col.slice(src.idx).map((x) => x.card);
}

// All legal destinations for a source, best first: foundation, then tableau columns.
export function destinations(g, src) {
  const cards = cardsAt(g, src);
  if (!cards.length) return [];
  const out = [];
  const first = cards[0];
  if (cards.length === 1 && src.from !== 'foundation' && canFoundation(g, first)) out.push({ to: 'foundation', suit: first.suit });
  for (let i = 0; i < 7; i++) {
    if (src.from === 'tableau' && src.col === i) continue;
    if (canTableau(g, first, i)) {
      // Moving a King that's already at the bottom of a column into an empty one is pointless.
      if (!g.tableau[i].length && src.from === 'tableau' && src.idx === 0) continue;
      out.push({ to: 'tableau', col: i });
    }
  }
  // Prefer building on cards over using an empty column.
  out.sort((a, b) => rankDest(g, a) - rankDest(g, b));
  return out;
}
function rankDest(g, d) {
  if (d.to === 'foundation') return 0;
  return g.tableau[d.col].length ? 1 : 2;
}

export function move(g, src, dst) {
  const cards = cardsAt(g, src);
  if (!cards.length) return false;
  const legal = destinations(g, src).some((d) => d.to === dst.to && d.col === dst.col && d.suit === dst.suit);
  if (!legal) return false;
  push(g);
  // remove from source
  if (src.from === 'waste') g.waste.pop();
  else if (src.from === 'foundation') g.foundations[src.suit].pop();
  else g.tableau[src.col].splice(src.idx);
  // add to destination
  if (dst.to === 'foundation') g.foundations[dst.suit].push(cards[0]);
  else g.tableau[dst.col].push(...cards.map((card) => ({ card, up: true })));
  // scoring
  if (dst.to === 'foundation') g.score += SCORE.toFoundation;
  else if (src.from === 'waste') g.score += SCORE.wasteToTableau;
  else if (src.from === 'foundation') g.score += SCORE.foundationToTableau;
  g.moves++;
  // flip the newly exposed card
  let flipped = false;
  if (src.from === 'tableau') {
    const col = g.tableau[src.col];
    const top = col[col.length - 1];
    if (top && !top.up) { top.up = true; g.score += SCORE.flip; flipped = true; }
  }
  g.score = Math.max(0, g.score);
  checkWin(g);
  return { flipped };
}

// Tap the stock: deal 1 (or 3) to the waste, or recycle the waste when the stock is empty.
export function drawStock(g) {
  if (!g.stock.length && !g.waste.length) return false;
  push(g);
  if (!g.stock.length) {
    g.stock = g.waste.reverse().map((c) => c);
    g.waste = [];
    g.passes++;
    if (g.draw === 1 && g.passes > 1) g.score = Math.max(0, g.score + SCORE.recycle);
  } else {
    for (let i = 0; i < g.draw && g.stock.length; i++) g.waste.push(g.stock.shift());
  }
  g.moves++;
  return true;
}

function checkWin(g) {
  const n = Object.values(g.foundations).reduce((s, f) => s + f.length, 0);
  if (n === 52 && !g.won) { g.won = true; g.endedAt = Date.now(); }
}

// Every card is face up and the stock is spent: the game can finish itself.
export function canAutoComplete(g) {
  return !g.won && !g.stock.length && !g.waste.length && g.tableau.every((col) => col.every((x) => x.up));
}
// One step of auto-complete (lowest available card to its foundation). Returns the move or null.
export function autoStep(g) {
  let best = null;
  const consider = (src, card) => {
    if (canFoundation(g, card) && (!best || val(card) < val(best.card))) best = { src, card };
  };
  if (g.waste.length) consider({ from: 'waste' }, g.waste[g.waste.length - 1]);
  g.tableau.forEach((col, i) => { if (col.length) consider({ from: 'tableau', col: i, idx: col.length - 1 }, col[col.length - 1].card); });
  if (!best) return null;
  move(g, best.src, { to: 'foundation', suit: best.card.suit });
  return best;
}

// Hint: any move that does something useful.
export function hint(g) {
  const srcs = [];
  if (g.waste.length) srcs.push({ from: 'waste' });
  g.tableau.forEach((col, i) => col.forEach((x, idx) => { if (x.up) srcs.push({ from: 'tableau', col: i, idx }); }));
  for (const src of srcs) {
    for (const d of destinations(g, src)) {
      // Skip shuffling a stack between columns unless it reveals a face-down card or empties a column.
      if (src.from === 'tableau' && d.to === 'tableau') {
        const below = g.tableau[src.col][src.idx - 1];
        if (below && below.up) continue;
        if (!below && !g.tableau[d.col].length) continue;
      }
      return { src, dst: d };
    }
  }
  return g.stock.length || g.waste.length ? { stock: true } : null;
}
