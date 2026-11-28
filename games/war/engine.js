// PLEBES AT WAR — roguelike War. Pure game logic, no DOM, so it can be simulated in Node.
import {
  makeCard, fullDeck, shuffle, sample, pick, chipValue, makeRng, syncUid, RANKS,
} from '../../shared/deck.js';

// ---------------------------------------------------------------- constants
export const BASE = { hand: 4, clashes: 6, swaps: 3, generals: 5, gold: 4 };
export const ANTES = 4;
// Glory needed per battle: [ante][blind] (blind 0 = Skirmish, 1 = Siege, 2 = Boss)
export const TARGETS = [
  [40, 65, 100],
  [160, 240, 350],
  [450, 650, 950],
  [1200, 1800, 2600],
];
export function targetFor(ante, blind) {
  if (ante <= ANTES) return TARGETS[ante - 1][blind];
  const last = TARGETS[ANTES - 1][blind];
  return Math.round(last * Math.pow(2.6, ante - ANTES) / 10) * 10;
}
export const BLIND_NAMES = ['Skirmish', 'Siege', 'Boss'];
export const BLIND_REWARD = [3, 4, 6];

// Enemy decks get tougher: low cards are stripped out as antes rise.
function enemyRanksFor(ante) {
  const floor = Math.min(2 + (ante - 1) * 2, 8);
  return RANKS.filter((r) => r >= floor);
}

// ---------------------------------------------------------------- kingdoms (starting decks)
export const KINGDOMS = [
  { id: 'H', name: 'Redhold', suits: ['H', 'S'], general: 'redhold_captain',
    blurb: 'Hearts & Spades. Hot-blooded captains who hit harder.' },
  { id: 'D', name: 'Bluewater', suits: ['D', 'C'], general: 'bluewater_merchant',
    blurb: 'Diamonds & Clubs. Port merchants who fund the war.' },
  { id: 'S', name: 'Violet Delve', suits: ['S', 'D'], general: 'violet_sapper',
    blurb: 'Spades & Diamonds. Miners who dig deep for chips.' },
  { id: 'C', name: 'Greenwood', suits: ['C', 'H'], general: 'greenwood_brute',
    blurb: 'Clubs & Hearts. Forest brutes who multiply carnage.' },
];

// ---------------------------------------------------------------- bosses
export const BOSSES = [
  { id: 'iron', name: 'The Iron King', art: 'K_S', desc: 'Your J, Q and K fight as 10s.' },
  { id: 'fog', name: 'The Fog Queen', art: 'Q_S', desc: "Enemy cards stay hidden until the clash." },
  { id: 'twin', name: 'The Twin Jacks', art: 'J_C', desc: 'Ties go to the enemy. No War.' },
  { id: 'siege', name: 'The Siege Tower', art: 'K_C', desc: '-1 hand size.' },
  { id: 'tax', name: 'The Tax Baron', art: 'K_D', desc: 'No swaps this battle.' },
  { id: 'plague', name: 'The Pale Ace', art: 'A_S', desc: 'Your number cards score -2 chips each.' },
];

// ---------------------------------------------------------------- generals (the "Jokers")
// Hooks: onWin(ctx, inst) adds chips/mult/gold (ctx.dry = preview only, don't mutate);
// onBattleWon(inst); secondWind flag; mods: static rule changes.
export const GENERALS = [
  { id: 'redhold_captain', name: 'Redhold Captain', art: 'J_H', cost: 4, rarity: 'common',
    desc: 'Winning Hearts give +3 Mult.',
    onWin: (c) => c.mine.suit === 'H' && c.mult(3) },
  { id: 'bluewater_merchant', name: 'Bluewater Merchant', art: 'J_D', cost: 4, rarity: 'common',
    desc: 'Winning Diamonds earn $1.',
    onWin: (c) => c.mine.suit === 'D' && c.gold(1) },
  { id: 'violet_sapper', name: 'Violet Sapper', art: 'J_S', cost: 4, rarity: 'common',
    desc: 'Winning Spades give +15 Chips.',
    onWin: (c) => c.mine.suit === 'S' && c.chips(15) },
  { id: 'greenwood_brute', name: 'Greenwood Brute', art: 'J_C', cost: 5, rarity: 'common',
    desc: 'Winning Clubs give x1.5 Mult.',
    onWin: (c) => c.mine.suit === 'C' && c.xmult(1.5) },
  { id: 'royal_court', name: 'Royal Court', art: 'K_D', cost: 5, rarity: 'common',
    desc: 'Winning J, Q or K give +4 Mult.',
    onWin: (c) => c.mine.rank >= 11 && c.mine.rank <= 13 && c.mult(4) },
  { id: 'underdog', name: 'The Underdog', art: 'Q_C', cost: 5, rarity: 'common',
    desc: 'Win with a 6 or lower: +8 Mult.',
    onWin: (c) => c.mine.rank <= 6 && c.mult(8) },
  { id: 'ace_commander', name: 'Ace Commander', art: 'A_D', cost: 4, rarity: 'common',
    desc: 'Winning Aces give +30 Chips.',
    onWin: (c) => c.mine.rank === 14 && c.chips(30) },
  { id: 'drummer', name: 'War Drummer', art: 'J_H', cost: 5, rarity: 'common',
    desc: '+1 Clash each battle.', mods: { clashes: 1 } },
  { id: 'quartermaster', name: 'Quartermaster', art: 'A_D', cost: 4, rarity: 'common',
    desc: '+2 Swaps each battle.', mods: { swaps: 2 } },
  { id: 'hoarder', name: 'Dragon Hoarder', art: 'K_D', cost: 5, rarity: 'common',
    desc: '+1 Mult for every $5 you hold.',
    onWin: (c) => { const n = Math.floor(c.run.gold / 5); n > 0 && c.mult(n); } },
  { id: 'momentum', name: 'Momentum', art: 'J_S', cost: 5, rarity: 'common',
    desc: '+2 Mult per win in a row (resets on a loss).',
    onWin: (c) => c.b.streak > 0 && c.mult(2 * c.b.streak) },
  { id: 'true_joker', name: 'The TRUE Joker', art: 'JOKER_T', cost: 6, rarity: 'uncommon',
    desc: 'Winning even ranks give x2 Mult. (Q and A are even.)',
    onWin: (c) => c.mine.rank % 2 === 0 && c.xmult(2) },
  { id: 'false_joker', name: 'The FALSE Joker', art: 'JOKER_F', cost: 6, rarity: 'uncommon',
    desc: 'Winning odd ranks give x2 Mult. (J and K are odd.)',
    onWin: (c) => c.mine.rank % 2 === 1 && c.xmult(2) },
  { id: 'close_enough', name: 'Close Enough', art: 'Q_D', cost: 6, rarity: 'uncommon',
    desc: 'Cards within 1 rank of each other start a War.', mods: { closeEnough: true } },
  { id: 'peasant_revolt', name: 'Peasant Revolt', art: 'A_C', cost: 6, rarity: 'uncommon',
    desc: 'Your 2–5 topple J, Q, K and A.', mods: { peasant: true } },
  { id: 'blood_price', name: 'Blood Price', art: 'K_C', cost: 6, rarity: 'uncommon',
    desc: '+3 Mult for each card you have lost this battle.',
    onWin: (c) => c.b.lost.length > 0 && c.mult(3 * c.b.lost.length) },
  { id: 'second_wind', name: 'Second Wind', art: 'Q_H', cost: 5, rarity: 'uncommon',
    desc: 'Lost clashes still score their chips (x1).',
    secondWind: true },
  { id: 'opening_volley', name: 'Opening Volley', art: 'A_H', cost: 6, rarity: 'uncommon',
    desc: 'First clash of each battle: x3 Mult.',
    onWin: (c) => c.b.clashNo === 1 && c.xmult(3) },
  { id: 'last_stand', name: 'Last Stand', art: 'A_S', cost: 6, rarity: 'uncommon',
    desc: 'Final clash of each battle: x4 Mult.',
    onWin: (c) => c.b.clashesLeft === 1 && c.xmult(4) },
  { id: 'tactician', name: 'Tactician', art: 'Q_S', cost: 7, rarity: 'uncommon',
    desc: '+1 hand size.', mods: { hand: 1 } },
  { id: 'spyglass', name: 'Spyglass', art: 'Q_D', cost: 4, rarity: 'common',
    desc: "See the enemy's next card too.", mods: { peek: 1 } },
  { id: 'plunderer', name: 'Plunderer', art: 'K_H', cost: 6, rarity: 'uncommon',
    desc: 'Captured enemy cards score double chips.',
    onWin: (c) => c.chips(c.pot.filter((x) => x.enemy).reduce((s, x) => s + chipValue(x.card.rank), 0)) },
  { id: 'warmonger', name: 'Warmonger', art: 'K_S', cost: 8, rarity: 'rare',
    desc: 'Each War multiplies by x3 instead of x2.', mods: { warBase: 3 } },
  { id: 'veteran', name: 'Grizzled Veteran', art: 'K_H', cost: 7, rarity: 'rare', scaling: true,
    desc: 'Gains +2 Mult each time you win a War. (Currently +{n})',
    onWin: (c, g) => {
      const n = (g.n || 0) + (c.depth > 0 ? 2 : 0);
      if (!c.dry) g.n = n;
      n && c.mult(n);
    } },
  { id: 'war_chest', name: 'War Chest', art: 'A_D', cost: 5, rarity: 'common',
    desc: 'Win a War: earn $3.',
    onWin: (c) => c.depth > 0 && c.gold(3) },
  { id: 'kingmaker', name: 'Kingmaker', art: 'K_H', cost: 8, rarity: 'rare', scaling: true,
    desc: 'Gains x0.25 Mult per battle won. (Currently x{x})',
    onWin: (c, g) => (g.x || 1) > 1 && c.xmult(g.x),
    onBattleWon: (g) => { g.x = (g.x || 1) + 0.25; } },
  { id: 'shield_wall', name: 'Shield Wall', art: 'K_S', cost: 5, rarity: 'uncommon',
    desc: 'The first card you would lose each battle returns to your deck instead.', mods: { shield: true } },
  { id: 'rearguard', name: 'Rearguard', art: 'Q_S', cost: 4, rarity: 'common',
    desc: '+2 Mult for each Swap you have left.',
    onWin: (c) => c.b.swapsLeft > 0 && c.mult(2 * c.b.swapsLeft) },
  { id: 'executioner', name: 'Executioner', art: 'J_S', cost: 6, rarity: 'uncommon',
    desc: 'Beat an enemy J, Q or K: x2 Mult.',
    onWin: (c) => c.theirs.rank >= 11 && c.theirs.rank <= 13 && c.xmult(2) },
];
export const GENERAL_BY_ID = Object.fromEntries(GENERALS.map((g) => [g.id, g]));

export function generalDesc(inst) {
  const def = GENERAL_BY_ID[inst.id];
  return def.desc.replace('{n}', inst.n || 0).replace('{x}', (inst.x || 1).toFixed(2));
}

// ---------------------------------------------------------------- orders (shop consumables)
export const ORDERS = [
  { id: 'forge', name: 'Forge', cost: 3, needsCard: true, desc: 'Steel a card: +8 Chips when it wins.' },
  { id: 'banner', name: 'War Banner', cost: 4, needsCard: true, desc: 'Banner a card: +4 Mult when it wins.' },
  { id: 'gild', name: 'Gild', cost: 3, needsCard: true, desc: 'Gild a card: earn $2 when it wins.' },
  { id: 'promote', name: 'Promote', cost: 3, needsCard: true, desc: 'Raise a card one rank (max Ace).' },
  { id: 'desert', name: 'Desertion', cost: 2, needsCard: true, desc: 'Remove a card from your deck.' },
  { id: 'conscript', name: 'Conscript', cost: 3, needsCard: false, desc: 'Add a random face card or Ace to your deck.' },
];
export const ORDER_BY_ID = Object.fromEntries(ORDERS.map((o) => [o.id, o]));
export const ENCH = {
  steel: { name: 'Steel', desc: '+8 Chips when it wins' },
  banner: { name: 'Banner', desc: '+4 Mult when it wins' },
  gilded: { name: 'Gilded', desc: '$2 when it wins' },
};

// ---------------------------------------------------------------- run
export function newRun(kingdomId, seed = (Math.random() * 2 ** 31) | 0) {
  const k = KINGDOMS.find((x) => x.id === kingdomId) || KINGDOMS[0];
  const rng = makeRng(seed);
  const run = {
    seed, rng, kingdom: k.id,
    ante: 1, blind: 0, gold: BASE.gold,
    deck: fullDeck(k.suits),
    generals: [{ id: k.general }],
    boss: null,
    phase: 'battle',
    battle: null, shop: null, spoils: null,
    stats: { clashes: 0, wins: 0, wars: 0, bestClash: 0, battles: 0 },
    rerollCost: 2,
  };
  run.boss = pick(BOSSES, rng);
  return run;
}

export function hasMod(run, key) {
  return run.generals.some((g) => GENERAL_BY_ID[g.id].mods?.[key]);
}
function sumMod(run, key) {
  return run.generals.reduce((s, g) => s + (GENERAL_BY_ID[g.id].mods?.[key] || 0), 0);
}

export function startBattle(run) {
  const isBoss = run.blind === 2;
  const boss = isBoss ? run.boss : null;
  const rng = run.rng;
  const b = {
    target: targetFor(run.ante, run.blind),
    boss,
    score: 0,
    handSize: BASE.hand + sumMod(run, 'hand') - (boss?.id === 'siege' ? 1 : 0),
    clashesLeft: BASE.clashes + sumMod(run, 'clashes'),
    swapsLeft: boss?.id === 'tax' ? 0 : BASE.swaps + sumMod(run, 'swaps'),
    draw: shuffle(run.deck.map((c) => ({ ...c })), rng),
    hand: [], discard: [], lost: [],
    enemyDeck: shuffle(fullDeck(['H', 'D', 'S', 'C'], enemyRanksFor(run.ante)), rng),
    enemyDiscard: [],
    spoils: [],
    pot: [], depth: 0,
    clashNo: 1, streak: 0,
    result: null,
  };
  b.totalClashes = b.clashesLeft;
  run.battle = b;
  run.phase = 'battle';
  refill(run);
  return b;
}

function drawOne(run) {
  const b = run.battle;
  if (!b.draw.length && b.discard.length) {
    b.draw = shuffle(b.discard, run.rng);
    b.discard = [];
  }
  return b.draw.shift() || null;
}
function refill(run) {
  const b = run.battle;
  while (b.hand.length < b.handSize) {
    const c = drawOne(run);
    if (!c) break;
    b.hand.push(c);
  }
}
function enemyDrawOne(run) {
  const b = run.battle;
  if (!b.enemyDeck.length) {
    b.enemyDeck = shuffle(b.enemyDiscard, run.rng);
    b.enemyDiscard = [];
  }
  if (!b.enemyDeck.length) {
    // Enemy reinforcements: a fresh deck marches in.
    b.enemyDeck = shuffle(fullDeck(['H', 'D', 'S', 'C'], enemyRanksFor(run.ante)), run.rng);
  }
  return b.enemyDeck.shift() || null;
}
export function enemyFront(run) {
  return run.battle.enemyDeck[0] || run.battle.enemyDiscard[0] || null;
}
export function enemyPeek(run, n) {
  const b = run.battle;
  return b.enemyDeck.slice(0, n);
}

// Effective fighting rank of the player's card (boss rules apply).
export function fightRank(run, card) {
  if (run.battle?.boss?.id === 'iron' && card.rank >= 11 && card.rank <= 13) return 10;
  return card.rank;
}

// Returns 'win' | 'lose' | 'tie' from the player's point of view.
export function compare(run, mine, theirs) {
  const a = fightRank(run, mine);
  const t = theirs.rank;
  const close = hasMod(run, 'closeEnough') ? 1 : 0;
  const twin = run.battle?.boss?.id === 'twin';
  if (Math.abs(a - t) <= close) return twin ? 'lose' : 'tie';
  // Peasant's Revenge (base rule): a 2 topples an Ace — both ways.
  if (a === 2 && t === 14) return 'win';
  if (t === 2 && a === 14) return 'lose';
  if (hasMod(run, 'peasant') && a >= 2 && a <= 5 && t >= 11) return 'win';
  return a > t ? 'win' : 'lose';
}

export function swap(run, cardId) {
  const b = run.battle;
  if (b.swapsLeft <= 0 || b.result) return false;
  const i = b.hand.findIndex((c) => c.id === cardId);
  if (i < 0) return false;
  const [c] = b.hand.splice(i, 1);
  b.swapsLeft--;
  const n = drawOne(run);
  b.discard.push(c);
  if (n) b.hand.splice(i, 0, n);
  else refill(run);
  return true;
}

// Play a card from hand against the enemy's front card.
export function play(run, cardId) {
  const b = run.battle;
  if (b.result) return null;
  const i = b.hand.findIndex((c) => c.id === cardId);
  if (i < 0) return null;
  const [mine] = b.hand.splice(i, 1);
  const theirs = enemyDrawOne(run);
  const outcome = compare(run, mine, theirs);
  run.stats.clashes += outcome === 'tie' ? 0 : 1;
  b.pot.push({ card: mine, enemy: false, played: true }, { card: theirs, enemy: true, played: true });

  const res = { outcome, mine, theirs, depth: b.depth, steps: [], chips: 0, mult: 0, gain: 0, goldGain: 0, burned: [] };

  if (outcome === 'tie') {
    // WAR! Each side burns up to 3 cards face down into the pot.
    run.stats.wars++;
    b.depth++;
    res.depth = b.depth;
    for (let k = 0; k < 3; k++) {
      const pc = drawOne(run);
      if (pc) { b.pot.push({ card: pc, enemy: false }); res.burned.push({ card: pc, enemy: false }); }
      const ec = enemyDrawOne(run);
      if (ec) { b.pot.push({ card: ec, enemy: true }); res.burned.push({ card: ec, enemy: true }); }
    }
    refill(run);
    if (!b.hand.length) {
      // Nothing left to fight with: the War is lost.
      return finishClash(run, res, 'lose');
    }
    return res;
  }
  return finishClash(run, res, outcome);
}

// Score a pot. Pure when dry=true (used for the live preview); otherwise scaling Generals update.
function scorePot(run, { outcome, mine, theirs, pot, depth, dry }) {
  const b = run.battle;
  const plague = b.boss?.id === 'plague';
  let chips = 0;
  for (const p of pot) {
    let v = chipValue(p.card.rank);
    if (plague && !p.enemy && p.card.rank <= 10) v = Math.max(0, v - 2);
    chips += v;
  }
  let mult = 1;
  let xm = 1;
  let goldGain = 0;
  const steps = [{ kind: 'base', label: `${pot.length} cards in the pot`, chips, mult }];
  const ctx = {
    run, b, mine, theirs, pot, depth, dry, _label: '',
    chips: (n, label) => { chips += n; steps.push({ kind: 'chips', n, label: label || ctx._label }); return true; },
    mult: (n, label) => { mult += n; steps.push({ kind: 'mult', n, label: label || ctx._label }); return true; },
    xmult: (n, label) => { xm *= n; steps.push({ kind: 'xmult', n, label: label || ctx._label }); return true; },
    gold: (n, label) => { goldGain += n; steps.push({ kind: 'gold', n, label: label || ctx._label }); return true; },
  };

  if (outcome === 'win') {
    if (mine.ench === 'steel') ctx.chips(8, 'Steel');
    if (mine.ench === 'banner') ctx.mult(4, 'Banner');
    if (mine.ench === 'gilded') ctx.gold(2, 'Gilded');
    for (const g of run.generals) {
      const def = GENERAL_BY_ID[g.id];
      if (def.onWin) { ctx._label = def.name; def.onWin(ctx, g); }
    }
    if (depth > 0) ctx.xmult(warMultiplier(run, depth), depth > 1 ? `War x${depth}` : 'War!');
    return { steps, goldGain, chips, mult: Math.round(mult * xm * 100) / 100, gain: Math.floor(chips * mult * xm) };
  }
  if (hasHook(run, 'secondWind')) {
    steps.push({ kind: 'note', label: 'Second Wind' });
    return { steps, goldGain: 0, chips, mult: 1, gain: chips };
  }
  return { steps, goldGain: 0, chips: 0, mult: 0, gain: 0 };
}

export function warMultiplier(run, depth) {
  return Math.pow(hasMod(run, 'warBase') ? 3 : 2, depth);
}
function hasHook(run, key) {
  return run.generals.some((g) => GENERAL_BY_ID[g.id][key]);
}

// Live preview for the UI: what playing this card right now would do.
export function previewClash(run, cardId) {
  const b = run.battle;
  const mine = b.hand.find((c) => c.id === cardId);
  const theirs = enemyFront(run);
  if (!mine || !theirs) return null;
  const outcome = compare(run, mine, theirs);
  if (outcome === 'tie') {
    return { outcome, nextMult: warMultiplier(run, b.depth + 1), potSize: b.pot.length + 8 };
  }
  const pot = [...b.pot, { card: mine, enemy: false }, { card: theirs, enemy: true }];
  return { outcome, ...scorePot(run, { outcome, mine, theirs, pot, depth: b.depth, dry: true }) };
}

function finishClash(run, res, outcome) {
  const b = run.battle;
  const { mine } = res;
  const depth = b.depth;
  const pot = b.pot;
  res.outcome = outcome;
  res.depth = depth;
  const sc = scorePot(run, { outcome, mine, theirs: res.theirs, pot, depth, dry: false });
  Object.assign(res, sc);

  if (outcome === 'win') {
    if (depth > 0) run.stats.warsWon = (run.stats.warsWon || 0) + 1;
    b.streak++;
    b.clashesWon = (b.clashesWon || 0) + 1;
    run.stats.wins++;
    // Your cards return to the discard; enemy cards become spoils you may recruit later.
    for (const p of pot) (p.enemy ? b.spoils : b.discard).push(p.card);
  } else {
    b.streak = 0;
    // Shield Wall: the first card you would lose each battle escapes back to your deck.
    if (hasMod(run, 'shield') && !b.shieldUsed) {
      b.shieldUsed = true;
      res.shielded = mine;
      b.discard.push(mine);
      pot.splice(pot.findIndex((p) => p.card === mine), 1);
    }
    for (const p of pot) (p.enemy ? b.enemyDiscard : b.lost).push(p.card);
  }
  run.gold += res.goldGain;
  b.score += res.gain;
  run.stats.bestClash = Math.max(run.stats.bestClash, res.gain);
  b.pot = [];
  b.depth = 0;
  b.clashesLeft--;
  b.clashNo++;
  refill(run);

  if (b.score >= b.target) b.result = 'won';
  else if (b.clashesLeft <= 0 || !b.hand.length) {
    b.result = 'lost';
    b.lossReason = b.clashesLeft <= 0 ? 'clashes' : 'cards';
  }
  res.battleResult = b.result;
  if (b.result === 'won') onBattleWon(run);
  if (b.result === 'lost') run.phase = 'gameover';
  return res;
}

function onBattleWon(run) {
  const b = run.battle;
  run.stats.battles++;
  for (const g of run.generals) GENERAL_BY_ID[g.id].onBattleWon?.(g);
  const base = BLIND_REWARD[run.blind];
  const leftover = b.clashesLeft;
  const interest = Math.min(5, Math.floor(run.gold / 5));
  b.reward = { base, leftover, interest, total: base + leftover + interest };
  run.gold += b.reward.total;
  // Offer up to 3 captured enemy cards to recruit (best first, a little random).
  const uniq = [];
  const seen = new Set();
  for (const c of shuffle(b.spoils.slice(), run.rng).sort((x, y) => y.rank - x.rank)) {
    const k = c.rank + c.suit;
    if (!seen.has(k)) { seen.add(k); uniq.push(c); }
  }
  run.spoils = sample(uniq.slice(0, 6), 3, run.rng);
  run.phase = 'reward';
}

export function recruit(run, cardId) {
  const c = run.spoils?.find((x) => x.id === cardId);
  if (c) run.deck.push(makeCard(c.rank, c.suit));
  else run.gold += 1; // ransom: skipping the recruit pays $1
  run.spoils = null;
  openShop(run);
}

// ---------------------------------------------------------------- shop
function rollGenerals(run, n) {
  const owned = new Set(run.generals.map((g) => g.id));
  const pool = GENERALS.filter((g) => !owned.has(g.id));
  const weighted = [];
  for (const g of pool) {
    const w = g.rarity === 'rare' ? 1 : g.rarity === 'uncommon' ? 3 : 5;
    for (let i = 0; i < w; i++) weighted.push(g);
  }
  const out = [];
  while (out.length < n && weighted.length) {
    const g = pick(weighted, run.rng);
    if (!out.includes(g.id)) out.push(g.id);
    for (let i = weighted.length - 1; i >= 0; i--) if (weighted[i].id === g.id) weighted.splice(i, 1);
  }
  return out.map((id) => ({ type: 'general', id, cost: GENERAL_BY_ID[id].cost, sold: false }));
}
function rollOrders(run, n) {
  return sample(ORDERS, n, run.rng).map((o) => ({ type: 'order', id: o.id, cost: o.cost, sold: false }));
}

export function openShop(run) {
  run.phase = 'shop';
  run.rerollCost = 2;
  run.shop = { generals: rollGenerals(run, 3), orders: rollOrders(run, 2) };
}
export function reroll(run) {
  if (run.gold < run.rerollCost) return false;
  run.gold -= run.rerollCost;
  run.rerollCost++;
  run.shop.generals = rollGenerals(run, 3);
  return true;
}
export function buyGeneral(run, idx) {
  const item = run.shop.generals[idx];
  if (!item || item.sold || run.gold < item.cost) return false;
  if (run.generals.length >= BASE.generals) return false;
  run.gold -= item.cost;
  item.sold = true;
  run.generals.push({ id: item.id });
  return true;
}
export function sellGeneral(run, idx) {
  const g = run.generals[idx];
  if (!g) return 0;
  const value = Math.max(1, Math.floor(GENERAL_BY_ID[g.id].cost / 2));
  run.generals.splice(idx, 1);
  run.gold += value;
  return value;
}
export function sellValue(inst) {
  return Math.max(1, Math.floor(GENERAL_BY_ID[inst.id].cost / 2));
}
// Buy an order. For orders that need a card, pass cardId.
export function buyOrder(run, idx, cardId) {
  const item = run.shop.orders[idx];
  if (!item || item.sold || run.gold < item.cost) return false;
  const card = run.deck.find((c) => c.id === cardId);
  const def = ORDER_BY_ID[item.id];
  if (def.needsCard && !card) return false;
  switch (item.id) {
    case 'forge': card.ench = 'steel'; break;
    case 'banner': card.ench = 'banner'; break;
    case 'gild': card.ench = 'gilded'; break;
    case 'promote': if (card.rank >= 14) return false; card.rank++; break;
    case 'desert': if (run.deck.length <= 8) return false; run.deck = run.deck.filter((c) => c.id !== cardId); break;
    case 'conscript': {
      const c = makeCard(pick([11, 12, 13, 14], run.rng), pick(['H', 'D', 'S', 'C'], run.rng));
      run.deck.push(c);
      item.result = c;
      break;
    }
  }
  run.gold -= item.cost;
  item.sold = true;
  return true;
}

export function nextBattle(run) {
  run.shop = null;
  run.blind++;
  if (run.blind > 2) {
    run.blind = 0;
    run.ante++;
    run.boss = pick(BOSSES, run.rng);
  }
  if (run.ante > ANTES && !run.endless) {
    run.phase = 'victory';
    return null;
  }
  return startBattle(run);
}
export function goEndless(run) {
  run.endless = true;
  return startBattle(run);
}

// ---------------------------------------------------------------- save / resume
const SAVE_VERSION = 1;
export function serializeRun(run) {
  return JSON.stringify({ ...run, rng: undefined, rngState: run.rng.s, v: SAVE_VERSION });
}
export function deserializeRun(str) {
  try {
    const d = JSON.parse(str);
    if (!d || d.v !== SAVE_VERSION) return null;
    d.rng = makeRng(0);
    d.rng.s = d.rngState >>> 0;
    let max = 0;
    for (const m of str.matchAll(/"id":(\d+)/g)) max = Math.max(max, +m[1]);
    syncUid(max);
    return d;
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------- simple AI (used by the simulator / hint)
export function suggest(run) {
  const b = run.battle;
  const front = enemyFront(run);
  if (!front) return b.hand[0]?.id;
  let best = null;
  let bestScore = -Infinity;
  for (const c of b.hand) {
    const o = compare(run, c, front);
    // Prefer the cheapest winner, then wars, then dumping the weakest card.
    let s = o === 'win' ? 100 - c.rank : o === 'tie' ? 60 + c.rank : -c.rank;
    if (c.ench && o !== 'win') s -= 20;
    if (s > bestScore) { bestScore = s; best = c; }
  }
  return best?.id;
}
