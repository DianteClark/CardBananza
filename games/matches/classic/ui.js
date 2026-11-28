// MATCHES — Classic mode UI (Memory / Concentration).
import * as M from '../engine.js';
import { cardEl, preloadCards } from '../../../shared/cards.js';
import { sfx } from '../../../shared/sfx.js';
import { h, toast, openSheet, closeSheet, confirmSheet, mountScreen, onWidthChange, buzz, store } from '../../../shared/ui.js';

const app = document.getElementById('app');
const setupStore = store('cb_matches_setup', {});
const bestStore = store('cb_matches_best', {});
const setup = { mode: 'solo', size: 'medium', skill: 'normal', ...setupStore.get() };

let g = null;
let busy = false;
let phase = 'setup'; // setup | play | over
let cells = [];
let timerId = null;
const refs = {};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtTime = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------------------------------------------------------------- shared bits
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
        class: 'btn', onclick: () => confirmSheet('Restart?', 'Deal a fresh board with the same settings.', 'Restart', startGame, 'gold'),
      }, 'Restart'),
      phase !== 'setup' && h('button', { class: 'btn', onclick: () => { closeSheet(); stopTimer(); phase = 'setup'; render(); } }, 'Change settings'),
      h('a', { class: 'btn blue', href: '../../../index.html' }, 'All games'),
    ),
  );
}

function howToPlay() {
  openSheet('How to play',
    h('ul', { class: 'howto' },
      h('li', {}, 'All cards start face down. Tap two cards to flip them.'),
      h('li', {}, 'Same rank? It\'s a match. The pair stays up and you go again.'),
      h('li', {}, 'No match? Both cards flip back. Remember where they were!'),
      h('li', {}, h('span', { class: 'gold-text' }, 'Solo:'), ' clear the board in as few moves as you can. One move = two flips.'),
      h('li', {}, h('span', { class: 'gold-text' }, 'vs CPU / 2 Players:'), ' take turns. Whoever collects the most pairs wins.'),
    ),
    h('div', { class: 'btns' }, h('button', { class: 'btn gold', onclick: closeSheet }, 'Got it')),
  );
}

// ---------------------------------------------------------------- setup
function optionRow(cls, entries, key, onPick) {
  return h('div', { class: 'choice ' + cls },
    entries.map(([id, label, sub]) => h('button', {
      class: 'opt' + (setup[key] === id ? ' on' : ''),
      onclick: () => { setup[key] = id; setupStore.set(setup); sfx.select(); onPick?.(); render(); },
    }, label, sub && h('small', {}, sub))),
  );
}

function renderSetup() {
  const best = bestStore.get()[setup.size];
  app.append(h('div', { class: 'screen' },
    h('div', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '../../../index.html', style: { textDecoration: 'none' } }, '← Games'),
      h('div', { class: 'title' }),
      h('button', { class: 'icon-btn', onclick: howToPlay }, '?'),
    ),
    h('div', { class: 'logo' },
      h('h1', {}, 'MATCHES'),
      h('p', {}, 'Classic Memory. Find every pair.'),
    ),
    h('div', { class: 'sec-title' }, 'Mode'),
    optionRow('c3', Object.entries(M.MODES).map(([id, m]) => [id, m.name]), 'mode'),
    h('div', { class: 'sec-title' }, 'Board'),
    optionRow('c4', Object.entries(M.SIZES).map(([id, s]) => [id, s.name, `${s.pairs * 2} cards`]), 'size'),
    setup.mode === 'cpu' && [
      h('div', { class: 'sec-title' }, 'CPU memory'),
      optionRow('c3', Object.entries(M.SKILLS).map(([id, s]) => [id, s.name]), 'skill'),
    ],
    h('div', { class: 'best-line dim' },
      setup.mode === 'solo' && best ? `Best on ${M.SIZES[setup.size].name}: ${best.moves} moves · ${fmtTime(best.ms)}` : ''),
    h('button', { class: 'btn gold', onclick: startGame }, 'Deal'),
  ));
}

// ---------------------------------------------------------------- play
function startGame() {
  closeSheet();
  sfx.flip();
  stopTimer();
  g = M.newGame(setup);
  phase = 'play';
  busy = false;
  render();
  if (g.mode === 'solo') {
    timerId = setInterval(() => { if (refs.time) refs.time.textContent = fmtTime(Date.now() - g.startedAt); }, 1000);
  }
}
function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

function boardScale() {
  const rows = Math.ceil(g.cards.length / g.cols);
  const gap = 6;
  const w = Math.min(window.innerWidth, 540) - 20;
  const availH = window.innerHeight - 210;
  const sw = (w - (g.cols - 1) * gap) / (g.cols * 90);
  const sh = (availH - (rows - 1) * gap) / (rows * 126);
  return { s: Math.max(0.42, Math.min(1.35, sw, sh)), gap };
}

function faceFor(c, s) {
  return c.state === 'down' ? cardEl(null, { scale: s, back: 'blue' }) : cardEl(c, { scale: s, animate: true });
}

function updateCell(i, anim) {
  const c = g.cards[i];
  const cell = cells[i];
  cell.replaceChildren(faceFor(c, refs.scale));
  cell.className = 'cell' + (c.state === 'matched' ? ` matched o${c.owner}` : '');
  if (anim === 'flip') cell.firstChild.classList.add('flip-in');
  if (anim === 'pop') cell.classList.add('pop');
}

function scoreboard() {
  if (g.mode === 'solo') {
    return h('div', { class: 'scoreboard' },
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Moves'), refs.moves = h('div', { class: 'v' }, g.moves)),
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Pairs'), refs.pairs = h('div', { class: 'v' }, `${g.matched}/${g.pairs}`)),
      h('div', { class: 'pbox' }, h('div', { class: 'k' }, 'Time'), refs.time = h('div', { class: 'v' }, fmtTime(Date.now() - g.startedAt))),
    );
  }
  refs.pboxes = g.players.map((p, i) => h('div', { class: `pbox p${i}` + (g.turn === i ? ' active' : '') },
    h('div', { class: 'k' }, p.name),
    h('div', { class: 'v' }, p.score),
  ));
  return h('div', { class: 'scoreboard vs' }, refs.pboxes);
}

function turnText() {
  if (g.mode === 'solo') return g.flipped.length === 1 ? 'Now find its partner…' : 'Tap a card to flip it.';
  const p = M.currentPlayer(g);
  if (p.cpu) return 'CPU is thinking…';
  return g.mode === 'duo' ? `${p.name}'s turn` : 'Your turn';
}

function refreshStatus() {
  if (g.mode === 'solo') {
    refs.moves.textContent = g.moves;
    refs.pairs.textContent = `${g.matched}/${g.pairs}`;
  } else {
    g.players.forEach((p, i) => {
      refs.pboxes[i].classList.toggle('active', g.turn === i && !g.over);
      refs.pboxes[i].lastChild.textContent = p.score;
    });
  }
  refs.turn.textContent = turnText();
}

function renderPlay() {
  const { s, gap } = boardScale();
  refs.scale = s;
  const board = h('div', { class: 'board', style: { gridTemplateColumns: `repeat(${g.cols}, auto)` } });
  board.style.setProperty('--gap', gap + 'px');
  cells = g.cards.map((c, i) => {
    const cell = h('div', { class: 'cell', role: 'button', 'aria-label': `Card ${i + 1}` });
    cell.addEventListener('click', () => onTap(i));
    board.append(cell);
    return cell;
  });
  app.append(h('div', { class: 'screen' },
    topbar(`Matches · ${M.MODES[g.mode].name}`),
    scoreboard(),
    refs.turn = h('div', { class: 'turn-line' }, turnText()),
    board,
  ));
  g.cards.forEach((_, i) => updateCell(i));
}

async function onTap(i) {
  if (busy || phase !== 'play' || M.isCpuTurn(g)) return;
  await doFlip(i);
  if (M.isCpuTurn(g)) runCpu();
}

// Flip one card and resolve the result. Returns the flip result.
async function doFlip(i) {
  const r = M.flip(g, i);
  if (r.type === 'invalid') return r;
  sfx.flip();
  updateCell(i, 'flip');
  if (r.type === 'first') { refreshStatus(); return r; }

  if (r.type === 'match') {
    busy = true;
    await sleep(260);
    sfx.chip(g.streak);
    r.indices.forEach((k) => updateCell(k, 'pop'));
    if (g.streak > 1 && g.mode === 'solo') toast(`${g.streak} in a row!`, { kind: 'gold', ms: 900 });
    refreshStatus();
    busy = false;
    if (g.over) await finish();
    return r;
  }

  // miss: show both, then flip back and pass the turn
  busy = true;
  await sleep(300);
  r.indices.forEach((k) => cells[k].classList.add('miss'));
  buzz(25);
  await sleep(650);
  M.resolveMiss(g);
  r.indices.forEach((k) => updateCell(k));
  refreshStatus();
  busy = false;
  return r;
}

async function runCpu() {
  while (M.isCpuTurn(g) && phase === 'play') {
    busy = true;
    await sleep(650);
    busy = false;
    const r = await doFlip(M.cpuPick(g));
    if (r.type === 'miss') break;
  }
}

// ---------------------------------------------------------------- results
async function finish() {
  stopTimer();
  await sleep(500);
  phase = 'over';
  const w = M.winnerIndex(g);
  if (g.mode === 'solo' || (g.mode === 'cpu' && w === 0) || g.mode === 'duo') sfx.fanfare();
  else sfx.doom();
  if (g.mode === 'solo') {
    const all = bestStore.get();
    const ms = g.endedAt - g.startedAt;
    const prev = all[g.size];
    g.newBest = !prev || g.moves < prev.moves || (g.moves === prev.moves && ms < prev.ms);
    if (g.newBest) { all[g.size] = { moves: g.moves, ms }; bestStore.set(all); }
  }
  render();
}

function renderOver() {
  const w = M.winnerIndex(g);
  let headline;
  let sub;
  if (g.mode === 'solo') {
    headline = 'Board cleared!';
    sub = `${g.moves} moves · ${fmtTime(g.endedAt - g.startedAt)} · best streak ${g.bestStreak}`;
  } else if (w === -1) {
    headline = "It's a tie!";
    sub = `${g.players[0].score} pairs each`;
  } else {
    headline = g.mode === 'cpu' ? (w === 0 ? 'You win!' : 'The CPU wins') : `${g.players[w].name} wins!`;
    sub = `${g.players[0].score} – ${g.players[1].score}`;
  }
  const st = g.mode === 'solo' ? M.stars(g) : 0;
  app.append(h('div', { class: 'screen' },
    topbar('Matches'),
    h('div', { class: 'big-msg ' + (g.mode === 'cpu' && w === 1 ? 'red' : 'gold') }, headline),
    st > 0 && h('div', { class: 'stars' }, '★'.repeat(st), h('span', { class: 'off' }, '★'.repeat(3 - st))),
    h('div', { class: 'center' }, sub),
    g.newBest && h('div', { class: 'center gold-text' }, `New best for ${M.SIZES[g.size].name}!`),
    g.mode === 'solo' && h('div', { class: 'center dim small' }, `Perfect play is ${g.pairs} moves. 3 stars at ${Math.floor(g.pairs * 1.6)} or fewer.`),
    h('div', { class: 'foot' },
      h('button', { class: 'btn', onclick: () => { phase = 'setup'; render(); } }, 'Settings'),
      h('button', { class: 'btn gold', onclick: startGame }, 'Play again'),
    ),
    h('a', { class: 'btn blue', href: '../../../index.html' }, 'All games'),
  ));
}

// ---------------------------------------------------------------- router
function render() {
  const key = phase === 'play' ? `play-${g.startedAt}` : phase;
  mountScreen(app, key, () => {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay();
    else renderOver();
  });
}

onWidthChange(() => { if (!busy) render(); });
window.__matches = { get game() { return g; }, M, render };

preloadCards();
render();
