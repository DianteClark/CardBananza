// CardBananza — shared deck logic (no DOM). Used by every game in the launcher.

export const SUITS = ['H', 'D', 'S', 'C'];
export const SUIT_NAMES = { H: 'Hearts', D: 'Diamonds', S: 'Spades', C: 'Clubs' };
export const SUIT_GLYPH = { H: '♥', D: '♦', S: '♠', C: '♣' };
// Pixel Plebes colour-codes suits: hearts red, diamonds blue, spades purple, clubs green.
export const SUIT_COLOR = { H: '#d8323c', D: '#3a7fc0', S: '#8a3fa0', C: '#2f9a54' };
export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export function rankLabel(r) {
  return { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[r] || String(r);
}
export function rankName(r) {
  return { 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' }[r] || String(r);
}
export function cardName(c) {
  return `${rankName(c.rank)} of ${SUIT_NAMES[c.suit]}`;
}
// Chip value used for scoring: number cards face value, faces 10, aces 11.
export function chipValue(r) {
  return r === 14 ? 11 : r > 10 ? 10 : r;
}

let uid = 0;
export function makeCard(rank, suit, extra = {}) {
  return { id: ++uid, rank, suit, ench: null, ...extra };
}
// After loading saved data, make sure new ids never collide with saved ones.
export function syncUid(maxId) {
  uid = Math.max(uid, maxId | 0);
}
export function fullDeck(suits = SUITS, ranks = RANKS) {
  const d = [];
  for (const s of suits) for (const r of ranks) d.push(makeCard(r, s));
  return d;
}

// Small seeded RNG (mulberry32). Its state lives on rng.s so runs can be saved and resumed.
export function makeRng(seed) {
  const rng = function () {
    rng.s = (rng.s + 0x6d2b79f5) >>> 0;
    let t = rng.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.s = seed >>> 0;
  return rng;
}
export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function pick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}
export function sample(arr, n, rng = Math.random) {
  return shuffle(arr.slice(), rng).slice(0, n);
}
