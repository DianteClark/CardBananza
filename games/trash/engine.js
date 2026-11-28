// TRASH (a.k.a. Garbage) — classic rules, no DOM.
// Each player has a row of face-down slots numbered A(1)..10. Draw a card: if it's a number that
// fits a face-down slot in your row, put it there and pick up the card that was hiding underneath.
// Keep going until you hold a card you can't use, then discard it. Jacks are wild. Queens and
// Kings are trash. Fill every slot to win the round; the winner plays the next round with one
// fewer slot. First player to win a round with just one slot wins the game.
import { fullDeck, shuffle, makeRng } from '../../shared/deck.js';

export const LENGTHS = {
  quick: { name: 'Quick', desc: 'One round. First to fill all 10 wins.' },
  full: { name: 'Full', desc: 'Win a round, drop a slot. First to clear 1 slot wins.' },
};

export const slotLabel = (i) => (i === 0 ? 'A' : String(i + 1));
// Ace counts as 1; number cards 2..10 are themselves; J/Q/K have no slot.
export const slotFor = (card) => (card.rank === 14 ? 0 : card.rank <= 10 ? card.rank - 1 : -1);
export const isWild = (card) => card.rank === 11;
export const isTrash = (card) => card.rank === 12 || card.rank === 13;

export function newGame({ opponents = 1, length = 'quick', seed } = {}) {
  const rng = makeRng(seed ?? ((Math.random() * 2 ** 31) | 0));
  const players = [{ name: 'You', target: 10, roundsWon: 0 }];
  for (let i = 0; i < opponents; i++) players.push({ name: ['Rufus', 'Mags', 'Tink'][i], target: 10, roundsWon: 0, cpu: true });
  const g = { rng, length, players, round: 0, winner: null, over: false };
  dealRound(g, 0);
  return g;
}

export function dealRound(g, starter = 0) {
  // Two decks once there are more than two players, so nobody runs dry.
  const decks = g.players.length > 2 ? 2 : 1;
  let stock = [];
  for (let d = 0; d < decks; d++) stock.push(...fullDeck());
  stock = shuffle(stock, g.rng);
  for (const p of g.players) {
    p.slots = Array.from({ length: p.target }, () => ({ card: stock.shift(), up: false }));
  }
  g.stock = stock;
  g.discard = [stock.shift()];
  g.turn = starter;
  g.holding = null; // card in hand mid-turn
  g.phase = 'draw'; // draw | place | roundOver | gameOver
  g.roundWinner = null;
  g.round++;
}

export const current = (g) => g.players[g.turn];
export const isCpuTurn = (g) => !!current(g).cpu && (g.phase === 'draw' || g.phase === 'place');
export const topDiscard = (g) => g.discard[g.discard.length - 1] || null;

// Slots where `card` could go for player p.
export function targetsFor(p, card) {
  if (!card || isTrash(card)) return [];
  if (isWild(card)) return p.slots.map((s, i) => (!s.up ? i : -1)).filter((i) => i >= 0);
  const i = slotFor(card);
  if (i < 0 || i >= p.slots.length) return [];
  const s = p.slots[i];
  // Face-down slot, or a slot temporarily held by a wild Jack (swap the Jack back out).
  if (!s.up || isWild(s.card)) return [i];
  return [];
}
export const canUse = (p, card) => targetsFor(p, card).length > 0;

function drawFromStock(g) {
  if (!g.stock.length) {
    const top = g.discard.pop();
    g.stock = shuffle(g.discard, g.rng);
    g.discard = top ? [top] : [];
  }
  return g.stock.shift() || null;
}

// Start of turn: take from 'stock' or 'discard'. Returns the card now held.
export function take(g, from) {
  if (g.phase !== 'draw') return null;
  const p = current(g);
  if (from === 'discard') {
    const top = topDiscard(g);
    if (!top || !canUse(p, top)) return null;
    g.holding = g.discard.pop();
  } else {
    g.holding = drawFromStock(g);
  }
  g.phase = 'place';
  return g.holding;
}

// Place the held card into slot i. Returns { revealed, done } where `revealed` is the card picked up.
export function place(g, i) {
  if (g.phase !== 'place') return null;
  const p = current(g);
  if (!targetsFor(p, g.holding).includes(i)) return null;
  const s = p.slots[i];
  const revealed = s.card;
  const wasUp = s.up;
  s.card = g.holding;
  s.up = true;
  g.holding = revealed;
  // A face-down card is now revealed; a swapped-out Jack is already face up. Either way we hold it.
  if (p.slots.every((x) => x.up)) {
    // Row complete! The leftover card is discarded and the round ends.
    g.discard.push(g.holding);
    g.holding = null;
    endRound(g);
    return { revealed, wasUp, roundOver: true };
  }
  return { revealed, wasUp, roundOver: false };
}

// Held card can't be used: discard it and pass the turn.
export function discardHolding(g) {
  if (g.phase !== 'place') return;
  g.discard.push(g.holding);
  g.holding = null;
  g.turn = (g.turn + 1) % g.players.length;
  g.phase = 'draw';
}

function endRound(g) {
  const p = current(g);
  g.roundWinner = g.turn;
  p.roundsWon++;
  if (g.length === 'quick' || p.target === 1) {
    g.winner = g.turn;
    g.over = true;
    g.phase = 'gameOver';
  } else {
    p.target--;
    g.phase = 'roundOver';
  }
}

export function nextRound(g) {
  if (g.phase !== 'roundOver') return;
  dealRound(g, g.roundWinner);
}

// ---------------------------------------------------------------- CPU
export function cpuTake(g) {
  const p = current(g);
  return canUse(p, topDiscard(g)) ? 'discard' : 'stock';
}
// Jacks go into the highest open slot (high numbers are spread thinnest); numbers have one spot.
export function cpuPlace(g) {
  const t = targetsFor(current(g), g.holding);
  if (!t.length) return -1;
  return isWild(g.holding) ? t[t.length - 1] : t[0];
}
export function cpuStep(g) {
  if (g.phase === 'draw') return { kind: 'take', from: cpuTake(g) };
  const i = cpuPlace(g);
  return i >= 0 ? { kind: 'place', slot: i } : { kind: 'discard' };
}
