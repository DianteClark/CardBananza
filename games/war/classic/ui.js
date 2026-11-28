// WAR — Classic mode UI.
import * as C from './engine.js';
import { cardEl, preloadCards } from '../../../shared/cards.js';
import { sfx } from '../../../shared/sfx.js';
import { cardName } from '../../../shared/deck.js';
import { h, openSheet, closeSheet, confirmSheet, mountScreen, onWidthChange, buzz, store } from '../../../shared/ui.js';

const app = document.getElementById('app');
const setupStore = store('cb_warclassic_setup', {});
const setup = { length: 'quick', ...setupStore.get() };

let g = null;
let phase = 'setup';
let busy = false;
let auto = false;
const refs = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, auto ? ms * 0.55 : ms));
const bigScale = () => Math.min(1.3, (Math.min(window.innerWidth, 540) - 90) / 2 / 90);

function topbar(title) {
  const mute = h('button', {
    class: 'icon-btn' + (sfx.muted ? ' dim' : ''), 'aria-label': 'Toggle sound',
    onclick: (e) => { const m = sfx.toggle(); e.currentTarget.classList.toggle('dim', m); e.currentTarget.textContent = m ? 'SFX OFF' : 'SFX'; },
  }, sfx.muted ? 'SFX OFF' : 'SFX');
  return h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: menuSheet }, '≡'),
    h('div', { class: 'title' }, title),
    mute,
  );
}

function menuSheet() {
  sfx.click();
  openSheet('Menu',
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => { closeSheet(); howToPlay(); } }, 'How to play'),
      phase === 'play' && h('button', {
        class: 'btn', onclick: () => confirmSheet('New game?', 'Shuffle and deal a fresh game.', 'Deal', () => { auto = false; startGame(); }, 'gold'),
      }, 'New game'),
      h('a', { class: 'btn red', href: '../' }, 'Play the Remix: Plebes at War'),
      h('a', { class: 'btn blue', href: '../../../index.html' }, 'All games'),
    ),
  );
}

function howToPlay() {
  openSheet('How to play',
    h('ul', { class: 'howto' },
      h('li', {}, 'The deck is split between you and the CPU.'),
      h('li', {}, 'Each round, both of you flip your top card. Higher rank takes both. Aces are high.'),
      h('li', {}, h('span', { class: 'gold-text' }, 'Tie = WAR!'), ' Each side lays 3 cards face down and flips one more. Winner takes the whole pot.'),
      h('li', {}, 'Run out of cards and you lose. Quick games end after 40 rounds: most cards wins.'),
      h('li', {}, 'Classic War is pure luck. Want choices? Try the Remix, ', h('span', { class: 'red-text' }, 'Plebes at War'), '.'),
    ),
    h('div', { class: 'btns' }, h('button', { class: 'btn gold', onclick: closeSheet }, 'Got it')),
  );
}

// ---------------------------------------------------------------- setup
function renderSetup() {
  app.append(h('div', { class: 'screen' },
    h('div', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '../../../index.html', style: { textDecoration: 'none' } }, '← Games'),
      h('div', { class: 'title' }),
      h('button', { class: 'icon-btn', onclick: howToPlay }, '?'),
    ),
    h('div', { class: 'logo' }, h('h1', {}, 'WAR'), h('p', {}, 'The classic. Flip, compare, conquer.')),
    h('div', { class: 'center' }, cardEl(null, { scale: 0.9, anim: 'K_S' })),
    h('div', { class: 'sec-title' }, 'Game length'),
    h('div', { class: 'length-opts' },
      Object.entries(C.LENGTHS).map(([id, L]) => h('button', {
        class: 'opt' + (setup.length === id ? ' on' : ''),
        onclick: () => { setup.length = id; setupStore.set(setup); sfx.select(); render(); },
      }, L.name, h('small', {}, L.desc))),
    ),
    h('button', { class: 'btn gold', onclick: startGame }, 'Deal'),
  ));
}

// ---------------------------------------------------------------- play
function startGame() {
  closeSheet();
  sfx.flip();
  g = C.newGame(setup);
  phase = 'play';
  busy = false;
  render();
}

function slot(card, s) {
  return h('div', { class: 'slot' + (card ? '' : ' empty'), style: card ? {} : { width: `${90 * s}px`, height: `${126 * s}px` } },
    card ? cardEl(card, { scale: s, animate: true }) : null,
  );
}

function renderPlay(view = {}) {
  const s = bigScale();
  const total = g.you.length + g.cpu.length || 1;
  const cap = C.LENGTHS[g.length].rounds;
  refs.cpuSlot = slot(view.cpu, s);
  refs.youSlot = slot(view.you, s);
  if (view.cpu) refs.cpuSlot.firstChild?.classList.add('flip-in');
  if (view.you) refs.youSlot.firstChild?.classList.add('flip-in');
  const burn = (n, back) => h('div', { class: 'burn' }, Array.from({ length: n }, () => cardEl(null, { scale: 0.22, back })));

  refs.duel = h('div', { class: 'duel' },
    h('div', {}, h('div', { class: 'lbl' }, 'CPU'), refs.cpuSlot, burn(view.burnedCpu || 0, 'red')),
    h('div', { class: 'vs dim' }, 'VS'),
    h('div', {}, h('div', { class: 'lbl' }, 'You'), refs.youSlot, burn(view.burnedYou || 0, 'blue')),
  );
  app.append(h('div', { class: 'screen' },
    topbar(`War · Classic`),
    h('div', { class: 'share' },
      h('i', { class: 'you', style: { width: `${(g.you.length / total) * 100}%` } }),
      h('i', { class: 'cpu', style: { width: `${(g.cpu.length / total) * 100}%` } }),
    ),
    h('div', { class: 'counts' },
      h('span', { class: 'blue-text' }, `You ${g.you.length}`),
      h('span', { class: 'dim' }, g.length === 'quick' ? `Round ${g.round}/${cap}` : `Round ${g.round}`),
      h('span', { class: 'red-text' }, `CPU ${g.cpu.length}`),
    ),
    h('div', { class: 'table' },
      h('div', { class: 'pile' }, cardEl(null, { scale: 0.45, back: 'red' }), h('span', { class: 'n red-text' }, g.cpu.length)),
      refs.duel,
      h('div', { class: 'pile', onclick: () => !auto && flipOnce() }, cardEl(null, { scale: 0.45, back: 'blue' }), h('span', { class: 'n blue-text' }, g.you.length)),
    ),
    refs.line = h('div', { class: 'round-line' }, view.line || (g.round === 0 ? 'Tap Flip (or your pile) to play a round.' : '')),
    h('div', { class: 'controls' },
      h('button', { class: 'btn ' + (auto ? 'green' : 'blue'), onclick: toggleAuto }, auto ? 'Auto: ON' : 'Auto'),
      h('button', { class: 'btn red', disabled: (busy || auto) || null, onclick: flipOnce }, 'Flip!'),
    ),
  ));
}

function banner(kind, text) {
  refs.duel.append(h('div', { class: 'banner ' + kind }, text));
}

async function flipOnce() {
  if (busy || g.over) return;
  busy = true;
  const res = C.playRound(g);
  // Animate each step (more than one step means there was a War).
  for (let k = 0; k < res.steps.length; k++) {
    const st = res.steps[k];
    sfx.flip();
    render({ you: st.you, cpu: st.cpu, burnedYou: st.burnedYou, burnedCpu: st.burnedCpu });
    await sleep(k === 0 ? 450 : 700);
    if (k < res.steps.length - 1) {
      sfx.war();
      buzz([30, 30, 60]);
      banner('war', 'WAR!');
      await sleep(1000);
    }
  }
  const last = res.steps[res.steps.length - 1];
  const won = res.winner === 'you';
  if (won) sfx.chip(Math.min(6, res.pot / 2)); else sfx.lose();
  banner(won ? 'win' : 'lose', won ? `+${res.pot}` : `-${res.pot / 2 | 0}`);
  refs.line.textContent = won
    ? `Your ${cardName(last.you)} takes ${res.pot} cards.`
    : `The CPU's ${cardName(last.cpu)} takes ${res.pot} cards.`;
  await sleep(res.steps.length > 1 ? 1100 : 650);
  busy = false;
  if (g.over) return finish();
  render({ line: refs.line.textContent });
  if (auto) flipOnce();
}

function toggleAuto() {
  auto = !auto;
  sfx.click();
  render({ line: refs.line?.textContent });
  if (auto && !busy) flipOnce();
}

async function finish() {
  auto = false;
  phase = 'over';
  if (g.winner === 'you') sfx.fanfare(); else if (g.winner === 'cpu') sfx.doom();
  render();
}

function renderOver() {
  const msg = g.winner === 'tie' ? "It's a draw!" : g.winner === 'you' ? 'You win!' : 'The CPU wins';
  app.append(h('div', { class: 'screen' },
    topbar('War · Classic'),
    h('div', { class: 'big-msg ' + (g.winner === 'cpu' ? 'red' : 'gold') }, msg),
    h('div', { class: 'center' }, cardEl(null, { scale: 1, anim: g.winner === 'cpu' ? 'K_D' : 'K_H' })),
    h('div', { class: 'panel rows' },
      h('div', { class: 'r' }, h('span', {}, 'Your cards'), h('span', { class: 'blue-text' }, g.you.length)),
      h('div', { class: 'r' }, h('span', {}, 'CPU cards'), h('span', { class: 'red-text' }, g.cpu.length)),
      h('div', { class: 'r' }, h('span', {}, 'Rounds'), h('span', {}, g.round)),
      h('div', { class: 'r' }, h('span', {}, 'Wars'), h('span', { class: 'gold-text' }, g.wars)),
    ),
    h('button', { class: 'btn gold', onclick: startGame }, 'Play again'),
    h('a', { class: 'btn red', href: '../' }, 'Try the Remix: Plebes at War'),
    h('button', { class: 'btn', onclick: () => { phase = 'setup'; render(); } }, 'Settings'),
  ));
}

function render(view) {
  const key = phase === 'play' ? 'play' : phase;
  mountScreen(app, key, () => {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay(view);
    else renderOver();
  });
}

onWidthChange(() => { if (!busy) render(); });
window.__warclassic = { get game() { return g; }, C };
preloadCards();
render();
