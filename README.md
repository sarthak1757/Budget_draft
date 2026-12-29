# 🎮 GameVerse

**Tech stack:**
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)

**▶ [Play now](https://budget-draft.onrender.com)** (free hosting: the first visit after a quiet spell takes ~30s to wake up)

[![CI](https://github.com/sarthak1757/Budget_draft/actions/workflows/ci.yml/badge.svg)](https://github.com/sarthak1757/Budget_draft/actions/workflows/ci.yml)

A hub of party games for one phone or many. Pick a game on the home page, play it
passed around one phone, or online with everyone on their own.

| Game | In one line | Players |
| --- | --- | --- |
| 💸 [**Budget Draft**](#-budget-draft) (`/budget-draft`) | Build the best team with $20: buy or pass items revealed one at a time. | 2–4, or solo vs bots |
| 🕵️ [**Spy**](#how-spy-works) (`/spy`) | Everyone knows the secret word except the imposter. Give one-word clues, then vote out the faker. | 3–20, or solo vs AI |

Both games share one room system (6-letter codes, PINs, ready check, kick, host transfer,
chat, reconnect, rematch). Links from before GameVerse (`/room/ABC123`, `/daily`…) redirect
to the same Budget Draft page under `/budget-draft`.

## 💸 Budget Draft

Who can build the better team with **$20**?

Items from a category (footballers, rappers, fast food…) are revealed one at a time.
Players take turns to **BUY** or **PASS**. Only one player gets each item, and you have
to fill every slot without running out of money. The highest-rated team wins, and
everyone votes for the team they like best.

Built with the MERN stack and TypeScript everywhere: React + Vite, Express, MongoDB +
Mongoose and Socket.io.

![A pass-and-play game from the first pick to the results](docs/media/game.gif)

| Desktop | Phone |
| --- | --- |
| <img src="docs/media/desktop-board.png" alt="The board on a desktop: three players' teams around the item card, with BUY and PASS" width="560"> | <img src="docs/media/phone-board.png" alt="The board on a phone: the other players in a strip at the top, your team and the buttons pinned to the bottom" width="220"> |
| <img src="docs/media/desktop-home.png" alt="The home page with the four game modes" width="560"> | <img src="docs/media/phone-results.png" alt="The results on a phone: the winner and every team with its rating" width="220"> |

## Features

- **Spy — three ways to play**: pass-and-play (pick-a-card role reveal, hand-off screens,
  clues said out loud, one-by-one secret voting), online rooms (typed one-word clues with a
  timer, votes hidden until everyone's in, a discussion chat) and **Solo vs AI** (2–7
  rule-based AI players at easy, medium or hard). 1–5 imposters, 1–3 clue rounds per vote,
  and settings that are all off by default: **Speed Round**, **Discussion**, **Chaos**,
  **Undercover**, **Imposter hint**, **Emergency meeting**, **No repeats**, word packs and
  **custom words**. A dramatic vote reveal (spotlight, card flip, stamp, sounds), the caught
  imposter's 8-word guess, and a session table with awards across rematches.
  **22 word packs, 1,251 words**, each with clue words and a hint.
- **Budget Draft — four ways to play**: pass & play on one device, online rooms with a 6-letter code,
  solo against easy/medium/hard bots, and a daily challenge with a shareable score.
- **Online rooms**: ready-up lobby, host controls, spectators, lobby chat, emoji reactions,
  host-picked timers, **Best of 3** series, **private rooms with a 4-digit PIN**, and rooms
  that **survive a server restart** (snapshots in MongoDB).
- **Two draft styles** (Classic buy/pass, or Auction) and optional extras: balanced team,
  mystery items, power-ups.
- **12 categories** of seed data, plus "bring your own list" for a room.
- **Leaderboard**, a **stats page** built on one MongoDB aggregation, and **My games**.
- **Admin page** for Budget Draft items and Spy words: add, edit, delete, CSV import/export,
  checked with the same zod schemas as the seed files.
- **Made for phones** (thumb-reach controls, 44px targets, installable PWA) and for keyboards
  (shortcuts, skip link, focus that follows the game). axe runs on every page in CI.
- **Engineering**: one pure game engine shared by browser and server, typed socket events,
  structured logging with pino, ESLint + Prettier, ~520 unit/integration tests and
  Playwright end-to-end tests, all in CI before every deploy.

## Modes

| Mode | How it works | Needs the server? |
| --- | --- | --- |
| 📱 Pass & Play | 2–4 players on one device. A "pass the device" screen between turns. | No (uses bundled data) |
| 🌐 Online Room | Create a room, share the 6-letter code or link. Everyone taps **Ready**, and the host can start once they all have (changing a setting or a new player joining resets it). The host can tap a player to **make them host** or **remove** them (a removed player can't rejoin that room). Anyone who joins after the game started **watches** the same public board (no hidden ratings) and gets a seat on Rematch, up to 4 players. Everyone picks one of 12 **avatars** (also in local setup), shown on the board and the results. A small **lobby chat** (120 characters, one message per second, kept in memory only, closed once the game starts). The host picks the timers in the lobby (10–60s per turn, 5–20s per bid, 15–60s to vote; defaults 15s, 7s and 30s), and they stay for rematches. The host can **Rematch** from the results (same players, a new pool), or pick **Best of 3** in the lobby: a scoreboard shows between games, Rematch plays the next game, and the series winner gets their own screen (each game's top score wins it, a tie gives every tied player a win, first to 2 or the most wins after 3). The host can make the room **private** with a 4-digit PIN: newcomers and spectators need it, players already seated don't (the server keeps only a salted hash, and 5 wrong PINs from one network locks that network out of the room for 5 minutes). The host can also create the room with **their own list** of 20–150 items (`name, price, rating, tag` per line, pasted from anywhere, kept for that room only). | Yes |
| 🤖 Solo vs Bots | You against 1–3 bots (easy, medium or hard). | No |
| 📅 Daily Challenge | Same category, pool and item order for everyone today (UTC), against one hard bot. One try per day. Share your score as "Budget Draft #12 — 412 pts 🟩🟩🟨🟩⬜". | To post a score |

Every mode can be played in either **draft style**, with any mix of the **extras**:

| Draft style | |
| --- | --- |
| Classic | BUY or PASS at the listed price. The first BUY wins the item. Last one left gets it: once everyone else passes, it's theirs. |
| Auction | Bid against each other, starting at $1. The highest bid wins. Last one left gets it for $1 if nobody bid. Online: 7s per bid by default (the host can pick 5–20s). |

| Extra (all off by default) | |
| --- | --- |
| Balanced team | +15 points for a team with every role the category defines (football, cricket). |
| Mystery items | About 1 in 6 items hide their rating until the draft ends. |
| Power-ups | Veto, Discount (Classic only) and Peek, once each per game. |

The **Chaos** preset switches every extra on. The host also picks the **pool size**: each
game draws 10, 20 or 30 items (20 by default) from the category, and only those come up.

Also everywhere:

- **How to play**: short cards on your first visit (4 for Budget Draft; 16 for Spy, covering
  the rules, every mode and every setting); the **?** in the header opens them again.
- **Achievements** on the results screen (they don't change the score): Bargain Hunter (3+ picks
  bought at least $2 under the fair price for their rating), Big Spender ($10+ for one pick), Penny
  Perfect ($0 left), Full Squad (every role covered, when Balanced team is on), Sharp Eye (team average
  85+) and Steal (a 75+ pick for $1).
- **Link previews**: Open Graph and Twitter tags with a 1200×630 image (`client/public/og.png`).
  The server fills in absolute URLs, and room links (`/join/CODE`, `/room/CODE`) preview as
  "Join my Budget Draft room" (`server/src/linkPreview.ts`).
- **My games** (`/games`): the last 20 games finished on this device, with every final team.
  The device keeps only the saved results' ids in localStorage; the results come from the server.
- **Admin CSV import/export**: download a category's items as CSV, edit them in a spreadsheet
  and import them back. Imports are all-or-nothing and list every problem by line number.
- **Stats page** (`/stats`): the most bought items with the average price really paid, the best
  value picks (most rating per dollar, bought at least 3 times) and the most popular categories.
  Built with one MongoDB aggregation over ranked online games, backed by compound indexes on
  `countsForLeaderboard`.
- **Keyboard shortcuts** on desktop: **B** buys, **P** passes, **1 / 2 / 5** are the +$1/+$2/+$5
  quick bids, and **?** opens how to play. Each button shows its key as a small hint (only with a
  mouse or trackpad). They're off while typing in a field, while a dialog is open, and with
  Ctrl/Cmd/Alt held (`client/src/lib/shortcuts.ts`).
- **Sound effects** for buy, pass, the last 5 seconds of a timer, and the results. They're
  generated with the Web Audio API (no audio files). The speaker button mutes them, and
  that choice is remembered in localStorage.
- **A dark editorial look**: midnight black (`#08090B`), warm white (`#F5F3EF`) and golden
  yellow (`#FFC900`), with an upright Instrument Serif for headlines (self-hosted with
  `@fontsource`), DM Sans for body text, thin hairlines and small uppercase labels. Gold is the
  only accent: buttons, prices, the active player and urgency. The palette is six Tailwind theme
  tokens in `client/src/index.css` (mirrored in `lib/palette.ts`, where a test checks WCAG AA
  contrast for every pairing). There is no warning colour, so urgency is a pulsing gold icon
  plus motion. UI icons are thin lucide line icons; the only full-colour emoji are the
  reactions (and category emoji, which are content). Open `/style-guide` to see every colour,
  type size and component.
- **Emoji reactions** in online rooms: 👏 😂 😱 🔥 💸 float up the board for everyone, one per
  player per second.
- **Made for phones.** Below 768px the board changes shape: the other players sit in a
  strip at the top (tap one for their full team in a bottom sheet), and BUY/PASS or the bid
  buttons, the power-ups and your own team (a row that opens upward) are pinned to the
  bottom of the screen, in thumb reach and clear of the home indicator. The item card fits
  above them on an iPhone SE (375×667). The turn timer is also a thin bar across the top of
  the screen. Dialogs (how to play, power-up info, team view, list errors, quit) are bottom
  sheets on phones. Buttons are at least 44×44px, inputs are 16px or larger so iOS doesn't
  zoom, and double-tap zoom is off on controls.
- **Haptics**: a short buzz on buy and bid, when your online turn starts, and for the winner
  (`navigator.vibrate`, so Android only; iPhones don't support it). Muting turns it off too.
- **Phones that sleep**: when an online room's tab comes back from the background, it
  re-joins straight away and shows "Reconnecting…" over the board until the latest state
  has arrived, instead of a frozen board. The invite button uses the phone's share sheet
  (falls back to copying the link).
- **Installable** (PWA): `client/public/manifest.webmanifest` plus iOS meta tags, so "Add to
  Home Screen" opens it full-screen with the chrome-pebble icon (`client/public/icons`,
  rendered from `icon.svg`). There's no service worker: the game needs the network anyway.

## Setup

You need **Node.js 22.9+** and a **MongoDB** database (local, Docker or Atlas).

```bash
# 1. Install everything (one install for all three packages)
npm install

# 2. Create your .env from the example and fill it in
cp .env.example .env

# 3. (Optional) start MongoDB with Docker
docker compose up -d

# 4. Load Budget Draft's 12 categories (585 items) and Spy's 22 word packs into MongoDB
npm run seed

# 5. Start the API (port 4000) and the web app (port 5173)
npm run dev
```

Open http://localhost:5173.

Pass-and-play and bot mode work without the server: the app bundles the seed data and
uses it whenever the API can't be reached.

### Environment variables

All variables live in one `.env` file at the repo root. The server checks them with zod
at startup and stops with a clear message if one is missing.

| Variable | Used by | Example | What it's for |
| --- | --- | --- | --- |
| `MONGO_URI` | server | `mongodb://localhost:27017/budget-draft` | Database connection. With no database name in it, `budget-draft` is used |
| `PORT` | server | `4000` | API + Socket.io port (Render sets it) |
| `ADMIN_PASSWORD` | server | at least 8 characters | Password for `/admin` |
| `LOG_LEVEL` | server | optional | `debug` in development, `info` in production |
| `CLIENT_URL` | server | `http://localhost:5173` | The only other origin allowed by CORS and sockets. Required in production |
| `NODE_ENV` | server | `production` | `production` makes the server also serve `client/dist` |
| `VITE_SERVER_URL` | client | `http://localhost:4000` | Development only: where the web app finds the API. A production build always uses its own origin |

### Scripts

Run these from the repo root.

| Command | What it does |
| --- | --- |
| `npm run dev` | Server (auto-restarts on change) + client (hot reload) together |
| `npm run seed` | Clears categories and items, then reloads them from `server/seed/*.json` |
| `npm test` | Every Vitest suite (shared, server, client). Includes a typecheck of `shared`. |
| `npm run typecheck` | Strict TypeScript check of all three packages |
| `npm run build` | Production build: typechecks `shared`, builds the web app into `client/dist`, bundles the server into `server/dist` |
| `npm start` | Run the built server (`server/dist/index.js`). Needs `npm run build` first |
| `npm run e2e` | Playwright end-to-end tests (Chromium) against the production build, so run `npm run build` first. First time: `npx -w e2e playwright install chromium` |
| `npm run capture -w e2e` | Re-takes the README screenshots and GIF (`docs/media`, needs a build and ffmpeg) |
| `npm run lint` | ESLint (with type information) over all three packages; any warning fails it. `lint:fix` fixes what it can |
| `npm run format` | Prettier over the repo. CI runs `format:check` |

Tests that need a database start a throwaway in-memory MongoDB, so `npm test` doesn't
need your real database.

The end-to-end tests (`e2e/tests`) play a full Budget Draft pass-and-play game on one page,
a 2-player online game in two separate browser contexts (like two phones), a 4-player Spy
pass-and-play game (with the pick-a-card reveal), and a 3-player online Spy game with a rematch. Playwright
starts `server/src/scripts/e2eServer.ts`, which serves the built app on port 4100 with
its own in-memory MongoDB seeded from `server/seed`; it never reads `.env`.

ESLint and Prettier live in the `tooling/` workspace. typescript-eslint doesn't support
TypeScript 7 yet, so `tooling/` has its own TypeScript 6 just for linting
(`tooling/use-typescript-6.mjs` points the linter at it); the packages themselves still
build and typecheck with TypeScript 7.

## Deployment

Production is **one Render web service**. It serves the API, Socket.io and the built React
app from the same origin, so the browser never makes a cross-site request. MongoDB is
hosted on Atlas.

To try the production build locally first:

```bash
npm run build
NODE_ENV=production CLIENT_URL=http://localhost:4000 npm start
# open http://localhost:4000
```

### 1. MongoDB Atlas

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com) and create a project.
2. **Create a cluster:** choose the free **M0** tier. Pick the cloud region closest to the
   Render region in `render.yaml` (`oregon` = AWS `us-west-2`).
3. **Database Access → Add New Database User:** password authentication, role
   **Read and write to any database**. Use a password made of letters and digits only, so
   it needs no URL encoding.
4. **Network Access → Add IP Address → Allow Access from Anywhere** (`0.0.0.0/0`).
   Render's free plan has no fixed outgoing IP, so this is required. The database
   password still protects the data.
5. **Connect → Drivers:** copy the connection string and put your password in it. Add
   `budget-draft` as the database name, between `.net/` and `?`:

   ```
   mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/budget-draft?retryWrites=true&w=majority&appName=Cluster0
   ```

   If you leave out the name, the server uses `budget-draft` anyway.

6. **Load the categories from your own machine** (from the repo root):

   ```bash
   MONGO_URI="mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/budget-draft?retryWrites=true&w=majority" npm run seed
   ```

   It should print `Seeded 12 categories and 585 items.` Seeding replaces **only**
   categories and items. Saved games and daily scores stay. Edits made on `/admin` are
   replaced too, so after going live, edit categories on `/admin` instead of reseeding.

### 2. Render

1. Push this repo to GitHub.
2. In [dashboard.render.com](https://dashboard.render.com): **New → Blueprint**, connect
   your GitHub account and pick this repo. Render reads `render.yaml` and shows one web
   service called `budget-draft`.
3. Render asks for the three secret values:

   | Variable | Value |
   | --- | --- |
   | `MONGO_URI` | the Atlas string from step 1.5 |
   | `ADMIN_PASSWORD` | a long password (at least 8 characters) for `/admin` |
   | `CLIENT_URL` | `https://budget-draft.onrender.com`, the service's own URL |

   `NODE_ENV=production` and the Node version (`NODE_VERSION`) come from `render.yaml`.
   Render sets `PORT` itself.
4. Click **Apply**. The first build runs `npm ci --include=dev && npm run build` (a few
   minutes), then `npm start`. Render waits for `GET /api/health` to answer before
   sending traffic.
5. **Check the URL.** If `budget-draft` was taken, Render adds a suffix (for example
   `budget-draft-x1y2.onrender.com`). Then go to **Environment**, set `CLIENT_URL` to the
   real URL and save. Render redeploys. The app works either way because everything is
   same-origin, but `CLIENT_URL` is the only origin CORS allows.
6. **Check it's live:**
   - `https://<your-service>.onrender.com/api/health` shows `{"ok":true,"db":"connected"}`.
     If `db` isn't `connected`, check `MONGO_URI` and the Atlas IP access list.
   - The home page loads, and **Online Room → Create room** works. Open the room link
     in a second browser or on a phone and play a round.

Every push to the default branch deploys again (`autoDeploy: true`). Logs are under the
service's **Logs** tab.

## Architecture

```
gameverse/
├── shared/   Types, zod schemas and the pure game engines. Used by BOTH client and server.
│   └── src/
│       ├── games/budget-draft/   Budget Draft rules, bots, scoring
│       ├── games/spy/            Spy rules, public/private views, AI players, custom words, word CSV
│       ├── lobby/                game types shared by every room
│       └── matchmaking/          Quick Play modes, sizes, timings and event schemas
├── server/   Express REST API, Socket.io rooms, Mongoose models, Quick Play
│             (server/src/matchmaking), seed data (server/seed/*.json, server/seed/spy/*.json)
└── client/   React + Vite + Tailwind web app, Zustand stores
```

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite)"]
    UI[React pages] --> LS[localGameStore<br/>pass-and-play, bots, daily]
    UI --> OS[onlineStore]
    LS --> ENG1[shared game engine]
    LS -. server down? .-> BUNDLE[(bundled seed JSON)]
  end

  subgraph Server["Node server (one process on Render)"]
    API[Express REST /api<br/>catalog, results, stats, admin] --> SVC[services]
    IO[Socket.io handlers<br/>zod-validated] --> RUN[GameRunner<br/>timers + broadcasts]
    RUN --> ENG2[shared game engine]
    RUN --> ROOMS[(RoomStore<br/>live rooms in memory)]
    ROOMS -- "throttled snapshots" --> SAVER[RoomSaver]
    LOG[pino logger]
  end

  OS <-- "room:join, turn:action, vote:cast<br/>game:state, game:end" --> IO
  UI -- "fetch" --> API
  SVC --> DB[(MongoDB Atlas<br/>categories, items,<br/>game results, live rooms)]
  RUN -- "save result" --> DB
  SAVER -- "restore on startup" --> DB
```

**One game engine, three modes.** All the rules (budget check, turn order, scoring, the
bot) are pure functions in `shared/src/games/budget-draft/`. They take a state and return a new state,
with no network, database or timers. The browser runs them for pass-and-play and bot
games, and the server runs exactly the same code for online rooms.

**The server is in charge online.** For online games the real `GameState` only exists
on the server. Clients send intentions ("BUY", "PASS", a vote), the server checks them
with zod and the engine, then sends everyone the new state. Clients can't skip the
budget rule or act out of turn: the acting player's id comes from their socket, never
from the message.

**The item pool stays secret.** The full state includes `matchPool` (the items this game
drew), `itemPool` (the ones still to come) and `notDrawn` (the rest of the category). Clients
only ever get `PublicGameState`, which has all three as `never`, an `itemsRemaining` count and
the pool's size; the whole pool, with who got what, is added only once the game is finished. Because every server→client
socket event is typed with `PublicGameState`, sending the full state is a compile error.
A type test (`shared/src/__typetests__`) checks that this protection holds.

### REST API

| Method & path | Description |
| --- | --- |
| `GET /api/health` | `{ ok: true, db }`, where `db` is `connected`, `connecting`, `disconnecting` or `disconnected`. Render's health check |
| `GET /api/categories` | All categories with item counts |
| `GET /api/categories/:slug/items` | Items in a category |
| `POST /api/rooms` | Create a room → `{ code }`. `{ gameType: "spy" }` makes a Spy room. Optional `customItems` (20–150 `{ name, price, rating, tag }`) plays the host's own Budget Draft list |
| `GET /api/spy/words` | Every Spy word from every pack, for pass-and-play and Solo (online games never use it: the server deals) |
| `GET /api/rooms/:code` | Room info (game type, phase, player count, joinable, whether it needs a PIN) |
| `GET /api/leaderboard` | Wins, games played, best score (online games only; best score from Classic games with no extras) |
| `GET /api/stats` | Most bought items, average price paid, best value picks (rating per dollar, items bought 3+ times) and most popular categories, from ranked online games, in one `$facet` aggregation |
| `POST /api/results` | Store a finished local/bot game (never ranked) |
| `POST /api/daily` | Submit a Daily Challenge: `{ dateKey, playerName, moves }`. The server replays the moves to get the score → `{ total, rank, players }` |
| `GET /api/daily/leaderboard?date=YYYY-MM-DD` | Top 20 for one day's daily (default today, UTC) |
| `/api/admin/...` | Category and item CRUD, needs the `x-admin-password` header |
| `GET /api/admin/categories/:slug/export.csv` | A category's items as CSV (`name,price,rating,tag,emoji`); text cells starting with `= + - @` get a leading `'` so spreadsheets don't run them |
| `POST /api/admin/categories/:slug/import` | `{ csv }`: items matched by name are updated, new ones added. Every line is checked with the seed file zod schema (and the category's roles); any bad line returns 422 with `lineErrors` and nothing is saved |

| `/api/admin/spy/...` | Spy words: `GET categories` (word counts), `GET/POST categories/:slug/words`, `PUT/DELETE words/:id`, `GET categories/:slug/export.csv` (`word,similar,clues,hint`, with `\|` between similar words and between clue words), `POST categories/:slug/import` (all-or-nothing, 422 with `lineErrors`) |

### Socket events

| Client → server | Server → client |
| --- | --- |
| `room:join` (code, name, stored playerId, PIN for a private room) | `room:update` (lobby + game snapshot) |
| `room:leave` | `item:reveal` (new item + state) |
| `room:settings` (host only) | `game:state` (after every action) |
| `room:series` (host only: single game or Best of 3) | |
| `room:pin` (host only: a 4-digit PIN, or `null` to open the room again) | |
| `game:start` (host only) | `game:end` (final state + results) |
| `game:rematch` (host only, after the game ends: same players, a new pool) | |
| `turn:action` (buy/pass/bid/veto/discount + round number) | |
| `turn:peek` (Peek: the next item comes back in the ack, to you only) | |
| `vote:cast` | `reaction` (who sent which emoji) |
| `reaction:send` (one of 👏 😂 😱 🔥 💸, max 1 per second per player) | |
| `spy:settings` (host only: imposters, Undercover, clue rounds, clue timer, packs, No repeats, hint, Speed Round, discussion minutes, Chaos, emergency meeting) | `spy:private` (your own word or role, and the hint if you're the imposter, to your sockets only) |
| `spy:customWords` (host only, in the lobby: 10–200 words, or `null` to go back to the packs) | |
| `spy:clue` (one word, max 20 characters) | |
| `chat:send` (also open to players still in during a Spy discussion) | |
| `spy:endDiscussion` (host only: start the vote early) | |
| `spy:emergency` (once per game, a player still in: stop the clues and vote now) | |
| `spy:vote` (a player still in, not yourself; `"no-imposter"` in Chaos) | |
| `spy:guess` (the caught imposter picks one of 8 words) | |
| `queue:join` (game, mode, nickname) / `queue:leave` / `queue:acceptBots` | `queue:status` (how many are in your queue), `queue:botOffer`, `match:found` (room code and your player id) |
| `rooms:list` / `rooms:watch` / `rooms:unwatch` | `rooms:public` (the public room list, when it changes) |
| `room:voteKick` (Quick Play rooms only) | `presence` (online and in-queue counts, every 5s when they change) |

Every request gets an acknowledgement: `{ ok: true, data }` or `{ ok: false, error }`.

### Data models

- **Category**: `slug` (unique), `name`, `emoji`, `description`
- **Item**: `name`, `categorySlug`, `price` (1–10), `rating` (1–100), `tag`, optional `emoji`.
  Unique per (category, name).
- **Category** also has `roles` (empty for most categories). In a category with roles, every
  item's tag must be one of them.
- **GameResult**: mode, category, settings, `draftStyle`, `preset` (classic / custom /
  chaos), players with a *snapshot* of their team (with the price actually paid) and
  scores, `statsWinnerIds`, `voteWinnerIds`, and `countsForLeaderboard` (true only for
  online games). Results saved before `draftStyle`/`preset` existed are read as Classic.
- **DailyResult**: `dateKey`, `playerName`, `total` and `botTotal` (both worked out by the
  server), and the `moves` (so a score can be checked again). Unique per (day, lower-case name).

- **SpyWord**: `word`, `categorySlug`, `similar` (3–12 similar words, used for Undercover and
  the imposter's guess), `clues` (words the AI players can say for it) and `hint` (one vague
  word for the Imposter hint, never the pack name). Unique per (category, word), ignoring case.
  Words saved before `clues` and `hint` existed read as empty.

No images or logos anywhere: items are names and text, shown with an emoji or a
generated initials avatar.

## How matchmaking works

Quick Play puts strangers into a game without a room code. It runs entirely in the
server's memory, on **one server instance only**: the queues, countdowns, vote-kicks and
disconnect timers live in that one Node process, with no Redis. Running more than one
instance would split players into separate queues (and rooms) per instance; that would need
shared state (for example Redis) and the Socket.io Redis adapter.

**Queues.** There is one first-come-first-served queue per game and mode: `budget:classic`,
`budget:auction`, `spy:classic` and `spy:speed`. A queue never mixes games or modes. A
socket is in at most one queue at a time; joining another queue moves it, and it leaves the
queue when it disconnects, joins a room, or sends `queue:leave`. Joining is rate-limited
per socket (6 in 10 seconds); leaving never is. The rules are pure functions in
`server/src/matchmaking/queue.ts`, unit-tested on their own.

**Matching.** After every join, the server first seats waiting players in a public room of
the same mode that is still counting down and has a free seat. Otherwise, once the queue has
the minimum (Budget Draft 2, Spy 4) it takes the longest-waiting players, up to the maximum
(4 and 8). The server creates a public room with that mode's standard settings, adds each
player, joins their socket to the room, and sends `match:found` with their player id. The
client stores that id like any join, so the room page reconnects to the same seat. The game
deals after a 5-second countdown. The host can't change a public room's settings.

**Bots.** After 30 seconds in a queue, a player gets `queue:botOffer`. If they accept, they
(and anyone else in that queue) get a public room right away. Real players can still take
seats during the countdown; at the deal, the empty seats get medium bots (Budget Draft up to
4 seats, Spy up to 6). The bots run on the server with the same shared bot and Spy AI code
as bot mode and Spy solo, through the same engine, so the rules don't change.

**Public room list.** `rooms:list` (and live `rooms:public` updates for watchers, at most
once a second) lists Quick Play rooms only, as game, mode, players x/max and status. No
names, no ids of players, no chat. Code and PIN rooms never appear. Joining from the list is
a normal `room:join` with the room's id: a seat while it's starting, watching once it plays.

**Presence.** "N online" (every open connection) and, per game, how many people are in its
rooms and queues. Sent on connect, then every 5 seconds, and only when it changed.

**Moderation (public rooms only).** Nicknames, chat and Spy clues are checked on the server
with [obscenity](https://github.com/jo3-l/obscenity)'s English word list (which also catches
l33t spellings); a rude one gets a friendly message instead. A few real words and names
from our own lists that it would flag are allowed. The host's kick is replaced by a
vote-kick: it passes on a strict majority of the other connected players (at least 2 votes),
stays open for 60 seconds, and then that player can't be voted on again for 60 seconds.
Whoever starts a vote can't start another for 60 seconds. A removed player can't rejoin.

**Disconnects.** In a running public game, a player who drops has 30 seconds to come back.
After that a bot plays their seat (same name and team) for the rest of the game, so nobody
waits on an empty seat. If they come back later, they watch as a spectator; the seat stays
the bot's.

**After a restart.** Public rooms are saved like any room (with their bots), so a game in
progress comes back. The queues, countdowns and open vote-kicks don't: players waiting in a
queue simply search again.

## How Spy works

The game is called Spy; on screen the odd one out is **the imposter** (in the code it's still
`spy`).

**Rules.** 3–20 players, 1–5 imposters (at most a third of the players). Everyone but the
imposters gets the secret word, drawn at random from the packs that are on; imposters are told
only "You are the imposter", with no category. A random player gives the first clue, then turns
go round the table, 1–3 times before each vote. The most votes is out and their role is shown; a
tie puts nobody out. A caught imposter picks the word from 8 shuffled options (the real word and
7 words from 7 other packs, so the options don't give the pack away), and a right guess wins it
for the imposters. Citizens win when every imposter is out; imposters win once they're as many
as the citizens. **The category is never shown to anyone during play**, only on the results
screen.

**Points** (added up across rematches): citizen +1 for a vote on an imposter, imposter +2 for
every vote they survive, +3 for a right guess.

**Ways to play.**

| Mode | |
| --- | --- |
| 📱 Pass & play | One phone. Each player taps one of the face-down cards, sees their role, hides it and passes on; used cards fade out. The setup page can switch to the older one-by-one reveal. Clues are said out loud, votes are secret. |
| 🌐 Online | Everyone on their own phone. Clues are typed, with a timer; votes are hidden until everyone's in (60s, and anyone who hasn't voted abstains). |
| 🤖 Solo vs AI | You against 2–7 AI players at easy, medium or hard. No paid API: the AI is a set of pure, tested functions in `shared/src/games/spy/ai.ts`. Citizens pick a clue word for the secret (hard prefers clues that fit several words); an imposter ranks every word by how well it fits the clues so far and bluffs with a clue for its best guess; votes go to whoever's clues fit the word worst. Custom words need clue words here, so the AI has something to say. |

**Settings** (the host's in a room; all off by default):

| Setting | |
| --- | --- |
| Speed Round | 10s per clue, 30s to talk, 15s to vote and one clue round before every vote. |
| Discussion | 1–5 minutes (default 2) between the clues and the vote. Online it's the room chat; pass-and-play shows a timer. The host can start the vote early. |
| Chaos | A random number of imposters, from 0 up to the most allowed, and nobody is told how many (the room shows "? imposters"). The vote has a **No imposter** option: if it wins, the citizens win when no imposter is left, otherwise the imposters do. With 0 imposters, voting someone out means nobody wins. |
| Undercover | Imposters get a similar word instead of none, and nobody is told their role. An Undercover imposter who is caught learns their role and still gets the guess. |
| Imposter hint | The imposter gets one vague hint word with their card. Never the pack name; off while Undercover is on. |
| Emergency meeting | Once per game, any player still in can stop the clues (after the round's first clue) and go straight to the discussion or vote. |
| Word packs | 22 packs, toggled in the lobby or setup. At least one stays on. |
| No repeats | A word dealt once this session isn't dealt again until every word in the packs has been. |
| Custom words | The host pastes 10–200 words, one per line, as `Word: clue, clue` (clues optional, `#` starts a comment). Checked with zod line by line; kept in memory for that room or session only, never saved to the database or to the room snapshot. |

**Session table.** The scoreboard carries over between rematches (online) and games on one
phone. Next to points it counts games and wins as imposter, right votes, and votes received,
and the results show three awards: **best imposter** (most wins as imposter), **best
detective** (most right votes) and **most votes received**.

**The reveal.** After a vote a heartbeat plays while the votes are counted, then a spotlight
falls on the player who's out, their role card turns over and an **IMPOSTER** or **CITIZEN**
stamp lands on it, each with its own sound. Sounds go through the same Web Audio system as
Budget Draft, so the mute button covers them; reduced motion skips the animation.

**Rule details:** a clue is only checked against the word that player was given (so an
imposter is never told they hit the real word); a missed clue shows as "—"; imposters don't
know each other; the word and its pack are shown on the results screen.

**Nobody sees what they shouldn't.** The full Spy game exists only on the server (or on the
one phone in pass-and-play). Everyone gets `SpyPublicState`, which has no secret word or
category until the game is over and no role until a player is out. Each player's own word or
role, and the hint (imposters only), goes in `spy:private`, sent only to that player's sockets;
the 8 guess options go only to the caught imposter. In Chaos the number of imposters is never
sent (`spyCount` is `null`). Custom words and the words already dealt stay on the server. Socket
tests check each of these: a whole game where the imposter's socket never receives the word or
its category before the end, citizens never receiving the hint, Chaos games never revealing the
count, and custom words never reaching a player. Every Spy event is checked with zod, and clues
that are empty, longer than one word or contain your own word are refused.

**Word data.** `server/seed/spy/*.json`: 22 packs (Animals, Food, Places, Objects, Sports,
Anime, Gaming, Superheroes, Movies, Music, Tech, 90s & 2000s Nostalgia, Cricket, Brands, Jobs,
Fruits, Indian Food, Countries, Indian Cities, Transport, Bollywood, School Things), 1,251
words, at least 50 per pack. Each word has 3+ similar words, clue words and a hint, all checked
by a seed test (which also plays whole AI games over the full seed). Packs are never shown
during play; they pick Undercover's similar words and spread the guess options. Pass-and-play
and Solo ask the API and fall back to the same files bundled into the app, one small chunk per
pack. **After changing the seed, run `npm run seed` against Atlas too**, or the live site keeps
the old words.

## How Budget Draft works

### The match pool

Each new game, rematches included, draws its own pool from the category's full list (40–60
items): the host's pool size (10, 20 or 30, default 20), different items, in random order.
Only those items come up, and everyone drafts from the same pool.

- The pool must hold everyone's slots, so it's raised to players × slots when that's more
  (4 players × 7 slots = 28), and the lobby says so. It can't be more than the category has.
- **Balanced team on**: the pool is built in blocks of 10, each with 2 of every role plus
  random items from any role to make 10 (cricket: 2 wicket-keepers, 2 batters, 2 bowlers,
  2 all-rounders and 2 random). 20 is 2 blocks, 30 is 3. With 5 roles it's 2 each and none
  random. When a role runs out, a random item takes its place, and the blocks are shuffled
  together so the order gives nothing away. **Off**: a plain random sample.
- The draw uses the game's random, so a seeded game draws the same pool every time: everyone
  gets the same Daily Challenge, and the server's replay of a daily score still matches.
- The lobby shows "Pool: 20 of 48 items". Which items stays secret until the end; the results
  list the whole pool in the order it came up, with who got each item, what they paid, and
  what nobody took or never came up (and the role mix, with Balanced team on).

### The budget rule

Every empty slot will need an item eventually, and the cheapest real item costs $1.
So when you buy something, **you must keep at least $1 for each of your other empty slots**.

> Most you can spend right now = budget − (empty slots − 1)

| Situation | Can spend up to |
| --- | --- |
| $20, 5 empty slots | $20 − 4 = **$16** |
| $5, 3 empty slots | $5 − 2 = **$3** (a $4 item is blocked) |
| $3, 1 empty slot (the last one) | **$3**: spend it all |

The server enforces this (`getBuyBlockReason` in `shared/src/games/budget-draft/rules.ts`), and the
UI uses the same function to grey out BUY and explain why.

### Turn order

1. An item is revealed. Players act in seat order, **starting from a different player
   each round** (the first seat moves one place to the right every item).
2. Players with a full team are skipped. Players who can't afford the item under the
   budget rule are skipped too, and get a "can't afford" note. Budgets only change when
   someone buys, and a buy ends the round, so asking them would be pointless.
3. Each player chooses **BUY** or **PASS**. The first BUY takes the item and ends the round.
   **Last one left gets it**: once everyone else in the round has passed, the one player still
   in gets the item automatically at its price, without choosing. With 2 players, a pass hands
   the item straight to the other player.
   Online, each player gets 15 seconds by default (the host can pick 10–60s); running out of
   time counts as a pass. There is no "off" online, so one idle player can't freeze the game.
4. If the last one left can't take it (they were only in the round thanks to their Discount),
   or the only player who could take it passes, the item is discarded. If nobody can afford an
   item at all, it is discarded straight away and the next one comes up.
5. The draft ends when every team is full. If the items run out first, the empty slots get
   **$0 "Bench Player" items rated 10**.

### Auction

1. Each item opens with no bids. The first bid can be $1; every bid after that must be at
   least $1 more than the high bid, and it must follow the budget rule.
2. Bidding goes round the table. A bid sends you to the back of the queue so everyone else
   answers first. **PASS** means you're out for this item.
3. When everyone except the high bidder has passed, the high bidder gets the item **at their
   bid** (I bid $1, they bid $2, $3, $4, I bid $5, they pass: I win at $5). If everyone except
   one player passes before anyone bids, that player gets it for the opening **$1**. If the only
   player who could bid passes, the item is discarded.
4. Players who can't afford the next bid are skipped automatically. The budget rule is what
   stops a bidding war: nobody can bid more than they can spend.
5. Quick-bid buttons raise the high bid by +$1, +$2 or +$5 and grey out when the budget
   rule blocks them.

### Extras

- **Balanced team**: a category can list roles (football: Goalkeeper, Defender, Midfielder,
  Forward; cricket: Batter, Bowler, All-rounder, Wicketkeeper). An item's tag is its role.
  A team with at least one of every role gets **+15**. It needs at least as many slots as
  roles, and bench items don't count. The board shows which roles each team still needs.
- **Mystery items**: about 1 in 6 items show only price and tag. The rating is revealed
  when the draft ends. The server never sends a hidden rating: public items have
  `rating: number | null`, so the compiler points at every place the UI shows one.
  Bots play fair and guess a mystery item's rating from its price.
- **Power-ups**, each usable once per game, on your own turn:
  - **Veto**: discard the current item, as long as nobody has bid on it yet.
  - **Discount** (Classic only): buy the current item for $2 less (minimum $1). A player
    who could only afford the item with their Discount is still asked.
  - **Peek**: see the next item. Online it comes back only to you; everyone else just sees
    that you peeked. On a shared device it's shown only while it's still your turn.

### Bots

Bots play fair. They never see the full game state, only what a player sees plus the
category's items not revealed yet, **sorted by rating**. A careful human could work that list
out from the category; which of them this game drew, and their order, stays hidden (bots know
how many are left, like everyone). Bots guess a mystery item's rating from its price, and
follow last one left gets it like everyone else.

| Level | How it plays |
| --- | --- |
| Easy | Takes an item when its rating per dollar is at least 11. Never pays for stars. |
| Medium | Compares the item with the average rating still to come. Below average only as a bargain, above average up to its per-slot budget, and a fair price plus $2 for a star. |
| Hard | Plans its budget across all its empty slots: is "this item now + the best plan for my other slots" better than "the best plan without it"? The plan is a small knapsack over the items still to come, thinned out for the other players. The same sum gives its highest auction bid. With Balanced team on, it values roles it still needs. When a pass would hand the item to the last one left, it also weighs what the item is worth to them: it takes an item rather than hand an opponent a role they're missing. |

`shared/src/games/budget-draft/__tests__/botDifficulty.test.ts` plays 200 seeded games per check on the
real seed categories with the standard 20-item pool, swapping seats each game. Hard must
beat easy in most Classic games (about 55%) and in at least 75% of Auction ones (about 82%),
and easy vs easy must stay between 40% and 60% so neither seat is favoured. Classic leaves
less to skill than it used to: two players need 10 of the 20 items, and with last one left
gets it nearly every item goes to one of them (with a whole category, hard won over 90%).

### Scoring and voting

- **Team score** = sum of ratings + **1 point per $1 left over** (small on purpose)
  + **15** for a balanced team (when that extra is on).
- **Stats winner** = highest team score. Ties share the win.
- **Voting** only happens with **3+ human players** (with 2 you'd just vote for each
  other). Nobody can vote for themselves. Online there is a timer (30 seconds by default, the host can pick 15–60s); in
  pass-and-play people vote one at a time with no timer. The results show the stats
  winner and the vote winner separately (or "tie").

### Seed data

Prices roughly follow ratings (90+ costs $8–10, under 55 costs $1), but every category has
**2–3 bargains** (much cheaper than their rating suggests) and **2–3 overpriced** items.
Spotting them is the skill. A test (`server/src/seed/__tests__/seedFiles.test.ts`) checks
every file: 40+ items, valid prices and ratings, tags, unique names and the bargain/overpriced
counts. Ratings are a playful opinion for the game, not a real-world ranking.

## Accessibility

- **axe on every page** (`e2e/tests/a11y.spec.ts`): every route, the how-to-play dialog,
  and each screen of a game (hand-off, board, vote, results, online lobby) at 375px and
  1440px, against axe's WCAG 2.1 A/AA rules and best practices. Any violation fails CI.
- **Keyboard** (`e2e/tests/keyboard.spec.ts`): a "Skip to content" link is the first Tab
  stop; the lobby goes top to bottom (invite, PIN, players, chat, rules, ready, start); when
  a screen replaces the one that had focus (lobby to board, board to vote or results), focus
  moves to the new screen's heading instead of falling back to the top of the page, so the
  next Tab is BUY (`client/src/lib/useRescueFocus.ts`). The pass-and-play hand-off button
  is focused as soon as it appears.
- Fixed in this pass: the page title now sits inside `<main>`; the lobby and the board have
  a level-one heading; the phone player chips read the same sentence as before but keep
  their visible text in it; the online dot is announced as an image; a mystery item's rating
  bar isn't a meter without a value; "Not ready" and used power-ups are readable (AA); and a
  `Label` given its own colour no longer depends on stylesheet order to get it.

## Security

- **Headers:** `helmet`, with a content security policy that allows only this site's own scripts,
  styles, fonts and images, plus the Socket.io connection back to it.
- **Rate limits** (production): 100 REST requests a minute per IP, 20 a minute on `/api/admin`
  (password guesses). `/api/health` is never limited. Over the limit you get a `429`.
- **Body size:** JSON bodies over 100 KB get a `413` (a 150-item custom list is about 10 KB).
- **Sockets:** at most 10 open connections per IP at a time (a room of phones on one Wi-Fi fits).
- **Room PINs:** stored as a salted SHA-256 hash and compared in constant time; never sent to
  clients. 5 wrong PINs from one IP for one room lock that IP out of it for 5 minutes
  (`server/src/rooms/pin.ts`).
- Behind Render's proxy the visitor's IP comes from `X-Forwarded-For` (`trust proxy` = 1).
  The limits are in `server/src/security.ts`.

### Logging

The server logs with [pino](https://getpino.io): readable coloured lines in development
(`pino-pretty`), one JSON object per line in production (Render keeps and searches them),
and nothing in tests. It logs one line per API request (method, path, status, time),
socket connects and disconnects, games starting and ending, and errors with their stack.
Headers and request bodies are never logged, and `password`, `pin`, cookies and the
`x-admin-password` header are redacted wherever they appear (`server/src/logger.ts`, with a
test). Set `LOG_LEVEL` (`debug`, `info`, `warn`...) to change how much is written.

## Known limits

- **Live rooms survive a restart, for 30 minutes.** Rooms run in the server's memory, and
  every change is also saved to MongoDB (`liverooms`, at most once a second per room, and
  once more on shutdown). On startup the server loads snapshots from the last 30 minutes;
  older ones are deleted by a TTL index. Players reconnect to their seats automatically,
  the turn or vote clock restarts with 30 seconds to spare, and the host keeps the role for
  those 30 seconds. Changes in the last second before a crash (not a normal stop) can be
  lost. Snapshots are tagged with `NODE_ENV`, so a dev server pointed at the live database
  never touches the live site's rooms. Running several server instances would still need
  shared room state (for example Redis) and the Socket.io Redis adapter.
- **Render's free plan sleeps.** After about 15 minutes without traffic the service
  stops; rooms come back when it wakes, if that's within 30 minutes. The next visit wakes it, and that first
  page load can take up to a minute.
- **Quick Play works on one server instance only.** Its queues and timers are in memory
  (see [How matchmaking works](#how-matchmaking-works)).
- **Empty rooms are deleted** after 10 minutes with nobody connected.
- **No accounts.** A player id stored in the browser is what lets you reconnect to your
  seat. Clearing site data or switching device means joining as a new player. The
  leaderboard groups players by name (case-insensitive), so two people using the same
  name share an entry.
- **The daily's items can be found in dev tools.** The day's game is built in the browser
  from the date (it's the seed), so a curious player can work out the item order before
  playing. The server replays every submitted move list, so scores can't be faked, but a
  player who looked ahead can play perfectly. Fine for a casual game.
- **One daily attempt per device is a localStorage flag.** Clearing site data gives
  another try. The server allows one score per name per day; a new name gets around that.
- **Best score only counts Classic games with no extras.** Auctions, power-ups and the
  balanced bonus all change what a score means. Wins count in every mode.
- **Custom lists aren't ranked.** A host could paste a list of cheap 100-rated items, so
  those games are saved with `countsForLeaderboard: false`. The list itself lives only in
  the room's memory.
- **Leaderboard = online games only.** In local and bot games one person controls every
  name, so those results are stored (`countsForLeaderboard: false`) but never ranked.
- **Admin is a single shared password**, sent as a header over HTTPS in production. It's
  compared in constant time, but there are no user accounts, roles or rate limiting.
- **Timers use the server's clock.** The countdown on each phone is approximate (it
  never shows more than the full turn length). The server decides when time is up.

## What I learned

- **Put the rules in one pure module.** Writing the engine as `(state, move) => state`
  in `shared/` meant pass-and-play, bots and online rooms all run the same code, and most
  of the game is tested without a browser, a socket or a database.
- **Let the type system guard secrets.** Making every server-to-client event carry
  `PublicGameState` (where `itemPool` and `matchPool` are `never`) turned "don't leak the next items" from
  a code-review rule into a compile error.
- **An in-memory server still needs a plan for restarts.** Free hosting restarts on every
  deploy and after sleeping. Throttled snapshots, a TTL index and a grace period for the
  clocks (and for the host) were enough to make a restart look like a brief reconnect.
- **Aggregations beat loading documents.** The stats page is one `$facet` pipeline over
  indexed fields instead of pulling every game into Node.
- **Never trust the client, even a friendly one.** The acting player's id comes from the
  socket, every message goes through zod, and PINs are salted hashes with a lockout.
- **Phones change the design, not just the layout.** Thumb reach, the home indicator,
  16px inputs, tabs that sleep and come back: most of the mobile work was behaviour.
- **Accessibility is easier to keep than to add.** axe in CI catches regressions, but the
  bugs it can't see (focus falling back to the page when a screen changes) only showed
  up by going through the game with the keyboard.
- **Tooling has versions too.** typescript-eslint didn't support TypeScript 7 yet, so the
  linter gets its own TypeScript 6 in a separate workspace instead of holding the app back.
