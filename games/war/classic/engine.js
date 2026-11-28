// WAR — classic rules (no DOM). Two players split a 52-card deck; higher card takes both.
// Ties go to War: each side lays 3 cards face down, then flips one more. Winner takes the pot.
import { fullDeck, shuffle, makeRng } from '../../../shared/deck.js';

export const LENGTHS = {
  quick: { name: 'Quick', desc: '40 rounds. Most cards wins.', rounds: 40 },
  full: { name: 'Full', desc: 'Until one side has every card.', rounds: 3000 },
};

export function newGame({ length = 'quick', seed } = {}) {
  const rng = makeRng(seed ?? ((Math.random() * 2 ** 31) | 0));
  const deck = shuffle(fullDeck(), rng);
  return {
    rng, length,
    you: deck.slice(0, 26),
    cpu: deck.slice(26),
    round: 0,
    wars: 0,
    over: false,
    winner: null, // 'you' | 'cpu' | 'tie'
  };
}

// Play one round. Returns a log of what happened for the UI to animate:
// { steps: [{ you, cpu, burnedYou, burnedCpu }], winner: 'you'|'cpu', pot }
export function playRound(g) {
  if (g.over) return null;
  const pot = [];
  const steps = [];
  let burnedYou = 0;
  let burnedCpu = 0;
  let winner = null;

  for (;;) {
    if (!g.you.length) { winner = 'cpu'; break; }
    if (!g.cpu.length) { winner = 'you'; break; }
    const a = g.you.shift();
    const b = g.cpu.shift();
    pot.push(a, b);
    steps.push({ you: a, cpu: b, burnedYou, burnedCpu });
    if (a.rank !== b.rank) { winner = a.rank > b.rank ? 'you' : 'cpu'; break; }
    // WAR: three face down each (keep one back to flip, if possible).
    g.wars++;
    burnedYou = Math.min(3, Math.max(0, g.you.length - 1));
    burnedCpu = Math.min(3, Math.max(0, g.cpu.length - 1));
    pot.push(...g.you.splice(0, burnedYou), ...g.cpu.splice(0, burnedCpu));
  }

  // Winner puts the pot under their pile (shuffled, so games don't loop forever).
  (winner === 'you' ? g.you : g.cpu).push(...shuffle(pot, g.rng));
  g.round++;
  const cap = LENGTHS[g.length].rounds;
  if (!g.you.length || !g.cpu.length || g.round >= cap) {
    g.over = true;
    g.winner = g.you.length === g.cpu.length ? 'tie' : g.you.length > g.cpu.length ? 'you' : 'cpu';
  }
  return { steps, winner, pot: pot.length };
}
