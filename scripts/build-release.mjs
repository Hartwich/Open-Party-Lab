#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
let outputArgument;
let launcherArgument;
let hotspotLauncher = true;
let offlineHotspotLauncher = true;
const argumentsList = process.argv.slice(2);
for (let index = 0; index < argumentsList.length; index++) {
  const argument = argumentsList[index];
  if (argument === "--offline-hotspot-launcher") {
    hotspotLauncher = true;
    offlineHotspotLauncher = true;
  } else if (argument === "--hotspot-launcher") {
    hotspotLauncher = true;
  } else if (argument === "--launcher-from" && !launcherArgument && argumentsList[index + 1]) {
    launcherArgument = argumentsList[++index];
  } else if (!argument.startsWith("-") && !outputArgument) {
    outputArgument = argument;
  } else {
    throw new Error(`Unexpected release argument: ${argument}`);
  }
}
const outputRoot = path.resolve(projectRoot, outputArgument ?? "artifacts/Open-Party-Lab-windows-x64");
const retainedLauncher = launcherArgument ? path.resolve(projectRoot, launcherArgument) : null;
const appRoot = path.join(outputRoot, "app");
const knownGames = JSON.parse(await readFile(path.join(projectRoot, "config", "known-games.json"), "utf8"));
const platformPackages = ["game-core", "protocol", "ui-kit", "utils"];
const artifactsRoot = path.join(projectRoot, "artifacts");
const relativeOutput = path.relative(artifactsRoot, outputRoot);
if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("release:windows requires Windows x64 and an x64 Node.js runtime.");
}
if (!relativeOutput || relativeOutput.startsWith("..") || path.isAbsolute(relativeOutput)) {
  throw new Error("The release output must be a subdirectory of artifacts/.");
}
for (let directory = outputRoot; directory !== projectRoot; directory = path.dirname(directory)) {
  if (existsSync(directory) && (await lstat(directory)).isSymbolicLink()) {
    throw new Error(`Refusing to replace release output through a link: ${directory}`);
  }
}
const launcherSource = path.join(projectRoot, "scripts", "release", "Launcher.cs");
if (retainedLauncher) {
  const relativeLauncher = path.relative(outputRoot, retainedLauncher);
  if (!relativeLauncher.startsWith("..") && !path.isAbsolute(relativeLauncher)) {
    throw new Error("The retained launcher must be outside the release output being replaced.");
  }
  const normalizeSource = (source) => source.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").trim();
  const sourceSnapshot = path.join(path.dirname(retainedLauncher), "Launcher.cs");
  if (normalizeSource(await readFile(sourceSnapshot, "utf8")) !== normalizeSource(await readFile(launcherSource, "utf8"))) {
    throw new Error("The retained launcher's adjacent Launcher.cs does not match the active launcher source.");
  }
  await readFile(retainedLauncher);
}
const gameSources = knownGames.map((game) => {
  const sourceRoot = [game.defaultLocalPath, ...(game.alternateLocalPaths ?? [])]
    .map((directory) => path.resolve(projectRoot, directory))
    .find((directory) => existsSync(path.join(directory, "package.json")));
  if (!sourceRoot) throw new Error(`Missing game ${game.id}. Run npm run games:clone-all first.`);
  return { ...game, sourceRoot };
});

function run(command, args, cwd = projectRoot) {
  if (process.platform === "win32" && command === "npm") {
    return run("cmd.exe", ["/d", "/s", "/c", ["npm", ...args].join(" ")], cwd);
  }

  const result = spawnSync(command, args, {
    cwd, stdio: "inherit", shell: false,
    env: { ...process.env, OPEN_PARTY_LAB_RELEASE_BUILD: "1", VITE_OPEN_PARTY_LAB_HOSTED: "0" }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

async function copyLicenseFiles(sourceRoot, targetRoot) {
  for (const file of ["LICENSE", "LICENSE.md", "LICENSE.txt", "NOTICE", "NOTICE.md"]) {
    const candidate = path.join(sourceRoot, file);
    if (existsSync(candidate)) {
      await mkdir(targetRoot, { recursive: true });
      await cp(candidate, path.join(targetRoot, file));
    }
  }
}

// Include notices for browser libraries too: their code is compiled into the web assets.
async function copyDependencyLicenses(dependencyRoot, noticeRoot) {
  for (const entry of await readdir(dependencyRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const source = path.join(dependencyRoot, entry.name);
    const target = path.join(noticeRoot, entry.name);
    if (entry.name.startsWith("@")) {
      await copyDependencyLicenses(source, target);
      continue;
    }
    for (const file of await readdir(source)) {
      if (/^(licen[cs]e|notice|copying)(?:$|[.-])/i.test(file)) {
        await mkdir(target, { recursive: true });
        await cp(path.join(source, file), path.join(target, file), { recursive: true });
      }
    }
    if (existsSync(path.join(source, "node_modules"))) {
      await copyDependencyLicenses(path.join(source, "node_modules"), path.join(target, "node_modules"));
    }
  }
}

async function hashFile(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

async function removeEmptyDirs(directory, rootDirectory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    await removeEmptyDirs(path.join(directory, entry.name), rootDirectory);
  }
  if (directory !== rootDirectory) {
    const remaining = await readdir(directory);
    if (remaining.length === 0) await rm(directory, { recursive: true, force: true });
  }
}

async function deduplicateSharedWebAssets(webRoot) {
  const hostRoot = path.join(webRoot, "host");
  const controllerRoot = path.join(webRoot, "controller");
  const sharedRoot = path.join(webRoot, "shared");
  let files = 0;
  let bytes = 0;

  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const controllerFile = path.join(directory, entry.name);
      const relativePath = path.relative(controllerRoot, controllerFile);
      const normalizedRel = relativePath.replaceAll("\\", "/");
      if (normalizedRel === "index.html" || normalizedRel === "manifest.webmanifest" || normalizedRel === "assets" || normalizedRel.startsWith("assets/")) {
        continue;
      }
      if (entry.isDirectory()) {
        await walk(controllerFile);
        continue;
      }
      const hostFile = path.join(hostRoot, relativePath);
      if (!existsSync(hostFile)) continue;
      const [controllerStat, hostStat] = await Promise.all([stat(controllerFile), stat(hostFile)]);
      if (!hostStat.isFile() || controllerStat.size !== hostStat.size) continue;
      const [controllerHash, hostHash] = await Promise.all([hashFile(controllerFile), hashFile(hostFile)]);
      if (controllerHash !== hostHash) continue;

      const sharedFile = path.join(sharedRoot, relativePath);
      await mkdir(path.dirname(sharedFile), { recursive: true });
      await cp(controllerFile, sharedFile);
      await rm(controllerFile, { force: true });
      await rm(hostFile, { force: true });
      files += 1;
      bytes += controllerStat.size;
    }
  }

  await walk(controllerRoot);
  await removeEmptyDirs(hostRoot, hostRoot);
  await removeEmptyDirs(controllerRoot, controllerRoot);
  return { files, bytes };
}

// Always rebuild with /controller/ as the controller base, even after a dev or hosted build.
run("npm", ["run", "build"]);
for (const registry of [
  "apps/server/src/game-engine/.generated/externalGames.ts",
  "apps/host/src/games/.generated/externalGames.ts",
  "apps/controller/src/controller-ui/games/.generated/externalGames.ts"
]) {
  const source = await readFile(path.join(projectRoot, registry), "utf8");
  for (const game of knownGames) {
    if (!source.includes(`"${game.package}/`)) {
      throw new Error(`${game.id} was skipped during the build (${registry}). Release aborted.`);
    }
  }
}

await rm(outputRoot, { recursive: true, force: true });
await mkdir(path.join(appRoot, "server"), { recursive: true });

// Bundle server, platform packages, and all 23 game server modules into a single fast-loading file for USB sticks.
await esbuild({
  entryPoints: [path.join(projectRoot, "apps", "server", "dist", "main.js")],
  outfile: path.join(appRoot, "server", "main.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  minify: false,
  sourcemap: false,
  external: ["socket.io", "qrcode"],
  banner: {
    js: 'import { createRequire as __oplCreateRequire } from "node:module"; const require = __oplCreateRequire(import.meta.url);'
  }
});

await cp(path.join(projectRoot, "apps", "host", "dist"), path.join(appRoot, "web", "host"), { recursive: true });
await cp(path.join(projectRoot, "apps", "controller", "dist"), path.join(appRoot, "web", "controller"), { recursive: true });
const deduplicated = await deduplicateSharedWebAssets(path.join(appRoot, "web"));
console.log(`Deduplicated ${deduplicated.files} shared web assets (${(deduplicated.bytes / (1024 * 1024)).toFixed(2)} MB saved).`);

const dependencies = {
  "socket.io": JSON.parse(await readFile(path.join(projectRoot, "node_modules/socket.io/package.json"), "utf8")).version,
  "qrcode": JSON.parse(await readFile(path.join(projectRoot, "node_modules/qrcode/package.json"), "utf8")).version
};

await writeFile(path.join(appRoot, "package.json"), JSON.stringify({
  name: "open-party-lab-portable",
  version: "0.1.0",
  private: true,
  type: "module",
  dependencies
}, null, 2) + "\n");

run("npm", [
  "install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"
], appRoot);

await mkdir(path.join(outputRoot, "runtime"), { recursive: true });
await cp(process.execPath, path.join(outputRoot, "runtime", process.platform === "win32" ? "node.exe" : "node"));
await cp(path.join(projectRoot, "LICENSE"), path.join(outputRoot, "LICENSE.txt"));
await cp(path.join(projectRoot, "NOTICE.md"), path.join(outputRoot, "NOTICE.md"));
await copyDependencyLicenses(path.join(projectRoot, "node_modules"), path.join(outputRoot, "licenses", "npm"));
for (const packageName of platformPackages) {
  await copyLicenseFiles(
    path.join(projectRoot, "packages", packageName),
    path.join(outputRoot, "licenses", "open-party-lab", packageName)
  );
}
for (const game of gameSources) {
  await copyLicenseFiles(
    game.sourceRoot,
    path.join(outputRoot, "licenses", "open-party-lab", "games", game.id)
  );
}
await cp(path.join(projectRoot, "docs", "release-build.md"), path.join(outputRoot, "README.md"));

const localNodeLicense = path.join(path.dirname(process.execPath), "LICENSE");
let nodeLicenseText = null;
if (existsSync(localNodeLicense)) {
  nodeLicenseText = await readFile(localNodeLicense, "utf8");
} else {
  try {
    const nodeLicense = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`, {
      signal: AbortSignal.timeout(8000)
    });
    if (nodeLicense.ok) nodeLicenseText = await nodeLicense.text();
  } catch {
    // Handled below.
  }
}
if (!nodeLicenseText) {
  throw new Error(`Could not locate Node.js LICENSE locally (${localNodeLicense}) or fetch it from GitHub.`);
}
await writeFile(path.join(outputRoot, "runtime", "LICENSE.txt"), nodeLicenseText);

if (process.platform === "win32") {
  const launcherTarget = path.join(outputRoot, "Open-Party-Lab.exe");
  if (retainedLauncher) {
    await cp(retainedLauncher, launcherTarget);
  } else {
    const command = `$ErrorActionPreference = 'Stop'; Add-Type -Path '${launcherSource.replaceAll("'", "''")}' -ReferencedAssemblies System.Windows.Forms,System.Drawing,System.Web.Extensions -OutputAssembly '${launcherTarget.replaceAll("'", "''")}' -OutputType WindowsApplication`;
    run("powershell.exe", ["-NoProfile", "-Command", command]);
  }
}
await cp(launcherSource, path.join(outputRoot, "Launcher.cs"));
await cp(path.join(scriptDir, "release", "hotspot.ps1"), path.join(outputRoot, "hotspot.ps1"));
await cp(path.join(scriptDir, "release", "offline-hotspot.ps1"), path.join(outputRoot, "offline-hotspot.ps1"));
await cp(path.join(scriptDir, "release", "wifi-qr.mjs"), path.join(outputRoot, "wifi-qr.mjs"));

const launcherSha256 = await hashFile(path.join(outputRoot, "Open-Party-Lab.exe"));
const revision = (directory) => {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd: directory, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
};
await writeFile(path.join(outputRoot, "release.json"), JSON.stringify({
  version: JSON.parse(await readFile(path.join(projectRoot, "package.json"), "utf8")).version,
  builtAt: new Date().toISOString(),
  platform: "win32", arch: "x64", node: process.version,
  games: knownGames.map((game) => game.id),
  platformRevision: revision(projectRoot),
  gameRevisions: Object.fromEntries(gameSources.map((game) => [game.id, revision(game.sourceRoot)])),
  bundledServer: true,
  sharedWebAssetsDeduplicated: deduplicated,
  launcher: {
    unified: true,
    reusedBinary: Boolean(retainedLauncher),
    hotspot: hotspotLauncher,
    offlineHotspot: offlineHotspotLauncher,
    sha256: launcherSha256
  },
  localRoomLifetime: "unlimited"
}, null, 2) + "\n");

run(process.execPath, [path.join(scriptDir, "release", "smoke-portable.mjs"), outputRoot]);
const zipPath = `${outputRoot}.zip`;
await rm(zipPath, { force: true });
const quotePs = (value) => `'${value.replaceAll("'", "''")}'`;
run("powershell.exe", ["-NoProfile", "-Command",
  `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory(${quotePs(outputRoot)}, ${quotePs(zipPath)})`
]);
const zipHash = await hashFile(zipPath);
await writeFile(`${zipPath}.sha256`, `${zipHash}  ${path.basename(zipPath)}\n`);
console.log(`Portable release ready: ${zipPath}`);
