# Project Status

Snapshot date: 2026-12-30

Flexible, non-overlapping controller fullscreen button (2026-12-30):
- **Game contract (`packages/game-core`)**: added `ControllerFullscreenAnchor`, `GameControllerFullscreenButtonOptions` (`anchor`, `size`, `offsetX`, `offsetY`, `floating`), and optional `controllerChrome.fullscreenButton` (plus `model.fullscreenButton` on `ControllerLayoutModel`) without breaking existing manifests.
- **Unified `FullscreenProvider` & `<FullscreenButton />` (`apps/controller`)**:
  - Replaced the fixed 52×52 top-right overlay with a single provider (shared `F` hotkey, active/inactive animation, standalone PWA auto-hide, iOS/unsupported `<dialog>`) and reusable inline/floating button (32–56 px clamped; default 38 px inline / 40 px floating; automatic `bottom-right` clearance beside `HostGameMenu`).
  - Docked inline beside existing actions so it never overlaps settings, timers, or controls: `LobbyPage` top bar (38×38 right beside Host Settings / `⋯`), `ControllerFrame` header (propagating `FullscreenFrameContext` to prevent duplicates), `SecretCardLayout`, `RacingControlsLayout`, `ChaosKommandoLayout`, `DungeonGuildLayout`, `DungeonPartyLayout`, `SocialPartyLayout` (`TurnPanel` + `sp-head`), `DrawingGuessLayout`, and `CardHandLayout`. Tightened `VirtualJoystickLayout` top clearance from `66px` to `54px` for the sleeker 40 px default floating button.
- Verification: `build:packages`, workspace typechecks (`game-core`, `protocol`, `server`, `host`, `controller`), controller production build, `test:game-catalog`, and `test:connections`.

Per-game performance, 3D Performance Mode, broadcast & reliability pass (all 23 games, 2026-12-30):
- **3D / Three.js games (`cube-protocol`, `drift-racer`, `air-hockey`, `tap-race`, `magic-arena`, `magic-duell`, `dungeon-guild`)**:
  - Extended the host Performance Mode contract (`data-opl-performance-mode` + `opl:performance-mode-change`, cleaned up on unmount) to all remaining 3D games (`drift-racer`, `air-hockey`, `tap-race`, `magic-arena`, `magic-duell`, `dungeon-guild`): caps DPR (`0.75` vs `1.5`), disables AA/shadows/heavy shaders/blur/torches/dust, and switches `dungeon-guild` decorative loops to on-demand rendering.
  - Fixed WebGL/GPU/DOM/audio leaks and hot-loop overhead: `cube-protocol` initial marshmallow lighting, Lambert material & fallback template disposal, idle `tick()` cloning, and `50`-level controller fallback; `drift-racer` `CanvasTexture` + `padTex` disposal, scratch `Vector3`, cached minimap dots, memoized HUD/overlays; `air-hockey` cached `getBoundingClientRect()` via `ResizeObserver`, `broadcast` (`25ms`/`110ms`, `deferInputBroadcastToTick`), slim `toControllerState`, localized `"Score"`; `tap-race` BOM cleanup, `broadcast` (`33ms`/`110ms`), `sun.shadow.dispose()`, lazy ladder materials, memoized scoreboard; `magic-arena` 8×8 static perf ocean, `ResizeObserver`, tracked effect objects, XSS fix on `player.name`, O(1) `rollUnit()`, `reliableState: true`; `magic-duell` memoized spell badges (no 120×/s DOM rebuild), `scene3d` disposal + `AudioSystem.destroy()`, `broadcast` (`33ms`/`110ms`), active `es`/`fr`/`pt-BR` server text, stripped `projectiles`/`effects` on controllers; `dungeon-guild` on-demand escape-roll timer, `reliableState: true`, stripped host-only/duplicate controller fields.
- **Real-time 2D / action games (`arena-survivor`, `chaos-kommando`, `flatterfluff`, `light-trails`, `minions-td`)**:
  - Wired Performance Mode across all 5 games, memoized hot HUD/text updates, cached static terrain minimap (`arena-survivor`) and hex colors (`light-trails`, `minions-td`), removed 60 Hz DOM rebuilds/reflows (`chaos-kommando`), and added `RESIZE` handling (`minions-td`).
  - Added/tuned `manifest.broadcast` (`flatterfluff` `33ms`/`110ms` + `deferInputBroadcastToTick`, `minions-td` `33ms`/`120ms`, `chaos-kommando` `deferInputBroadcastToTick: true`), stripped heavy controller/host payloads (`chaos-kommando`, `flatterfluff`, `minions-td` `availableMaps: []` during `playing` + cached localized catalogs), avoided idle `tick()` clones (`arena-survivor` pause screens, `chaos-kommando` thinking turns), stopped disconnected player drift (`arena-survivor`, `chaos-kommando`, `flatterfluff`), and used server `context.now` instead of `input.sentAt` (`flatterfluff`, `minions-td`).
- **Party / card / drawing / board games (`zeichnen-und-erraten`, `blickwinkel`, `imposter`, `pantomime`, `buzzwort`, `card-table`, `schaetzorama`, `word-tiles`, `schattenjagd`, `dungeon-party`, `student-activity`)**:
  - Added `broadcast: { reliableState: true }` to all turn-based games missing it (`imposter`, `pantomime`, `buzzwort`, `card-table`, `schaetzorama`, `word-tiles`, `schattenjagd`, `dungeon-party`; `blickwinkel` already had it) and `broadcast: { hostStateIntervalMs: 33, controllerStateIntervalMs: 100 }` to `zeichnen-und-erraten` and `student-activity`.
  - Fixed major bandwidth, rendering, pause, and race issues: incremental strokes + `strokes: []` for guessers + `onPause` + wall-clock `finishAt` + stroke/point caps (`zeichnen-und-erraten`); single-image `showcase` media + pause clock + Performance Mode (`blickwinkel`); stripped controller base64 avatars outside `voting` + lightweight host render key + O(P) `tick()` (`imposter`); host dirty check + pause timer + solo kicker + smoother `resetKey` (`pantomime`); `cardId` + 350 ms transition guard (`buzzwort`); skipped unused controller computations + `symboljagd` idle `tick()` + `flyTrickToSeat` cleanup/perf + improved `resetKey` (`card-table`); skipped controller `solutions`/`standings` + host dirty check (`schaetzorama`); O(P) disconnect sync + host dirty check + `RESIZE` (`word-tiles`); `fxLayer` leak + ping tween tracking + cached countdown text + wall-clock `turnEndsAt` (`schattenjagd`); 15 s disconnect grace to prevent soft-locks + in-place ready counter during cutscenes + paused cutscene timers + Performance Mode (`dungeon-party`); `onPause`, near-duplicate `draw:move` filtering (`1.5e-6`), incremental SVG path updates, paused host timer, and Performance Mode `.is-perf` (`student-activity`).
- **Shared controller layouts (`apps/controller/src/controller-ui/layouts/*`)**:
  - `DrawingGuessLayout.tsx`: 16 ms / `0.0025` distance throttle on `onDrawMove` (instant local SVG preview, final point flushed on `finishStroke`, confirmed-stroke cleanup aligned to `sentCount` / 500-point cap).
  - `SocialPartyLayout.tsx`: live direct Canvas2D segment drawing during `pointermove` (committing to React state on pointer up/cancel).
  - `SymboljagdLayout.tsx`: instant `onPointerDown` selection with keyboard `onClick` fallback.
  - `WordTilesLayout.tsx`: fixed amber-on-amber tile ink contrast (`var(--ink)`).
  - `SecretCardLayout.tsx`: pauses countdown timer while `disabled` (room paused).
- Verification: per-game `typecheck` & `build` passed for all 23 games (`cube-protocol` 44/44, `drift-racer` 12/12, `air-hockey` 7/7, `magic-arena` rules + 2/2, `magic-duell` 1/1, `dungeon-guild` 1/1, `arena-survivor` 5/5 loc + 43/44 scripts [1 pre-existing DE label assertion in `scripts/survival.test.mjs:25`], `chaos-kommando` 10/10, `light-trails` 8/8, `minions-td` 3/3 loc, `zeichnen-und-erraten` 8/8, `imposter` 17/17, `pantomime` regression PASS, `card-table` 161/161, `schaetzorama` 14/15 [1 pre-existing regex assertion in `tests/localization.test.mjs:34`], `word-tiles` 1/1, `schattenjagd` PASS, `dungeon-party` 1/1, `student-activity` 21/21); platform `check:game-boundaries`, `games:sync-local` (23/23), all 7 workspace typechecks, `test:game-catalog` (29/29), `test:connections` (session recovery + 22/22), `smoke-host-control.mjs` (25/25 against release server), `release:windows` (118.48 MB ZIP, 555 shared assets deduplicated saving 52.38 MB, `smoke-portable.mjs` passed), and `Open-Party-Lab.exe --check` (`ExitCode: 0`). Physical-device QA remains open.

Input latency, sync & reconnect resilience pass (2026-12-30):
- **Socket.IO & server responsiveness (`apps/server`)**:
  - Disabled `perMessageDeflate` and lowered pings to `4.5 s / 4.5 s` locally (`8 s / 6 s` hosted) so dead/half-open mobile sockets are caught in seconds instead of ~45 s.
  - Added `GET /rooms/:roomCode/avatars/:playerId` (`image/jpeg`, `immutable`, 8-char SHA-256 cache-buster) so `room:state` carries compact URLs (~55 B) instead of repeating ~35 KB Base64 selfies per player (raw `data:` URI kept internally on `PlayerRecord` for `imposter`/`blickwinkel`).
  - Wired true `socket.recovered` handling on server, host, and controller; added 400 ms disconnect-broadcast debounce on transient drops to stop TV roster flicker; bypassed the 33 ms host throttle on discrete non-deferred `game:input` presses.
- **Host & Controller fluidity (`apps/host`, `apps/controller`)**:
  - Raised default host FPS from 30 to **60** (30 FPS remains selectable).
  - Tightened Socket.IO reconnect backoff (`200 ms → 1,500 ms`, `3.5 s` timeout), faster `session:resume` retry (`400 → 800 → 1,500 ms`), and added active `server:time` health probes on `visibilitychange`/`focus`/`pageshow` (forces reconnect on half-open sockets).
  - Added a **600 ms UI grace period** before showing reconnect banners or disabling controls, plus a manual **Reconnect now** button after 2.5 s (all 5 locales in `profileText.ts`).
  - Added bounded discrete-input outbox (max 8 entries, 2.5 s TTL, flushed on recovery/resume) and 22 ms (~45 Hz) leading+trailing coalescing for continuous `move`/`aim` vectors (zero releases cancel pending timers and emit reliably immediately).
  - Added optimistic `setReady` feedback, removed `startTransition` delay from `ControllerApp` (already rAF-coalesced), moved `VirtualJoystickLayout` thumb via DOM ref (`willChange: "transform"`) with zero React re-renders during drag, and added global `touch-action: manipulation`, `:active` press scale, and gentle optional haptic taps on buttons (`ActionButtonPad`, `BigButton`, `ChoiceLayout`).
- Verification: workspace typechecks (`server`, `host`, `controller`), `test:game-catalog` (29/29), `test:connections` (session recovery incl. HTTP avatar URL + 45 Hz move coalescing + 22/22), `scripts/smoke-host-control.mjs` (25/25), and updated `release:windows` with isolated `smoke-portable.mjs` passed (physical-device Wi-Fi/hotspot QA remains open).

Minimal phone lobby, host takeover & remote controls (Packages A, B & C, 2026-12-30):
- **Protocol & Server (`packages/protocol`, `apps/server/src/rooms/*`, `apps/server/src/network/socket/*`)**:
  - Reduced `hostControlHandoverMs` from 30 s to **15 s**.
  - Added immediate takeover when the current holder is disconnected/offline.
  - Added `host-control:cancel`, `host-control:transfer` (direct handover to a connected player), and `room:set-host-preferences` (`autoHostFirstPlayer`, `musicVolume`, `sfxVolume`, `wifiModalOpen`, host-only `wifiQrAvailable`).
  - Auto-host grants control to the first joining player when `autoHostFirstPlayer` is enabled.
- **TV Host feedback & sync (`apps/host`)**:
  - Added a subtle 3.5 s toast pill in `hostControlOverlay.ts` when host control changes hands after initial load.
  - Added `autoHostFirstLabel` toggle and Music/SFX sync inside `hostControlsOverlay.ts` (avoiding audio imports in `hostSocketClient.ts` so `test-session-recovery.mjs` stays decoupled).
  - Synced local hotspot `wifiQrAvailable` and remote `wifiModalOpen` toggle in `hostShell.ts`.
  - Localized across all 5 languages (`de`, `en`, `es`, `fr`, `pt-BR`).
- **Streamlined phone lobby & takeover UX (`apps/controller`)**:
  - Replaced the cluttered top-heavy lobby with a compact top bar (Room code + `👑`, clickable Avatar/Name pill opening a Profile bottom-sheet, and Settings/`⋯` sheet with 2-tap Leave confirmation).
  - Removed TV-duplicated player roster wall and long description walls from the main lobby; no Ready button before a game is chosen.
  - Added 2-column `HostGameCatalog` (with `Fits (N)`/`All` filter and search) that collapses into the compact selected-game setup view (`← Games`, `LobbySetupControls` with collapsible rules, player setup chooser).
  - Added a sticky thumb-friendly bottom bar (`Ready` / `Start round` with concise blocked reason: missing players, max players, confirm setup, or `X/Y ready`).
  - Placed `HostTakeoverFooter` quietly **below** the main buttons (with `Cancel` on outgoing requests), added global `HostHandoverBanner` (Lobby + mid-game, countdown bar + gentle vibration), and added `HostRoomSheet` + extended `HostGameMenu` (Theme, Language, TV Music/SFX sliders, TV Wi-Fi QR toggle when available, Auto-Host toggle, compact player list with `👑 Hand over` & kick, Release control, 2-tap Leave).
- Verification: all 7 workspace typechecks, `test:game-catalog` (29/29), `test:connections` (session recovery + 22/22), `scripts/smoke-host-control.mjs` (25/25), and updated `release:windows` with isolated `smoke-portable.mjs` passed (physical-device QA remains open).

USB-readiness, performance & unified mini-launcher upgrade (2026-12-30):
- **Server & Core (`packages/game-core/src/catalog/gameCatalog.ts`, `apps/server/src/game-engine/roundTimerService.ts`, `apps/server/src/core/config/env.ts`, `apps/server/src/network/http/createHttpServer.ts`)**:
  - Memoized `localizeGameManifest` via `WeakMap<GameManifest, Map<SupportedLanguage, GameManifest>>` to eliminate per-tick deep cloning.
  - Skipped idle `RoundTimerService` perf sampling when no rooms exist and skipped `tickRoom` when no round is active.
  - Upgraded static asset serving with missing MIME types (`.glb`, `.gltf`, `.bin`, `.webmanifest`, `.mp3`, `.ogg`, `.wav`, `.wasm`), `web/shared` fallback, proper `404` for missing non-HTML asset extensions, `immutable` cache headers scoped to Vite-hashed `/assets/`, weak `ETag`/`304`, and a bounded 64 MB LRU RAM cache with lazy Brotli/Gzip compression (skipping `stat()` in production).
  - Added local-only `GET /local/hotspot` endpoint (active only outside hosted mode when hotspot env vars are passed, restricted to loopback/local interface addresses, `cache-control: no-store`, no wildcard CORS).
- **Host & Controller performance + lazy loading + TV Wi-Fi QR (`scripts/local-games.mjs`, `apps/host`, `apps/controller`)**:
  - Fixed 30 Hz DOM thrashing in `hostControlsOverlay.ts` by skipping re-renders while closed or unchanged.
  - Switched host and controller game registries to dynamic `import()` loaders with lobby preloading and dynamic Phaser scene registration; split `three` (and added it to `resolve.dedupe`) in host Vite config; lazy-loaded controller layout components and split `react-vendor` / `socket-io` chunks. Initial host JS dropped from ~3,461 KB to ~1,708 KB raw (~410 KB gzip) and initial controller bundle from ~996 KB to ~355 KB raw (~110 KB gzip).
  - Added switchable **1. Wi-Fi / 2. Game** QR card and side-by-side large QR modal in the Host TV/Beamer shell when `/local/hotspot` is available (all 5 locales: `de`, `en`, `es`, `fr`, `pt-BR`).
- **Unified USB-ready Windows launcher (`scripts/release/Launcher.cs`, `scripts/release/hotspot.ps1`)**:
  - Merged standard, Mobile Hotspot (with `Auto`/`2.4 GHz`/`5 GHz` band selector), and Offline Wi-Fi Direct modes into one DPI-aware, DE/EN-localized launcher (strict C# 5).
  - Logs to `%TEMP%\Open-Party-Lab\open-party-lab.log` (truncated above 2 MB, safe on read-only USB drives, no Wi-Fi passwords logged) with an **Open log** button; increased server `/health` timeout to 30 s with progress feedback; added smart virtual/VPN adapter filtering + Network dropdown; added Windows Firewall check and optional explicit-UAC allow button; passes active hotspot env vars to the server.
- **USB-optimized release pipeline (`scripts/build-release.mjs`, `scripts/release/smoke-portable.mjs`, `docs/release-build.md`)**:
  - Bundled `apps/server` + 4 platform packages + all 23 game servers into a single `app/server/main.js` via `esbuild` (removing `app/packages/`; only `socket.io` and `qrcode` remain in `app/node_modules/`).
  - Deduplicated 555 byte-identical host/controller assets into `app/web/shared/` (52.38 MB saved).
  - Portable folder shrunk from **6,332 files / 263.54 MB** to **1,759 files / 186.91 MB** (**118.46 MB ZIP**), rebuilt on 2026-12-30 with all 23 games (`cube-protocol` included).
  - Extended `smoke-portable.mjs` to cover gzip responses, `.glb`/`.webmanifest` MIME types, `web/shared` serving, `404` handling, and `/local/hotspot`.
- **Excluded by request**: Performance Mode adoption in the remaining Three.js game repos was intentionally skipped.
- Verification: `check:game-boundaries`, `games:sync-local` (23/23 games), all 7 workspace typechecks, `test:game-catalog` (29/29), `test:connections` (session recovery + 22/22), production builds, `release:windows` with isolated `smoke-portable.mjs`, and `Open-Party-Lab.exe --check` (`ExitCode: 0`, log written to `%TEMP%\Open-Party-Lab\open-party-lab.log`). Physical-device USB, hotspot, firewall, and mobile browser QA remain open.

Catalog order & Cube Protocol README update (2026-12-29):
- **Game catalog order (`config/known-games.json`)**: ordered games so `cube-protocol` appears first, followed by `zeichnen-und-erraten`, `blickwinkel`, `pantomime`, `buzzwort`, `card-table`, `schaetzorama`, `word-tiles`, `minions-td`, `chaos-kommando`, `drift-racer`, and `arena-survivor`, then the remaining 11 games.
- **Cube Protocol (`local-games/cube-protocol`)**: translated `README.md` to English and added a live in-game Marshmallow screenshot at `docs/screenshots/host.png`.

Platform improvements & Cube Protocol public release (2026-12-28):
- **Controller (`VirtualJoystickLayout.tsx`, `models.ts`)**: responsive layout maximizing joystick area in both landscape (left) and portrait (bottom), swapped smaller Ping/Reset buttons, and clearance from the fullscreen button.
- **Performance Mode (`apps/host/src/app/performanceMode.ts`, `hostControlsOverlay.ts`, `hostText.ts`, `hostAdditionalText.ts`)**: host toggle capping render resolution (`setPixelRatio(0.75)`), disabling dynamic shadow maps, and switching 3D scenes to lightweight stylized materials.
- **Extended background music (`apps/host/src/app/backgroundMusic.ts`)**: added longer, more melodic `puzzlePulse` and `puzzleVictory` procedural tracks.
- **Generic zero-player setting support (`packages/game-core/src/types/GameManifest.ts`, `apps/server/src/rooms/roomLifecycle.ts`, `apps/server/src/network/socket/registerSocketHandlers.ts`, `apps/host/src/app/hostSocketClient.ts`, `apps/host/src/shell/hostShell.ts`)**: allows `minPlayersBySetting` to resolve to `0` when explicitly configured by a game manifest.
- **Cube Protocol registration (`config/known-games.json`, `.gitignore`)**: registered `https://github.com/Hartwich/cube-protocol.git` (`defaultBranch: "main"`) and ignored synced `apps/host/public/cube-protocol/` and `apps/controller/public/cube-protocol/` asset copies.
- **Cube Protocol (public Marshmallow edition, `local-games/cube-protocol`)**: 3D co-op puzzle for 2–4 players with 50 chambers (bespoke 2P/3P/4P variants = 150 total), 21 Blender-authored Marshmallow GLB assets, high-contrast goal pads with floating markers, edge-triggered 420 ms teleporters, AND-linked pressure plates (`andGroup`), momentary `pulseMs` spike bursts, multi-elevation lifts, and full 5-locale copy (`de`, `en`, `es`, `fr`, `pt-BR`).
- Verification: `local-games/cube-protocol` `main` passed `typecheck`, `build`, and 44/44 simulation tests.

Flatterfluff restart fix & reliable aim-release delivery (2026-12-25):
- Controller client (`apps/controller/src/app/controllerSocketClient.ts`):
  releasing an aim stick (`type: "aim"`, `aimX === 0 && aimY === 0`) is now
  sent reliably rather than volatile, matching `move (0, 0)` so dropped release
  packets do not leave crosshairs or aiming sticks drifting (Flatterfluff and
  Chaos-Kommando). Covered in `scripts/test-session-recovery.mjs`.
- Flatterfluff (`local-games/flatterfluff`): fixed `FlatterfluffHostScene`
  restarting with destroyed `scoreboardTexts`/`ammoTexts` on subsequent rounds
  or mid-round theme toggles (which threw in `renderHud` and left HUD names
  blank / wiped crosshairs), re-created `FlatterfluffAudioRig` per scene
  lifecycle, seeded existing event history on mid-round restarts so old hits
  and sounds do not replay, disabled controls when a phone is not in
  `gameState.players` (late joiners/spectators), and implemented `onPause` to
  clear held `aimInputX`/`aimInputY` (covered in `scripts/tests/state-delivery.test.mjs`).
Verification: `npm --prefix local-games/flatterfluff run typecheck && build`,
`npm run typecheck`, `npm run build`, `npm run test:connections`,
`npm run test:game-catalog`, and headless Chrome 3-phone + 1024×768 host QA
covering Round 1, Round 2 restart, and mid-round theme toggle with zero errors.
Physical-device QA remains open.

Drift Racer 3D Track Geometry & Kart Grounding Fix (2026-12-06): resolved
track-boundary folding, lateral ramp triggers, misaligned start/boost ribbons,
and kart surface floating across `local-games/drift-racer`.
- Track geometry (`driftRacerTrack.ts`, `protocol.ts`): tightened track
  cross-section (`trackWidth: 300`, `shoulderWidth: 85`, `wallHeight: 44`),
  smoothed splines so all 4 tracks strictly satisfy curvature radius `>= 270`
  and non-adjacent separation `>= 580`, added shared `evaluateTrackSurfaceZ`
  for exact banked height parity across road, pickups, coins, shells, and karts,
  and added lateral bounds (`lateralOffset`, `width`) to `DriftRacerRampState`.
- Physics (`driftRacerPhysics.ts`, `server/index.ts`): enforced lateral ramp
  bounds and side-wall push-out in `sampleRampHeight` / `resolveTrackInteractions`
  so karts beside a ramp stay grounded, added smooth gravity fall when driving
  off a ramp side, and exported `surfacePitch` and `surfaceRoll` per racer.
- 3D Renderer (`TrackMeshBuilder.ts`, `KartBuilder.ts`, `DriftRacerRenderer.ts`):
  built separate left/right shoulder ribbons and solid 3D extruded barrier
  walls with top rail caps, replaced flat start-line/boost-pad planes with
  terrain-hugging 3D ribbons pointing forward along driving direction, fixed
  start gantry and Starway arch yaw (`Math.atan2(-nz, nx)`), added solid ramp
  side skirts/back walls and prop track-clearance checks, snapped kart height
  tracking (`HEIGHT_LERP_RATE = 38`), tilted `bodyPivot` by `surfacePitch`/
  `surfaceRoll` with `trickPivot` separation, and fixed front-wheel steer sign.
Verification: `npm --prefix local-games/drift-racer run build`, 12/12
simulation/geometry tests (`node --test local-games/drift-racer/tests/simulation.test.mjs`),
`npm run games:sync-local`, 13/13 `state-delivery.test.mjs` tests, workspace
typechecks (`utils`, `ui-kit`, `game-core`, `protocol`, `server`, `host`,
`controller`), and production builds (`server`, `host`, `controller`) passed.

Chaos-Kommando full engine replacement (2026-12-06): the new Soft-Body
Marshmallow artillery game implementation has completely replaced the legacy
codebase in-place inside `local-games/chaos-kommando`
(`@open-party-lab/game-chaos-kommando`, `id: "chaos-kommando"`). The temporary
`crater-brigade` entry and folder were removed so the platform continues using
the existing `chaos-kommando` repository (`https://github.com/Hartwich/chaos-kommando.git`),
package entrypoints, asset paths (`/chaos-kommando/...`), and
`chaos_kommando_controls` layout contract.
Verification: `npm run games:sync-local` (22 local games built & linked),
`npm run games:list` (`chaos-kommando: linked`),
`npm run check:game-boundaries`, standalone `local-games/chaos-kommando` checks
(`typecheck`, 10/10 `tests/simulation.test.mjs`, `pack:dry-run`),
13/13 `state-delivery.test.mjs` (including `chaos-kommando` `onPause`),
6/6 `game-catalog.test.mjs`, strict 5-locale localization test
(`OPEN_PARTY_LAB_REQUIRE_ALL_LOCALES=1` for `chaos-kommando`), workspace
typechecks (`server`, `host`, `controller`), production builds (`server`, `host`,
release-build `controller`), and `GameRegistry.listAvailableGames()` check
(`count=22`, `chaos-kommando` present, `crater-brigade` absent) all passed
cleanly.

Drift Racer Mario-Kart Overhaul (2026-12-05): complete redesign and rebuild of
`local-games/drift-racer` into a Mario Kart-style 3D party arcade racer, paired
with a backward-compatible `"kart"` mode on the shared `RacingControlsLayout`
phone controller (`apps/controller`).
- Server-authoritative simulation (`driftRacerTrack.ts`, `driftRacerPhysics.ts`,
  `server/index.ts`): 4 elevated 3D tracks (`sunny-circuit`, `lava-foundry`,
  `frostbite-summit`, `neon-starway`) with C² continuous elevation, corner
  banking, off-road shoulders, ice/sand zones, boost pads, jump/glider ramps,
  coin arcs, and item-box rows; 4 optional kart classes (`blitz`, `turbo`,
  `titan`, `hover`); 3 speed classes (`100cc`, `150cc`, `200cc`); item modes
  (`normal`, `frantic`, `off`); up to 7 tactical AI bots; 3-2-1-GO Rocket Start;
  Hop + Drift + 3-tier Mini-Turbo (`mini`/`super`/`ultra`); ramp air tricks;
  9 items with animated roulette (`mushroom`, `triple_mushroom`, `green_shell`,
  `red_shell`, `banana`, `blue_shell`, `star`, `lightning`, `shield`);
  checkpoint-protected lap counting, wrong-way detection, Grand Prix scoring,
  and per-player controller serialization (`toControllerStateForPlayer`).
- Host 3D splitscreen surface (`mountDom` via `HostView.ts` + Three.js
  `DriftRacerRenderer.ts`, `KartBuilder.ts`, `TrackMeshBuilder.ts`,
  `AudioEngine.ts`, `ResultOverlay.ts`): 1P fullscreen, 2P vertical split,
  3P 2×2 with live minimap/standings quadrant, 4P 2×2 grid, `C` key TV-camera
  toggle, procedural kart/driver/spark/glider/shield/star visuals, start-gantry
  traffic lights, Web Audio SFX, `audio.trackByStage` final-lap speedup, and
  theme-aware Grand Prix podium overlay across all 5 languages (`de`, `en`,
  `es`, `fr`, `pt-BR`).
- Shared phone controller (`RacingControlsLayout.tsx` `"kart"` mode +
  `drift-racer/src/controller/index.ts`): horizontal tactile steering wheel
  pad, Auto-Gas toggle, countdown Start-Boost pedal, Item roulette/charges
  button, 3-tier glowing Hop/Drift button, Brake pedal, responsive portrait &
  landscape layouts, and desktop keyboard fallback.
Verification: `npm --prefix local-games/drift-racer run build` and all 9/9
simulation tests (`node --test local-games/drift-racer/tests/simulation.test.mjs`)
passed; `npm run games:sync-local` built/linked all 23 local games;
`OPEN_PARTY_LAB_REQUIRE_ALL_LOCALES=1 npm run test:game-catalog` passed for
`drift-racer` (28/29 catalog tests passed; only unrelated `buzzwort` failed on
`en: duration.45000.label`); `npm run test:connections` passed session recovery
and all 21/21 room connection & state-delivery tests (including `drift-racer`
`onPause`); workspace typechecks (`utils`, `ui-kit`, `game-core`, `protocol`,
`server`, `host`, `controller`) and production builds passed (including
re-running `@open-party-lab/controller` typecheck & build after the final
controller layout adjustment). Live browser QA verified `1280×720` host
2-player splitscreen + `C` TV-camera toggle and `844×390` landscape +
`390×844` portrait phone controllers with zero console or page errors.
Physical-device QA remains open.

Krater-Brigade / Crater Brigade (2026-12-05): new optional local-only 2D
Worms-style artillery game in `local-games/crater-brigade`, registered in
`config/known-games.json` without a remote `repo` URL (so hosted builds skip it
cleanly). Defaults to completely reimagined volumetric Soft-Body Marshmallows
(`characterStyle: "marshmallows"` with `"critters"` still selectable in lobby
setup) driven by 2-DOF jelly spring-damper physics, dynamic HP campfire
toasting (golden caramel blush, charred edges, band-aid and rising steam wisps
when low HP), 2.5D curved-cylinder facial expressions, opponent-fallen cheer
hops, and six distinct flavors (Vanilla Commando, S'more Gunner, Berry Hopper,
Caramel Sapper, Mint Marksman, Blueberry Blaster) with `portraitPathBySetting`
SVG portraits. Includes three deterministic pixel-destructible parallax island
biomes (Emerald Isles, Amber Canyon, Frost Fjord with Aurora Borealis) with
destructible wind-swaying surface props (trees, cacti, snow pines), sixteen
distinct weapons (Brass Bazooka, Glide Rocket, Tunnel-Boring Drill Rocket, Frag
Grenade with 1–5s fuse, Cluster Bomb, super-bouncy Banana Bomb, Hallelujah Holy
Grenade, wind-drifting Bubble Bomb, 2-shot Double Shotgun, 6-round burst Brass
Minigun, Seeker Drone, Dynamite Bundle, Biplane Carpet Strike, Bunker-Buster
Dive Bomb, Steam Bat, Ember Bottle) plus a pendulum grappling hook (vertical
stick reel + automatic anchor snap on terrain destruction), sequential farewell
death explosions with physical gravestones, scripted CameraDirector
(overview/casualty/crate/turn framing), proximity mines, chain-reacting fuel
barrels, knockback-enabled parachute supply crates, live wind, optional Rising
Tide sudden death, and complete five-language localization (`de`, `en`, `es`,
`fr`, `pt-BR`). Reuses the platform's existing `chaos_kommando_controls` phone
layout and mounts a high-DPI HTML5 Canvas + theme-aware DOM intro/result
surface via `mountDom`, with Web Audio procedural SFX (including continuous
charge-pitch synth loop and Holy Grenade choral chord). The Weg-A
high-craft procedural visual detail pass (`WeaponRenderer.ts`, upgraded
`MarshmallowRenderer.ts` and `VfxRenderer.ts`) adds 2-handed articulated
miniature steampunk/comic weapons with throwing/swing animations, cached 32x32
powdered-sugar grain textures, subsurface rim lighting, 4-segment wind/velocity
headband ribbon physics, spectator eye tracking, proximity danger-panic faces
with sweat drops, 3-frame impact hitstop, 5-phase comic explosions, glowing
light flashes, and smoke/backblast plumes. A follow-up polish pass added
unarmed turn starts & resting/waiting mitten poses (no weapon rendered until
armed), a dramatic swelling marshmallow death sequence (surrender flag, blinking
detonator, molten glow, angel halo, ascending angel spirit, beveled R.I.P.
gravestones with toasted-marshmallow tribute), a tapered 12-segment comic
energy charge beam with % readout, upgraded geological terrain strata, hanging
vines/icicles, parallax silhouettes, volumetric clouds, horned naval mines, 3D
fuel drums, spotlight-assisted parachute crate drops with touchdown
bounce/chute release, extended 620px grappling hook with retreat detach, and a
cleaned-up single-header `ChaosKommandoLayout` controller.
Verification: all 10 game simulation tests (`node --test local-games/crater-brigade/tests/simulation.test.mjs`),
`crater-brigade` TypeScript compile (`npx tsc -p local-games/crater-brigade/tsconfig.json`),
`check:game-boundaries`, workspace typechecks (`server`, `host`, `controller`),
and production builds (`server`, `host`, release-build `controller`) passed
(existing Vite chunk-size warnings remain). Live single-origin browser QA
verified the `1280x720` host and dual `390x844` phone controllers (room
`ZTPK`, unarmed turn starts with clean marshmallow mitten poses, `WAFFE` grid
with labels, tapered segmented charge beam, Bazooka cratering, supply crate
drops, and zero console/page errors). Physical-device QA remains open.

Pause/input and state-delivery follow-up (2026-11-17): a generic optional
`ServerGame.onPause` hook clears held controls without simulation or scoring.
Arena Survivor and Air Hockey neutralize movement; Light Trails clears held
turn buttons; Drift Racer neutralizes human driving/fire controls; Chaos-Kommando
clears movement and cancels charging without firing. Gameplay inputs remain
blocked while paused, and new inputs work after resume. These five game changes
live in their optional repositories and require the compatible game-core
contract before publication.

Phase and pause changes now send reliable full snapshots immediately. Live
streams retain throttling/volatile delivery, with one coalesced reliable full
snapshot after a burst ends. Patch fallback snapshots are reliable so later
patches always have a valid baseline. Round/game reset and room closure cancel
pending delivery. Shared controller state is serialized once per broadcast;
games with private per-player serializers remain isolated. Closing a room also
clears all room-owned performance trackers/snapshots while preserving other rooms
and global telemetry. Host layout remains intended for landscape screens.

Verification: `npm run test:connections` passes browser-client recovery/shared
storage checks and 21 server regressions, including dropped/throttled final
updates, reliable pause/phase delivery, 16 shared/private controllers, deferred
delivery cancellation, room telemetry cleanup and the five actual game pause
hooks and deferred-serializer error containment. Platform and all five game
typechecks and the full build pass (existing Vite bundle-size warnings).
In-app checks at 360x640 (phone) and 1280x720 (host) confirm that a Pantomime
turn paused with 15 seconds left resumes at 15 seconds after a pause longer
than the whole turn; both views continue normally, without console warnings or
errors. Physical-device checks remain open.

Connection lifecycle and pause fixes (2026-11-17): the server now rejects
controller gameplay inputs while a room is paused, including scoring and
input-triggered round transitions. Resuming accepts new inputs normally.
Continuing a player session through join/resume replaces older connected
controller tabs. Retired tabs receive a localized notice and return to the join
screen without automatically reclaiming the session or deleting the shared
device/reconnect identity used by the new tab.

Switching a socket to another room or role releases the previous subscription,
presence and phone host control. Lobby departures remove the old player/session;
departures during active rounds retain a disconnected participant and score for
rejoining, clear readiness and release any pause held by that phone. Failed
join/resume requests leave the current room intact; repeated requests for the
same identity preserve it. Host screens are intentionally different from
controllers: multiple screens may show and control the same room simultaneously.
Late screens receive a reliable complete game state, and subsequent patches are
built once and shared by all screens. Host presence lasts until the final screen
disconnects. Room-code access and the existing readiness trust model remain.

Verification: `npm run test:connections` covers real browser-client socket logic
with shared storage, automatic recovery and replacement, plus six independent
server regressions for pause/scoring, replacement/kick, room/role switching and
parallel hosts/full-state/patch delivery. These regressions use a synthetic game
and do not require optional game checkouts. Platform typecheck and full build
passed; existing Vite bundle-size warnings remain. No physical-device or rendered
browser checks were performed for this connection/state change.

Studenten Activity controller and rules update

The drawing sheet uses the available space in portrait, landscape and fullscreen.
Earlier strokes fit proportionally after a resize. A new stroke can use the
expanded margins. The server maps the previous ink once on the first new stroke.
The built-in German and English pools have 338 family and 121 adult prompts each.
Body paint, party bus and blindfold are available in the adult and combined pools.
Closely related variants share one card when they lead to the same clues.
Distinct concepts with similar sketches remain playable. Beer, wine and schnapps
are the only standalone alcoholic drinks. Automated checks cover German length
and articles, duplicates, 100-card games in each category and language, and
drawing geometry across rotation.

The phone shows role-specific actions, team membership, card progress and
editable private submissions. Drawing supports undo and clear. The host gives
the canvas more room and shows only submitted counts during collection.
Skipping requires another card. If an actor disconnects before revealing,
the same team retains the turn after the reconnect grace period.

Studenten Activity (2026-10-30): new optional local game `studenten-activity`.
A fixed pool passes through Explain, Draw, One Word and Charades, reshuffled per
discipline. Supports the included bilingual U18/18+/All pool, configurable pool
size, private player-authored words, turn duration/skips, solo scoring and two
teams. Teams are assigned randomly in setup, can be changed by each player and
require at least two members each. Conditional public player setup, balanced
assignment and shuffle are reusable platform contracts. The existing social
party and drawing phone layouts provide private text lists and drawing turn
actions; normalized drawing state/input validation is shared through game-core.
The server retains all unsolved/skipped/revoked cards and exposes only solved
cards publicly. Own drafts and active cards use per-player serialization.
Verification: eight game regressions (including complete four-discipline games
in both modes), two platform setup regressions, platform typecheck and full
build passed. In-app checks covered catalog/setup, team selection, 390x844
private collection and 1280x720 host progress without secret words. Full live
drawing/multiplayer matches and physical devices remain unverified. Existing
Vite bundle-size warnings remain. The game is registered for publication at
https://github.com/Hartwich/student-activity with its URL in known-games.json.
Publish the compatible platform contracts before publishing the game; register
the public game URL after its initial push so hosted cloning has a valid source.

Arena Survivor power-up icons: mirrored missing Frostfire upgrades and
Classic/Obsidian item artwork into the host asset root used by absolute image
URLs on hosted controller pages. Classic and Obsidian level-ups now resolve
existing stat item icons. The catalog asset check covers all four themes,
shop weapons/items and generated level-up offers on both host/controller roots.
No browser tests were performed for this fix.

Player limits (2026-10-30): Pantomime / Charades now supports 2–20 players
(team mode still requires at least 4). Schaetzorama supports 1–16 players;
its host standings include everyone, and progress, round/final standings and
animated standings can scroll in large groups. Blickwinkel already supports
1–16 players with adaptive galleries and scoreboards.

Localization CI follow-up (2026-10-30): the 15 games with CI initially checked
out the platform before its localization-contract commit was published. The
Arena Survivor job log confirms platform `74c4ae3`, which predates the
`GameManifest.translations` and expanded text types in `70ee365`. The platform's
own CI for `70ee365` passed. Retrying against the current platform fixed 14
game CIs, including Arena Survivor, MinionsTD and Schaetzorama. Drift Racer
also had an out-of-date dependency lockfile: its declared Three.js and Node
types were missing. The lockfile was synchronized in `5e77766`, and a clean
`npm ci`, game typecheck and build passed in an isolated directory with the
current platform packages linked. The new remote CI for `5e77766` also passed
installation, typecheck, build and packaging. All 15 game CIs are now green.
Shared-contract releases must publish the compatible platform interface before
dependent games, then remove legacy platform content
after the games are available; the release guidance below has been corrected.

The hosted start page forwards valid invitation links using the root `#join`
fragment to the phone controller, carrying the room code and language.

Five-language localization pass (2026-11-21): the platform adds Spanish,
French and Brazilian Portuguese to German and English. The host sets the room
language. The invitation link and QR code carry it so the phone can render the
join form in that language. Phones pick up room language changes and use the
room's current language on reconnect. All 22 optional games provide localized
catalog entries and setup copy. Translated live screens and game content vary
by game. Some games use smaller localized prompt and card pools, and some
secondary runtime text still uses the existing German or English copy.
Schaetzorama provides 12 localized questions per category and language for a
ten-round game without repeats. Studenten Activity supports a 100-card pool
in each age setting. Pantomime keeps both age pools and the two-word limit.
Word Tiles chooses the alphabet and tile values at round start. Changing the
display language leaves those rules in place. Players still judge words
through the table's challenge system. Catalog fallback supports older
installed games without the new translations.
The platform typecheck and production build passed with all 22 games
installed. All 28 catalog and setup tests passed in strict locale mode.
Each of the 22 games reached play in each new room language in the socket
smoke test. The in-app browser verified language switching on the host
and a Portuguese Tap Race turn at 360×640. Physical devices and complete
matches in every game remain unverified.

DE/EN game localization pass (2026-10-29): all 21 optional games now provide
game-owned German/English catalog and complete English lobby/player setup
copy. Generic manifest localization covers descriptions, confirmations,
field groups/options, character/spell choices and catalog category labels while
preserving IDs, action keys, constraints, selection limits and artwork.
English names include Magic Duel, Charades, Buzzword, Guess-o-Rama, Draw & Guess,
Chaos Squad, Shadow Hunt, Flutterfluff, Card Table, Perspectives and Dungeon
Guild. Runtime host/controller titles use the same names.
Draw & Guess now selects from 568 authored bilingual word pairs by room
language, preserving the existing family/adult categories. Guess-o-Rama adds
140 missing English legacy question records, including archived content.
Magic Duel translates all 24 spells; Magic Arena adds card/event/action text;
Dungeon Party/Guild localize outcomes, class selections and card messages.
Arena Survivor translates 13 characters, 21 weapons with all four tiers and
22 items at presentation serialization; MinionsTD translates tower/minion
descriptions, targeting and traits. Six stale weapon-damage display numbers
were aligned with existing combat values; combat behavior is unchanged.
Generic controller fallbacks now use the room language, including racing
controls, joystick hints and status-report headings. Independent review fixed
a Magic Arena no-op tick identity regression before delivery and checked that
player names, technical IDs, gameplay values and private-state boundaries remain
intact. All game content stays inside the optional repositories; publishing
requires coordinated commits across the platform and all 21 game working trees.
Verification: full platform typecheck/build with all 21 games, 26 catalog/setup contract tests
and 13 focused card/character/spell/serialization localization tests passed.
The game agents also passed 40 party-game regressions, 160 Card Table
regressions and the Magic Arena rule suite. In-app rendered checks covered
DE/EN catalog switching and English Shadow Hunt setup at 1280x720, plus room
join and Magic Duel's English spell selection at 390x844 (12 to 11 selections).
No console warnings/errors or horizontal phone overflow were observed. These
were representative dev-server checks, not full matches or physical-device QA.
Existing Vite bundle-size warnings remain. For shared-interface changes,
publish the compatible platform contract before dependent game changes; final
platform content cleanup follows the game publications.

Game ownership cleanup (2026-10-28): the 13 Schattenjagd/Symboljagd runtime
asset copies are removed from the platform index and ignored; identical source
files are already tracked in Schattenjagd/Card Table. All 14 centralized game
catalog translation maps now live in their game repositories and are delivered
as `GameManifest.translations` through the existing manifest export. game-core
only selects the language and applies fallback/setup labels. A build-time
boundary check rejects tracked runtime game assets, centralized catalog texts
and optional game package imports in game-core. Localization contract tests
cover an unknown game, serialized manifests, setup labels and fallback.
The 14 game working trees must be published alongside the platform change;
they are separate ignored repositories. Dedicated game controller layouts and
game-specific protocol copies remain follow-up migrations. No gameplay or
visual behavior changes are intended; browser/device checks were not repeated.
Verification: full platform typecheck and build passed with all 21 optional
games linked, as did individual typechecks of the 14 changed games and three
catalog contract tests. All 14 exported translation maps match their previous
DE/EN values; all 13 asset copies regenerated identically and remain ignored.
The boundary guard rejected a temporary direct optional-game import. Existing
Vite bundle-size warnings remain.

Commit/push verification on 2026-10-28: full platform typecheck and production
build passed with all 21 optional games linked. Individual typechecks passed
for Arena Survivor, Chaos-Kommando, Dungeon-Gilde, Dungeon Party and Magic Arena.
Arena Survivor's 33 combat/progression regressions, Chaos-Kommando's 26
rule/presentation regressions and Magic Arena's rule suite passed. Existing
Vite large-bundle warnings remain. Browser/device checks, Survival soak runs
and hosted deployment verification were not repeated for this push.

Magic Arena fantasy island pass (2026-10-28): original articulated low-poly
mages, stone-and-brass hex slabs, open animated water, warm lighting, shadows and
filmic tone mapping replace the capsule/bright-tile presentation. Walking,
melee and casting have figure poses; projectile impacts follow travel and shed
short-lived debris. Action-follow camera is the default (S restores overview),
with stationary overview and quieter character animation for reduced motion.
The overview now frames the island itself more tightly; the outer ring and
columns are removed. All cards and base actions use original painted artwork
from a 25-motif atlas, including planned-slot previews and visible card names.
The phone layout shares the dark parchment/brass palette and mage map markers.
No gameplay-rule changes. Game and full-platform typechecks/builds passed
(existing Vite chunk-size warnings). In-app isolated renderer/controller checks
covered overview/action camera, fireball and 390×844 figure/target/slot selection.
Cached figures, unchanged fields and labels reduce allocation/upload spikes;
rotations are elapsed-time based and shadows update at up to 30 Hz. A local
24-second in-app sample at 1280×720 with 24 figures, camera travel, six actions
and HP/terrain updates measured 59.3 FPS during actions, 16.8 ms p95 and no
frames over 50 ms. Unchanged 5 Hz snapshots caused no scene rebuilds. Full
networked matches, physical phones and sustained GPU performance remain
unverified. Existing tracked screenshots predate this pass.

Arena Survivor combat/readability pass (2026-10-27): additive percentage stats,
revised armor/crit/life-steal and attack limits, explicit budgets for all 21
weapons, linear party pressure and bounded enemy speed, stronger late level-ups,
order-independent tether inputs, local enemy separation and swept projectile
contacts with one hit per target. Host sprites are smaller, Wave shows the full
arena and Survival uses a wider stable view. Details and verification boundaries
are documented in `local-games/arena-survivor/docs/balance-rework.md` in the
optional game repository. Browser/device playtesting remains outstanding.
Verification: game build, 33 regression tests, two 21-minute Survival simulations
and direct server/host/controller typechecks and builds passed. The root
typecheck orchestration timed out on another live local-game sync process's
lock; its process and lock were preserved. Existing Vite bundle-size warnings.

The English project website lives in `website/` and builds with `npm run
site:build` into the ignored `dist/site` directory. A dedicated GitHub Pages
workflow publishes the static landing page, reusing tracked game screenshots.
It links to the test server and releases; it does not host the multiplayer server.
The gallery features 14 games plus Card Table's Symbol Hunt mode. Pantomime,
Word Tiles and MinionsTD have fresh 2026-10-16 renderer captures. Air Hockey,
Light Trails and Tap Race are omitted from the website at the maintainer's
request. Historical captures of other games are labelled, and tracked images
keep Pages independent of optional game checkouts.
Verification on 2026-10-16: site build, full platform typecheck and build passed
(existing large-bundle warnings). In-app browser checks covered desktop and
390×844 layouts, gallery navigation and screenshot preview opening/closing.

Commit/push verification on 2026-10-15: full platform typecheck and build passed
with all 21 optional games linked, along with individual typechecks for the five
changed game packages. The session-recovery test passed outside the sandbox;
the sandbox run could not connect to its local test server. Draw & Guess's six
score/stroke regressions passed; Imposter's 16 and Pantomime's updated regressions
passed during the preceding preparation. Vite reports large-bundle warnings.
Browser/device checks and hosted deployment were not repeated for this push.

Connection/profile verification on 2026-10-14: platform typecheck and build passed,
as did `npm run test:connections`, Imposter's 16 regressions and full/partial
lobby-selfie initialization checks for Imposter and Blickwinkel. Browser checks
passed at 390×844 (controller) and 1366×900 (host), covering compressed test-photo
upload, name changes, offline indication, disabled inputs, automatic reconnect
and reload restoration with no page errors. The in-app viewport override did not
take effect, so the size checks used a separate headless Edge instance. Physical
camera, Wi-Fi roaming and OS standby behavior remain unverified.

Release verification on 2026-10-10: full platform typecheck and build passed with
all 21 optional game repositories linked. The six changed games also passed
their individual typechecks. Card Table's 160 tests, Imposter's 16 tests,
Schaetzorama's 13 tests, Pantomime's turn/score regressions and the shared server
clock regressions passed. Host/controller builds report large-chunk warnings.
This verification did not repeat browser or physical-phone checks, compile a
portable launcher, or verify a hosted deployment.

## In Development

- Dungeon Party (local-games/dungeon-party) keeps its competitive co-op goal: the party advances together while players compete on fame. Each eight-room run mixes five regular rooms from 13 templates, two secret branches from eight route templates, and a three-phase dragon. Five visible room rules favour different actions. Two campfire interludes offer free healing/scouting, paid card restocks and permanent equipment upgrades, with private choices, simultaneous results and group Ready confirmation. Its 20 card templates include six equipment cards and 14 action cards in ten effect families, including healing, enemy weakening, luck rerolls and group protection. Everyone starts with three action cards and two gold; successful rooms replenish small hands, while looting and boss phases grant extra rewards. The host uses original illustrated enemies, animated campfire and combat scenes; phones show compact action choices, readable card details and die pips with before/after rerolls. Sabotage still costs fame on defeat; strongest-contribution bonuses now use actual power and include ties. The eight-room campaign and balance remain alpha; real multi-phone play, audible music transitions and the 30–50 minute target still need validation. See local-games/dungeon-party/docs/game-design.md; the game repo is public at https://github.com/Hartwich/dungeon-party.

## Available In This Public Cut

Platform:

- Lobby profile editing keeps the name input without a visible label (with an accessible name). Tapping the character portrait or its camera badge directly opens the native image picker, allowing the phone/browser to offer camera and photo library without an intermediate app menu. The file input remains hidden. Native camera choices still require real-phone validation.

- Host and controller retry connections automatically and restore the existing room/player session. Disconnect banners keep the current screen visible and controller inputs are disabled until restoration; transient resume timeouts retain the saved identity. Returning from background/standby retries the connection. Lobby profiles support a 1–32 character name and a compressed selfie, shown in the host roster and supplied to games through `GamePlayerSummary.avatar`; Imposter and Blickwinkel reuse it. Host Screen Wake Lock retries after OS release, visibility/focus changes and transient failures. Wake Lock requires browser support and a secure context (HTTPS or localhost); actual standby/camera/Wi-Fi transitions still require physical-device validation.

- Draw & Guess paints the drawer's pointer strokes immediately in a local SVG preview, then hands them over to matching server-confirmed strokes using bounded client correlation IDs. Clear, round changes and orientation changes discard pending previews; clearing also suppresses delayed pre-clear echoes. Pointer ownership replaces unreliable touch `buttons` checks, and the final release point is sent before ending a stroke. The authoritative host and game rules remain server-driven. Physical-phone latency validation remains pending.

- Pantomime prompts are limited to two words in both German and English, retaining all 200 U18/Ü18 entries. Successful claimants briefly see their solved word on the phone. Claims and actor skips share a server-authoritative two-second lock after each claim or skip; tick expiry clears the feedback and re-enables controls without extending the round. New turns and timeout review clear the lock. Dedicated regressions cover the exact boundary, concurrent players, current-word tokens, team claims, privacy and unchanged turn duration; physical-phone visual QA remains pending.

- Symboljagd setup defaults to the existing whole-deck deal and can instead set an equal target of 1–300 cards per person (default 30). Fixed-target rounds deal one live card per person, replenish from a hidden reserve, and reshuffle retired center cards when needed; the first to reach the target wins. Host counters show remaining targets, and solo completion time also works with fixed targets. Side hit pictures are larger where space permits. Browser/phone visual QA remains open.

- Pantomime host and phone countdowns now use a shared, monotonic server clock instead of independent device wall clocks. Socket clock samples compensate for half the round-trip latency, prefer low-latency replies and recalibrate every five seconds and after reconnect; stalled replies are ignored. Deterministic clock regressions cover device skew, latency, reconnect and resynchronization. The proposed illustrated host redesign is a concept image only; it has not replaced the host UI yet.

- Symboljagd phone results and the shared Card Table host result use gender-neutral German winner wording ("Gewonnen hat").

- Mau-Mau setup adds an independent, default-off "Nach Strafziehen sofort legen" option for +2 and stacked +4/+6 penalties. After paying the penalty, the player may play one matching card from the cards just drawn or pass; old hand cards remain unavailable. If none of the drawn cards fits, the turn advances automatically. The normal one-card drawing option remains independent; humans and bots use the same rules, explained in German and English. All 160 Card Table tests pass, including penalty draws, partial/empty piles, passing, bot moves and lobby validation; live setup UI validation remains pending.

- Card Table setup can disable dimming unplayable hand cards without changing server legality. Mau-Mau offers house rules for stacked sevens, skipping eights, reversing nines, jack on jack, and immediately playing a normally drawn card, all retaining their previous defaults, plus the separate default-off penalty-draw option above. Active German/English rules reflect the choices. The standard phone hand gives Play, Draw and other actions equal widths. All 160 Card Table tests, root typecheck and individual server/host/controller builds passed. Live host/phone visual validation remains pending because the in-app browser failed to start its sandbox.

- Pantomime uses multi-word actor turns with Solo / Teams, U18 / Ü18 / all, 15–300 seconds and 0–10 skips configurable in setup (defaults: Solo, U18, 60 seconds, 3 skips). The first private reveal starts the clock; correct guessers claim words on their phones and immediately advance the actor to the next word. Skips share a per-turn budget. Solo awards actor and guesser one point each; teams alternate, rotate actors and award one team point per word, with only active teammates allowed to claim. The host displays all played words and claimants plus game-local standings. After timeout only the actor may revoke/reassign words (including skipped or unfinished words) and confirm handover; the next actor's clock waits for their first reveal. Review scores recalculate from the turn ledger without double awards. Round/turn/word guards reject stale claims. Late joiners enter between turns, and actor disconnects open review after a 15-second grace; the actor must reconnect to review/continue, or the host can end the game. Physical-phone QA remains pending.

- Draw & Guess expands its Ü18 word pool with explicit anatomy and sex terms, sexual slang, profanity, alcohol and cannabis prompts. These additions are available only through Ü18 or the combined category; the U18 pool is unchanged.

- Imposter now uses a responsive DOM host with player photos in an instant-print layout and the shared social-party phone controller. Setup selects U18 / Ü18 / all from 448 bilingual words (288 family-friendly / 160 adult, including 70 new sexual terms and 30 profanities) and optionally gives the Imposter one fixed curated association per word (e.g. Kondom → Sex). A separate default-on clue-confirmation toggle can skip the two confirmed clue rounds and expose secret phone voting directly after photos, including subsequent words and disconnect transitions. Fixed reversed secret-word serialization: only crew phones receive the word before resolution; the Imposter never gets answer choices. Players can change their secret phone vote until the final ballot arrives; only the latest choice counts. Votes reveal together after all ballots, ties let the Imposter escape, and an exposed Imposter gets one free-text guess with a 30-second limit. Dedicated game scores (+2 Imposter / +1 crew member) persist across words without changing room totals. Optional photos, automatic readiness, word history and scores carry into the next word; manual readiness remains required for players who do not opt in. Inputs validate participant, target, round and turn; disconnects have a 30-second grace period. Rules are available in German and English in setup. Sixteen Imposter rule regressions and the game typecheck/build pass. The Blickwinkel `requirePhoto` contract is now synchronized and the full-platform typecheck passes. An earlier live four-player socket/browser flow passed; host 1280×720 and phone 390×844 / 360×640 were inspected in the Codex browser. Physical-phone camera and multiplayer usability remain pending.

- Symboljagd supports one human with zero AI players without automatically adding a bot. Solo completion time is measured by the server from playing start to the final card, excludes room pauses, includes wrong-answer lockouts, and stays frozen on host and phone result screens. All 8/9/10-symbol decks are supported; live phone UI validation remains pending.

- Symboljagd uses an enlarged square host card that fits the available table area. Host and phone share four stable, pseudo-random card compositions with varied symbol sizes: the original staggered arrangement, a row grid, a large center with an uneven outer ring, and two large diagonal anchors for the 8/9/10-symbol decks. Phone cards retain their full-screen proportions.

- Stichwette / Trick Bets uses six original Imagegen illustrations for Flamme, Stern, Hain, Mond, Krone and Feder on host and controller. The four suits share one motif across ranks 1–13, with readable rank/suit corner badges. Special cards and German/English rules use Krone/Crown and Feder/Feather. The clear card style remains text-focused; gameplay and scoring are unchanged. Physical-phone gameplay QA remains pending.

- Card Table rule audit: corrected Mau-Mau penalty/pass and exhausted-pile handling, Schwimmen initial 31 and visible swaps, Hearts opening restrictions and uneven deals, Trick Bets dealer trump choice and full deals, Go Fish end/tie handling, Cheat final-card challenges, and Old Maid initial completion. Number Rows shows both row ends. Private hand hints are visible on phones. Intentional simplified variants remain documented in the game rules.
- Card Table round results expose the phone ready control and a host main-menu button for every ruleset. Deals and cumulative ruleset scores survive the countdown; Trick Bets progresses using its own series round rather than the room-wide counter.
- Card Table selection shows the selected ruleset description and expandable German/English rules before starting, using the rulesets themselves as the source.
- Number Rows keeps all four colour rows visible, shows both row ends and the next legal ranks, uses ten initial cards independently of hidden lobby settings, and offers Pass when its draw pile is empty. Seeded full-game checks cover 2, 4 and 6 seats.

- Card Table Doppelkopf offers silent wedding, first plain-suit trick and first trump trick directly during reservations with both club queens. Silent wedding stays publicly healthy; announced weddings find a partner within the first three tricks. Browser and physical-device validation of these choices remains pending.

- local room creation
- room code and QR join flow
- phone controller app
- controller fullscreen uses browser capability detection and reports rejected requests; iPhone/iPad browsers without element fullscreen show German/English Home Screen web-app instructions. The controller supports standalone launch (including the installed room URL), hides the redundant fullscreen control in that mode, and places the browser-mode button inside safe-area insets. Native iPhone Home Screen installation still needs physical-device QA.
- DOM platform shell plus Phaser or DOM game host surfaces
- Canvas-backed Phaser rendering so SVG game art remains visible across Chromium/WebGL driver combinations
- authoritative Socket.IO server
- reconnect/session recovery
- shared round lifecycle
- opening the remote host menu keeps the round continuously paused across controller state updates, preventing repeated resume/pause messages and flickering pause overlays
- scoreboards
- host controls for language, FPS, and player moderation outside active rounds
- host settings store music and game sound-effect output volumes separately on the host device. The effects gain now connects directly to the native audio output instead of re-entering its own routing hook; native AudioNode/AudioParam connection arguments and return values are preserved. Live Chromium Web Audio measurements reproduced silent Blickwinkel, Schätzorama, Dungeon Party and Card Table effects before the fix and confirmed nonzero output after it, effect muting/restoring, and music/offline-rendering isolation. `node scripts/check-host-audio.mjs` guards routing, connection contracts, volume persistence and closed-context cleanup. Physical-speaker and cross-browser listening checks remain open.
- synchronized light and dark room themes across the host shell, host overlays, and phone controllers, with accessible focus indicators and contrast-adjusted catalog labels
- Word Tiles and Draw & Guess keep their Canvas host renderers and read the live room theme for playfield backgrounds, panels, borders, and round screens; Word Tiles premium fields tint the themed board surface while letter tiles and drawing strokes retain their game colours
- Draw & Guess adapts the drawer's no-scroll drawing surface to phone orientation and mirrors its proportions on the host; the host shows the enlarged board, guesses and optional round countdown. The controller measures and reports its canvas as soon as drawing becomes enabled, each round and after orientation changes, so an intro measurement rejected by the server cannot leave the host using stale proportions. Guess entry sits in the upper third of portrait phones. Between turns, a brief intro names the next drawer. Real multi-phone timing and keyboard validation remain open.
- optional local game-repo discovery through `npm run games:list` and `npm run games:sync-local`
- Draw & Guess reveals the word prominently in the guess panel after a correct guess or timeout, with all current players' game-local totals and round gains while the drawing remains visible. The guesser and drawer each receive one point; consecutive rounds carry these totals, and a new game session resets them independently of global room scores.
- virtual controller helper for AI browser checks through `npm run ai:controllers`
- host DEV automation bridge for browser checks exposed only by the Vite dev host
- portable Windows x64 release: `npm run release:windows` rebuilds same-origin host/controller assets, requires every known game in all three registries, bundles Node.js and runtime dependencies with licenses, checks an isolated copy of the packaged server and catalog outside the source checkout, and creates a ZIP plus SHA-256 checksum. Release clients connect to their own server regardless of development URL settings. The English launcher opens the browser and provides a small status/stop window; closing it stops its server. It selects the first available port from 3000 through 3099; host/controller URLs use that port. A second launcher instance reports an error.
- The user confirmed the original portable ZIP works. The subsequent English-only/custom-room-code/automatic-port launcher experiment was withdrawn at the user's request after local Windows application control blocked the final new unsigned EXE (event 3077). The original ZIP and its exact compiled executable are retained; no recompilation is needed to restore that release.
- Incremental launcher work starts with English text only: exactly four UI strings changed, while port 3000 and automatic room codes remain as before. The original binary, a recompilation of the identical original source, and the English-only binary each passed the local --check start/shutdown check with exit code 0. The separate step1-english package copies the original runtime/web/game payload unchanged, and the user confirmed that it works. Physical phone verification remains unreported.
- The step2 port-fallback EXE was initially blocked locally by Windows application control, as was a fresh compilation of the unchanged step1 source. The user subsequently confirmed that the existing step2 EXE works and authorized its inclusion. Launcher source now matches that binary; packaging can retain it with `--launcher-from`, after comparing its adjacent source snapshot, while rebuilding the current platform and all games. The earlier working English ZIP remains available in GitHub release `windows-portable-2026.10.02`.
- Corrected a local-server lifetime regression: room expiry had been applied unconditionally, even though extensions were hosted-only. Local/portable rooms now serialize `expiresAt: null` and are never closed for reaching 60 minutes. Hosted rooms retain their one-hour deadline and extension flow. Empty disconnected local rooms still undergo inactivity cleanup. `node scripts/check-room-lifetime.mjs` checks the boundaries with a simulated clock; the portable smoke asserts that newly created rooms have no expiry.
- Current release preparation includes the latest Schaetzorama, Zeichnen & Erraten, Chaos-Kommando, Schattenjagd, Card Table, Blickwinkel and Dungeon-Gilde changes. Platform and all seven game typechecks pass; the lifetime regression, 11 Schaetzorama tests, 15 Chaos-Kommando tests, 109 Card Table tests, and Schattenjagd turn/network checks pass. Physical multi-phone checks of the combined package remain pending.
- hosted room isolation with a 20-room capacity, inactive-room eviction, ten-minute empty-room cleanup, and a one-hour room lifetime that the host can extend by one hour during the final five minutes
- hosted expiry reminders use the server clock and remain top-centre above both games and catalog; extension requests show pending, error, and success feedback, and the five-minute window is shared with the server
- host settings expose the room code with a QR code for joining beside it, including during active games and in both themes, plus the return-to-menu action; floating room-code and hamburger overlays are removed, and catalog artwork is clipped to rounded tile corners
- Render hosted builds download the public game repositories as GitHub source archives, so assembling all games does not depend on interactive Git credentials inside the build container

Optional local game repos:

- Dungeon-Gilde lives in `local-games/dungeon-guild` as an optional standalone game package with a public repository on `main`. It has separate Door and Treasure decks, private phone hands, visible levels/equipment, monster combat, help and reward sharing, escape with monster-specific penalties, room loot, charity, item selling and level-10-by-monster victory. Card names, text and visual design are original. Its portrait phone layout shows equipment on labeled body slots, a separate backpack with no active strength bonus, and replacement previews before equipping. Cards have a large readable preview above the hand; playable combat tricks are highlighted and can strengthen either the party or the monster, including when played by spectators. Combat has no deadline: Fight opens a versioned decision, every connected living player must explicitly pass, and new cards or fighter equipment changes reset those passes. Help requires request, voluntary offer, agreement on treasure and explicit acceptance of exactly one helper; a losing party rolls escape separately for both fighters. House rules allow equipment changes, new gear, selling and level cards for everyone at any time, including combat, with an optional, default-off setup toggle for help requests while already winning. A second default-off Faster Play toggle draws an extra hidden Door at turn start and makes Room Loot draw Treasure. Face-up Door curses resolve immediately; hand curses target any living player at any time, with distinct effects for headgear, body armor, footwear, levels and backpack reserve. Selling uses a visible multi-item basket from hand, body or backpack; 1,000 item value buys one level up to 9 with no stored gold or change. Backpack reserve is public and outside the hand limit. Peaceful Room Loot draws a hidden Door rather than Treasure. The host centers a real Three.js dungeon diorama with hinged wooden doors, torchlight, shadows and 14 distinct procedural monster miniatures; figures step out and react to combat cards. Monster Lvl./name sits above its figure with strength, escape target and treasure below; the actual one or two fighting adventurers appear in 3D beside it with individual strength and party total. The door uses a wood-latch and hinge sound. Reduced motion renders a static scene, GPU resources are released on unmount, and the illustrated view remains available without WebGL. It shows recent played cards under “Am Tisch”, and keeps escape dice rolls and success/failure outcomes visible across turn changes with distinct sound cues. Host and phones omit event narration, decorative footer copy and repeated instructional paragraphs; combat waiting names, actions, card effects and concrete values remain visible. Detailed rules stay collapsed on the host. Core game flow is implemented for 3–6 players; balance and real multi-phone validation remain open. Hosted builds clone it through the game catalog.
- Blickwinkel lives in `local-games/blickwinkel` as a separate game package for 1–16 players. Everyone starts with a character selfie. Its twelve-task session has four person picks, two text tasks, two photo tasks, and four drawing tasks. Every session includes another player's selfie edit (own selfie in solo), a photo task, and a separate photo remix; only selfie edits replace character photos after voting. An optional Ü18 setup selection adds original adult prompts and guarantees adult content when enabled; the default pool excludes it. Photo and drawing tasks allow 120 and 150 seconds respectively. Individual host showcases lead to untimed voting: text answers show avatar and name beside the entry, while photo and drawing answers show the author's name above the image. Winning creative entries receive a short sound and firework reveal before scoring. The score scene places compact instant photos in one to three rows, drops coins that remain on round winners' photos with synchronized landing sounds, then colours the top three frames gold, silver, and bronze. The phone shows only the current input or name-and-avatar ballot, with icon drawing tools and no visible timer, helper copy, or score. Inputs and photo buttons are centered beneath a reserved fullscreen-button area; long ballots scroll. Photo editing uses the image's aspect ratio without white side margins, with tools below the larger canvas; clearing strokes preserves the photo. Separate camera/gallery controls, missing-MIME support, a timed ImageBitmap decoder with a native-image fallback, bounded JPEG compression, and server-confirmed submission with retry improve mobile reliability. Host task-type hints are removed, answer entries have sweep-and-bell cues, and stage music crossfades for 1.5 seconds. Media remains transient in room state. Component previews were checked at 320×568 and 375×667 for text/photo/drawing controls and 16-player ballots, and at 1280×720 for host scoring with 5 and 16 players. Focused Edge photo checks cover decoder failures/stalls, submission confirmation/retry, connection loss, and portrait sizing at both phone sizes. Real multi-phone, mobile-camera, and audible playback QA remain open.
  - Submission/ballot progress now patches the mounted host scene instead of recreating it and restarting animations. The optional `broadcast.reliableState` platform contract queues Blickwinkel's authoritative updates even when sockets are busy and bypasses interval throttling, fixing lost confirmation/stage snapshots during concurrent uploads. Input-only controllers omit the whole group's character images; ballot portraits and assigned backgrounds remain available when needed. Full build/typecheck and 16 simultaneous 80 kB media transfers passed with both WebSocket and HTTP polling, including simulated output backpressure, final confirmations and duplicate rejection. In-app 1280×720 checks retained scene, prompt and image nodes through 16 updates and still switched to the next result without console errors. Actual phone camera/Wi-Fi checks remain pending.
  - Scoring now rewards only the most-voted person in pick tasks or the authors of winning creative entries: 5 points for a sole winner, 3 each for two winners, 2 each for three, and 1 each for four or more. Voters and non-winning entries receive no points. The server uses one shared award rule for both task types. Host winner seals include the award; scoreboards show a round-award summary, exactly one falling coin per point, and a large +points badge after landing. Final standings do not repeat the last award animation. The game and full-platform typechecks pass; in-app host previews at 1280×720 were inspected with 5 and 16 players, including shared wins and final standings, without browser errors. Real multiplayer confirmation remains pending.
  - The later photo remix can also redistribute photos from the most recent fully submitted photo task. This variant is selected at task start with a 50% chance only when the complete batch includes every current player; an incomplete task or a late joiner without a photo cannot enable it. A shuffled cycle assigns every photo once without self-assignment except in solo. Five localized prompts reuse the existing enlarged photo editor. The server keeps the batch and assignments private, sends only each player's assigned background, and leaves character selfies unchanged by these remixes.
- Magic Arena can be loaded from `local-games/magic-arena` when cloned locally. It is currently recommended alpha and playable.
- Magic Duell can be loaded from `local-games/magic-duell` when cloned locally. It is currently recommended alpha and playable.
- Arena Survivor can be loaded from `local-games/arena-survivor` when cloned locally. It is currently beta and recommended. Its in-wave phone stick sits at the lower screen edge; phones receive only their own player at 10 Hz, stick inputs are applied by the next server tick instead of triggering their own broadcast, and the host extrapolates movement between server states.
- MinionsTD can be loaded from `local-games/minions-td` when cloned locally. It is currently beta and recommended.
- Zeichnen & Erraten can be loaded from `local-games/zeichnen-und-erraten` when cloned locally. It is currently beta and recommended; its focused play view omits redundant phase, color-prompt, and room-code chrome while retaining the host QR join flow.
- Schaetzorama now keeps both answer entry and copying untimed; copying ends only after everyone decides. Questions stay mounted across progress updates. Server-controlled result pages reveal player answers every 1.4 seconds with original synthesized solution, gauge, answer and points cues. After the final answer, each phone offers Continue plus an opt-in automatic-continue/ready checkbox; mixed groups wait for the manual players, preferences persist through the ten rounds, and automatic players ready up for the following round. Numeric solutions have a directional gauge animation and larger answer typography. Eleven game regression tests and platform typecheck/build pass. In-app component previews verified stable copying questions, eight-player host results at 1280×720 and Continue/automatic controls at a 375×667 phone viewport with no console errors; real multi-phone and audible playback validation remain open.
- Schaetzorama can be loaded from `local-games/schaetzorama` when cloned locally. It is currently beta and recommended; its host is a crisp DOM surface with animated category reveals and scoring, while the phone presents one visual task at a time. Fresh numeric/percentage answers and range minima start at zero; submitted answers survive reconnects. The active pool now contains 147 prompts: 87 reviewed numeric, percentage and ranking questions plus 60 bilingual assignments replacing the 40 legacy assignments. Every new assignment has left-only, right-only and overlapping answers, with varying overlap counts and explicit definitions. All 40 questions in a 10-round session remain unique and the tenth round ends on a final overall ranking. The expanded content passes all 13 game regressions, game typecheck/build and the full platform typecheck.
- Tap Race can be loaded from `local-games/tap-race` when cloned locally. The shared screen shows an alpine 3D course with animated climbers, lane colors, live tap counts, and an in-game results panel. Hosts without WebGL 2 use a 2D course. The phone uses the existing tap controller.
- Pantomime can be loaded from `local-games/pantomime` when cloned locally.
- Air Hockey can be loaded from `local-games/air-hockey` when cloned locally. Its host uses a near-full-screen 3D table with a 2D fallback on devices without WebGL 2. The server models puck glide, paddle momentum, and rebounds off the rails and goalposts. A goal counts when the whole puck crosses the line.
- Buzzwort can be loaded from `local-games/buzzwort` when cloned locally. It is recommended alpha. The responsive host screen shows the active explainer, watcher, countdown, recent words, and standings. Phones use the reusable `secret_card` layout with prominent forbidden words and role-specific controls. The active card stays private to the explainer and watcher. The lobby offers free-for-all or team play, a watcher option for free-for-all, and 45, 60 or 90 seconds per turn.
- Imposter can be loaded from `local-games/imposter` when cloned locally. Its profile-photo import checks the optional avatar field at runtime and remains compatible with older `GamePlayerSummary` contracts without that field. Its standalone package declares Node.js type definitions explicitly for the server-side photo validation, so GitHub CI does not rely on ambient types from the platform checkout.
- Light Trails can be loaded from `local-games/light-trails` when cloned locally.
  The host has a full-width neon playfield with a compact timer and driver count.
  The lobby offers Reactor with barriers, Classic with open space, and Collapse
  with three warned boundary changes. Reactor and Collapse have phase and boost
  pickups. Phones use two hold controls with reliable press/release delivery,
  and live host patches append new trail segments between full snapshots.
- Drift Racer can be loaded from `local-games/drift-racer` when cloned locally. It is recommended alpha; its phone controller uses a left virtual drive stick plus Boost, Fire, and Drift action buttons.
- Word Tiles can be loaded from `local-games/word-tiles` when cloned locally. It is recommended alpha, supports multiple accepted word placements per turn, and uses table-driven word challenges instead of an internal dictionary check.
- Chaos-Kommando now supports 2–6 teams with three interleaved mercenaries each. Its artillery overhaul replaces ridge maps with three coastal island arenas, generated original background/sandstone art, a persistent team-health HUD and wider tactical camera. Distance-driven steps, a rotating backflip and stronger landing squash extend the existing original marshmallow rig. All weapon families are available at spawn; guns fire direct shots, the drill rocket cuts a tunnel, blast excavation follows weapon strength, and smoke trails, dirt fragments, hit sparks, damage numbers and camera impulses distinguish attacks. Retreat begins at release and lasts three seconds; injury/timeout/skip waits for surviving units, projectiles, mines and death sequences to settle before handing off. Phones expose hop/backflip, fuse selection and End Turn. Automated rules and six-team spawn checks are included in the game repository. Balance and physical six-phone sessions remain alpha and need playtesting.
  - The concept-fidelity pass rebuilds the three maps with rock shading, ledge foliage, rooted palms, foot contact, visual smoothing and synchronized barrel/shot effects. The subsequent traversal revision expands the world to 3200×1600 and adds four freely floating, destructible rock islands with distinct polygon silhouettes: two large middle islands and two smaller upper islands. Safe starts include all three height levels. Dedicated Hook and hold-to-Pull-Up phone controls grip ceiling undersides without changing weapons; higher jumps, rope launches and collision-safe cliff mantling support vertical movement. A following camera and clickable minimap/M overview keep the larger arena navigable. Eighteen safe starts, both starting backflip directions and ceiling/rope traversal are covered by 26 focused tests. Host/phone deadlines use synchronized server time. Physical six-phone sessions and balance remain alpha.
- Schattenjagd can be loaded from `local-games/schattenjagd` when cloned locally. Its lobby also selects the per-turn time limit (20/30/45/60/90 seconds or no limit at all). It is playable alpha for 2–8 players against the server AI and 3–8 players with a human fugitive: a fixed illustrated city board has aligned night and daylight variants, selected once at round start, and carries an original deterministic three-layer transit network (taxi/bus/metro), with a shared street mesh and narrow adjacent transport lanes that use the same road bends. Each station shows only its highest transport's colour and shape (round taxi, square bus, hexagonal metro), while occupied centres use the investigator's player colour. Bus and metro connections stop at the next matching station so the visible network matches one-ticket moves. Every station has at least two different taxi neighbours, and station 6 has distinct approaches instead of a single-looking access road. Reachable destinations and their lanes remain highlighted for the active investigator. One hidden fugitive travels against a shared investigator team, only the used transport type is announced, and the fugitive surfaces on turns 3, 8, 13, 18, and 22. Illustrated tickets identify phone choices while slower taxi, bus, and metro sprites animate movement on the host. The host lobby selects whether the fugitive is a random player, a fixed seat number, or a server-side AI. All map data, artwork, naming, and rule values are original to that repo.
- Flatterfluff can be loaded from `local-games/flatterfluff` when cloned locally. It is playable alpha for 1–6 players, with timed and endless modes, server-authoritative aiming and scoring, six-shot magazines, reloads, ammunition crates, generated comic production art, dedicated effects, and a 16-bar country music profile.
- Kartentisch can be loaded from `local-games/card-table` when cloned locally. Mau-Mau, Schwimmen, Stichwette, Zahlenreihe, Lügen, Schwarzer Peter, Fischen, Herzeln, Rommé and free play support up to six people; Doppelkopf stays at four; Symboljagd supports up to 16. It is the shared foundation for card games: deck presets (French 52, French 54 with jokers, German/Skat 32, a freely defined party deck, a 108-card double deck plus a Rommé double deck with jokers, a 60-card trick-bet deck with crowns and feathers, an 80-card 1–20 deck, a 49-card Old-Maid deck, a 48-card Doppelkopf deck with every card twice, and Symboljagd decks with 57, 73 or 91 cards), a server-side table engine with draw pile, discard pile, hands, free table zones and turn order, SVG card art plus a reproducible crop script that exports 91 transparent individual Symboljagd images shared by host and phone, a DOM host table that draws piles, tricks, colour rows, seats, its own action buttons and an on-demand rules overlay, three selectable card designs, and a Symboljagd full-screen phone layout that makes each image directly tappable while the shared table stays on the host screen. Twelve rulesets ship with it: Mau-Mau, Schwimmen (31), Stichwette with bidding and trick play, Zahlenreihe with four colour rows, Lügen (bluffing onto a face-down pile, anyone may call), Schwarzer Peter (pair discarding and blind draws from a neighbour), Fischen (asking a named player for a rank, sets of four), Herzeln (trick avoidance with follow-suit, hearts and the queen of spades, shooting the moon), Doppelkopf (doubled deck, diamonds/queens/jacks/ten of hearts as trumps, hidden Re and Kontra parties), Rommé (108-card double deck, first meld at 40 points, meld extension and joker support), Symboljagd (simultaneous matching against a shared center card, configurable eight, nine or ten symbols per card with exactly one common symbol between each card pair, 5-second wrong-answer lockout with a two-second near-simultaneous grace window that checks recently replaced center cards even when the phone already sends the new challenge ID and visible hit feedback), and an open free-play mode. Each ruleset carries its own full rule text, which the host shows on a Rules button; the table itself keeps the whole screen. A lobby field adds up to five AI players: they take real seats (own colour, hand, score and an AI badge), fill the table up to six, think for about 1.2 seconds before each move and are driven through the very same rule functions a phone input goes through, so they cannot play around the rules. Every ruleset ships its own heuristic, and a generic fallback bot covers any ruleset that does not. Table stacks are drawn either as a pile (top card first, at most three visible) or as a spread that shows every card in play order, so a completed four-card trick is fully visible; the trick games keep the finished trick on the table, labelled with the player who took it, until the next one is complete. Player-colour borders in Doppelkopf, Herzeln and Stichwette retain the original card ownership throughout the completed-trick pause, even when another player wins the trick. Doppelkopf can be set to count eyes live or only reveal them at the end. The lobby only offers what the chosen ruleset actually uses — the deck picker and the hand-size stepper disappear for rulesets that fix those themselves — and each ruleset declares a minimum seat count that the table tops up with AI players, so one person alone can start a game of Doppelkopf against three bots. A new card game is one `CardRuleset` implementation; the server runtime, the host table and the phone hand stay unchanged.

Kartentisch-Runden führen nach dem Ergebnis über den vorhandenen Bereit-Knopf direkt in die nächste Runde; beim Doppelkopf rotiert der Startspieler. Die Doppelkopf-Wertung startet am Kartentisch bei null, bleibt vom Raumscore anderer Spiele getrennt, zeigt Plus/Minus pro Spieler und blendet die einzelnen Grund-, Ansage- und Sonderpunkte nacheinander ein. Der letzte Stich bleibt länger sichtbar.

Lobby/setup:

- common setup controls are rendered by the platform from `manifest.lobbySetup`;
- any game that declares `lobbySetup` now gets a focused host lobby: selecting the game replaces the catalog view with that game's own lobby (game panel, player status, setup controls, start guidance) plus a "back to menu" button, instead of keeping the game grid above the setup;
- common controller-side player setup is rendered from `manifest.playerSetup` with `choice` and `multi-select` support;
- player setup portraits can react to a selected lobby setting through `portraitPathBySetting`, allowing phones to mirror host-selected visual themes before a round starts;
- Arena Survivor uses a dedicated themed host setup lobby that shows every joined player, the selected character portrait, and a clear pending-selection state without keeping the shared game catalog visible;
- the host background-music controller can select a theme-specific Arena Survivor profile from the current room settings while retaining its shared audio unlock and crossfade behavior;
- game repos keep their own setup field declarations and server-side validation.

## Not Production-Ready Yet

Schattenjagd investigators now move one at a time in seating order, each with an individual timer. The server rejects out-of-turn moves and skips disconnected or blocked investigators. The host uses separate transport lanes, crossing casings, and active-player route/destination highlights generated from the legal move data.

- most included games are still alpha and may need rule, pacing, scoring, UI, and balancing changes;
- Magic Arena, Magic Duell, Arena Survivor, MinionsTD, Zeichnen & Erraten, Schaetzorama, Chaos-Kommando, Flatterfluff, Word Tiles, Card-Table and Drift Racer are the recommended alpha/beta set, but still need normal playtesting and refinement;
- Schaetzorama now shuffles ranking items and assignment terms once per round, keeps the final paid copy preview visible at zero remaining jokers, and uses direct question/player choices on the phone. Scores and solutions are host-only; every round ends with animated overall rank changes (ties share ranks). Each category reveal now compares every player's submitted answer with the solution: numeric deviations, individual ranking positions, and each assignment, including missing and copied answers. The reveal window is 50 seconds to allow time to read these comparisons. Music uses 64-bar arrangements at 100/104 BPM with a quieter reveal mix. Its interface is bilingual, but most legacy question texts still fall back to German in English rooms;
- persistent storage is not wired for production use;
- the public Render deployment is suitable for testing, but free-instance cold starts and ephemeral in-memory rooms remain production limitations;
- no formal end-to-end test suite exists yet;
- controller bundles can be split further;
- several games need deeper playtesting and balancing;
- Firefox phone controllers can sometimes show controller issues around fullscreen behavior, reconnect/session handling, or touch input timing;
- asset and word-list rights need review before any store release.

## Good Next Contributions

- add E2E smoke tests for join, reconnect, round start, and round end;
- expand AI browser-check recipes around the generic virtual controller helper;
- improve persistence and restore behavior;
- split controller code by game;
- add more incremental host rendering paths;
- improve docs for each game;
- improve balancing, round pacing, scoring clarity, and player feedback for alpha games;

- Card Table: Stichwette now uses an original arcane SVG deck on host and controller, four suits numbered 1–13 plus four wizards and fools. Dealer/first bidder rotate each deal; a full-deck finale reports shared series winners and Ready restarts at one card with fresh series scores. Zahlenreihe follows the classic player-dependent deal, opening-eleven priority, up-to-three single draws and remaining-card penalty scoring.

- Card Table now includes Rommé: a 108-card double deck with four jokers, 13-card deals for 2–6 players, 40-point initial melding, later table extensions, stock recycling, a Rommé bot, and cumulative deadwood scoring.
## Optional portable hotspot launcher (2026-10-07)

A separate Windows test launcher adds an optional English network setup dialog with editable Wi-Fi name/password and a Wi-Fi connection QR code in the running window. It starts Windows Mobile hotspot before the server, uses the hotspot adapter's IPv4 address for game links, displays Windows' connected-device limit, and stops only its own hotspot on normal shutdown while restoring its prior configuration. Existing hotspots are not reconfigured. The known-good launcher remains available unchanged. Windows adapter support, sharing capability and phone/firewall connectivity remain device-specific. The hotspot helper was checked at 192.168.137.1 (8-device limit), including existing-hotspot protection and cleanup. Unsigned EXE acceptance remains dependent on Windows application control.

### Experimental offline Wi-Fi mode (2026-10-09)

Both hotspot launcher builds now offer an English **Keep laptop awake while playing (screen stays on)** checkbox, enabled by default. A session-scoped `SetThreadExecutionState` request prevents automatic system/display idle sleep; cleanup restores the previous state on the same UI thread. It works independently of hotspot selection and makes no permanent power-plan changes. It cannot prevent explicit sleep/lid-close behavior or guarantee phone Wi-Fi stability.

The launcher now prefills an editable four-character room code, remembers it in a writable package directory, and opens the host with that code on every click. The local server creates only its configured missing primary room through this route; subsequent host opens preserve players and game state. The running window shows Wi-Fi QR left (only for an enabled hotspot), information/buttons and a clickable controller link in the middle, and controller QR right. Both controller entry points include the selected room code. Restarting the server still clears game state.

`--offline-hotspot-launcher` adds a separate selectable Wi-Fi Direct legacy access point mode, with no upstream connection or internet sharing required. The existing `--hotspot-launcher` remains available without this selector. The helper owns the publisher for the session, stops it when the launcher pipe closes, validates newly assigned IPv4 addressing, and keeps Wi-Fi credentials off command lines. Mobile hotspot conflicts and unsupported adapter/driver errors are reported. End-to-end phone connections with the laptop disconnected from upstream Wi-Fi remain unverified; keep this experimental package separate from the previous launcher.
