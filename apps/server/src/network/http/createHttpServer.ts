import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import type { PerfLogPayload } from "@open-party-lab/game-core";
import type { AppEnv } from "../../core/config/env.js";
import { serverPerfRegistry } from "../../core/perf/serverPerfRegistry.js";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type"
} as const;

const contentTypes: Record<string, string> = {
  ".bin": "application/octet-stream",
  ".css": "text/css; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".wav": "audio/wav",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

const MAX_CACHE_TOTAL_BYTES = 64 * 1024 * 1024;
const MAX_CACHE_FILE_BYTES = 8 * 1024 * 1024;
const MIN_COMPRESS_BYTES = 1024;

interface StaticAssetCacheEntry {
  filePath: string;
  ext: string;
  contentType: string;
  etag: string;
  size: number;
  mtimeMs: number;
  compressible: boolean;
  body: Buffer;
  gzip?: Buffer | null;
  br?: Buffer | null;
  totalBytes: number;
}

class StaticAssetCache {
  private readonly entries = new Map<string, StaticAssetCacheEntry>();
  private totalBytes = 0;

  get(filePath: string): StaticAssetCacheEntry | undefined {
    const entry = this.entries.get(filePath);
    if (!entry) {
      return undefined;
    }

    this.entries.delete(filePath);
    this.entries.set(filePath, entry);
    return entry;
  }

  set(entry: StaticAssetCacheEntry): void {
    const existing = this.entries.get(entry.filePath);
    if (existing) {
      this.entries.delete(entry.filePath);
      this.totalBytes -= existing.totalBytes;
    }

    this.entries.set(entry.filePath, entry);
    this.totalBytes += entry.totalBytes;
    this.evictIfNeeded();
  }

  addVariantBytes(bytes: number): void {
    this.totalBytes += bytes;
    this.evictIfNeeded();
  }

  private evictIfNeeded(): void {
    while (this.totalBytes > MAX_CACHE_TOTAL_BYTES) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }

      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) {
        this.totalBytes -= oldest.totalBytes;
      }
    }
  }
}

function isCompressibleContentType(contentType: string): boolean {
  return (
    contentType.startsWith("text/") ||
    contentType.includes("javascript") ||
    contentType.includes("json") ||
    contentType.includes("svg+xml") ||
    contentType.includes("gltf") ||
    contentType.includes("wasm") ||
    contentType.includes("manifest+json")
  );
}

function resolveSafePath(root: string, requestedPath: string): string | null {
  const candidate = resolve(root, requestedPath);
  const rel = relative(root, candidate);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    return null;
  }
  return candidate;
}

function getCacheControl(surfacePath: string, ext: string): string {
  if (ext === ".html" || ext === ".webmanifest") {
    return "no-cache";
  }

  if (surfacePath.startsWith("assets/")) {
    return "public, max-age=31536000, immutable";
  }

  return "public, max-age=3600, must-revalidate";
}

function buildEtag(stats: Stats): string {
  return `W/"${stats.size}-${Math.floor(stats.mtimeMs)}"`;
}

function matchesIfNoneMatch(header: string | string[] | undefined, etag: string): boolean {
  if (!header) {
    return false;
  }

  const raw = Array.isArray(header) ? header.join(",") : header;
  const targetOpaque = etag.startsWith("W/") ? etag.slice(2) : etag;

  for (const part of raw.split(",")) {
    const token = part.trim();
    if (!token) {
      continue;
    }
    if (token === "*" || token === etag) {
      return true;
    }
    const tokenOpaque = token.startsWith("W/") ? token.slice(2) : token;
    if (tokenOpaque === targetOpaque) {
      return true;
    }
  }

  return false;
}

function acceptsEncoding(acceptEncoding: string, encoding: string): boolean {
  for (const part of acceptEncoding.split(",")) {
    const [rawName, ...params] = part.trim().split(";");
    if (rawName?.trim() !== encoding) {
      continue;
    }

    const qParam = params.find((param) => param.trim().startsWith("q="));
    if (qParam) {
      const q = Number(qParam.trim().slice(2));
      if (!Number.isFinite(q) || q <= 0) {
        return false;
      }
    }

    return true;
  }

  return false;
}

function selectResponseBody(
  entry: StaticAssetCacheEntry,
  acceptEncodingHeader: string | string[] | undefined,
  cache: StaticAssetCache,
  isCached: boolean
): { body: Buffer; encoding?: "br" | "gzip" } {
  if (!entry.compressible || entry.body.length < MIN_COMPRESS_BYTES || entry.body.length > MAX_CACHE_FILE_BYTES) {
    return { body: entry.body };
  }

  const acceptEncoding = (
    Array.isArray(acceptEncodingHeader)
      ? acceptEncodingHeader.join(",")
      : acceptEncodingHeader ?? ""
  ).toLowerCase();

  if (acceptsEncoding(acceptEncoding, "br")) {
    if (entry.br === undefined) {
      const compressed = brotliCompressSync(entry.body, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 }
      });
      if (compressed.length < entry.body.length) {
        entry.br = compressed;
        entry.totalBytes += compressed.length;
        if (isCached) {
          cache.addVariantBytes(compressed.length);
        }
      } else {
        entry.br = null;
      }
    }

    if (entry.br) {
      return { body: entry.br, encoding: "br" };
    }
  }

  if (acceptsEncoding(acceptEncoding, "gzip")) {
    if (entry.gzip === undefined) {
      const compressed = gzipSync(entry.body, { level: 6 });
      if (compressed.length < entry.body.length) {
        entry.gzip = compressed;
        entry.totalBytes += compressed.length;
        if (isCached) {
          cache.addVariantBytes(compressed.length);
        }
      } else {
        entry.gzip = null;
      }
    }

    if (entry.gzip) {
      return { body: entry.gzip, encoding: "gzip" };
    }
  }

  return { body: entry.body };
}

function sendAssetEntry(
  entry: StaticAssetCacheEntry,
  surfacePath: string,
  request: IncomingMessage,
  response: ServerResponse,
  cache: StaticAssetCache,
  isCached: boolean
): true {
  const cacheControl = getCacheControl(surfacePath, entry.ext);

  if (matchesIfNoneMatch(request.headers["if-none-match"], entry.etag)) {
    const headers: Record<string, string> = {
      "cache-control": cacheControl,
      etag: entry.etag
    };
    if (entry.compressible) {
      headers.vary = "Accept-Encoding";
    }
    response.writeHead(304, headers);
    response.end();
    return true;
  }

  const selected = selectResponseBody(entry, request.headers["accept-encoding"], cache, isCached);
  const headers: Record<string, string> = {
    "cache-control": cacheControl,
    "content-length": String(selected.body.length),
    "content-type": entry.contentType,
    etag: entry.etag
  };
  if (entry.compressible) {
    headers.vary = "Accept-Encoding";
  }
  if (selected.encoding) {
    headers["content-encoding"] = selected.encoding;
  }

  response.writeHead(200, headers);
  response.end(request.method === "HEAD" ? undefined : selected.body);
  return true;
}

async function tryStatFile(filePath: string): Promise<Stats | null> {
  try {
    const stats = await stat(filePath);
    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

async function serveWebAsset(
  webRoot: string,
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  cache: StaticAssetCache
): Promise<boolean> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return false;
  }

  const isProduction = process.env.NODE_ENV === "production";
  const isController = pathname === "/controller" || pathname.startsWith("/controller/");
  const surface = isController ? "controller" : "host";
  const surfacePath = isController ? pathname.replace(/^\/controller\/?/, "") : pathname.slice(1);
  const requestedPath = surfacePath || "index.html";
  const surfaceRoot = resolve(webRoot, surface);
  const sharedRoot = resolve(webRoot, "shared");

  const surfaceCandidate = resolveSafePath(surfaceRoot, requestedPath);
  if (!surfaceCandidate) {
    return false;
  }

  const sharedCandidate = surfacePath ? resolveSafePath(sharedRoot, requestedPath) : null;
  if (surfacePath && !sharedCandidate) {
    return false;
  }

  // In production, skip stat() completely on cached hits to avoid disk I/O.
  if (isProduction) {
    const cachedSurface = cache.get(surfaceCandidate);
    if (cachedSurface) {
      return sendAssetEntry(cachedSurface, surfacePath, request, response, cache, true);
    }

    if (sharedCandidate) {
      const cachedShared = cache.get(sharedCandidate);
      if (cachedShared) {
        return sendAssetEntry(cachedShared, surfacePath, request, response, cache, true);
      }
    }
  }

  let resolvedFilePath: string | null = null;
  let fileStats: Stats | null = await tryStatFile(surfaceCandidate);

  if (fileStats) {
    resolvedFilePath = surfaceCandidate;
  } else if (sharedCandidate) {
    fileStats = await tryStatFile(sharedCandidate);
    if (fileStats) {
      resolvedFilePath = sharedCandidate;
    }
  }

  if (!resolvedFilePath) {
    const requestedExt = extname(requestedPath).toLowerCase();
    if (requestedExt !== "" && requestedExt !== ".html") {
      return false;
    }

    const indexPath = resolve(surfaceRoot, "index.html");
    if (isProduction) {
      const cachedIndex = cache.get(indexPath);
      if (cachedIndex) {
        return sendAssetEntry(cachedIndex, "index.html", request, response, cache, true);
      }
    }

    fileStats = await tryStatFile(indexPath);
    if (!fileStats) {
      return false;
    }
    resolvedFilePath = indexPath;
  }

  if (!fileStats) {
    return false;
  }

  const cached = cache.get(resolvedFilePath);
  if (cached && cached.size === fileStats.size && cached.mtimeMs === fileStats.mtimeMs) {
    return sendAssetEntry(cached, surfacePath, request, response, cache, true);
  }

  try {
    const body = await readFile(resolvedFilePath);
    const ext = extname(resolvedFilePath).toLowerCase();
    const contentType = contentTypes[ext] ?? "application/octet-stream";
    const entry: StaticAssetCacheEntry = {
      filePath: resolvedFilePath,
      ext,
      contentType,
      etag: buildEtag(fileStats),
      size: fileStats.size,
      mtimeMs: fileStats.mtimeMs,
      compressible: isCompressibleContentType(contentType),
      body,
      totalBytes: body.length
    };

    const isCacheable = body.length <= MAX_CACHE_FILE_BYTES;
    if (isCacheable) {
      cache.set(entry);
    }

    return sendAssetEntry(entry, surfacePath, request, response, cache, isCacheable);
  } catch {
    return false;
  }
}

function normalizeIpAddress(address: string): string {
  const trimmed = address.trim().toLowerCase();
  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}

function isLocalHostAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) {
    return false;
  }

  const normalized = normalizeIpAddress(remoteAddress);
  if (normalized === "127.0.0.1" || normalized === "::1") {
    return true;
  }

  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (normalizeIpAddress(entry.address) === normalized) {
        return true;
      }
    }
  }

  return false;
}

function writeJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  response.writeHead(statusCode, {
    ...corsHeaders,
    "content-type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

function writePrivateJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  response.writeHead(statusCode, {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;

    if (totalBytes > 2_000_000) {
      throw new Error("payload_too_large");
    }

    chunks.push(buffer);
  }

  const body = Buffer.concat(chunks).toString("utf-8");
  return body.length > 0 ? JSON.parse(body) : {};
}

function sanitizeFilePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "unknown";
}

async function handlePerfLogRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const payload = (await readJsonBody(request)) as PerfLogPayload;
    const sourceKind =
      payload.sourceKind === "host" || payload.sourceKind === "controller" || payload.sourceKind === "server"
        ? payload.sourceKind
        : "host";
    const scope = sanitizeFilePart(
      typeof payload.sceneKey === "string"
        ? payload.sceneKey
        : typeof payload.routeKey === "string"
          ? payload.routeKey
          : sourceKind
    );
    const gameId = sanitizeFilePart(typeof payload.gameId === "string" ? payload.gameId : "unknown-game");
    const mapId = sanitizeFilePart(typeof payload.mapId === "string" ? payload.mapId : "unknown-map");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const directory = join(process.cwd(), "Temp", "perf-logs");
    const fileName = `${stamp}-${sourceKind}-${gameId}-${scope}-${mapId}-${randomUUID().slice(0, 8)}.json`;
    const filePath = join(directory, fileName);
    const enrichedPayload: PerfLogPayload = {
      ...payload,
      sourceKind,
      serverSnapshots: serverPerfRegistry.listSnapshots()
    };

    await mkdir(directory, { recursive: true });
    await writeFile(filePath, JSON.stringify(enrichedPayload, null, 2), "utf-8");

    writeJson(response, 201, {
      ok: true,
      file: `Temp/perf-logs/${fileName}`
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      writeJson(response, 400, { ok: false, error: "Ungueltiges JSON." });
      return;
    }

    if (error instanceof Error && error.message === "payload_too_large") {
      writeJson(response, 413, { ok: false, error: "Log-Datei ist zu gross." });
      return;
    }

    writeJson(response, 500, { ok: false, error: "Perf-Log konnte nicht gespeichert werden." });
  }
}

export interface HttpServerOptions {
  resolvePlayerAvatar?: (roomCode: string, playerId: string) => Buffer | null;
}

const avatarRoutePattern = /^\/rooms\/([A-Z0-9]{4})\/avatars\/([^/]+)$/i;

export function createHttpServer(env: AppEnv, options: HttpServerOptions = {}): HttpServer {
  const staticAssetCache = new StaticAssetCache();

  return createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");

    const avatarMatch = avatarRoutePattern.exec(url.pathname);
    if (avatarMatch && (request.method === "GET" || request.method === "HEAD") && options.resolvePlayerAvatar) {
      const bytes = options.resolvePlayerAvatar(avatarMatch[1].toUpperCase(), decodeURIComponent(avatarMatch[2]));
      if (!bytes) {
        writeJson(response, 404, { status: "not_found" });
        return;
      }
      response.writeHead(200, {
        ...corsHeaders,
        "cache-control": "public, max-age=31536000, immutable",
        "content-length": String(bytes.length),
        "content-type": "image/jpeg"
      });
      response.end(request.method === "HEAD" ? undefined : bytes);
      return;
    }

    if (url.pathname === "/local/hotspot") {
      if (
        request.method === "GET" &&
        !env.hostedMode &&
        env.hotspot !== null &&
        isLocalHostAddress(request.socket.remoteAddress)
      ) {
        writePrivateJson(response, 200, { ok: true, hotspot: env.hotspot });
        return;
      }

      writePrivateJson(response, 404, { status: "not_found" });
      return;
    }

    if (request.method === "OPTIONS") {
      response.writeHead(204, corsHeaders);
      response.end();
      return;
    }

    if (url.pathname === "/debug/perf-log" && request.method === "POST") {
      void handlePerfLogRequest(request, response);
      return;
    }

    if (url.pathname === "/debug/perf-state" && request.method === "GET") {
      writeJson(response, 200, {
        ok: true,
        snapshots: serverPerfRegistry.listSnapshots()
      });
      return;
    }

    if (url.pathname === "/health") {
      writeJson(response, 200, { status: "ok", port: env.port });
      return;
    }

    if (env.webRoot) {
      void serveWebAsset(env.webRoot, url.pathname, request, response, staticAssetCache).then((served) => {
        if (!served && !response.headersSent) {
          writeJson(response, 404, { status: "not_found" });
        }
      });
      return;
    }

    writeJson(response, 200, {
      name: "open-party-lab-server",
      status: "running",
      controllerOrigin: env.publicControllerOrigin
    });
  });
}
