// PLEBES AT WAR — UI layer.
import * as W from './engine.js';
import { cardEl, preloadCards } from '../../shared/cards.js';
import { sfx } from '../../shared/sfx.js';
import { cardName, chipValue, SUIT_GLYPH, SUIT_COLOR } from '../../shared/deck.js';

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
const SAVE_KEY = 'cb_war_run';
const prefs = loadPrefs();

function loadPrefs() {
  try { return { fast: false, seenHowTo: false, ...JSON.parse(localStorage.getItem('cb_war_prefs')) }; }
  catch (e) { return { fast: false, seenHowTo: false }; }
}
function savePrefs() {
  try { localStorage.setItem('cb_war_prefs', JSON.stringify(prefs)); } catch (e) {}
}
// Persist the run in progress; finished runs clear the save. No run on screen = leave the save alone.
function saveRun() {
  if (!run) return;
  try {
    if (['battle', 'reward', 'shop'].includes(run.phase)) localStorage.setItem(SAVE_KEY, W.serializeRun(run));
    else localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}
function loadSavedRun() {
  try { const s = localStorage.getItem(SAVE_KEY); return s ? W.deserializeRun(s) : null; } catch (e) { return null; }
}
function buzz(ms) {
  try { navigator.vibrate?.(ms); } catch (e) {}
}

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
const sleep = (ms) => new Promise((r) => setTimeout(r, prefs.fast ? ms * 0.45 : ms));
const vw = () => Math.min(window.innerWidth, 540) - 20;
const handScale = (n) => Math.max(0.55, Math.min(1.45, (vw() - (n - 1) * 6) / (n * 90)));
const bigScale = () => {
  let s = Math.min(1.45, (vw() - 80) / 2 / 90);
  if (window.innerHeight < 720) s = Math.min(s, 1.15);
  return s;
};
const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(2).replace(/\.?0+$/, ''));

function toast(msg, { kind = '', ms = 1500 } = {}) {
  toastEl.textContent = msg;
  toastEl.className = 'toast' + (kind ? ' ' + kind : '');
  toastEl.classList.remove('hidden');
  toastEl.style.animation = 'none';
  void toastEl.offsetWidth;
  toastEl.style.animation = '';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.add('hidden'), ms);
}

// Bottom sheet: openSheet(title, ...content). Title gets a header with a close button.
function openSheet(title, ...content) {
  toastEl.classList.add('hidden');
  sheetEl.innerHTML = '';
  sheetEl.append(
    h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-title' }, title),
      h('button', { class: 'icon-btn sheet-x', 'aria-label': 'Close', onclick: () => { sfx.click(); closeSheet(); } }, '✕'),
    ),
    ...content.flat().filter(Boolean),
  );
  sheetEl.classList.remove('hidden');
  sheetBg.classList.remove('hidden');
}
function closeSheet() {
  sheetEl.classList.add('hidden');
  sheetBg.classList.add('hidden');
}
sheetBg.addEventListener('click', closeSheet);
const sheetOpen = () => !sheetEl.classList.contains('hidden');

function confirmSheet(title, text, yesLabel, onYes, yesClass = 'red') {
  openSheet(title,
    h('p', {}, text),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: closeSheet }, 'Cancel'),
      h('button', { class: 'btn ' + yesClass, onclick: () => { closeSheet(); onYes(); } }, yesLabel),
    ),
  );
}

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
  openSheet(def.name,
    h('div', { class: 'detail' },
      cardEl(null, { scale: 1.1, anim: def.art }),
      h('div', { class: 'detail-body' },
        h('div', { class: 'rar ' + def.rarity }, def.rarity + ' General'),
        h('p', { class: 'detail-desc' }, W.generalDesc(inst)),
        h('div', { class: 'dim small' }, `Hire cost $${def.cost} · sells for $${W.sellValue(inst)}`),
      ),
    ),
    sellIdx != null && h('div', { class: 'btns' },
      h('button', {
        class: 'btn red',
        onclick: () => confirmSheet('Sell General?', `Sell ${def.name} for $${W.sellValue(inst)}? Any progress it has built up is lost.`, 'Sell', () => {
          const v = W.sellGeneral(run, sellIdx);
          sfx.coin();
          toast(`${def.name} sold for $${v}`, { kind: 'gold' });
          render();
        }),
      }, `Sell for $${W.sellValue(inst)}`),
    ),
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
  const mute = h('button', {
    class: 'icon-btn' + (sfx.muted ? ' dim' : ''), 'aria-label': 'Toggle sound',
    onclick: (e) => { const m = sfx.toggle(); e.currentTarget.classList.toggle('dim', m); e.currentTarget.textContent = m ? 'SFX OFF' : 'SFX'; },
  }, sfx.muted ? 'SFX OFF' : 'SFX');
  return h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: menuSheet }, '≡'),
    h('div', { class: 'title' }, title),
    mute,
    h('div', { class: 'money' }, `$${run.gold}`),
  );
}

function menuSheet() {
  sfx.click();
  const fastBtn = h('button', {
    class: 'btn' + (prefs.fast ? ' green' : ''),
    onclick: () => {
      prefs.fast = !prefs.fast;
      savePrefs();
      fastBtn.textContent = `Fast animations: ${prefs.fast ? 'ON' : 'OFF'}`;
      fastBtn.classList.toggle('green', prefs.fast);
    },
  }, `Fast animations: ${prefs.fast ? 'ON' : 'OFF'}`);
  openSheet('Menu',
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => { closeSheet(); howToPlay(); } }, 'How to play'),
      run && h('button', { class: 'btn', onclick: () => { closeSheet(); deckSheet(); } }, 'View deck'),
      fastBtn,
      run && h('button', {
        class: 'btn red',
        onclick: () => confirmSheet('Abandon run?', 'Your army, Generals and gold will be lost for good.', 'Abandon', () => {
          clearSave(); run = null; busy = false; selected = null; render();
        }),
      }, 'Abandon run'),
      h('a', { class: 'btn blue', href: '../../index.html' }, 'All games'),
    ),
  );
}

function howToPlay() {
  const sec = (t, ...items) => [h('div', { class: 'howto-h' }, t), h('ul', { class: 'howto' }, items.map((i) => h('li', {}, i)))];
  openSheet('How to play',
    sec('The clash',
      'Play one card from your hand against the enemy\'s face-up card. Higher rank wins.',
      ['Win: every card in the pot scores ', h('span', { class: 'blue-text' }, 'Chips'), ' × ', h('span', { class: 'red-text' }, 'Mult'), ' toward the Glory target.'],
      'Lose: your card is captured for the rest of the battle.',
      [h('span', { class: 'gold-text' }, 'Tie = WAR!'), ' Both sides throw 3 cards into the pot and you fight again. Each War doubles the payout.'],
      'Peasant\'s Revenge: a 2 topples an Ace. It works against you, too.',
    ),
    sec('Controls',
      'Tap a card to see what it would score. Tap it again (or press Play) to fight.',
      'Swap discards the selected card and draws a new one. Swaps are limited.',
      'Tap any General or card in your deck to read what it does.',
    ),
    sec('The campaign',
      'Each Ante is a Skirmish, a Siege and a Boss with a nasty rule. Survive 4 Antes to win.',
      'After a battle, recruit a captured enemy card, then visit the Market to hire Generals and buy Orders that upgrade your cards.',
      'Unused Clashes pay $1 each, and you earn $1 interest per $5 you hold (max $5).',
      'Your run saves automatically, so you can close the tab and come back later.',
    ),
    h('div', { class: 'btns' }, h('button', { class: 'btn gold', onclick: closeSheet }, 'Got it')),
  );
}

function sortedDeck() {
  const order = { H: 0, D: 1, S: 2, C: 3 };
  return run.deck.slice().sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
}

function cardSheet(c) {
  const e = c.ench && W.ENCH[c.ench];
  openSheet(cardName(c),
    h('div', { class: 'detail' },
      cardEl(c, { scale: 1.1, animate: true }),
      h('div', { class: 'detail-body' },
        h('p', { class: 'detail-desc' }, `Fights as ${c.rank > 10 ? cardName(c).split(' ')[0] : c.rank} · scores ${chipValue(c.rank)} chips.`),
        e ? h('p', {}, h('span', { class: 'gold-text' }, e.name + ': '), e.desc + '.') : h('p', { class: 'dim' }, 'No upgrades. Visit the Market for Orders.'),
      ),
    ),
    h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => deckSheet() }, '← Back to deck')),
  );
}

function deckSheet({ title, onPick, hint } = {}) {
  const grid = h('div', { class: 'deck-grid' });
  for (const c of sortedDeck()) {
    const v = cardView(c, 0.62, { animate: false, cls: 'pickable' });
    v.addEventListener('click', () => (onPick ? onPick(c) : cardSheet(c)));
    grid.append(v);
  }
  const counts = { H: 0, D: 0, S: 0, C: 0 };
  let faces = 0;
  let ench = 0;
  for (const c of run.deck) { counts[c.suit]++; if (c.rank >= 11) faces++; if (c.ench) ench++; }
  const summary = h('div', { class: 'deck-sum' },
    ...['H', 'D', 'S', 'C'].map((k) => h('span', { style: { color: SUIT_COLOR[k] } }, `${SUIT_GLYPH[k]}${counts[k]}`)),
    h('span', {}, `Faces/Aces ${faces}`),
    h('span', { class: 'gold-text' }, `Upgraded ${ench}`),
  );
  openSheet(title || `Your army · ${run.deck.length} cards`,
    hint && h('p', { class: 'dim small' }, hint),
    summary,
    grid,
  );
}

// ---------------------------------------------------------------- title
function startNewRun() {
  sfx.fanfare();
  run = W.newRun(chosenKingdom);
  W.startBattle(run);
  ui.showBlind = true;
  render();
  if (!prefs.seenHowTo) { prefs.seenHowTo = true; savePrefs(); howToPlay(); }
}

function renderTitle() {
  const best = loadBest();
  const saved = loadSavedRun();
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
    saved && h('button', {
      class: 'btn green continue', onclick: () => {
        sfx.select();
        run = saved;
        ui.showBlind = run.phase === 'battle' && run.battle.clashNo === 1 && !run.battle.pot.length;
        render();
      },
    }, h('div', {}, 'Continue run'),
      h('div', { class: 'btn-sub' }, `${W.KINGDOMS.find((k) => k.id === saved.kingdom)?.name} · Ante ${saved.ante} · ${saved.blind === 2 ? 'Boss' : W.BLIND_NAMES[saved.blind]} · $${saved.gold}`)),
    h('div', { class: 'h2' }, saved ? 'Or start fresh' : 'Choose your kingdom'),
    grid,
    h('button', {
      class: 'btn gold', onclick: () => {
        if (saved) confirmSheet('Start a new run?', 'This replaces the run you have in progress.', 'New run', startNewRun, 'gold');
        else startNewRun();
      },
    }, 'March to war'),
    h('button', { class: 'btn', onclick: howToPlay }, 'How to play'),
    best && h('div', { class: 'panel best' }, h('div', { class: 'sec-title' }, 'Hall of fame'), `${best.battles} battles won · Ante ${best.ante} · best clash ${fmt(best.bestClash || 0)}`),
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
    h('div', { class: 'stat target' }, h('div', { class: 'k' }, 'Target'), h('div', { class: 'v' }, fmt(b.target)),
      h('div', { class: 'need' }, b.score >= b.target ? 'reached!' : `need ${fmt(b.target - b.score)}`)),
    h('div', { class: 'stat score' }, h('div', { class: 'k' }, 'Glory'),
      refs.score = h('div', { class: 'v' }, fmt(b.score)),
      h('div', { class: 'progress' }, refs.progress = h('i', { style: { width: pct + '%' } }))),
    h('div', { class: 'stat' + (b.clashesLeft === 1 ? ' warn' : '') }, h('div', { class: 'k' }, 'Clashes'),
      h('div', { class: 'v' }, b.clashesLeft === 1 ? 'LAST' : b.clashesLeft)),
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

  const peeks = W.hasMod(run, 'peek') && !field.enemy ? W.enemyPeek(run, 2).slice(1, 2) : [];
  const enemyMeta = h('div', { class: 'enemy-meta' },
    cardEl(null, { scale: 0.18, back: 'red' }),
    `${b.enemyDeck.length} left`,
  );
  const spy = peeks.length && !fog
    ? h('div', { class: 'spy' }, 'next:', cardEl(peeks[0], { scale: 0.32 }))
    : null;

  const potCount = b.pot.length;
  refs.pot = h('div', { class: 'pot' },
    b.depth > 0 ? [`WAR x${W.warMultiplier(run, b.depth)}`, h('br'), `${potCount} in pot`] : '');

  refs.field = h('div', { class: 'field' },
    h('div', { class: 'side' }, h('div', { class: 'lbl' }, b.boss ? b.boss.name : 'Enemy'), refs.enemySlot, enemyMeta, spy),
    h('div', { class: 'vs' }, 'VS', refs.pot),
    h('div', { class: 'side' }, h('div', { class: 'lbl' }, 'You'), refs.playerSlot,
      h('div', { class: 'enemy-meta' }, cardEl(null, { scale: 0.18, back: 'blue' }), `${b.draw.length} in deck`)),
  );

  // scorer
  const pv = selected && !busy && !field.mine && !fog ? W.previewClash(run, selected) : null;
  refs.chips = h('div', { class: 'box chips' + (pv ? ' ghost' : '') }, pv?.outcome === 'win' || pv?.gain ? fmt(pv.chips) : '–');
  refs.mult = h('div', { class: 'box mult' + (pv ? ' ghost' : '') }, pv?.outcome === 'win' || pv?.gain ? fmt(pv.mult) : '–');
  let label = b.depth > 0 ? h('span', { class: 'gold-text' }, `WAR x${W.warMultiplier(run, b.depth)} — play another card to settle it!`) : 'Pick a card to fight with.';
  const remaining = b.target - b.score;
  if (pv?.outcome === 'win') {
    label = ['Wins for ', h('span', { class: 'gold-text' }, `+${fmt(pv.gain)} Glory`), pv.goldGain ? h('span', { class: 'gold-text' }, ` +$${pv.goldGain}`) : ''];
    if (pv.gain >= remaining) label.push(h('span', { class: 'green-text' }, ' — takes the battle!'));
    else if (b.clashesLeft === 1) label.push(h('span', { class: 'red-text' }, ` — ${fmt(remaining - pv.gain)} short!`));
  }
  else if (pv?.outcome === 'tie') label = [h('span', { class: 'gold-text' }, 'Starts a WAR!'), ` Next win pays x${pv.nextMult}.`];
  else if (pv?.outcome === 'lose') label = pv.gain ? ['Loses, but Second Wind scores ', h('span', { class: 'gold-text' }, `+${fmt(pv.gain)}`)] : [h('span', { class: 'red-text' }, 'Loses'), ' — this card would be captured.'];
  else if (selected && fog) label = 'The Fog Queen hides her card…';
  refs.stepLabel = h('div', { class: 'step-label' }, label);
  const scorer = h('div', { class: 'scorer' }, refs.chips, h('div', { class: 'x' }, '×'), refs.mult);

  // hand
  const hs = handScale(Math.max(b.hand.length, 4));
  const hand = h('div', { class: 'hand' });
  for (const c of b.hand) {
    const v = cardView(c, hs, { cls: c.id === selected ? 'sel' : '' });
    if (c.id === selected) {
      if (pv) v.append(h('div', { class: 'hint ' + pv.outcome }, { win: 'WIN', lose: 'LOSE', tie: 'WAR!' }[pv.outcome]));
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

  app.append(h('div', { class: 'screen' },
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
      h('span', {}, `Fallen: ${b.lost.length} · Prisoners: ${b.spoils.length}`),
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
  saveRun(); // commit the clash right away so a refresh can't re-roll it

  sfx.flip();
  render({ mine: res.mine, enemy: res.theirs });
  await sleep(420);

  if (res.outcome === 'tie') {
    sfx.war();
    buzz([40, 40, 80]);
    showBanner('war', 'WAR!');
    refs.field.classList.add('shake');
    refs.stepLabel.innerHTML = '';
    const mineBurned = res.burned.filter((x) => !x.enemy).length;
    refs.stepLabel.append(h('span', { class: 'gold-text' }, `You throw ${mineBurned}, they throw ${res.burned.length - mineBurned}. The pot grows!`));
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
    buzz(60);
    showBanner('lose', res.depth > 0 ? 'WAR LOST' : 'Defeat');
    refs.playerSlot.classList.add('shake');
    if (res.gain > 0) {
      refs.chips.textContent = fmt(res.chips);
      refs.mult.textContent = '1';
      refs.stepLabel.textContent = 'Second Wind: still scores!';
      await sleep(500);
      await addScore(res.gain);
    } else {
      refs.stepLabel.textContent = res.shielded
        ? `Shield Wall! Your ${cardName(res.mine)} escapes back to your deck.`
        : `Your ${cardName(res.mine)} was captured.`;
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
    refs.field.querySelector('.banner')?.remove();
    const b = run.battle;
    showBanner('lose', b.lossReason === 'cards' ? 'No soldiers left' : 'Out of clashes');
    refs.stepLabel.innerHTML = '';
    refs.stepLabel.append(h('span', { class: 'red-text' }, `${fmt(b.score)} of ${fmt(b.target)} Glory: ${fmt(b.target - b.score)} short.`));
    await sleep(1800);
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
      toast(`${cardName(c)} joins your army!`, { kind: 'good' });
      W.recruit(run, c.id);
      render();
    });
    row.append(v);
  }
  app.append(h('div', { class: 'screen' },
    topbar(`Ante ${run.ante} · Victory`),
    h('div', { class: 'big-msg gold' }, b.boss ? `${b.boss.name}` : 'Battle won!'),
    b.boss && h('div', { class: 'center gold-text' }, 'has been toppled!'),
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
         h('button', { class: 'btn', onclick: () => { sfx.coin(); toast('Prisoners ransomed for $1', { kind: 'gold' }); W.recruit(run, null); render(); } }, 'Ransom them instead (+$1)')]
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
          if (run.generals.length >= W.BASE.generals) { toast('Your ranks are full. Tap a General above to sell one.', { kind: 'bad', ms: 2200 }); sfx.lose(); return; }
          if (W.buyGeneral(run, idx)) { sfx.coin(); toast(`${def.name} hired!`, { kind: 'good' }); render(); }
        },
      }, item.sold ? 'Hired' : `$${item.cost}`),
    ));
  });

  const orders = h('div', { class: 'shop-grid' });
  run.shop.orders.forEach((item, idx) => {
    const def = W.ORDER_BY_ID[item.id];
    orders.append(h('div', { class: 'panel item' + (item.sold ? ' sold' : '') },
      h('div', { class: 'rar common' }, 'Order'),
      h('div', { class: 'order-art oa-' + item.id }, ORDER_ICON[item.id]),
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
  const nextTarget = run.blind === 2 ? W.targetFor(run.ante + 1, 0) : W.targetFor(run.ante, run.blind + 1);
  const lastStop = run.blind === 2 && run.ante >= W.ANTES && !run.endless;
  app.append(h('div', { class: 'screen' },
    topbar('Market'),
    h('div', { class: 'shop-intel' },
      lastStop ? h('span', { class: 'gold-text' }, 'All Antes cleared: one last stop before victory!')
        : [`Next: ${nextLabel} · `, h('span', { class: 'gold-text' }, `${fmt(nextTarget)} Glory`),
           run.blind < 2 && [h('br'), 'Boss this Ante: ', h('span', { class: 'red-text' }, run.boss.name), ` (${run.boss.desc})`]],
    ),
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
      toast(`${cardName(item.result)} answers the call!`, { kind: 'good', ms: 2000 });
      render();
    }
    return;
  }
  deckSheet({
    title: `${def.name}: pick a card`,
    hint: def.desc,
    onPick: (c) => {
      if (item.id === 'promote' && c.rank >= 14) { toast('Aces cannot rise any higher.', { kind: 'bad' }); return; }
      if (item.id === 'desert' && run.deck.length <= 8) { toast('Your army needs at least 8 cards.', { kind: 'bad' }); return; }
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
        toast(msg, { kind: 'good', ms: 1800 });
        render();
      }
    },
  });
}

// ---------------------------------------------------------------- end screens
function statsPanel() {
  const s = run.stats;
  return h('div', { class: 'panel rows' },
    h('div', { class: 'sec-title' }, 'Whole run'),
    h('div', { class: 'r' }, h('span', {}, 'Battles won'), h('span', {}, s.battles)),
    h('div', { class: 'r' }, h('span', {}, 'Reached'), h('span', {}, `Ante ${run.ante} · ${W.BLIND_NAMES[run.blind]}`)),
    h('div', { class: 'r' }, h('span', {}, 'Best clash'), h('span', { class: 'gold-text' }, fmt(s.bestClash))),
    h('div', { class: 'r' }, h('span', {}, 'Wars won'), h('span', {}, `${s.warsWon || 0} of ${s.wars}`)),
    h('div', { class: 'r' }, h('span', {}, 'Clashes won'), h('span', {}, `${s.wins} of ${s.clashes}`)),
  );
}

function renderGameOver() {
  const b = run.battle;
  app.append(h('div', { class: 'screen' },
    topbar('Defeat'),
    h('div', { class: 'big-msg red' }, b.lossReason === 'cards' ? ['No soldiers', h('br'), 'left to fight'] : ['Out of', h('br'), 'clashes']),
    h('div', { class: 'panel loss-why' },
      h('div', {}, `You won ${b.clashesWon || 0} of ${b.totalClashes} clashes, but this battle needed `,
        h('span', { class: 'gold-text' }, `${fmt(b.target)} Glory`), '.'),
      h('div', {}, `You reached ${fmt(b.score)}: `, h('span', { class: 'red-text' }, `${fmt(b.target - b.score)} short`), '.'),
      h('div', { class: 'dim small' }, b.lossReason === 'cards'
        ? 'Every card in your hand and deck was captured.'
        : 'Winning a clash isn\'t enough on its own. Bigger pots, Wars and Generals score the Glory you need.'),
    ),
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
let lastScreen = null;

function screenKey() {
  if (!run) return 'title';
  if (ui.showBlind && run.phase === 'battle') return `blind-${run.ante}-${run.blind}`;
  if (run.phase === 'battle') return `battle-${run.ante}-${run.blind}`;
  return `${run.phase}-${run.ante}-${run.blind}`;
}

function render(field) {
  if (!busy) saveRun();
  const key = screenKey();
  const changed = key !== lastScreen;
  lastScreen = key;
  // Keep the scroll position on in-place refreshes (buying, selling); start at the top on a new screen.
  const scrollY = window.scrollY;
  app.innerHTML = '';
  draw(field);
  const screen = app.firstElementChild;
  if (changed) {
    screen?.classList.add('enter');
    window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, scrollY);
  }
}

function draw(field) {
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

// Only re-layout when the width changes. On phones the address bar showing/hiding while
// scrolling fires resize with a new height only; re-rendering then caused a visible flicker.
let rt;
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(rt);
  rt = setTimeout(() => { if (!busy) render(); }, 150);
});

// Test hook (used by the headless playtest scripts).
window.__war = { get run() { return run; }, W, render };

document.fonts?.load('16px BoldPixels').finally(() => {});
preloadCards().then(render);
render();
