# Open Party Lab

[Project website](https://hartwich.github.io/Open-Party-Lab/) — screenshots, ways to play and how to get involved.

[Try the public test server](https://open-party-lab.onrender.com) · [Download for Windows](https://github.com/Hartwich/Open-Party-Lab/releases) · [Report an issue](https://github.com/Hartwich/Open-Party-Lab/issues)

Open Party Lab is a browser-based party-game platform for a shared screen and players’ phones. Run it on your local network or use the hosted test server. The platform and its games are actively developed; most games are in alpha or beta.

The Render service is for testing, not production. It can take about a minute to wake after inactivity, and rooms are kept in memory rather than saved permanently.

![Current Open Party Lab host game selection in English](docs/screenshots/host-game-selection-en.jpg)

## Games

The catalog includes 21 optional game projects. Twelve are currently recommended for playtesting; the others include social games and smaller prototypes, and Dungeon Party is an early development build. All are subject to change.

| Recommended games | Style |
| --- | --- |
| Arena Survivor | Cooperative arena survival |
| Buzzwort | Word guessing with forbidden words |
| Chaos-Kommando | Turn-based artillery |
| Drift Racer | Arcade racing |
| Flatterfluff | Comic-style gallery shooter |
| Kartentisch (Card Table) | Card games, including Doppelkopf, Rommé and Symboljagd |
| Magic Arena | Hex tactics |
| Magic Duell | Wizard duels with phone-drawn spells |
| MinionsTD | Competitive tower defense |
| Schaetzorama | Estimation quiz |
| Word Tiles | Shared word board |
| Zeichnen & Erraten | Drawing and guessing |

Other known games include Air Hockey, Blickwinkel, Dungeon-Gilde, Imposter, Light Trails, Pantomime, Schattenjagd, Studenten Activity and Tap Race. Dungeon Party is in development. Optional games are separate repositories, so a fresh source checkout does not include their files until you clone them. The Windows release and hosted build assemble the known game repositories for you.

Recent game updates include:

- **Magic Arena:** a fantasy-island diorama with articulated mages, action-follow camera and illustrated action cards shared with the phone layout.
- **Arena Survivor:** revised weapon and stat balance, bounded enemy scaling, stronger late level-ups, swept projectile contacts and a wider, steadier host view.
- **Chaos-Kommando:** soft-body Marshmallows (plus selectable steampunk critters), 16 weapons, destructible three-biome island arenas, grappling hook and reeling controls, supply crates, proximity mines, and gravestones.
- **Dungeon-Gilde:** a Three.js dungeon diorama with animated doors, torchlight and distinct monster miniatures, with an illustrated fallback when WebGL is unavailable.
- **Dungeon Party:** varied room rules and secret routes, campfire choices, equipment upgrades and an expanded action-card pool. Its campaign remains an early development build.
- **Kartentisch:** configurable Mau-Mau house rules and hand-card highlighting; Symboljagd supports solo play with a completion time and either a whole-deck deal or an equal target of 1–300 cards per person.
- **Blickwinkel:** photo and drawing tasks with camera/gallery controls, reliable media submission, and optional remixes of photos from an earlier completed task.
- **Imposter:** private roles, secret phone voting, an optional curated hint, a final free-text guess, player photos and scores carried across words. Setup can skip confirmed clue rounds.
- **Pantomime:** Solo or Teams, multiple words per timed actor turn, configurable skips, and actor-controlled score corrections before handing over. Host and phone countdowns use a shared server clock.
- **Schaetzorama:** 147 active prompts, including 60 bilingual assignment tasks; fresh numeric answers start at zero and submitted answers survive reconnects.
- **Zeichnen & Erraten:** expanded adult-category prompts, kept separate from the family-friendly U18 pool.

See each game's README for detailed rules and [project status](docs/project-status.md) for validation limits.

### A look at the games

The gallery below shows the current game renderers with example players and round states. These are captured interfaces, not concept art. Click an image to open it at full size. See [screenshot notes](docs/screenshots/README.md) for dates and capture scope.

| Blickwinkel — vote for a creative answer | Schaetzorama — compare estimates and award points |
| --- | --- |
| [![Blickwinkel host with four submitted answers and voting progress](docs/screenshots/blickwinkel-host.jpg)](docs/screenshots/blickwinkel-host.jpg) | [![Schaetzorama result with the correct answer, four estimates and points](docs/screenshots/schaetzorama-reveal.jpg)](docs/screenshots/schaetzorama-reveal.jpg) |
| **Draw & Guess — draw on a phone, guess together** | **Imposter — find the bluff with secret phone votes** |
| [![Draw and Guess host showing a rocket drawing and other players' guesses](docs/screenshots/draw-and-guess-host.jpg)](docs/screenshots/draw-and-guess-host.jpg) | [![Imposter host showing four players and secret voting progress](docs/screenshots/imposter-host.jpg)](docs/screenshots/imposter-host.jpg) |
| **Card Table — Mau Mau on the shared table** | **Card Table — Symbol Hunt** |
| [![Mau Mau host with four players, the draw pile and a face-up card](docs/screenshots/card-table-host.jpg)](docs/screenshots/card-table-host.jpg) | [![Symbol Hunt host with original illustrated symbols on the center card](docs/screenshots/card-table-symbol-hunt.jpg)](docs/screenshots/card-table-symbol-hunt.jpg) |

**Your phone is the controller.** Card Table keeps your hand private, with touch selection and equally sized action buttons:

[![Card Table phone controller with a selected card and Play, Draw and Pass actions](docs/screenshots/card-table-controller.jpg)](docs/screenshots/card-table-controller.jpg)

<details>
<summary>More game screenshots</summary>

These additional images include earlier captures of other games and the refreshed Schaetzorama question view.

| Arena Survivor: Frostfire Saga | Buzzword | MinionsTD |
| --- | --- | --- |
| ![Arena Survivor Frostfire Saga](docs/screenshots/arena-survivor-frostfire-saga.jpg) | ![Live Buzzword host round](docs/screenshots/buzzword-host-gameplay.png) | ![MinionsTD game in progress](docs/screenshots/minions-td-host.png) |
| Magic Arena | Chaos-Kommando | Drift Racer |
| ![Magic Arena match](docs/screenshots/magic-arena.png) | ![Chaos-Kommando game in progress](docs/screenshots/chaos-kommando-ingame.jpg) | ![Drift Racer race](docs/screenshots/drift-racer.png) |
| Word Tiles | Magic Duell | Schaetzorama — four question types |
| ![Word Tiles shared board](docs/screenshots/word-tiles-host.png) | ![Magic Duell spell duel](docs/screenshots/magic-duell.png) | ![Current Schaetzorama host with number, percentage, ranking and assignment tasks](docs/screenshots/schaetzorama-host.jpg) |

</details>

## Getting started

### Play online

Open the [public test server](https://open-party-lab.onrender.com), create a room, and scan its QR code with the phones joining the game. The free service may need around a minute to start after sitting idle. Rooms are temporary and may be lost when the service restarts.

### Use the Windows release

Download the latest `Open-Party-Lab-windows-x64.zip` from [GitHub Releases](https://github.com/Hartwich/Open-Party-Lab/releases), extract the complete archive, then start `Open-Party-Lab.exe`. The shared screen opens in a browser; players join from phones on the same Wi-Fi using the QR code. The release bundles Node.js and the games, so you do not need to install Node.js or npm. Windows may show a SmartScreen warning because community builds are not code-signed.

### Run from source

Requirements: Node.js 20+ and npm 10+.

```bash
npm ci
npm run games:clone-recommended
npm run build
npm run dev:all
```

`npm run dev:all` starts the local server, shared-screen host and controller. The default addresses are:

- Host: `http://localhost:5173`
- Controller: `http://localhost:5174`
- Server: `http://localhost:3000`

For phones to connect, they must use the computer’s LAN address, not `localhost`. On Windows, the launcher tries to find that address. If needed, set it explicitly:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-all.ps1 -LanIp 192.168.0.156
```

To stop the local stack, run `npm run dev:stop`.

## How the platform works

The server owns room state, game rules, timers, scoring and round transitions. The host renders the shared screen, while controllers send player input and show phone-sized UI.

- `apps/server` — authoritative Socket.IO server and room lifecycle
- `apps/host` — shared-screen app for a TV, monitor or computer
- `apps/controller` — browser controller for phones
- `packages/protocol` — shared socket and room contracts
- `packages/game-core` — game manifests, common types and layout keys
- `packages/ui-kit` and `packages/utils` — shared interface tokens and utilities

Games live in separate repositories under the ignored `local-games/` directory. `config/known-games.json` lists the repositories; `npm run games:sync-local` links the ones present on your machine and generates the local app registries. Missing optional repositories are skipped.

## Useful commands

```bash
npm run games:list          # Show known games and local links
npm run games:clone-all     # Clone all known game repositories
npm run games:sync-local    # Refresh local game links and registries
npm run games:clear-local   # Remove generated local links
npm run dev:all             # Start the local development stack on Windows
npm run dev:stop            # Stop the local development stack
npm run typecheck           # Type-check the platform and linked games
npm run build               # Build the platform and linked games
npm run release:windows     # Build, check and ZIP a complete Windows x64 release
```

To create a distributable Windows build, clone all known games first with `npm run games:clone-all`, then run `npm run release:windows`. Share `artifacts/Open-Party-Lab-windows-x64.zip`; the receiving PC needs no Node.js or npm. Keep the launcher window open while playing and close it to stop the server. See [portable build instructions](docs/release-build.md).

Separate optional launcher builds support Windows Mobile hotspot (`--hotspot-launcher`) or experimental offline Wi-Fi Direct (`--offline-hotspot-launcher`). Both offer an editable room code, controller join QR/link and a keep-awake option. Build them into separate output directories as described in the [hotspot build instructions](docs/release-build.md#optional-windows-hotspot-test-build). Adapter support and phone connectivity still require device testing.

To refresh the recommended-game collage, start the host first, then run:

```bash
npm run screenshots:readme -- --collage-only
```

The screenshot command uses Chromium or Edge through the Chrome DevTools Protocol and includes screenshots from recommended game repositories when available. The host-selection and live-round images above are captured from the running host.

For AI browser checks, add virtual players to an existing room:

```bash
npm run ai:controllers -- --room DEBU --players 4 --ready true --hold-ms 600000
```

## Contributing

Small, focused contributions are welcome: playtest a game, improve phone controls or host readability, clarify rules, or build a new mini-game. The server must remain authoritative, and user-facing text should follow the project’s localization patterns.

Start with [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md), [the architecture guide](docs/architecture.md), [the mini-game SDK](docs/minigame-sdk.md), [the multi-repo game guide](docs/multi-repo-games.md), and [playtesting notes](docs/playtesting.md). See [project status](docs/project-status.md) for current limitations and [Render deployment](docs/render-deployment.md) for hosting details.

## License

Code is licensed under the Apache License 2.0; see [LICENSE](LICENSE). Assets, names, generated media and third-party references have separate rights considerations; see [NOTICE.md](NOTICE.md).
