// GO FISH — classic rules, no DOM.
// Ask a player for a rank you hold. If they have any, they hand them all over and you go again.
// If not, "Go fish!": draw one. Draw the rank you asked for and you go again too.
// Four of a kind is a book. When all 13 books are made, most books wins.
import { RANKS, fullDeck, shuffle, makeRng } from '../../shared/deck.js';

export const SKILLS = {
  easy: { name: 'Easy', recall: 0.3 },
  normal: { name: 'Normal', recall: 0.7 },
  hard: { name: 'Hard', recall: 1 },
};
const NAMES = ['Barnaby', 'Petra', 'Old Finn'];

export function newGame({ opponents = 1, skill = 'normal', seed } = {}) {
  const rng = makeRng(seed ?? ((Math.random() * 2 ** 31) | 0));
  const stock = shuffle(fullDeck(), rng);
  const players = [{ name: 'You', hand: [], books: [] }];
  for (let i = 0; i < opponents; i++) players.push({ name: NAMES[i], hand: [], books: [], cpu: true });
  const handSize = players.length <= 2 ? 7 : 5;
  for (let k = 0; k < handSize; k++) for (const p of players) p.hand.push(stock.shift());
  const g = {
    rng, skill, players, stock,
    turn: 0, over: false, log: [],
    // memory[cpuIndex][playerIndex] = Set of ranks that CPU believes the player holds
    memory: players.map(() => players.map(() => new Set())),
  };
  players.forEach((p, i) => collectBooks(g, i));
  sortHand(players[0]);
  return g;
}

export const current = (g) => g.players[g.turn];
export const isCpuTurn = (g) => !g.over && !!current(g).cpu;
export const booksMade = (g) => g.players.reduce((s, p) => s + p.books.length, 0);
export const ranksIn = (hand) => [...new Set(hand.map((c) => c.rank))];
const RANK_ORDER = (r) => (r === 14 ? 1 : r);
export function sortHand(p) {
  p.hand.sort((a, b) => RANK_ORDER(a.rank) - RANK_ORDER(b.rank) || a.suit.localeCompare(b.suit));
}

function remember(g, who, rank, has) {
  g.players.forEach((p, ci) => {
    if (!p.cpu || ci === who) return;
    const set = g.memory[ci][who];
    if (has) { if (g.rng() < SKILLS[g.skill].recall) set.add(rank); }
    else set.delete(rank);
  });
}

function collectBooks(g, i) {
  const p = g.players[i];
  const made = [];
  for (const r of ranksIn(p.hand)) {
    if (p.hand.filter((c) => c.rank === r).length === 4) {
      p.hand = p.hand.filter((c) => c.rank !== r);
      p.books.push(r);
      made.push(r);
      g.players.forEach((_, ci) => g.memory[ci][i].delete(r));
    }
  }
  return made;
}

function draw(g, i) {
  const c = g.stock.shift();
  if (c) g.players[i].hand.push(c);
  return c || null;
}

// A player with an empty hand draws one card at the start of their turn (if any remain).
export function refillIfEmpty(g) {
  const p = current(g);
  if (!p.hand.length && g.stock.length) {
    draw(g, g.turn);
    sortHand(g.players[0]);
    return true;
  }
  return false;
}

function advance(g) {
  if (booksMade(g) === 13) { g.over = true; return; }
  for (let k = 0; k < g.players.length; k++) {
    g.turn = (g.turn + 1) % g.players.length;
    const p = current(g);
    if (p.hand.length || g.stock.length) return;
  }
  g.over = true; // nobody can play
}

// asker asks target for rank. Returns an event describing what happened.
export function ask(g, target, rank) {
  const askerIdx = g.turn;
  const asker = current(g);
  if (g.over || target === askerIdx || !asker.hand.some((c) => c.rank === rank)) return null;
  const t = g.players[target];
  const got = t.hand.filter((c) => c.rank === rank);
  remember(g, askerIdx, rank, true); // everyone hears what you asked for
  const ev = { asker: askerIdx, target, rank, got: got.length, drew: null, lucky: false, books: [], again: false };
  if (got.length) {
    t.hand = t.hand.filter((c) => c.rank !== rank);
    asker.hand.push(...got);
    remember(g, target, rank, false);
    ev.again = true;
  } else {
    const c = draw(g, askerIdx);
    ev.drew = c;
    if (c && c.rank === rank) { ev.lucky = true; ev.again = true; }
  }
  ev.books = collectBooks(g, askerIdx);
  sortHand(g.players[0]);
  if (booksMade(g) === 13) { g.over = true; return ev; }
  // Going again only makes sense if you still have cards (or can draw).
  if (ev.again && (asker.hand.length || g.stock.length)) return ev;
  ev.again = false;
  advance(g);
  return ev;
}

// Nobody else has cards to ask for: the current player just fishes from the pond.
export function noOneToAsk(g) {
  return !g.players.some((p, i) => i !== g.turn && p.hand.length);
}
export function fishAlone(g) {
  const i = g.turn;
  const c = draw(g, i);
  const ev = { asker: i, target: null, rank: null, got: 0, drew: c, lucky: false, books: collectBooks(g, i), again: false, alone: true };
  sortHand(g.players[0]);
  if (booksMade(g) === 13 || !c) { if (booksMade(g) === 13) g.over = true; else advance(g); return ev; }
  ev.again = true; // keep fishing until the books are done
  return ev;
}

// CPU picks { target, rank }, or null if there's nobody to ask.
export function cpuChoice(g) {
  if (noOneToAsk(g)) return null;
  const me = g.turn;
  const hand = current(g).hand;
  const mine = ranksIn(hand);
  const mem = g.memory[me];
  // 1) Ask someone we remember holding one of our ranks.
  const opts = [];
  g.players.forEach((p, i) => {
    if (i === me || !p.hand.length) return;
    for (const r of mine) if (mem[i].has(r)) opts.push({ target: i, rank: r });
  });
  if (opts.length) return opts[Math.floor(g.rng() * opts.length)];
  // 2) Otherwise ask for the rank we hold most of, from a random player who has cards.
  const counts = mine.map((r) => [r, hand.filter((c) => c.rank === r).length]).sort((a, b) => b[1] - a[1]);
  const best = counts.filter(([, n]) => n === counts[0][1]);
  const rank = best[Math.floor(g.rng() * best.length)][0];
  const targets = g.players.map((p, i) => i).filter((i) => i !== me && g.players[i].hand.length);
  return { target: targets[Math.floor(g.rng() * targets.length)], rank };
}

export function standings(g) {
  return g.players.map((p, i) => ({ i, name: p.name, books: p.books.length })).sort((a, b) => b.books - a.books);
}
export function winners(g) {
  const s = standings(g);
  return s.filter((x) => x.books === s[0].books).map((x) => x.i);
}
export { RANKS };
