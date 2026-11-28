// GO FISH — Classic mode UI.
import * as F from '../engine.js';
import { cardEl, preloadCards } from '../../../shared/cards.js';
import { sfx } from '../../../shared/sfx.js';
import { cardName, rankName } from '../../../shared/deck.js';
import {
  h, toast, openSheet, closeSheet, confirmSheet, mountScreen, onWidthChange, buzz, store,
  gameTopbar, setupTopbar, choiceRow, howToSheet,
} from '../../../shared/ui.js';

const HOME = '../../../index.html';
const app = document.getElementById('app');
const setupStore = store('cb_gofish_setup', {});
const setup = { opponents: 1, skill: 'normal', ...setupStore.get() };

let g = null;
let phase = 'setup';
let busy = false;
let selRank = null;
let selTarget = 1;
let lastDrawn = null; // card you just fished, shown briefly
let lines = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plural = (r) => `${rankName(r)}s`;
const W = () => Math.min(window.innerWidth, 540) - 20;

function log(text) {
  lines.push(text);
  lines = lines.slice(-2);
}

// ---------------------------------------------------------------- sheets
function howToPlay() {
  howToSheet([
    ['Your turn', [
      'Tap a card to pick a rank you hold, pick who to ask, then tap Ask.',
      'If they have any of that rank, they must hand over every one, and you go again.',
      [h('span', { class: 'blue-text' }, 'Go fish!'), ' If they have none, draw a card from the pond. Fish up the rank you asked for and you go again.'],
    ]],
    ['Books', [
      'Collect all four cards of a rank to make a book. Books are set down automatically.',
      'When all 13 books are made, whoever has the most wins.',
    ]],
    ['Tips', [
      'Everyone hears what you ask for. The CPUs remember (on Normal and Hard they remember well).',
      'If someone asked for 7s earlier, they probably still have one.',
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
    h('div', { class: 'logo' }, h('h1', {}, 'GO FISH'), h('p', {}, 'Ask for cards. Make books. Remember everything.')),
    h('div', { class: 'center' }, cardEl(null, { scale: 0.9, anim: 'A_D' })),
    h('div', { class: 'sec-title' }, 'Opponents'),
    choiceRow([[1, '1 CPU'], [2, '2 CPUs'], [3, '3 CPUs']], setup.opponents, pick('opponents')),
    h('div', { class: 'sec-title' }, 'CPU memory'),
    choiceRow(Object.entries(F.SKILLS).map(([id, s]) => [id, s.name]), setup.skill, pick('skill')),
    h('button', { class: 'btn gold', onclick: startGame }, 'Deal'),
  ));
}

// ---------------------------------------------------------------- play
function startGame() {
  closeSheet();
  sfx.flip();
  g = F.newGame(setup);
  phase = 'play';
  busy = false;
  selRank = null;
  selTarget = 1;
  lastDrawn = null;
  lines = [];
  log('Your turn. Pick a card, then ask.');
  render();
}

function oppPanel(p, i) {
  const n = p.hand.length;
  const backs = h('div', { class: 'backs' },
    Array.from({ length: Math.min(n, 12) }, () => cardEl(null, { scale: 0.24, back: 'red' })),
  );
  const single = g.players.length === 2;
  return h('button', {
    class: 'opp' + (!single && selTarget === i ? ' sel' : '') + (g.turn === i ? ' turn' : '') + (n ? '' : ' out'),
    onclick: () => { if (!n || busy) return; selTarget = i; sfx.select(); render(); },
  },
    h('div', { class: 'top' }, h('span', {}, p.name + (g.turn === i ? ' · thinking…' : '')), h('span', { class: 'dim' }, `${n} card${n === 1 ? '' : 's'}`)),
    backs,
    h('div', { class: 'books' }, p.books.map((r) => h('span', { class: 'book' }, plural(r)))),
  );
}

function handView(me) {
  const n = me.hand.length;
  const s = Math.min(0.85, (W() / 4.4) / 90);
  const cw = 90 * s;
  const step = n > 1 ? Math.min(cw + 4, (W() - cw) / (n - 1)) : 0;
  const width = n ? cw + step * (n - 1) : cw;
  const hand = h('div', { class: 'hand', style: { width: `${width}px`, height: `${126 * s + 22}px` } });
  me.hand.forEach((c, k) => {
    const el = h('div', { class: 'hc' + (c.rank === selRank ? ' sel' : ''), style: { left: `${k * step}px` } },
      cardEl(c, { scale: s, animate: true }));
    el.addEventListener('click', () => {
      if (busy || g.turn !== 0) return;
      selRank = selRank === c.rank ? null : c.rank;
      sfx.select();
      render();
    });
    hand.append(el);
  });
  return hand;
}

function renderPlay() {
  const me = g.players[0];
  if (!g.players[selTarget]?.hand.length) {
    const alt = g.players.findIndex((p, i) => i > 0 && p.hand.length);
    if (alt > 0) selTarget = alt;
  }
  const myTurn = g.turn === 0 && !busy && !g.over;
  const target = g.players[selTarget];
  const canAsk = myTurn && selRank != null && target?.hand.length;
  const askLabel = selRank == null
    ? (myTurn ? 'Tap a card to choose a rank' : 'Waiting…')
    : `Ask ${target?.name ?? '—'} for ${plural(selRank)}`;

  app.append(h('div', { class: 'screen' },
    gameTopbar(`Go Fish · ${F.booksMade(g)}/13 books`, menuSheet),
    h('div', { class: 'opps' }, g.players.slice(1).map((p, i) => oppPanel(p, i + 1))),
    h('div', { class: 'pond' },
      h('div', { class: 'stack-ct' }, g.stock.length ? cardEl(null, { scale: 0.55, back: 'blue' }) : h('div', { style: { height: '69px' } }), `Pond · ${g.stock.length}`),
      lastDrawn && h('div', { class: 'drawn' }, cardEl(lastDrawn, { scale: 0.55, animate: true }), 'You drew'),
    ),
    h('div', { class: 'log' }, lines.length > 1 && h('span', { class: 'old' }, lines[0]), lines[lines.length - 1]),
    h('div', { class: 'mine' },
      h('span', {}, `Your hand · ${me.hand.length}`),
      h('div', { class: 'books' }, me.books.map((r) => h('span', { class: 'book' }, plural(r)))),
    ),
    handView(me),
    h('button', { class: 'btn red ask-btn', disabled: !canAsk || null, onclick: humanAsk }, askLabel),
  ));
  if (lastDrawn) app.querySelector('.drawn .pc')?.classList.add('flip-in');
}

function describe(ev) {
  const a = g.players[ev.asker];
  const you = ev.asker === 0;
  if (ev.alone) {
    return ev.drew ? `${you ? 'Nobody left to ask, so you fish' : `${a.name} fishes alone`}…` : 'The pond is empty.';
  }
  const t = g.players[ev.target];
  const asked = `${you ? 'You' : a.name} asked ${ev.target === 0 ? 'you' : t.name} for ${plural(ev.rank)}.`;
  if (ev.got) {
    return `${asked} ${ev.target === 0 ? 'You hand' : `${t.name} hands`} over ${ev.got}!`;
  }
  if (ev.lucky) return `${asked} Go fish… and ${you ? 'you' : 'they'} caught one! Go again.`;
  return `${asked} Go fish!`;
}

async function afterEvent(ev) {
  for (const r of ev.books) {
    const who = ev.asker === 0 ? 'You' : g.players[ev.asker].name;
    toast(`${who} made a book of ${plural(r)}!`, { kind: ev.asker === 0 ? 'gold' : '', ms: 1600 });
    if (ev.asker === 0) sfx.fanfare(); else sfx.coin();
  }
  if (g.over) return finish();
  if (g.turn === 0 && !g.players[0].hand.length && F.refillIfEmpty(g)) log('Out of cards, so you draw one from the pond.');
  if (F.isCpuTurn(g)) return runCpu();
  // Your turn again.
  if (F.noOneToAsk(g)) return fishAlone();
  if (selRank != null && !g.players[0].hand.some((c) => c.rank === selRank)) selRank = null;
  render();
}

async function humanAsk() {
  if (busy || g.turn !== 0 || selRank == null) return;
  busy = true;
  const ev = F.ask(g, selTarget, selRank);
  if (!ev) { busy = false; return; }
  const asked = `You asked ${g.players[ev.target].name} for ${plural(ev.rank)}.`;
  if (ev.got) log(describe(ev));
  else if (ev.lucky) log(`${asked} Go fish… you caught the ${cardName(ev.drew)}! Go again.`);
  else if (ev.drew) log(`${asked} Go fish! You drew the ${cardName(ev.drew)}.`);
  else log(`${asked} Go fish! The pond is empty.`);
  lastDrawn = ev.drew;
  if (ev.got) { sfx.win(); buzz(20); } else sfx.flip();
  if (!g.players[0].hand.some((c) => c.rank === selRank)) selRank = null;
  render();
  await sleep(ev.again ? 250 : 1000);
  busy = false;
  await afterEvent(ev);
}

async function fishAlone() {
  busy = true;
  render();
  await sleep(700);
  const ev = F.fishAlone(g);
  lastDrawn = ev.drew;
  log(ev.drew ? `Nobody left to ask. You fish up the ${cardName(ev.drew)}.` : 'The pond is empty.');
  sfx.flip();
  busy = false;
  await afterEvent(ev);
}

async function runCpu() {
  busy = true;
  render();
  while (F.isCpuTurn(g)) {
    F.refillIfEmpty(g);
    await sleep(900);
    lastDrawn = null;
    let ev;
    if (F.noOneToAsk(g)) ev = F.fishAlone(g);
    else {
      const c = F.cpuChoice(g);
      ev = F.ask(g, c.target, c.rank);
    }
    if (!ev) break;
    log(describe(ev));
    if (ev.target === 0 && ev.got) { sfx.lose(); buzz(40); } else sfx.flip();
    for (const r of ev.books) {
      toast(`${g.players[ev.asker].name} made a book of ${plural(r)}!`, { ms: 1600 });
      sfx.coin();
    }
    render();
    if (g.over) break;
  }
  busy = false;
  if (g.over) return finish();
  await sleep(500);
  if (!g.players[0].hand.length && F.refillIfEmpty(g)) log('Out of cards, so you draw one from the pond.');
  if (F.noOneToAsk(g)) return fishAlone();
  if (selRank != null && !g.players[0].hand.some((c) => c.rank === selRank)) selRank = null;
  render();
}

function finish() {
  phase = 'over';
  const w = F.winners(g);
  if (w.includes(0)) sfx.fanfare(); else sfx.doom();
  render();
}

function renderOver() {
  const w = F.winners(g);
  const st = F.standings(g);
  const head = w.length > 1
    ? (w.includes(0) ? "It's a tie, and you're in it!" : 'A tie at the top')
    : w[0] === 0 ? 'You win!' : `${g.players[w[0]].name} wins`;
  app.append(h('div', { class: 'screen' },
    gameTopbar('Go Fish', menuSheet),
    h('div', { class: 'big-msg ' + (w.includes(0) ? 'gold' : 'red') }, head),
    h('div', { class: 'center' }, cardEl(null, { scale: 1, anim: w.includes(0) ? 'A_D' : 'K_D' })),
    h('div', { class: 'panel rows' },
      st.map((x) => h('div', { class: 'r' }, h('span', { class: w.includes(x.i) ? 'gold-text' : '' }, x.name), h('span', {}, `${x.books} book${x.books === 1 ? '' : 's'}`))),
    ),
    h('button', { class: 'btn gold', onclick: startGame }, 'Play again'),
    h('button', { class: 'btn', onclick: () => { phase = 'setup'; render(); } }, 'Settings'),
    h('a', { class: 'btn blue', href: HOME }, 'All games'),
  ));
}

function render() {
  mountScreen(app, phase === 'play' ? 'play' : phase, () => {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay();
    else renderOver();
  });
}

onWidthChange(() => { if (!busy) render(); });
window.__gofish = { get game() { return g; }, F };
preloadCards();
render();
