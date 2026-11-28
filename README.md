# CardBananza

Classic card games, remixed into roguelikes. All the games share one launcher and one pixel-art deck.

## ▶ Play: https://dianteclark.github.io/CardBananza/

Built for phones: open the link and play in your mobile browser. There's no build step and no install.

## Games

| Game | Based on | Status |
|---|---|---|
| **[Plebes at War](https://dianteclark.github.io/CardBananza/games/war/)** | War | Playable |
| Solitaire Delve | Klondike | Planned |
| Go Fish: Tall Tales | Go Fish | Planned |
| Matches in the Dark | Memory / Concentration | Planned |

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
index.html            launcher
shared/               code every game uses
  deck.js             deck/rank helpers, seeded RNG (no DOM)
  cards.js            Pixel Plebes sprite + animation renderer
  sfx.js              synthesized 8-bit sound effects
  style.css           pixel UI kit + font
assets/               card sheet, face-card animations, font
games/war/            Plebes at War
  engine.js           game rules (no DOM, simulatable)
  ui.js, war.css      interface
tools/sim-war.mjs     balance simulator: node tools/sim-war.mjs 2000
```

To add a game, create `games/<name>/`, reuse `shared/`, and add an entry to `GAMES` in `index.html`.

Run it locally with `python3 -m http.server`, then open http://localhost:8000.

## Credits

See [CREDITS.md](CREDITS.md).
