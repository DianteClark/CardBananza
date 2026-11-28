// PLEBES AT WAR — UI layer.
import * as W from './engine.js';
import { cardEl, preloadCards } from '../../shared/cards.js';
import { sfx } from '../../shared/sfx.js';
import { cardName } from '../../shared/deck.js';

const app = document.getElementById('app');
const sheetEl = document.getElementById('sheet');
const sheetBg = document.getElementById('sheet-bg');
const toastEl = document.getElementById('toast');

let run = null;
let busy = false;
let selected = null;
let chosenKingdom = 'H';
const ui = { showBlind: false };
const refs = {};

// ---------------------------------------------------------------- helpers
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vw = () => Math.min(window.innerWidth, 540) - 20;
const handScale = (n) => Math.max(0.55, Math.min(1.45, (vw() - (n - 1) * 6) / (n * 90)));
const bigScale = () => {
  let s = Math.min(1.45, (vw() - 80) / 2 / 90);
  if (window.innerHeight < 720) s = Math.min(s, 1.15);
  return s;
};
const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(2).replace(/\.?0+$/, ''));

function toast(msg, ms = 1300) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastEl.style.animation = 'none';
  void toastEl.offsetWidth;
  toastEl.style.animation = '';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.add('hidden'), ms);
}

function openSheet(...content) {
  sheetEl.innerHTML = '';
  sheetEl.append(...content.flat());
  sheetEl.classList.remove('hidden');
  sheetBg.classList.remove('hidden');
}
function closeSheet() {
  sheetEl.classList.add('hidden');
  sheetBg.classList.add('hidden');
}
sheetBg.addEventListener('click', closeSheet);

function loadBest() {
  try { return JSON.parse(localStorage.getItem('cb_war_best')) || null; } catch (e) { return null; }
}
function saveBest() {
  try {
    const best = loadBest();
    const cur = { battles: run.stats.battles, ante: run.ante, bestClash: run.stats.bestClash };
    if (!best || cur.battles > best.battles || (cur.battles === best.battles && cur.bestClash > (best.bestClash || 0))) {
      localStorage.setItem('cb_war_best', JSON.stringify(cur));
    }
  } catch (e) {}
}

// A playing card with enchantment badge.
function cardView(card, scale, opts = {}) {
  const wrap = h('div', { class: 'hc' + (opts.cls ? ' ' + opts.cls : '') });
  wrap.append(cardEl(card, { scale, animate: opts.animate !== false }));
  if (card.ench) {
    const label = { steel: '+8 CHIPS', banner: '+4 MULT', gilded: '$2' }[card.ench];
    wrap.append(h('div', { class: 'ench e-' + card.ench }, label));
  }
  return wrap;
}

function generalCard(inst, scale) {
  const def = W.GENERAL_BY_ID[inst.id];
  const el = h('div', { class: 'gen', 'data-name': def.name },
    cardEl(null, { scale, anim: def.art }),
  );
  if (def.scaling && (inst.n || (inst.x && inst.x > 1))) {
    el.append(h('div', { class: 'gtag' }, inst.n ? `+${inst.n}` : `x${inst.x.toFixed(2)}`));
  }
  return el;
}

function generalSheet(inst, { sellIdx } = {}) {
  const def = W.GENERAL_BY_ID[inst.id];
  const btns = [h('button', { class: 'btn', onclick: closeSheet }, 'Close')];
  if (sellIdx != null) {
    btns.unshift(h('button', {
      class: 'btn red',
      onclick: () => {
        const v = W.sellGeneral(run, sellIdx);
        sfx.coin();
        toast(`Sold for $${v}`);
        closeSheet();
        render();
      },
    }, `Sell $${W.sellValue(inst)}`));
  }
  openSheet(
    h('div', { class: 'row' },
      cardEl(null, { scale: 1.1, anim: def.art }),
      h('div', {},
        h('h3', {}, def.name),
        h('div', { class: 'rar ' + def.rarity }, def.rarity),
        h('p', {}, W.generalDesc(inst)),
      ),
    ),
    h('div', { class: 'btns' }, btns),
  );
}

function generalsStrip(scale = 0.62, { sell = false } = {}) {
  const strip = h('div', { class: 'generals' });
  refs.gens = {};
  run.generals.forEach((g, i) => {
    const el = generalCard(g, scale);
    el.addEventListener('click', () => { sfx.click(); generalSheet(g, sell ? { sellIdx: i } : {}); });
    refs.gens[W.GENERAL_BY_ID[g.id].name] = el;
    strip.append(el);
  });
  for (let i = run.generals.length; i < W.BASE.generals; i++) {
    strip.append(h('div', { class: 'empty-slot', style: { width: `${90 * scale}px`, height: `${126 * scale}px` } }));
  }
  return strip;
}

function topbar(title) {
  return h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn', 'aria-label': 'Menu', onclick: menuSheet }, '≡'),
    h('div', { class: 'title' }, title),
    h('button', {
      class: 'icon-btn', 'aria-label': 'Sound',
      onclick: (e) => { const m = sfx.toggle(); e.currentTarget.textContent = m ? '♪̸' : '♪'; },
    }, sfx.muted ? '♪̸' : '♪'),
    h('div', { class: 'money' }, `$${run.gold}`),
  );
}

function menuSheet() {
  sfx.click();
  openSheet(
    h('h3', {}, 'Menu'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => { closeSheet(); howToPlay(); } }, 'How to play'),
      run && h('button', { class: 'btn', onclick: () => { closeSheet(); deckSheet(); } }, 'View deck'),
      run && h('button', {
        class: 'btn red',
        onclick: () => { closeSheet(); run = null; busy = false; render(); },
      }, 'Abandon run'),
      h('a', { class: 'btn blue', href: '../../index.html', style: { textAlign: 'center', textDecoration: 'none' } }, 'All games'),
      h('button', { class: 'btn', onclick: closeSheet }, 'Close'),
    ),
  );
}

function howToPlay() {
  openSheet(
    h('h3', {}, 'How to play'),
    h('ul', { class: 'howto' },
      h('li', {}, 'Each clash, play one card from your hand against the enemy\'s face-up card. Higher rank wins.'),
      h('li', {}, 'Win, and every card in the pot scores ', h('span', { class: 'blue-text' }, 'Chips'), ' × ', h('span', { class: 'red-text' }, 'Mult'), ' toward the Glory target.'),
      h('li', {}, 'Lose, and your card is captured for the rest of the battle.'),
      h('li', {}, h('span', { class: 'gold-text' }, 'Tie = WAR!'), ' Both sides throw 3 cards into the pot and you fight again. Each War doubles the payout.'),
      h('li', {}, 'Peasant\'s Revenge: a 2 topples an Ace. (It works against you, too.)'),
      h('li', {}, 'Swap a card to discard it and draw a new one. Swaps are limited.'),
      h('li', {}, 'Beat the Skirmish, Siege and Boss of each Ante. Survive 4 Antes to win.'),
      h('li', {}, 'Between battles, recruit captured enemies, hire Generals that bend the rules, and buy Orders to upgrade your cards.'),
      h('li', {}, 'Tip: tap a selected card again to play it.'),
    ),
    h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: closeSheet }, 'Got it')),
  );
}

function sortedDeck() {
  const order = { H: 0, D: 1, S: 2, C: 3 };
  return run.deck.slice().sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
}

function deckSheet({ title, onPick } = {}) {
  const grid = h('div', { class: 'deck-grid' });
  for (const c of sortedDeck()) {
    const v = cardView(c, 0.62, { animate: false, cls: onPick ? 'pickable' : '' });
    if (onPick) v.addEventListener('click', () => onPick(c));
    grid.append(v);
  }
  openSheet(
    h('h3', {}, title || `Your army · ${run.deck.length} cards`),
    grid,
    h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: closeSheet }, onPick ? 'Cancel' : 'Close')),
  );
}

// ---------------------------------------------------------------- title
function renderTitle() {
  const best = loadBest();
  const grid = h('div', { class: 'kingdoms' });
  for (const k of W.KINGDOMS) {
    const g = W.GENERAL_BY_ID[k.general];
    const el = h('div', {
      class: 'panel kingdom' + (k.id === chosenKingdom ? ' on' : ''),
      onclick: () => { chosenKingdom = k.id; sfx.select(); render(); },
    },
      cardEl(null, { scale: 0.75, anim: `A_${k.id}` }),
      h('div', { class: 'kname' }, k.name),
      h('div', { class: 'kblurb' }, k.blurb),
      h('div', { class: 'kblurb gold-text' }, 'General: ' + g.name),
    );
    grid.append(el);
  }
  app.append(h('div', { class: 'screen' },
    h('div', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '../../index.html', style: { textDecoration: 'none' } }, '← Games'),
      h('div', { class: 'title' }),
    ),
    h('div', { class: 'logo' },
      h('h1', {}, 'PLEBES', h('br'), 'AT WAR'),
      h('p', {}, 'The card game War, turned into a roguelike.'),
    ),
    h('div', { class: 'h2' }, 'Choose your kingdom'),
    grid,
    h('button', {
      class: 'btn gold', onclick: () => {
        sfx.fanfare();
        run = W.newRun(chosenKingdom);
        W.startBattle(run);
        ui.showBlind = true;
        render();
      },
    }, 'March to war'),
    h('button', { class: 'btn', onclick: howToPlay }, 'How to play'),
    best && h('div', { class: 'center dim' }, `Best: ${best.battles} battles won · reached Ante ${best.ante} · best clash ${fmt(best.bestClash || 0)}`),
  ));
}

// ---------------------------------------------------------------- blind select
function renderBlind() {
  const blinds = h('div', { class: 'blinds' });
  for (let i = 0; i < 3; i++) {
    const isBoss = i === 2;
    const cls = 'panel blind' + (i === run.blind ? ' cur' : i < run.blind ? ' done' : '') + (isBoss ? ' boss' : '');
    blinds.append(h('div', { class: cls },
      h('div', { class: 'bname' }, isBoss ? 'Boss' : W.BLIND_NAMES[i]),
      isBoss ? cardEl(null, { scale: 0.55, anim: run.boss.art }) : cardEl(null, { scale: 0.55, back: 'red' }),
      h('div', { class: 'btarget' }, fmt(W.targetFor(run.ante, i))),
      h('div', { class: 'bdesc gold-text' }, `Reward $${W.BLIND_REWARD[i]}`),
      isBoss && h('div', { class: 'bdesc' }, h('span', { class: 'red-text' }, run.boss.name), h('br'), run.boss.desc),
    ));
  }
  const floor = Math.min(2 + (run.ante - 1) * 2, 8);
  app.append(h('div', { class: 'screen' },
    topbar(`Ante ${run.ante}${run.endless ? '' : ' / ' + W.ANTES}`),
    generalsStrip(0.55),
    h('div', { class: 'h2' }, `${W.BLIND_NAMES[run.blind]}: score ${fmt(run.battle.target)} Glory`),
    blinds,
    h('div', { class: 'center dim', style: { fontSize: '13px' } },
      floor > 2 ? `Enemy veterans: their deck has ${floor}s and up.` : 'The enemy brings a full 52-card deck.'),
    h('button', { class: 'btn red', onclick: () => { sfx.war(); ui.showBlind = false; render(); } }, 'Fight!'),
    h('button', { class: 'btn', onclick: () => deckSheet() }, `View deck (${run.deck.length})`),
  ));
}

// ---------------------------------------------------------------- battle
function renderBattle(field = {}) {
  const b = run.battle;
  const big = bigScale();

  // status
  const pct = Math.min(100, (b.score / b.target) * 100);
  const stats = h('div', { class: 'stats' },
    h('div', { class: 'stat target' }, h('div', { class: 'k' }, 'Target'), h('div', { class: 'v' }, fmt(b.target))),
    h('div', { class: 'stat score' }, h('div', { class: 'k' }, 'Glory'),
      refs.score = h('div', { class: 'v' }, fmt(b.score)),
      h('div', { class: 'progress' }, refs.progress = h('i', { style: { width: pct + '%' } }))),
    h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Clashes'), h('div', { class: 'v' }, b.clashesLeft)),
    h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Swaps'), h('div', { class: 'v' }, b.swapsLeft)),
  );

  // battlefield
  const front = W.enemyFront(run);
  const fog = b.boss?.id === 'fog';
  const enemyCard = field.enemy || front;
  const enemyShown = field.enemy ? true : !fog;
  refs.enemySlot = h('div', { class: 'slot' },
    enemyCard ? (enemyShown ? cardEl(enemyCard, { scale: big, animate: true }) : cardEl(null, { scale: big, back: 'red' })) : null,
  );
  if (field.enemy) refs.enemySlot.firstChild?.classList.add('flip-in');

  refs.playerSlot = h('div', { class: 'slot' + (field.mine ? '' : ' empty'), style: field.mine ? {} : { width: `${90 * big}px`, height: `${126 * big}px` } },
    field.mine ? cardView(field.mine, big, { cls: 'rise' }) : null,
  );

  const peekN = W.hasMod(run, 'peek') ? 1 : 0;
  const peeks = peekN && !field.enemy ? W.enemyPeek(run, 2).slice(1, 2) : [];
  const enemyMeta = h('div', { class: 'enemy-meta' },
    cardEl(null, { scale: 0.18, back: 'red' }),
    `${b.enemyDeck.length} left`,
  );
  const spy = peeks.length && !fog
    ? h('div', { class: 'spy' }, 'next:', cardEl(peeks[0], { scale: 0.32 }))
    : null;

  const potCount = b.pot.length;
  refs.pot = h('div', { class: 'pot' },
    b.depth > 0 ? [`WAR x${Math.pow(W.hasMod(run, 'warBase') ? 3 : 2, b.depth)}`, h('br'), `${potCount} in pot`] : '');

  refs.field = h('div', { class: 'field' },
    h('div', { class: 'side' }, h('div', { class: 'lbl' }, b.boss ? b.boss.name : 'Enemy'), refs.enemySlot, enemyMeta, spy),
    h('div', { class: 'vs' }, 'VS', refs.pot),
    h('div', { class: 'side' }, h('div', { class: 'lbl' }, 'You'), refs.playerSlot,
      h('div', { class: 'enemy-meta' }, cardEl(null, { scale: 0.18, back: 'blue' }), `${b.draw.length} in deck`)),
  );

  // scorer
  refs.chips = h('div', { class: 'box chips' }, '–');
  refs.mult = h('div', { class: 'box mult' }, '–');
  refs.stepLabel = h('div', { class: 'step-label' }, b.depth > 0 ? 'Play another card to settle the War!' : '');
  const scorer = h('div', { class: 'scorer' }, refs.chips, h('div', { class: 'x' }, '×'), refs.mult);

  // hand
  const hs = handScale(Math.max(b.hand.length, 4));
  const hand = h('div', { class: 'hand' });
  for (const c of b.hand) {
    const v = cardView(c, hs, { cls: c.id === selected ? 'sel' : '' });
    if (c.id === selected) {
      const o = W.preview(run, c.id);
      if (o && !fog) v.append(h('div', { class: 'hint ' + o }, { win: 'WIN', lose: 'LOSE', tie: 'WAR!' }[o]));
    }
    v.addEventListener('click', () => onCardTap(c.id));
    hand.append(v);
  }

  const canAct = !busy && !b.result;
  const actions = h('div', { class: 'actions' },
    h('button', {
      class: 'btn blue', disabled: !canAct || !selected || b.swapsLeft <= 0 || null,
      onclick: doSwap,
    }, `Swap (${b.swapsLeft})`),
    h('button', { class: 'btn red', disabled: !canAct || !selected || null, onclick: doPlay }, 'Play card'),
  );

  app.append(h('div', { class: 'screen', style: { animation: 'none' } },
    topbar(`Ante ${run.ante} · ${b.boss ? 'Boss' : W.BLIND_NAMES[run.blind]}`),
    stats,
    b.boss && h('div', { class: 'boss-bar' }, h('b', {}, b.boss.name), b.boss.desc),
    generalsStrip(0.5),
    refs.field,
    scorer,
    refs.stepLabel,
    hand,
    actions,
    h('div', { class: 'subrow' },
      h('span', {}, `Lost: ${b.lost.length} · Captured: ${b.spoils.length}`),
      h('button', { class: 'linkish', onclick: () => deckSheet() }, 'View deck'),
    ),
  ));
}

function onCardTap(id) {
  if (busy || run.battle.result) return;
  if (selected === id) return doPlay();
  selected = id;
  sfx.select();
  render();
}

function doSwap() {
  if (busy || !selected) return;
  if (W.swap(run, selected)) {
    sfx.flip();
    selected = null;
    render();
  }
}

function showBanner(kind, text) {
  const el = h('div', { class: 'banner ' + kind }, text);
  refs.field.append(el);
  return el;
}

async function animateNumber(el, from, to, ms = 450) {
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    el.textContent = fmt(Math.round(from + ((to - from) * i) / steps));
    await sleep(ms / steps);
  }
}

async function doPlay() {
  if (busy || !selected) return;
  busy = true;
  const id = selected;
  selected = null;
  const res = W.play(run, id);
  if (!res) { busy = false; return; }

  sfx.flip();
  render({ mine: res.mine, enemy: res.theirs });
  await sleep(420);

  if (res.outcome === 'tie') {
    sfx.war();
    showBanner('war', 'WAR!');
    refs.field.classList.add('shake');
    refs.stepLabel.innerHTML = '';
    refs.stepLabel.append(h('span', { class: 'gold-text' }, `Each side throws ${Math.min(3, res.burned.length)} cards into the pot!`));
    await sleep(1100);
    busy = false;
    render();
    return;
  }

  if (res.outcome === 'win') {
    sfx.win();
    showBanner('win', res.depth > 0 ? 'WAR WON!' : 'Victory');
    await sleep(500);
    await scoreSteps(res);
  } else {
    sfx.lose();
    showBanner('lose', res.depth > 0 ? 'WAR LOST' : 'Defeat');
    refs.playerSlot.classList.add('shake');
    if (res.gain > 0) {
      refs.chips.textContent = fmt(res.chips);
      refs.mult.textContent = '1';
      refs.stepLabel.textContent = 'Second Wind: still scores!';
      await sleep(500);
      await addScore(res.gain);
    } else {
      refs.stepLabel.textContent = `Your ${cardName(res.mine)} was captured.`;
    }
    await sleep(700);
  }

  busy = false;
  const r = run.battle.result;
  if (r === 'won') {
    sfx.fanfare();
    await sleep(250);
  } else if (r === 'lost') {
    sfx.doom();
    saveBest();
    await sleep(400);
  }
  render();
}

async function scoreSteps(res) {
  let chips = 0;
  let mult = 1;
  let i = 0;
  for (const s of res.steps) {
    const label = refs.stepLabel;
    label.innerHTML = '';
    if (s.kind === 'base') {
      chips = s.chips;
      refs.chips.textContent = fmt(chips);
      refs.mult.textContent = fmt(mult);
      label.textContent = s.label;
      sfx.chip(0);
      bump(refs.chips);
    } else if (s.kind === 'chips') {
      chips += s.n;
      refs.chips.textContent = fmt(chips);
      label.append(s.label + ' ', h('span', { class: 'blue-text' }, `+${s.n} Chips`));
      sfx.chip(++i);
      bump(refs.chips);
    } else if (s.kind === 'mult') {
      mult += s.n;
      refs.mult.textContent = fmt(mult);
      label.append(s.label + ' ', h('span', { class: 'red-text' }, `+${s.n} Mult`));
      sfx.mult(++i);
      bump(refs.mult);
    } else if (s.kind === 'xmult') {
      mult *= s.n;
      refs.mult.textContent = fmt(Math.round(mult * 100) / 100);
      label.append(s.label + ' ', h('span', { class: 'red-text' }, `x${fmt(s.n)} Mult`));
      sfx.mult(++i + 3);
      bump(refs.mult);
    } else if (s.kind === 'gold') {
      label.append(s.label + ' ', h('span', { class: 'gold-text' }, `+$${s.n}`));
      sfx.coin();
    }
    const g = refs.gens?.[s.label];
    if (g) { g.classList.remove('jiggle'); void g.offsetWidth; g.classList.add('jiggle'); }
    await sleep(s.kind === 'base' ? 450 : 520);
  }
  refs.stepLabel.innerHTML = '';
  refs.stepLabel.append(h('span', { class: 'gold-text' }, `+${fmt(res.gain)} Glory`));
  await addScore(res.gain);
  if (res.goldGain) {
    document.querySelector('.money').textContent = `$${run.gold}`;
  }
  await sleep(350);
}

function bump(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

async function addScore(gain) {
  const b = run.battle;
  const from = b.score - gain;
  refs.progress.style.width = Math.min(100, (b.score / b.target) * 100) + '%';
  await animateNumber(refs.score, from, b.score);
}

// ---------------------------------------------------------------- reward
function renderReward() {
  const b = run.battle;
  const r = b.reward;
  const spoils = run.spoils || [];
  const row = h('div', { class: 'cardrow' });
  for (const c of spoils) {
    const v = cardView(c, Math.min(1, handScale(3)), { cls: 'pickable' });
    v.addEventListener('click', () => {
      sfx.coin();
      toast(`${cardName(c)} joins your army!`);
      W.recruit(run, c.id);
      render();
    });
    row.append(v);
  }
  app.append(h('div', { class: 'screen' },
    topbar(`Ante ${run.ante} · Victory`),
    h('div', { class: 'big-msg gold' }, 'Battle won!'),
    h('div', { class: 'center dim' }, `${fmt(b.score)} Glory (target ${fmt(b.target)})`),
    h('div', { class: 'panel rows' },
      h('div', { class: 'r' }, h('span', {}, `${b.boss ? 'Boss' : W.BLIND_NAMES[run.blind]} defeated`), h('span', { class: 'gold-text' }, `$${r.base}`)),
      h('div', { class: 'r' }, h('span', {}, `Unused clashes (${r.leftover})`), h('span', { class: 'gold-text' }, `$${r.leftover}`)),
      h('div', { class: 'r' }, h('span', {}, 'Interest ($1 per $5, max $5)'), h('span', { class: 'gold-text' }, `$${r.interest}`)),
      h('div', { class: 'r total' }, h('span', {}, 'Total'), h('span', { class: 'gold-text' }, `$${r.total}`)),
    ),
    spoils.length
      ? [h('div', { class: 'h2' }, 'Recruit a prisoner'),
         h('div', { class: 'center dim', style: { fontSize: '13px' } }, 'Captured enemy soldiers. Tap one to add it to your deck for good.'),
         row,
         h('button', { class: 'btn', onclick: () => { W.recruit(run, null); render(); } }, 'Skip')]
      : h('button', { class: 'btn gold', onclick: () => { W.recruit(run, null); render(); } }, 'To the market'),
  ));
}

// ---------------------------------------------------------------- shop
const ORDER_ICON = { forge: '+8', banner: '+4', gild: '$', promote: '+1', desert: 'X', conscript: '+?' };

function renderShop() {
  const gens = h('div', { class: 'shop-grid' });
  run.shop.generals.forEach((item, idx) => {
    const def = W.GENERAL_BY_ID[item.id];
    gens.append(h('div', { class: 'panel item' + (item.sold ? ' sold' : '') },
      h('div', { class: 'rar ' + def.rarity }, def.rarity),
      cardEl(null, { scale: 0.7, anim: def.art }),
      h('div', { class: 'iname' }, def.name),
      h('div', { class: 'idesc' }, W.generalDesc({ id: item.id })),
      h('button', {
        class: 'btn gold small', disabled: (item.sold || run.gold < item.cost) || null,
        onclick: () => {
          if (run.generals.length >= W.BASE.generals) { toast('Your ranks are full. Tap a General to sell one.'); return; }
          if (W.buyGeneral(run, idx)) { sfx.coin(); toast(`${def.name} hired!`); render(); }
        },
      }, item.sold ? 'Hired' : `$${item.cost}`),
    ));
  });

  const orders = h('div', { class: 'shop-grid' });
  run.shop.orders.forEach((item, idx) => {
    const def = W.ORDER_BY_ID[item.id];
    orders.append(h('div', { class: 'panel item' + (item.sold ? ' sold' : '') },
      h('div', { class: 'rar common' }, 'Order'),
      h('div', { class: 'order-art ' + item.id }, ORDER_ICON[item.id]),
      h('div', { class: 'iname' }, def.name),
      h('div', { class: 'idesc' }, def.desc),
      h('button', {
        class: 'btn gold small', disabled: (item.sold || run.gold < item.cost) || null,
        onclick: () => buyOrderFlow(idx),
      }, item.sold ? 'Done' : `$${item.cost}`),
    ));
  });
  orders.append(h('div', { class: 'panel item', style: { justifyContent: 'center' } },
    h('div', { class: 'idesc' }, `Your army: ${run.deck.length} cards`),
    h('button', { class: 'btn small', onclick: () => deckSheet() }, 'View deck'),
  ));

  const nextLabel = run.blind === 2 ? `Ante ${run.ante + 1}` : W.BLIND_NAMES[run.blind + 1];
  app.append(h('div', { class: 'screen' },
    topbar('Market'),
    h('div', { class: 'sec-title' }, `Your Generals (${run.generals.length}/${W.BASE.generals}) · tap one to sell`),
    generalsStrip(0.6, { sell: true }),
    h('div', { class: 'sec-title' }, 'Generals for hire'),
    gens,
    h('div', { class: 'sec-title' }, 'Orders'),
    orders,
    h('div', { class: 'shop-foot' },
      h('button', {
        class: 'btn green', disabled: run.gold < run.rerollCost || null,
        onclick: () => { if (W.reroll(run)) { sfx.flip(); render(); } },
      }, `Reroll $${run.rerollCost}`),
      h('button', {
        class: 'btn red',
        onclick: () => {
          sfx.click();
          W.nextBattle(run);
          if (run.phase !== 'victory') ui.showBlind = true;
          else { sfx.fanfare(); saveBest(); }
          render();
        },
      }, `Next: ${nextLabel} →`),
    ),
  ));
}

function buyOrderFlow(idx) {
  const item = run.shop.orders[idx];
  const def = W.ORDER_BY_ID[item.id];
  if (!def.needsCard) {
    if (W.buyOrder(run, idx)) {
      sfx.coin();
      toast(`${cardName(item.result)} answers the call!`, 1800);
      render();
    }
    return;
  }
  deckSheet({
    title: `${def.name}: pick a card`,
    onPick: (c) => {
      if (item.id === 'promote' && c.rank >= 14) { toast('Aces cannot rise higher.'); return; }
      if (item.id === 'desert' && run.deck.length <= 8) { toast('You need at least 8 cards.'); return; }
      const before = cardName(c);
      if (W.buyOrder(run, idx, c.id)) {
        sfx.coin();
        closeSheet();
        const msg = {
          forge: `${before} is now Steel.`,
          banner: `${before} carries a Banner.`,
          gild: `${before} is Gilded.`,
          promote: `${before} promoted to ${cardName(c)}!`,
          desert: `${before} deserted.`,
        }[item.id];
        toast(msg, 1600);
        render();
      }
    },
  });
}

// ---------------------------------------------------------------- end screens
function statsPanel() {
  const s = run.stats;
  return h('div', { class: 'panel rows' },
    h('div', { class: 'r' }, h('span', {}, 'Battles won'), h('span', {}, s.battles)),
    h('div', { class: 'r' }, h('span', {}, 'Reached'), h('span', {}, `Ante ${run.ante} · ${W.BLIND_NAMES[run.blind]}`)),
    h('div', { class: 'r' }, h('span', {}, 'Best clash'), h('span', { class: 'gold-text' }, fmt(s.bestClash))),
    h('div', { class: 'r' }, h('span', {}, 'Wars fought / won'), h('span', {}, `${s.wars} / ${s.warsWon || 0}`)),
    h('div', { class: 'r' }, h('span', {}, 'Clashes won'), h('span', {}, `${s.wins} / ${s.clashes}`)),
  );
}

function renderGameOver() {
  const b = run.battle;
  app.append(h('div', { class: 'screen' },
    topbar('Defeat'),
    h('div', { class: 'big-msg red' }, 'Your army', h('br'), 'has fallen'),
    h('div', { class: 'center dim' }, `${fmt(b.score)} of ${fmt(b.target)} Glory`),
    generalsStrip(0.55),
    statsPanel(),
    h('button', { class: 'btn gold', onclick: () => { run = null; render(); } }, 'New run'),
    h('a', { class: 'btn blue', href: '../../index.html', style: { textAlign: 'center', textDecoration: 'none' } }, 'All games'),
  ));
}

function renderVictory() {
  app.append(h('div', { class: 'screen' },
    topbar('Victory'),
    h('div', { class: 'big-msg gold' }, 'The realm', h('br'), 'is yours!'),
    h('div', { class: 'center' }, cardEl(null, { scale: 1.2, anim: 'K_H' })),
    statsPanel(),
    h('button', { class: 'btn red', onclick: () => { W.goEndless(run); ui.showBlind = true; render(); } }, 'Keep fighting (endless)'),
    h('button', { class: 'btn gold', onclick: () => { run = null; render(); } }, 'New run'),
  ));
}

// ---------------------------------------------------------------- router
function render(field) {
  app.innerHTML = '';
  if (!run) return renderTitle();
  if (ui.showBlind && run.phase === 'battle') return renderBlind();
  switch (run.phase) {
    case 'battle': return renderBattle(field);
    case 'reward': return renderReward();
    case 'shop': return renderShop();
    case 'gameover': return renderGameOver();
    case 'victory': return renderVictory();
  }
}

let rt;
window.addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => { if (!busy) render(); }, 150);
});

// Debug hook for testing in the console.
window.__war = { get run() { return run; }, W, render };

document.fonts?.load('16px BoldPixels').finally(() => {});
preloadCards().then(render);
render();
