// CardBananza — Pixel Plebes card sprites for the DOM.
// Sheet: assets/cards/plebes.png, 14 cols x 5 rows of 90x126 cards.
// Rows: Hearts, Diamonds, Spades, Clubs, (BLM suit). Cols: A K Q J 2..10, then specials.

const ASSETS = new URL('../assets/', import.meta.url).href;
export const SHEET = ASSETS + 'cards/plebes.png';
export const ANIM = (key) => `${ASSETS}cards/anim/${key}.png`;
export const CARD_W = 90;
export const CARD_H = 126;

const ROW = { H: 0, D: 1, S: 2, C: 3 };
const COL_FOR_RANK = { 14: 0, 13: 1, 12: 2, 11: 3 };
for (let r = 2; r <= 10; r++) COL_FOR_RANK[r] = r + 2;

export const SPECIAL = {
  back: [13, 0],
  backRed: [13, 4],
  jokerTrue: [13, 1],
  jokerFalse: [13, 2],
};

export function animKeyFor(card) {
  if (card.rank < 11) return null;
  return `${{ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[card.rank]}_${card.suit}`;
}

function setSheet(el, col, row) {
  el.style.backgroundImage = `url("${SHEET}")`;
  el.style.setProperty('--c', col);
  el.style.setProperty('--r', row);
  el.classList.add('pc-sheet');
}

// opts: { scale, animate, back: 'blue'|'red', anim: 'K_H' (explicit animation strip) }
export function cardEl(card, opts = {}) {
  const el = document.createElement('div');
  el.className = 'pc';
  el.style.setProperty('--s', opts.scale ?? 1);
  if (opts.back) {
    const [c, r] = opts.back === 'red' ? SPECIAL.backRed : SPECIAL.back;
    setSheet(el, c, r);
    return el;
  }
  if (opts.special) {
    const [c, r] = SPECIAL[opts.special];
    setSheet(el, c, r);
    return el;
  }
  const animKey = opts.anim || (opts.animate && card && animKeyFor(card));
  if (animKey) {
    el.classList.add('pc-anim');
    el.style.backgroundImage = `url("${ANIM(animKey)}")`;
    // Desync loops a little so a row of faces doesn't move in lockstep.
    el.style.animationDelay = `${-Math.random() * 1.2}s`;
    return el;
  }
  setSheet(el, COL_FOR_RANK[card.rank], ROW[card.suit]);
  return el;
}

export function preloadCards() {
  const keys = [];
  for (const s of 'HDSC') for (const r of 'AKQJ') keys.push(`${r}_${s}`);
  keys.push('JOKER_T', 'JOKER_F');
  return Promise.all(
    [SHEET, ...keys.map(ANIM)].map(
      (src) =>
        new Promise((res) => {
          const i = new Image();
          i.onload = i.onerror = res;
          i.src = src;
        })
    )
  );
}
