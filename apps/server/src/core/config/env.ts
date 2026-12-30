import { networkInterfaces } from "node:os";

export interface LocalHotspotConfig {
  ssid: string;
  password: string;
  mode: "mobile" | "offline";
  maxClients: number;
}

export interface AppEnv {
  port: number;
  host: string;
  publicControllerOrigin: string;
  connectionRecoveryMs: number;
  playerReconnectWindowMs: number;
  roundTickMs: number;
  roomInactivityTimeoutMs: number;
  roomCleanupIntervalMs: number;
  roomMaxLifetimeMs: number;
  roomMaxCount: number;
  hostedMode: boolean;
  jsonSnapshotPath: string;
  fixedPrimaryRoomCode: string | null;
  webRoot: string | null;
  hotspot: LocalHotspotConfig | null;
}

function readNumber(value: string | undefined, fallbackValue: number): number {
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : fallbackValue;
}

function isPrivateIPv4(address: string): boolean {
  return (
    address.startsWith("192.168.") ||
    address.startsWith("10.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(address)
  );
}

function findLanIPv4(): string | null {
  for (const networkInterface of Object.values(networkInterfaces())) {
    for (const addressInfo of networkInterface ?? []) {
      if (
        addressInfo.family === "IPv4" &&
        !addressInfo.internal &&
        isPrivateIPv4(addressInfo.address)
      ) {
        return addressInfo.address;
      }
    }
  }

  return null;
}

function readHost(source: NodeJS.ProcessEnv): string {
  return source.HOST?.trim() || "0.0.0.0";
}

function readPublicControllerOrigin(source: NodeJS.ProcessEnv): string {
  const configuredOrigin = source.PUBLIC_CONTROLLER_ORIGIN?.trim();

  if (configuredOrigin) {
    return configuredOrigin.replace(/\/$/, "");
  }

  const renderExternalUrl = source.RENDER_EXTERNAL_URL?.trim();

  if (renderExternalUrl) {
    return `${renderExternalUrl.replace(/\/$/, "")}/controller`;
  }

  const lanIPv4 = findLanIPv4();

  if (source.OPEN_PARTY_LAB_WEB_ROOT) {
    const port = source.PORT?.trim() || "3000";
    return `http://${lanIPv4 ?? "localhost"}:${port}/controller/`;
  }

  return `http://${lanIPv4 ?? "localhost"}:5174`;
}

function readFixedPrimaryRoomCode(source: NodeJS.ProcessEnv): string | null {
  const configuredCode = source.PRIMARY_ROOM_CODE?.trim().toUpperCase();

  if (configuredCode) {
    return /^[A-Z0-9]{4}$/.test(configuredCode) ? configuredCode : null;
  }

  return source.NODE_ENV === "production" ? null : "DEBU";
}

function readLocalHotspotConfig(
  source: NodeJS.ProcessEnv,
  hostedMode: boolean
): LocalHotspotConfig | null {
  if (hostedMode) {
    return null;
  }

  const ssid = source.OPEN_PARTY_LAB_HOTSPOT_SSID?.trim() ?? "";
  const password = source.OPEN_PARTY_LAB_HOTSPOT_PASSWORD?.trim() ?? "";
  if (!ssid || !password) {
    return null;
  }

  const mode =
    source.OPEN_PARTY_LAB_HOTSPOT_MODE?.trim().toLowerCase() === "offline"
      ? "offline"
      : "mobile";
  const maxClients = Math.max(
    0,
    Math.floor(readNumber(source.OPEN_PARTY_LAB_HOTSPOT_MAX_CLIENTS, 0))
  );

  return { ssid, password, mode, maxClients };
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const renderExternalUrl = source.RENDER_EXTERNAL_URL?.trim();
  const hostedMode = source.RENDER === "true" || Boolean(renderExternalUrl);
  return {
    port: readNumber(source.PORT, 3000),
    host: readHost(source),
    publicControllerOrigin: readPublicControllerOrigin(source),
    connectionRecoveryMs: readNumber(source.CONNECTION_RECOVERY_MS, 120_000),
    playerReconnectWindowMs: readNumber(source.PLAYER_RECONNECT_WINDOW_MS, 45_000),
    roundTickMs: readNumber(source.ROUND_TICK_MS, 16),
    roomInactivityTimeoutMs: readNumber(source.ROOM_INACTIVITY_TIMEOUT_MS, 600_000),
    roomCleanupIntervalMs: readNumber(source.ROOM_CLEANUP_INTERVAL_MS, 60_000),
    roomMaxLifetimeMs: hostedMode ? readNumber(source.ROOM_MAX_LIFETIME_MS, 3_600_000) : 0,
    roomMaxCount: Math.max(1, Math.floor(readNumber(source.ROOM_MAX_COUNT, 20))),
    hostedMode,
    jsonSnapshotPath: source.JSON_SNAPSHOT_PATH ?? "./data/room-snapshots.json",
    fixedPrimaryRoomCode: readFixedPrimaryRoomCode(source),
    webRoot: source.OPEN_PARTY_LAB_WEB_ROOT?.trim() || null,
    hotspot: readLocalHotspotConfig(source, hostedMode)
  };
}
