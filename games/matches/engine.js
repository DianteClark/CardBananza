// MATCHES — core Memory/Concentration rules (no DOM).
// Classic mode uses this directly; the Matches in the Dark remix will layer modifiers on top.
import { RANKS, makeCard, shuffle, sample, makeRng } from '../../shared/deck.js';

export const SIZES = {
  small: { name: 'Small', pairs: 6, cols: 4 },
  medium: { name: 'Medium', pairs: 10, cols: 4 },
  large: { name: 'Large', pairs: 15, cols: 5 },
  huge: { name: 'Huge', pairs: 18, cols: 6 },
};
export const SKILLS = {
  easy: { name: 'Easy', recall: 0.35 },
  normal: { name: 'Normal', recall: 0.65 },
  hard: { name: 'Hard', recall: 0.92 },
};
export const MODES = {
  solo: { name: 'Solo' },
  cpu: { name: 'vs CPU' },
  duo: { name: '2 Players' },
};

// Two cards match when their ranks match. Each rank can supply up to two pairs
// (Hearts+Diamonds, Spades+Clubs), so even a Huge board stays readable.
export function isMatch(a, b) {
  return a.rank === b.rank;
}

function dealPairs(pairs, rng) {
  const pool = [];
  for (const r of RANKS) pool.push([r, 'H', 'D'], [r, 'S', 'C']);
  const chosen = sample(pool, pairs, rng);
  const cards = [];
  for (const [r, s1, s2] of chosen) cards.push(makeCard(r, s1), makeCard(r, s2));
  return shuffle(cards, rng).map((c) => ({ ...c, state: 'down', owner: null }));
}

export function newGame({ size = 'medium', mode = 'solo', skill = 'normal', names, seed } = {}) {
  const rng = makeRng(seed ?? ((Math.random() * 2 ** 31) | 0));
  const sz = SIZES[size];
  const players = mode === 'solo'
    ? [{ name: 'You', score: 0 }]
    : mode === 'cpu'
      ? [{ name: 'You', score: 0 }, { name: 'CPU', score: 0, cpu: true }]
      : [{ name: names?.[0] || 'Player 1', score: 0 }, { name: names?.[1] || 'Player 2', score: 0 }];
  return {
    rng, size, mode, skill,
    cols: sz.cols,
    pairs: sz.pairs,
    cards: dealPairs(sz.pairs, rng),
    players,
    turn: 0,
    flipped: [],
    moves: 0,
    streak: 0,
    bestStreak: 0,
    matched: 0,
    cpuMemory: {}, // index -> rank the CPU remembers
    over: false,
    startedAt: Date.now(),
    endedAt: null,
  };
}

export const currentPlayer = (g) => g.players[g.turn];
export const isCpuTurn = (g) => !!currentPlayer(g).cpu && !g.over;

// The CPU might remember any card it sees (including the human's flips).
function observe(g, idx) {
  if (g.mode !== 'cpu') return;
  if (g.rng() < SKILLS[g.skill].recall) g.cpuMemory[idx] = g.cards[idx].rank;
}

// Flip a face-down card. Returns { type: 'first' | 'match' | 'miss' | 'invalid', indices }.
export function flip(g, idx) {
  const c = g.cards[idx];
  if (g.over || !c || c.state !== 'down' || g.flipped.length >= 2) return { type: 'invalid' };
  c.state = 'up';
  g.flipped.push(idx);
  observe(g, idx);
  if (g.flipped.length === 1) return { type: 'first', indices: [idx] };

  g.moves++;
  const [i, j] = g.flipped;
  const a = g.cards[i];
  const b = g.cards[j];
  if (isMatch(a, b)) {
    a.state = b.state = 'matched';
    a.owner = b.owner = g.turn;
    currentPlayer(g).score++;
    g.matched++;
    g.streak++;
    g.bestStreak = Math.max(g.bestStreak, g.streak);
    delete g.cpuMemory[i];
    delete g.cpuMemory[j];
    g.flipped = [];
    if (g.matched === g.pairs) {
      g.over = true;
      g.endedAt = Date.now();
    }
    return { type: 'match', indices: [i, j] };
  }
  g.streak = 0;
  return { type: 'miss', indices: [i, j] };
}

// After a miss has been shown, turn both cards back and pass the turn.
export function resolveMiss(g) {
  for (const i of g.flipped) g.cards[i].state = 'down';
  g.flipped = [];
  if (g.players.length > 1) g.turn = (g.turn + 1) % g.players.length;
}

// CPU chooses its next card from what it remembers.
export function cpuPick(g) {
  const down = g.cards.map((c, i) => (c.state === 'down' ? i : -1)).filter((i) => i >= 0);
  const mem = g.cpuMemory;
  const known = down.filter((i) => mem[i] != null);
  const unknown = down.filter((i) => mem[i] == null);
  const rand = (arr) => arr[Math.floor(g.rng() * arr.length)];

  if (g.flipped.length === 0) {
    // A remembered pair? Go for it.
    for (const i of known) {
      const j = known.find((k) => k !== i && mem[k] === mem[i]);
      if (j != null) return i;
    }
    return rand(unknown.length ? unknown : down);
  }
  const first = g.flipped[0];
  const rank = g.cards[first].rank;
  const partner = known.find((i) => i !== first && mem[i] === rank);
  if (partner != null) return partner;
  const options = unknown.filter((i) => i !== first);
  return rand(options.length ? options : down.filter((i) => i !== first));
}

// Solo rating: fewer moves = more stars. A perfect game is one move per pair.
export function stars(g) {
  const ratio = g.moves / g.pairs;
  return ratio <= 1.6 ? 3 : ratio <= 2.3 ? 2 : 1;
}

export function winnerIndex(g) {
  if (g.players.length < 2) return 0;
  const [a, b] = g.players;
  return a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
}
