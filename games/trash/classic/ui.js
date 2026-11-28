// TRASH — Classic mode UI.
import * as T from '../engine.js';
import { cardEl, preloadCards } from '../../../shared/cards.js';
import { sfx } from '../../../shared/sfx.js';
import { cardName } from '../../../shared/deck.js';
import {
  h, toast, openSheet, closeSheet, confirmSheet, mountScreen, onWidthChange, buzz, store,
  gameTopbar, setupTopbar, choiceRow, howToSheet,
} from '../../../shared/ui.js';

const HOME = '../../../index.html';
const app = document.getElementById('app');
const setupStore = store('cb_trash_setup', {});
const setup = { opponents: 1, length: 'quick', ...setupStore.get() };

let g = null;
let phase = 'setup'; // setup | play | over
let busy = false;
let msg = '';
let just = null; // { p, i } slot that just changed, for a flip animation
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- sheets
function howToPlay() {
  howToSheet([
    ['The row', [
      'You have a row of face-down cards: slots A, 2, 3 … 10.',
      'On your turn, draw from the deck, or take the top discard if you can use it.',
    ]],
    ['Placing', [
      'A number card goes in its own slot (Ace = A). Tap the glowing slot.',
      'You pick up the card that was hiding there and keep going. Chain reactions!',
      [h('span', { class: 'gold-text' }, 'Jacks are wild:'), ' put one in any face-down slot. If you later draw the real card for that slot, swap it in and the Jack keeps working.'],
      [h('span', { class: 'red-text' }, 'Queens and Kings are trash.'), ' So is any number whose slot is already filled. Your turn ends and it goes to the discard.'],
    ]],
    ['Winning', [
      'Turn every slot face up to win the round.',
      'Full game: the winner plays the next round with one fewer slot. First to win with a single slot takes the game.',
    ]],
  ]);
}

function menuSheet() {
  openSheet('Menu',
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => { closeSheet(); howToPlay(); } }, 'How to play'),
      phase === 'play' && h('button', { class: 'btn', onclick: () => confirmSheet('New game?', 'Deal a fresh game with the same settings.', 'Deal', startGame, 'gold') }, 'New game'),
      phase !== 'setup' && h('button', { class: 'btn', onclick: () => { closeSheet(); phase = 'setup'; render(); } }, 'Change settings'),
      h('a', { class: 'btn blue', href: HOME }, 'All games'),
    ),
  );
}

// ---------------------------------------------------------------- setup
function renderSetup() {
  const pick = (k) => (v) => { setup[k] = v; setupStore.set(setup); render(); };
  app.append(h('div', { class: 'screen' },
    setupTopbar(HOME, howToPlay),
    h('div', { class: 'logo' }, h('h1', {}, 'TRASH'), h('p', {}, 'Fill your row from Ace to 10. Jacks are wild.')),
    h('div', { class: 'center' }, cardEl(null, { scale: 0.9, anim: 'J_C' })),
    h('div', { class: 'sec-title' }, 'Opponents'),
    choiceRow([[1, '1 CPU'], [2, '2 CPUs'], [3, '3 CPUs']], setup.opponents, pick('opponents')),
    h('div', { class: 'sec-title' }, 'Game length'),
    choiceRow(Object.entries(T.LENGTHS).map(([id, L]) => [id, L.name, L.desc]), setup.length, pick('length')),
    h('button', { class: 'btn gold', onclick: startGame }, 'Deal'),
  ));
}

// ---------------------------------------------------------------- play
function startGame() {
  closeSheet();
  sfx.flip();
  g = T.newGame(setup);
  phase = 'play';
  busy = false;
  just = null;
  msg = 'Your turn: draw from the deck.';
  afterChange();
}

const W = () => Math.min(window.innerWidth, 540) - 20;
const rowScale = () => Math.min(0.95, (W() - 4 * 6) / (5 * 90));

function oppRow(p, idx) {
  const s = Math.min(0.24, (W() - 90) / (10 * 92));
  const mini = h('div', { class: 'mini' },
    p.slots.map((sl) => (sl.up ? cardEl(sl.card, { scale: s }) : cardEl(null, { scale: s, back: 'red' }))),
  );
  const done = p.slots.filter((x) => x.up).length;
  return h('div', { class: 'opp' + (g.turn === idx ? ' active' : '') },
    h('div', { class: 'who' }, p.name, h('small', {}, `${done}/${p.slots.length} up`)),
    mini,
  );
}

function renderPlay() {
  const me = g.players[0];
  const myTurn = g.turn === 0 && !busy;
  const top = T.topDiscard(g);
  const targets = myTurn && g.phase === 'place' ? T.targetsFor(me, g.holding) : [];
  const canTakeDiscard = myTurn && g.phase === 'draw' && top && T.canUse(me, top);
  const rs = rowScale();
  const ps = Math.min(0.8, rs);

  const stockBox = h('div', { class: 'pilebox' + (myTurn && g.phase === 'draw' ? ' live' : '') },
    h('div', { class: 'tap', onclick: () => humanTake('stock') }, cardEl(null, { scale: ps, back: 'blue' })),
    `Deck · ${g.stock.length}`,
  );
  const discardBox = h('div', { class: 'pilebox' + (canTakeDiscard ? ' live' : '') + (top ? '' : ' empty') },
    h('div', { class: 'tap', onclick: () => humanTake('discard') },
      top ? cardEl(top, { scale: ps, animate: true }) : h('div', { class: 'slotbox', style: { width: `${90 * ps}px`, height: `${126 * ps}px` } })),
    'Discard',
  );
  const holdBox = h('div', { class: 'holding' },
    g.holding
      ? cardEl(g.holding, { scale: ps * 1.1, animate: true })
      : h('div', { class: 'slotbox', style: { width: `${99 * ps}px`, height: `${139 * ps}px` } }),
    g.turn === 0 ? 'In hand' : `${g.players[g.turn].name}'s hand`,
  );
  if (g.holding) holdBox.firstChild.classList.add('just');

  const row = h('div', { class: 'myrow' });
  me.slots.forEach((sl, i) => {
    const isT = targets.includes(i);
    const face = sl.up ? cardEl(sl.card, { scale: rs, animate: true }) : cardEl(null, { scale: rs, back: 'blue' });
    if (just && just.p === 0 && just.i === i) face.classList.add('just');
    const wrap = h('div', { class: 'slot-wrap' + (isT ? ' target' : ''), onclick: () => isT && humanPlace(i) },
      face,
      sl.up && T.isWild(sl.card) && h('div', { class: 'wild-tag' }, 'WILD'),
      h('div', { class: 'num' }, T.slotLabel(i)),
    );
    row.append(wrap);
  });

  const upCount = me.slots.filter((x) => x.up).length;
  app.append(h('div', { class: 'screen' },
    gameTopbar(`Trash · Round ${g.round}`, menuSheet),
    h('div', { class: 'stack' }, g.players.slice(1).map((p, i) => oppRow(p, i + 1))),
    h('div', { class: 'center-row' }, stockBox, discardBox, holdBox),
    h('div', { class: 'status-line' }, msg),
    h('div', { class: 'row-title' }, h('span', {}, 'Your row'), h('span', { class: 'gold-text' }, `${upCount}/${me.slots.length} face up`)),
    row,
  ));
}

function say(text) {
  msg = text;
}

async function humanTake(from) {
  if (busy || g.turn !== 0 || g.phase !== 'draw') return;
  const me = g.players[0];
  if (from === 'discard' && !T.canUse(me, T.topDiscard(g))) {
    toast("You can't use that card. Draw from the deck.", { kind: 'bad' });
    return;
  }
  const c = T.take(g, from);
  sfx.flip();
  describeHolding(me, c, true);
  render();
  await maybeAutoDiscard();
}

function describeHolding(p, c, mine) {
  const who = mine ? 'You' : p.name;
  if (T.isTrash(c)) say(`${who} drew the ${cardName(c)}. Trash!`);
  else if (!T.canUse(p, c)) say(`${who} can't use the ${cardName(c)}: that slot is already up.`);
  else if (T.isWild(c)) say(mine ? `A Jack! Tap any face-down slot.` : `${p.name} has a wild Jack.`);
  else say(mine ? `Place the ${cardName(c)} in slot ${T.slotLabel(T.slotFor(c))}.` : `${p.name} places the ${cardName(c)}.`);
}

async function humanPlace(i) {
  if (busy || g.turn !== 0 || g.phase !== 'place') return;
  const r = T.place(g, i);
  if (!r) return;
  sfx.chip(i);
  just = { p: 0, i };
  if (r.roundOver) return roundWon();
  describeHolding(g.players[0], g.holding, true);
  if (r.wasUp) say(`Swapped the Jack out of slot ${T.slotLabel(i)}. ${msg}`);
  render();
  await maybeAutoDiscard();
}

// If the held card can't go anywhere, trash it automatically after a beat.
async function maybeAutoDiscard() {
  const me = g.players[0];
  if (g.turn !== 0 || g.phase !== 'place' || T.canUse(me, g.holding)) return;
  busy = true;
  render();
  await sleep(1000);
  T.discardHolding(g);
  sfx.lose();
  busy = false;
  just = null;
  afterChange();
}

async function runCpu() {
  while (phase === 'play' && T.isCpuTurn(g)) {
    busy = true;
    const p = T.current(g);
    const step = T.cpuStep(g);
    await sleep(step.kind === 'take' ? 700 : 600);
    if (step.kind === 'take') {
      const c = T.take(g, step.from);
      sfx.flip();
      describeHolding(p, c, false);
      if (step.from === 'discard') say(`${p.name} grabs the ${cardName(c)} from the discard.`);
    } else if (step.kind === 'place') {
      const r = T.place(g, step.slot);
      sfx.chip(step.slot);
      just = { p: g.turn, i: step.slot };
      if (r.roundOver) { busy = false; return roundWon(); }
      say(`${p.name} placed it in slot ${T.slotLabel(step.slot)} and picks up the ${cardName(g.holding)}.`);
    } else {
      say(`${p.name} trashes the ${cardName(g.holding)}.`);
      T.discardHolding(g);
      just = null;
    }
    busy = false;
    render();
  }
  if (phase === 'play' && g.turn === 0 && g.phase === 'draw') {
    const top = T.topDiscard(g);
    say(top && T.canUse(g.players[0], top)
      ? `Your turn. You can take the ${cardName(top)} from the discard!`
      : 'Your turn: draw from the deck.');
    render();
  }
}

function afterChange() {
  render();
  if (T.isCpuTurn(g)) runCpu();
}

async function roundWon() {
  const p = g.players[g.roundWinner];
  busy = true;
  render();
  await sleep(500);
  busy = false;
  if (g.over) {
    phase = 'over';
    if (g.winner === 0) sfx.fanfare(); else sfx.doom();
    return render();
  }
  if (g.roundWinner === 0) sfx.fanfare(); else sfx.lose();
  buzz(40);
  openSheet(g.roundWinner === 0 ? 'You won the round!' : `${p.name} won the round`,
    h('p', {}, g.roundWinner === 0
      ? `Next round you only need ${p.target} slots.`
      : `${p.name} drops to ${p.target} slots next round.`),
    h('div', { class: 'panel rows' },
      g.players.map((q) => h('div', { class: 'r' }, h('span', {}, q.name), h('span', { class: q.target <= 3 ? 'red-text' : '' }, `${q.target} slots`))),
    ),
    h('div', { class: 'btns' }, h('button', {
      class: 'btn gold', onclick: () => {
        closeSheet();
        T.nextRound(g);
        just = null;
        say(g.turn === 0 ? 'New round. Your turn: draw from the deck.' : `New round. ${T.current(g).name} goes first.`);
        afterChange();
      },
    }, `Deal round ${g.round + 1}`)),
  );
}

function renderOver() {
  const won = g.winner === 0;
  app.append(h('div', { class: 'screen' },
    gameTopbar('Trash', menuSheet),
    h('div', { class: 'big-msg ' + (won ? 'gold' : 'red') }, won ? 'You win!' : `${g.players[g.winner].name} wins`),
    h('div', { class: 'center' }, cardEl(null, { scale: 1, anim: won ? 'JOKER_T' : 'JOKER_F' })),
    g.length === 'full' && h('div', { class: 'panel rows' },
      h('div', { class: 'sec-title' }, `After ${g.round} rounds`),
      g.players.map((q) => h('div', { class: 'r' }, h('span', {}, q.name), h('span', {}, `${q.roundsWon} rounds won · ${q.target} slots`))),
    ),
    h('button', { class: 'btn gold', onclick: startGame }, 'Play again'),
    h('button', { class: 'btn', onclick: () => { phase = 'setup'; render(); } }, 'Settings'),
    h('a', { class: 'btn blue', href: HOME }, 'All games'),
  ));
}

function render() {
  mountScreen(app, phase === 'play' ? `play-${g.round}` : phase, () => {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay();
    else renderOver();
  });
}

onWidthChange(() => { if (!busy) render(); });
window.__trash = { get game() { return g; }, T };
preloadCards();
render();
