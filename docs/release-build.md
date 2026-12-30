# Open Party Lab – Portable Windows Build

1. Extract the complete ZIP archive to a normal folder or copy it directly onto a USB stick.
2. Double-click `Open-Party-Lab.exe`.
3. In the network setup dialog, keep your existing LAN/Wi-Fi (default) or enable **Create Wi-Fi hotspot**, confirm the 4-character **Room code** and **Keep laptop awake**, and click **Start game**.
4. The shared host screen opens automatically in your browser.
5. Players join the Wi-Fi (when hotspot mode is active) and scan the game QR code on the host screen or in the launcher window.
6. Keep the small launcher window open while playing. Click **Stop** or close it to stop the server (and hotspot, if started). Closing only the browser keeps the server running.

The portable build contains the bundled server, host, controller, all game repositories, and its own Node.js runtime. Node.js and npm do not need to be installed.

## USB-Ready Unified Launcher Features

`scripts/release/Launcher.cs` now unifies the standard launcher, Windows Mobile Hotspot mode, and experimental Offline Wi-Fi Direct mode into a single DPI-aware Windows executable (`DE`/`EN` automatically chosen from the Windows UI language):

- **USB-safe startup & logging**: waits up to 30 seconds (with a progress dialog after ~1 s) for slow USB sticks and antivirus cold scans. Logs are written to `%TEMP%\Open-Party-Lab\open-party-lab.log` (truncated above 2 MB) so read-only or slow USB drives never stall or crash the launcher; Wi-Fi passwords are never logged.
- **Smart network adapter picker**: detects active private IPv4 adapters, deprioritizes virtual/VPN adapters (`WSL`, `Hyper-V`, `VirtualBox`, `VMware`, `Docker`, `Tailscale`, `WireGuard`, `ZeroTier`, etc.), prefers physical Wi-Fi, and lets you select the exact interface in the setup dialog.
- **Windows Firewall check & one-click rule**: checks for an allow rule for `runtime\node.exe` and offers an optional **Allow in Firewall (Admin)** button (explicit UAC prompt only on click).
- **Keep laptop awake & persistent room code**: prevents automatic sleep/display idle-off while playing (restored on exit) and remembers the 4-character room code in `room-code.txt` when the directory is writable.
- **Hotspot modes & TV/Beamer Wi-Fi QR**:
  - **Windows Mobile hotspot**: shares an existing internet connection with selectable **Band** (`Auto`, `2.4 GHz`, `5 GHz`). Reports Windows' device limit and restores the prior hotspot configuration on clean exit.
  - **Offline local Wi-Fi (Wi-Fi Direct)**: starts a standalone local access point without requiring internet. Includes phone hints ("No internet — stay connected") and stops automatically when the launcher exits or its pipe closes.
  - When a hotspot is active, the launcher passes the credentials to the local server so the **Host TV/Beamer lobby** can display a switchable **1. Wi-Fi / 2. Game** QR card and a side-by-side large QR modal via the local-only `/local/hotspot` endpoint (disabled in hosted mode and restricted to local host addresses, with no wildcard CORS header).
- **Port fallback**: tries port 3000 first, then the first available port through 3099.
- **CLI flags**: `--check` (headless server start/stop check), `--hotspot-check` (read-only capability check), and `--hotspot-smoke`.

Use Windows 10/11 on an x64 PC with a current browser. Share the complete ZIP, not just the EXE. After extraction, the bundled games run locally; downloading dependencies on the receiving PC is unnecessary. Individual games using online services still need an internet connection. Local rooms have no 60-minute lifetime limit. Rooms and scores live in memory and are cleared when you stop the program. Rooms without a host or connected players are still cleaned up after ten minutes of inactivity. The hosted server retains its one-hour lifetime and extension controls.

Windows may show a SmartScreen warning because this community build is not code-signed. You can inspect the Apache-2.0 source at https://github.com/Hartwich/Open-Party-Lab before running it.

If startup fails, use **Open log** (or check `%TEMP%\Open-Party-Lab\open-party-lab.log`). At least one port between 3000 and 3099 must be available, and Windows Firewall must allow private-network access so phones can connect.

## Build from source

On Windows x64 with Node.js and npm installed:

```powershell
npm ci
npm run games:clone-all
npm run typecheck
npm run release:windows
```

`release:windows` rebuilds the platform with `/controller/` asset paths and same-origin connections, verifies that every known game was included, optimizes the portable package for USB sticks, compiles the unified launcher, copies runtime and dependency licenses, and smoke-tests an isolated copy outside the source checkout:

- **Single-file bundled server**: bundles `apps/server`, all 4 `@open-party-lab/*` platform packages, and all 23 game server modules into `app/server/main.js` via `esbuild` (eliminating `app/packages/` and thousands of `.js`/`.map`/`.d.ts` files). Only `socket.io` and `qrcode` remain in `app/node_modules/`.
- **Shared web asset deduplication**: moves byte-identical files shared by `app/web/host` and `app/web/controller` (outside `index.html`, `manifest.webmanifest`, and `assets/`) into `app/web/shared/`, served transparently by the built-in HTTP server.
- **Built-in HTTP compression & caching**: serves Brotli/Gzip responses with a bounded 64 MB LRU RAM cache, accurate MIME types (`.glb`, `.gltf`, `.webmanifest`, audio, `.wasm`), `immutable` caching only for Vite-hashed `assets/`, weak `ETag`/`304` for unhashed public files, and proper `404` for missing asset extensions.
- **Output files**:
  - `artifacts/Open-Party-Lab-windows-x64/` — extracted portable program
  - `artifacts/Open-Party-Lab-windows-x64.zip` — file to share
  - `artifacts/Open-Party-Lab-windows-x64.zip.sha256` — SHA-256 checksum

`--hotspot-launcher` and `--offline-hotspot-launcher` are retained as backward-compatible no-op aliases because the unified launcher now includes all modes by default.

`release.json` records the build time, Node.js version, platform/game revisions, included game IDs, server bundling and web deduplication stats, launcher checksum, and whether the launcher binary was retained. The packaging check covers server startup, gzip compression, MIME types (`.glb`, `.webmanifest`), shared asset serving, `404` handling, `/local/hotspot` security/payload, host/controller entry assets, room creation/reopening without local expiry, Wi-Fi/controller QR PNG generation, and the complete external-game catalog. Physical phone connections, firewall prompts, hotspot driver support, and gameplay on another PC still require device testing.

The launcher can also be checked without opening a browser with `Open-Party-Lab.exe --check`; it starts its own server on the selected free port, waits for health, stops it and returns an exit code. After building, `node scripts/check-room-lifetime.mjs` checks local unlimited lifetimes, hosted expiry/extension, and inactive-room cleanup with a simulated clock.

To retain an existing verified launcher binary while rebuilding the platform (when its adjacent `Launcher.cs` matches `scripts/release/Launcher.cs`), use:

```powershell
npm run release:windows -- artifacts/Open-Party-Lab-windows-x64-current --launcher-from <path-to-previous-Open-Party-Lab.exe>
```
