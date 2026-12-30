# Fortune Floes

An original, open-source browser board game for 2–4 players: roll the die, buy and grow shops
around a harbour town, collect trade tokens, and race to be the first penguin back to the bank
with enough net worth to win. One player hosts, everyone else joins with a link — the game keeps
running even if someone's connection drops, because the authoritative game state lives in a small
persistent [PartyKit](https://www.partykit.io/) room, not in any single player's browser tab.

Fortune Floes is an original game — its own name, cast, art direction and content. It takes
inspiration from classic roll-and-trade board games in general (dice movement, buying properties,
drawing event cards, collecting a promotion set) but does not reuse any other game's characters,
text, or artwork.

## Project layout

- `shared/engine/` — pure, deterministic game logic (board, dice, cards, shops, salary, win/bankrupt
  rules). Used identically by the server and the client.
- `shared/content/` — the original character roster and card flavor text.
- `party/room.ts` — the PartyKit server: holds the authoritative `GameState` for a room, persists it
  to durable storage after every action, and auto-plays a player's turn if they go quiet for too long.
- `src/` — the React + SVG frontend.

## Local development

```bash
npm install

# terminal 1: the game room server
npm run party:dev

# terminal 2: the frontend
npm run dev
```

Open `http://localhost:5173`, click **Host a new game**, and open the same URL (with the `?room=`
code it generates) in more browser tabs/windows to join as other players.

## Tests

```bash
npm test
```

Unit tests cover the shared engine (movement, shop purchase/investment, every Drift Card effect,
salary/promotion, bankruptcy, and win detection) without needing a network connection.

## Deploying

```bash
npm run build
npm run party:deploy
```

This deploys both the PartyKit room logic and the built frontend together, for free, on PartyKit's
hosted infrastructure. Share the resulting URL — anyone who opens it can host or join a room.

## Current scope (v1)

On purpose, this first version is intentionally small:

- One board, one small original Drift Card deck (24 cards).
- No stock market / districts, no auctions or forced buyouts, no mini-games yet.
- 2–4 players, a single configurable target net worth.

These are documented as explicit "not yet" items so they can be layered on without reworking the
core architecture (shared deterministic engine + server-authoritative room + thin render-only client).
