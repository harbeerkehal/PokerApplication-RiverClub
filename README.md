# River Club Poker

River Club is a browser-based Texas Hold’em game for two to nine players. Start a table, send friends the six-character room code and deal. Guests can play without an account. All games use play chips.

Live Host Link: https://river-club-poker.friday-felt.workers.dev/

## At the table

- **Host a game.** Set stacks, blinds, time limits and seats. Run a tournament with increasing blinds, eliminations and final standings.
- **Practice solo.** Pick a difficulty and playing style for each bot. Review a hand with the coach to see the pot odds and estimated equity at each decision.
- **Play with friends.** Use voice chat, messages and reactions. Accounts can add friends, request a seat and keep a group leaderboard across game nights.
- **Review a session.** Open a hand from the performance graph, step through each action and save favorites. Shared links show the owner's cards and any other hands revealed at showdown.

## Run locally

Use Node.js 22.13 or later with npm. Local play uses Wrangler’s local D1 database and Durable Objects.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:8792](http://127.0.0.1:8792). Choose **Practice with bots** for a solo game. To try multiplayer on one machine, create a room and join it in a separate browser profile or private window. Tabs in the same profile share a guest identity.

Restart the dev command after changing the React client. It builds the static assets before starting the Worker.

## How a hand works

The React client sends actions to a Cloudflare Worker and polls for changes using the last room version it received. The Worker checks the seat and turn, applies the move and commits the new state to D1 only if the stored version still matches. Competing writes retry against the latest room state.

The server sends each seat its own view of the table. When a hand ends, it saves a recording for each participant. [Shared replay generation](worker/performance.mjs) filters the recording again, removes names and excludes private bot reveals. Removing a favorite or revoking a link prevents future requests from loading that replay.

| Area | Implementation |
| --- | --- |
| [Game engine](lib/game.mjs) | Dealing, betting rounds, side pots, split pots and settlement |
| [Bot decisions](lib/bots.mjs) | Hand evaluation, sampled equity, position and observed betting patterns |
| [Table API](worker/table.ts) | Room membership, host permissions and versioned writes |
| [Voice](worker/relay.mjs) | A Durable Object per table relays WebSocket audio so players never connect directly to one another |
| [Client](app/page.jsx) | React, Vite, Web Audio and SVG avatars |
| [Database](drizzle) | SQL migrations for rooms, accounts, social features, results and replays |

## Tests

Run the engine and bot tests with `npm test`. They cover hand ranking, short all-ins, split pots, replay privacy and chip conservation across simulated tables.

With the local server running in another terminal, run `npm run test:integration` to exercise the HTTP and WebSocket endpoints. The tests create temporary players and tables. Run `npm run check` separately with the server stopped to build the client, apply local migrations and run a Worker deployment dry run.

## Deploy your own instance

Sign in with `npx wrangler login`, then create a D1 database with `npx wrangler d1 create river-club-poker-rooms`. Set these environment variables in the shell where you run the deployment.

| Variable | Value |
| --- | --- |
| `RIVER_CLUB_DATABASE_ID` | ID returned by the D1 creation command |
| `RIVER_CLUB_ORIGIN` | Public HTTPS origin of the Worker, used to allow voice connections |
| `RIVER_CLUB_WORKER` | Optional Worker name, defaults to `river-club-poker` |
| `RIVER_CLUB_DATABASE` | Optional D1 database name, defaults to `river-club-poker-rooms` |

Run `npm run deploy` to test, build, apply remote migrations and deploy. The [deployment script](standalone/cloudflare.mjs) generates the Wrangler configuration locally.

## Fonts

Bevan, Alegreya Sans and Bree Serif are served locally. Their licenses are included in [public/fonts](public/fonts).
