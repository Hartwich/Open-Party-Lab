import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData
} from "@open-party-lab/protocol";
import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { AppEnv } from "../../core/config/env.js";

export function createIo(server: HttpServer, env: AppEnv) {
  return new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(
    server,
    {
      // Disable per-message zlib compression on real-time frames to avoid CPU
      // spikes and delivery jitter on local Wi-Fi hotspots.
      perMessageDeflate: false,
      // Detect dead / half-open mobile sockets promptly instead of waiting 45s.
      pingInterval: env.hostedMode ? 8_000 : 4_500,
      pingTimeout: env.hostedMode ? 6_000 : 4_500,
      cors: {
        origin: true,
        credentials: true
      },
      connectionStateRecovery: {
        maxDisconnectionDuration: env.connectionRecoveryMs,
        skipMiddlewares: true
      }
    }
  );
}
