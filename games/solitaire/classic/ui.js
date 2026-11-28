// SOLITAIRE — Classic (Klondike) UI. Tap a card to send it to its best spot.
import * as S from '../engine.js';
import { cardEl, preloadCards } from '../../../shared/cards.js';
import { sfx } from '../../../shared/sfx.js';
import { rankLabel, SUIT_GLYPH } from '../../../shared/deck.js';
import {
  h, toast, openSheet, closeSheet, confirmSheet, mountScreen, onWidthChange, buzz, store,
  gameTopbar, setupTopbar, choiceRow, howToSheet,
} from '../../../shared/ui.js';

const HOME = '../../../index.html';
const app = document.getElementById('app');
const setupStore = store('cb_solitaire_setup', {});
const bestStore = store('cb_solitaire_best', {});
const saveStore = store('cb_solitaire_game', null);
const setup = { draw: 1, ...setupStore.get() };

let g = null;
let phase = 'setup';
let busy = false;
let justKey = null; // where the last moved card landed
let timerId = null;
const refs = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtTime = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ---------------------------------------------------------------- persistence
function save() {
  if (!g || g.won) return saveStore.clear();
  const { history, ...rest } = g;
  saveStore.set({ ...rest, history: history.slice(-40), elapsed: Date.now() - g.startedAt });
}
function loadSaved() {
  const d = saveStore.get();
  if (!d || !d.tableau) return null;
  d.startedAt = Date.now() - (d.elapsed || 0);
  return d;
}

// ---------------------------------------------------------------- sheets
function howToPlay() {
  howToSheet([
    ['Goal', ['Move all 52 cards to the four foundations at the top right, by suit, from Ace up to King.']],
    ['Moving', [
      'Tap a card to move it to its best spot. Tap a face-up card in a column to move it and everything on top of it.',
      ['Columns build down in alternating colours: ', h('span', { class: 'red-text' }, 'red ♥♦'), ' on ', h('b', {}, 'black ♠♣'), ', and so on. The small labels show each card\'s colour.'],
      'Only a King (or a stack starting with one) can go in an empty column.',
      'Tap the deck to deal cards to the waste pile. When it runs out, tap again to recycle the waste.',
    ]],
    ['Help', [
      'Undo takes back a move. Hint shows a move that helps.',
      'When every card is face up, tap Auto-finish to sweep them home.',
      'Your game saves automatically.',
    ]],
  ]);
}
function menuSheet() {
  openSheet('Menu',
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => { closeSheet(); howToPlay(); } }, 'How to play'),
      phase === 'play' && h('button', { class: 'btn', onclick: () => confirmSheet('New deal?', 'Abandon this game and deal a new one.', 'Deal', startGame, 'gold') }, 'New deal'),
      phase !== 'setup' && h('button', { class: 'btn', onclick: () => { closeSheet(); stopTimer(); phase = 'setup'; render(); } }, 'Change settings'),
      h('a', { class: 'btn blue', href: HOME }, 'All games'),
    ),
  );
}

// ---------------------------------------------------------------- setup
function renderSetup() {
  const saved = loadSaved();
  const best = bestStore.get()[setup.draw];
  app.append(h('div', { class: 'screen' },
    setupTopbar(HOME, howToPlay),
    h('div', { class: 'logo' }, h('h1', {}, 'SOLITAIRE'), h('p', {}, 'Klondike. Build every suit from Ace to King.')),
    h('div', { class: 'center' }, cardEl(null, { scale: 0.9, anim: 'A_S' })),
    saved && h('button', { class: 'btn green continue', onclick: () => { g = saved; phase = 'play'; startTimer(); render(); } },
      h('div', {}, 'Continue game'), h('div', { class: 'btn-sub' }, `Draw ${saved.draw} · ${saved.moves} moves · score ${saved.score}`)),
    h('div', { class: 'sec-title' }, 'Draw'),
    choiceRow([[1, 'Draw 1', 'Easier'], [3, 'Draw 3', 'Classic challenge']], setup.draw, (v) => { setup.draw = v; setupStore.set(setup); render(); }),
    h('div', { class: 'best-line dim center small' }, best ? `Best (Draw ${setup.draw}): ${best.score} points · ${fmtTime(best.ms)}` : ''),
    h('button', {
      class: 'btn gold', onclick: () => (saved ? confirmSheet('New deal?', 'This replaces your saved game.', 'Deal', startGame, 'gold') : startGame()),
    }, 'Deal'),
  ));
}

// ---------------------------------------------------------------- play
function startGame() {
  closeSheet();
  sfx.flip();
  g = S.newGame({ draw: setup.draw });
  phase = 'play';
  justKey = null;
  startTimer();
  render();
}
function startTimer() {
  stopTimer();
  timerId = setInterval(() => { if (refs.time && g && !g.won) refs.time.textContent = fmtTime(Date.now() - g.startedAt); }, 1000);
}
function stopTimer() { clearInterval(timerId); timerId = null; }

function metrics() {
  const W = Math.min(window.innerWidth, 540) - 12;
  const gap = 4;
  const cw = Math.floor((W - gap * 6) / 7);
  const s = cw / 90;
  const ch = Math.round(126 * s);
  return { s, cw, ch, gap };
}

function face(card, s, key) {
  const wrap = h('div', { class: 'card' + (key && key === justKey ? ' just' : '') });
  wrap.append(cardEl(card, { scale: s, animate: card.rank > 10 }));
  wrap.append(h('div', { class: 'idx ' + (S.isRed(card) ? 'r' : 'b') }, `${rankLabel(card.rank)}${SUIT_GLYPH[card.suit]}`));
  return wrap;
}
function back(s) {
  const wrap = h('div', { class: 'card' });
  wrap.append(cardEl(null, { scale: s, back: 'blue' }));
  return wrap;
}

function renderPlay() {
  const { s, cw, ch, gap } = metrics();
  refs.cardEls = new Map();
  const vars = { '--cw': `${cw}px`, '--ch': `${ch}px`, '--gap': `${gap}px` };

  // --- top row: stock, waste, (gap), foundations
  const stock = g.stock.length
    ? h('div', { class: 'col', style: { height: `${ch}px` }, onclick: tapStock }, back(s))
    : h('div', { class: 'spot', onclick: tapStock }, g.waste.length ? '↻' : '');
  const waste = h('div', { class: 'waste', style: { gridColumn: 'span 2', width: 'auto' } });
  const show = g.waste.slice(g.draw === 3 ? -3 : -1);
  const fan = Math.min(cw * 0.42, 22);
  show.forEach((c, i) => {
    const isTop = i === show.length - 1;
    const el = face(c, s, isTop ? 'waste' : null);
    el.style.left = `${i * fan}px`;
    if (isTop) el.addEventListener('click', () => tapSource({ from: 'waste' }, el));
    else el.style.pointerEvents = 'none';
    waste.append(el);
  });
  refs.waste = waste;
  const founds = S.SUIT_ORDER.map((suit) => {
    const f = g.foundations[suit];
    if (!f.length) return h('div', { class: 'spot f', 'data-f': suit }, h('span', { class: 'glyph' }, SUIT_GLYPH[suit]));
    const el = face(f[f.length - 1], s, `f-${suit}`);
    el.style.position = 'relative';
    el.addEventListener('click', () => tapSource({ from: 'foundation', suit }, el));
    return h('div', { class: 'col', style: { height: `${ch}px` }, 'data-f': suit }, el);
  });
  const top = h('div', { class: 'toprow', style: vars }, stock, waste, ...founds);

  // --- tableau
  const availH = window.innerHeight - (ch + 190);
  const cols = g.tableau.map((col, ci) => {
    const downs = col.filter((x) => !x.up).length;
    const ups = col.length - downs;
    const downOff = Math.max(5, Math.round(ch * 0.1));
    let upOff = Math.max(16, Math.round(ch * 0.28));
    const need = downs * downOff + Math.max(0, ups - 1) * upOff + ch;
    if (need > availH && ups > 1) upOff = Math.max(14, Math.floor((availH - ch - downs * downOff) / (ups - 1)));
    const el = h('div', { class: 'col', 'data-col': ci });
    let y = 0;
    if (!col.length) {
      el.append(h('div', { class: 'spot', onclick: () => {} }, 'K'));
      el.style.height = `${ch}px`;
      return el;
    }
    col.forEach((x, idx) => {
      const c = x.up ? face(x.card, s, `t-${ci}-${idx}`) : back(s);
      c.style.top = `${y}px`;
      if (x.up) c.addEventListener('click', () => tapSource({ from: 'tableau', col: ci, idx }, c));
      refs.cardEls.set(`t-${ci}-${idx}`, c);
      el.append(c);
      y += x.up ? upOff : downOff;
    });
    el.style.height = `${y - (col[col.length - 1].up ? upOff : downOff) + ch}px`;
    return el;
  });
  const tableau = h('div', { class: 'tableau', style: vars }, cols);

  app.append(h('div', { class: 'screen full' },
    gameTopbar(`Solitaire · Draw ${g.draw}`, menuSheet),
    h('div', { class: 'sstats' },
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Score'), h('div', { class: 'v' }, g.score)),
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Moves'), h('div', { class: 'v' }, g.moves)),
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Time'), refs.time = h('div', { class: 'v' }, fmtTime(Date.now() - g.startedAt))),
    ),
    top,
    tableau,
    S.canAutoComplete(g)
      ? h('button', { class: 'btn gold auto-btn', onclick: autoFinish }, 'Auto-finish')
      : null,
    h('div', { class: 'sfoot' },
      h('button', { class: 'btn', disabled: !g.history.length || null, onclick: doUndo }, 'Undo'),
      h('button', { class: 'btn blue', onclick: showHint }, 'Hint'),
      h('button', { class: 'btn', onclick: () => confirmSheet('New deal?', 'Abandon this game and deal a new one.', 'Deal', startGame, 'gold') }, 'New'),
    ),
  ));
}

function nope(el) {
  el.classList.remove('nope');
  void el.offsetWidth;
  el.classList.add('nope');
  buzz(20);
}

function tapStock() {
  if (busy) return;
  if (S.drawStock(g)) {
    sfx.flip();
    justKey = 'waste';
    after();
  }
}

function tapSource(src, el) {
  if (busy) return;
  const dests = S.destinations(g, src);
  if (!dests.length) { nope(el); return; }
  const d = dests[0];
  const moved = S.cardsAt(g, src).length;
  const r = S.move(g, src, d);
  if (!r) { nope(el); return; }
  if (d.to === 'foundation') { sfx.chip(g.foundations[d.suit].length % 8); justKey = `f-${d.suit}`; }
  else { sfx.flip(); justKey = `t-${d.col}-${g.tableau[d.col].length - moved}`; }
  after();
}

function doUndo() {
  if (busy || !S.undo(g)) return;
  sfx.click();
  justKey = null;
  after();
}

function showHint() {
  if (busy) return;
  const hn = S.hint(g);
  if (!hn) { toast('No moves left. Try Undo or a new deal.', { kind: 'bad', ms: 2200 }); return; }
  sfx.select();
  if (hn.stock) {
    const el = app.querySelector('.toprow > :first-child');
    el?.classList.add('hint');
    toast(g.stock.length ? 'Deal from the deck.' : 'Recycle the waste pile.', { ms: 1400 });
    return;
  }
  let el;
  if (hn.src.from === 'waste') el = refs.waste.lastChild;
  else el = refs.cardEls.get(`t-${hn.src.col}-${hn.src.idx}`);
  el?.classList.add('hint');
}

async function autoFinish() {
  if (busy) return;
  busy = true;
  while (S.autoStep(g)) {
    sfx.chip(Object.values(g.foundations).reduce((a, f) => a + f.length, 0) % 8);
    justKey = null;
    render();
    await sleep(70);
  }
  busy = false;
  after();
}

function after() {
  save();
  if (g.won) return win();
  render();
}

function win() {
  stopTimer();
  saveStore.clear();
  const ms = g.endedAt - g.startedAt;
  const all = bestStore.get();
  const prev = all[g.draw];
  g.newBest = !prev || g.score > prev.score || (g.score === prev.score && ms < prev.ms);
  if (g.newBest) { all[g.draw] = { score: g.score, ms }; bestStore.set(all); }
  sfx.fanfare();
  phase = 'over';
  render();
}

function renderOver() {
  const ms = g.endedAt - g.startedAt;
  app.append(h('div', { class: 'screen' },
    gameTopbar('Solitaire', menuSheet),
    h('div', { class: 'big-msg gold' }, 'You won!'),
    h('div', { class: 'center' }, cardEl(null, { scale: 1, anim: 'K_S' })),
    h('div', { class: 'panel rows' },
      h('div', { class: 'r' }, h('span', {}, 'Score'), h('span', { class: 'gold-text' }, g.score)),
      h('div', { class: 'r' }, h('span', {}, 'Moves'), h('span', {}, g.moves)),
      h('div', { class: 'r' }, h('span', {}, 'Time'), h('span', {}, fmtTime(ms))),
    ),
    g.newBest && h('div', { class: 'center gold-text' }, `New best for Draw ${g.draw}!`),
    h('button', { class: 'btn gold', onclick: startGame }, 'Deal again'),
    h('button', { class: 'btn', onclick: () => { phase = 'setup'; render(); } }, 'Settings'),
    h('a', { class: 'btn blue', href: HOME }, 'All games'),
  ));
}

function render() {
  mountScreen(app, phase, () => {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay();
    else renderOver();
  });
}

onWidthChange(() => { if (!busy) render(); });
window.addEventListener('pagehide', save);
window.__sol = { get game() { return g; }, S, render };
preloadCards();
render();
