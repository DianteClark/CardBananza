// Balance simulator for Plebes at War.  Usage: node tools/sim-war.mjs [runs]
import * as W from '../games/war/engine.js';

const N = +process.argv[2] || 2000;
const reached = {};
const scores = {};
let victories = 0;

for (let i = 0; i < N; i++) {
  const k = W.KINGDOMS[i % 4].id;
  const run = W.newRun(k, 1000 + i);
  W.startBattle(run);
  let guard = 0;
  while (run.phase !== 'gameover' && run.phase !== 'victory' && guard++ < 5000) {
    if (run.phase === 'battle') {
      const id = W.suggest(run);
      W.play(run, id);
      if (run.battle.result) {
        const key = `${run.ante}-${run.blind}`;
        (scores[key] ||= []).push(run.battle.score);
      }
    } else if (run.phase === 'reward') {
      W.recruit(run, run.spoils?.[0]?.id);
    } else if (run.phase === 'shop') {
      // Greedy shopper: buy affordable generals, then banner/forge the highest card.
      run.shop.generals.forEach((g, idx) => {
        if (run.gold - g.cost >= 0 && run.generals.length < 5) W.buyGeneral(run, idx);
      });
      run.shop.orders.forEach((o, idx) => {
        const best = run.deck.filter((c) => !c.ench).sort((a, b) => b.rank - a.rank)[0];
        if (['forge', 'banner', 'gild'].includes(o.id) && best) W.buyOrder(run, idx, best.id);
      });
      W.nextBattle(run);
    }
  }
  const key = run.phase === 'victory' ? 'WIN' : `${run.ante}-${run.blind}`;
  reached[key] = (reached[key] || 0) + 1;
  if (run.phase === 'victory') victories++;
}

console.log('Where runs ended (ante-blind):');
for (const [k, v] of Object.entries(reached).sort()) console.log(k.padEnd(5), String(v).padStart(5), (100 * v / N).toFixed(1) + '%');
console.log('\nMedian battle score reached by ante-blind (incl. losses):');
for (const [k, v] of Object.entries(scores).sort()) {
  v.sort((a, b) => a - b);
  console.log(k, 'median', v[v.length >> 1], 'p90', v[Math.floor(v.length * 0.9)], 'n', v.length);
}
