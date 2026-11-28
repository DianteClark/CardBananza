# CardBananza

Classic card games, remixed into roguelikes. All the games share one launcher and one pixel-art deck.

## ▶ Play: https://dianteclark.github.io/CardBananza/

Built for phones: open the link and play in your mobile browser. There's no build step and no install.

## Games

Every game has two modes. **Classic** uses the real rules, and **Remix** is the roguelike twist built on top of them.

| Game | Classic | Remix |
|---|---|---|
| War | [Playable](https://dianteclark.github.io/CardBananza/games/war/classic/) | [Plebes at War](https://dianteclark.github.io/CardBananza/games/war/) |
| Matches (Memory) | [Playable](https://dianteclark.github.io/CardBananza/games/matches/classic/): solo, vs CPU, 2 players | Matches in the Dark (planned) |
| Solitaire (Klondike) | [Playable](https://dianteclark.github.io/CardBananza/games/solitaire/classic/): draw 1 or 3, undo, hints, auto-finish | Solitaire Delve (planned) |
| Go Fish | [Playable](https://dianteclark.github.io/CardBananza/games/gofish/classic/): 1–3 CPUs with memory | Tall Tales (planned) |
| Trash | [Playable](https://dianteclark.github.io/CardBananza/games/trash/classic/): 1–3 CPUs, quick or full game | In design |

### Plebes at War

War, turned into a deckbuilder.

- **Clash:** play a card from your hand against the enemy's face-up card. The higher rank wins.
- **Score:** when you win, every card in the pot scores **Chips × Mult** toward the battle's Glory target.
- **War:** a tie throws 3 cards from each side into the pot, and you fight again. Every War doubles the payout.
- **Peasant's Revenge:** a 2 topples an Ace, and it works against you too.
- **Run:** 4 Antes of Skirmish → Siege → Boss. Each boss has a rule twist. After you win, endless mode unlocks.
- **Live preview:** tap a card to see whether it wins, loses or starts a War, and exactly what it would score.
- **Auto-save:** close the tab mid-run and pick up where you left off.
- **Between battles:** recruit captured enemy cards, hire **Generals** (29 rule-bending "Jokers"), and buy **Orders** that Steel, Banner, Gild, Promote or remove cards.

## Project layout

```
index.html              launcher (Classic / Remix per game)
shared/                 used by every game
  deck.js               deck/rank helpers, seeded RNG (no DOM)
  cards.js              Pixel Plebes sprite + animation renderer
  ui.js, ui.css         popups, toasts, screens, top bar, storage helpers
  sfx.js                synthesized 8-bit sound effects
  style.css             base pixel styles + font
assets/                 card sheet, face-card animations, font
games/<game>/engine.js  pure game rules (no DOM)
games/<game>/classic/   Classic mode
games/war/              Plebes at War remix (engine.js, ui.js)
tools/sim-war.mjs       balance simulator: node tools/sim-war.mjs 2000
```

To add a game, create `games/<name>/` with an `engine.js` (the classic rules) and a `classic/` page. The remix then builds on that engine. Register both in `GAMES` in `index.html`.

Run it locally with `python3 -m http.server`, then open http://localhost:8000. The games are designed for phones.

## Credits

See [CREDITS.md](CREDITS.md).
