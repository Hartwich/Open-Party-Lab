import type {
  ClientToServerEvents,
  GamePatchPayload,
  InterServerEvents,
  ServerToClientEvents,
  SocketData
} from "@open-party-lab/protocol";
import type { Socket } from "socket.io";
import type { Server } from "socket.io";
import { performance } from "node:perf_hooks";
import { serverPerfRegistry } from "../core/perf/serverPerfRegistry.js";
import { logger } from "../core/logger/logger.js";
import { toRoomSnapshot } from "../rooms/roomLifecycle.js";
import { assignPlayerSetup } from "../rooms/playerSetupAssignments.js";
import type { RoomRecord } from "../rooms/roomStore.js";
import { GameRegistry } from "./gameRegistry.js";
import { GameRuntime } from "./gameRuntime.js";
import { ScoreManager } from "./scoreManager.js";

/** Default cadence while a round is live; games may raise it in their manifest. */
const defaultHostStateIntervalMs = 33;
const defaultControllerStateIntervalMs = 0;

export class StateBroadcaster {
  constructor(
    private readonly io: Server<
      ClientToServerEvents,
      ServerToClientEvents,
      InterServerEvents,
      SocketData
    >,
    private readonly gameRegistry: GameRegistry,
    private readonly gameRuntime: GameRuntime,
    private readonly scoreManager: ScoreManager
  ) {}

  /**
   * Last public host state emitted per room, so games that support patches can
   * diff against exactly what the host already has.
   */
  private readonly lastHostStateByRoom = new Map<
    string,
    { roundNumber: number; phase: string; state: unknown }
  >();
  private readonly lastHostEmitAtByRoom = new Map<string, number>();
  private readonly lastControllerEmitAtByRoom = new Map<string, number>();
  private readonly lastRoundByRoom = new Map<string, { gameId: string; roundNumber: number; phase: string }>();
  private readonly pendingReliableByRoom = new Map<string, {
    timer: NodeJS.Timeout;
    requestedAt: number;
    delayMs: number;
  }>();

  createRoomSnapshot(room: RoomRecord) {
    if (room.selectedGameId) {
      const game = this.gameRegistry.getAvailableGame(room.selectedGameId, room.language, room.gameSettingsByGameId[room.selectedGameId]);
      if (game) assignPlayerSetup(room, game);
    }
    return toRoomSnapshot(room, this.gameRegistry.listAvailableGames(room.language, room.gameSettingsByGameId));
  }

  sendRoomState(
    socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
    room: RoomRecord
  ): void {
    socket.emit("room:state", { room: this.createRoomSnapshot(room) });
  }

  broadcastRoomState(room: RoomRecord): void {
    this.io.to(room.code).emit("room:state", { room: this.createRoomSnapshot(room) });
  }

  sendControllerGameState(
    socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
    room: RoomRecord
  ): void {
    if (socket.data.role !== "controller") {
      return;
    }

    const controllerGameState = socket.data.playerId
      ? this.gameRuntime.getControllerGameStateForPlayer(room, socket.data.playerId)
      : this.gameRuntime.getPublicGameState(room, "controller");

    if (!controllerGameState) {
      return;
    }

    socket.compress(false).emit("game:state", {
      roomCode: room.code,
      game: controllerGameState
    });
  }

  clearGameStateCache(roomCode: string): void {
    this.cancelPendingReliableState(roomCode);
    this.lastHostStateByRoom.delete(roomCode);
    this.lastHostEmitAtByRoom.delete(roomCode);
    this.lastControllerEmitAtByRoom.delete(roomCode);
    this.lastRoundByRoom.delete(roomCode);
  }

  broadcastGameState(
    room: RoomRecord,
    options: { forceFullHostState?: boolean; reliable?: boolean; bypassThrottle?: boolean } = {}
  ): void {
    const totalStart = performance.now();
    const round = room.currentRound;

    if (!round) {
      return;
    }

    const socketIds = this.io.sockets.adapter.rooms.get(room.code);

    if (!socketIds) {
      return;
    }

    // Decide who is due before building anything. Building the public states
    // walks every entity of the round; doing it for an emit the throttle is
    // about to drop was the bulk of the cost of input-triggered broadcasts.
    const entry = this.gameRegistry.get(round.gameId);
    const policy = entry?.manifest.broadcast;
    const hasPrivateControllerState = Boolean(entry?.serverGame.toControllerStateForPlayer);
    const hasHostPatches = Boolean(policy?.supportsHostPatches && entry?.serverGame.buildHostPatch);
    const previousRound = this.lastRoundByRoom.get(room.code);
    const roundChanged = !previousRound || previousRound.gameId !== round.gameId ||
      previousRound.roundNumber !== round.roundNumber || previousRound.phase !== round.phase;
    this.lastRoundByRoom.set(room.code, { gameId: round.gameId, roundNumber: round.roundNumber, phase: round.phase });
    const forceFullHostState = options.forceFullHostState || options.reliable || roundChanged;
    const liveStream = round.phase === "playing" || round.phase === "locked";
    const reliableState = Boolean(forceFullHostState || policy?.reliableState || !liveStream);

    if (reliableState) {
      this.cancelPendingReliableState(room.code);
    } else {
      // Coalesce the last frame of a burst into one reliable snapshot. A
      // throttled or dropped volatile update must not remain lost when the
      // game has no further state changes (menus, turns, the final input).
      this.scheduleReliableState(room, totalStart, Math.max(
        defaultHostStateIntervalMs,
        policy?.hostStateIntervalMs ?? defaultHostStateIntervalMs,
        policy?.controllerStateIntervalMs ?? defaultControllerStateIntervalMs
      ));
    }
    const shouldEmitHostState =
      reliableState ||
      options.bypassThrottle ||
      this.shouldEmitHostState(room.code, round.gameId, round.phase, totalStart);
    const shouldEmitControllerState =
      reliableState ||
      options.bypassThrottle ||
      this.shouldEmitControllerState(room.code, round.gameId, round.phase, totalStart);
    if (options.bypassThrottle && liveStream) {
      this.lastHostEmitAtByRoom.set(room.code, totalStart);
      this.lastControllerEmitAtByRoom.set(room.code, totalStart);
    }
    let hostStateMs = 0;
    let controllerStateMs = 0;
    let hostGameState: ReturnType<GameRuntime["getPublicGameState"]> | undefined;
    let hostPatchPayload: GamePatchPayload | null | undefined;
    let sharedControllerGameState: ReturnType<GameRuntime["getPublicGameState"]> | undefined;
    const resolveHostGameState = () => {
      if (hostGameState === undefined) {
        const start = performance.now();
        hostGameState = this.gameRuntime.getPublicGameState(room, "host");
        hostStateMs += performance.now() - start;
      }

      return hostGameState;
    };
    const resolveControllerGameState = (playerId: string | undefined) => {
      const start = performance.now();

      if (playerId && hasPrivateControllerState) {
        const playerState = this.gameRuntime.getControllerGameStateForPlayer(room, playerId);
        controllerStateMs += performance.now() - start;
        return playerState;
      }

      if (sharedControllerGameState === undefined) {
        sharedControllerGameState = this.gameRuntime.getPublicGameState(room, "controller");
      }

      controllerStateMs += performance.now() - start;
      return sharedControllerGameState;
    };

    let hostRecipients = 0;
    let controllerRecipients = 0;
    let controllerSuppressedRecipients = 0;
    let hostPatchRecipients = 0;
    let hostSuppressedRecipients = 0;
    const emitLoopStart = performance.now();

    for (const socketId of socketIds) {
      const socket = this.io.sockets.sockets.get(socketId);

      if (!socket) {
        continue;
      }

      if (socket.data.role === "host") {
        hostRecipients += 1;

        if (!shouldEmitHostState) {
          hostSuppressedRecipients += 1;
          continue;
        }

        const currentHostGameState = resolveHostGameState();

        if (!currentHostGameState) {
          continue;
        }

        // Every screen receives the same delta against the previous broadcast.
        // Building it per recipient would advance the shared baseline after
        // the first screen, leaving later screens with a different patch.
        if (hostPatchPayload === undefined) {
          hostPatchPayload = forceFullHostState ? null : this.buildHostPatchPayload(room, currentHostGameState);
        }
        const patchPayload = hostPatchPayload;

        if (patchPayload) {
          hostPatchRecipients += 1;
          socket.compress(false).emit("game:patch", patchPayload);
          continue;
        }

        const hostEmitter = socket.compress(false);
        const hostPayload = {
          roomCode: room.code,
          game: currentHostGameState
        };
        const shouldUseVolatileHostStream =
          !reliableState && liveStream && !hasHostPatches;

        if (shouldUseVolatileHostStream) {
          hostEmitter.volatile.emit("game:state", hostPayload);
        } else {
          hostEmitter.emit("game:state", hostPayload);
        }

        this.rememberHostState(room, currentHostGameState);
        continue;
      }

      controllerRecipients += 1;

      if (!shouldEmitControllerState) {
        controllerSuppressedRecipients += 1;
        continue;
      }

      const controllerGameState = resolveControllerGameState(socket.data.playerId);

      if (!controllerGameState) {
        continue;
      }

      const controllerEmitter = socket.compress(false);
      const shouldUseVolatileControllerStream =
        !reliableState && liveStream;

      if (shouldUseVolatileControllerStream) {
        controllerEmitter.volatile.emit("game:state", {
          roomCode: room.code,
          game: controllerGameState
        });
        continue;
      }

      controllerEmitter.emit("game:state", {
        roomCode: room.code,
        game: controllerGameState
      });
    }

    serverPerfRegistry.sample(
      `broadcaster:game:${room.code}`,
      `broadcaster:${round.gameId}`,
      {
        timingsMs: {
          total: performance.now() - totalStart,
          hostState: hostStateMs,
          controllerState: controllerStateMs,
          emitLoop: performance.now() - emitLoopStart
        },
        counters: {
          players: room.players.size,
          sockets: socketIds.size,
          hostRecipients,
          controllerRecipients,
          hostPatchRecipients,
          hostSuppressedRecipients,
          controllerSuppressedRecipients
        },
        tags: {
          roomCode: room.code,
          gameId: round.gameId,
          phase: round.phase
        },
        flags: {
          hasPatchRecipients: hostPatchRecipients > 0,
          hostThrottled: hostSuppressedRecipients > 0,
          controllerThrottled: controllerSuppressedRecipients > 0
        }
      }
    );
  }

  private cancelPendingReliableState(roomCode: string): void {
    const pending = this.pendingReliableByRoom.get(roomCode);
    if (pending) clearTimeout(pending.timer);
    this.pendingReliableByRoom.delete(roomCode);
  }

  private scheduleReliableState(room: RoomRecord, requestedAt: number, delayMs: number): void {
    const existing = this.pendingReliableByRoom.get(room.code);
    if (existing) {
      existing.requestedAt = requestedAt;
      existing.delayMs = delayMs;
      return;
    }

    const flush = () => {
      const remaining = pending.delayMs - (performance.now() - pending.requestedAt);
      if (remaining > 0) {
        pending.timer = setTimeout(flush, Math.ceil(remaining));
        pending.timer.unref();
        return;
      }
      this.pendingReliableByRoom.delete(room.code);
      try {
        this.broadcastGameState(room, { reliable: true });
      } catch (error) {
        // This callback runs outside the guarded client-event listener.
        logger.error("Deferred game state delivery failed.", {
          roomCode: room.code,
          gameId: room.currentRound?.gameId,
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    };
    const pending = { requestedAt, delayMs, timer: setTimeout(flush, delayMs) };
    pending.timer.unref();
    this.pendingReliableByRoom.set(room.code, pending);
  }

  /**
   * Whether a state change caused by a player input can wait for the next tick.
   *
   * Only for games that opted in, have a tick to carry the change, and only
   * while playing: a phase change always goes out immediately.
   */
  canDeferInputBroadcast(room: RoomRecord, phaseChanged: boolean): boolean {
    const round = room.currentRound;

    if (!round || phaseChanged || round.phase !== "playing") {
      return false;
    }

    const entry = this.gameRegistry.get(round.gameId);

    return Boolean(entry?.serverGame.tick && entry.manifest.broadcast?.deferInputBroadcastToTick);
  }

  broadcastScoreboard(room: RoomRecord): void {
    this.io.to(room.code).emit("scoreboard:state", this.scoreManager.toSnapshot(room));
  }

  emitError(
    socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
    code: string,
    message: string
  ): void {
    socket.emit("room:error", { code, message });
  }

  /**
   * Asks the selected game for a delta against the last state we sent.
   *
   * Returns null whenever anything is out of step — different round, different
   * phase, no previous state, or the game declining — in which case the caller
   * falls back to a full state emit.
   */
  private buildHostPatchPayload(
    room: RoomRecord,
    hostGameState: NonNullable<ReturnType<GameRuntime["getPublicGameState"]>>
  ): GamePatchPayload | null {
    const entry = this.gameRegistry.get(hostGameState.gameId);

    if (
      !entry?.serverGame.buildHostPatch ||
      entry.manifest.broadcast?.supportsHostPatches !== true ||
      hostGameState.phase !== "playing"
    ) {
      return null;
    }

    const previous = this.lastHostStateByRoom.get(room.code);

    if (
      !previous ||
      previous.roundNumber !== hostGameState.roundNumber ||
      previous.phase !== hostGameState.phase
    ) {
      return null;
    }

    const patch = entry.serverGame.buildHostPatch(
      hostGameState.state as never,
      previous.state as never,
      this.gameRuntime.buildPublicContext(room)
    );

    if (patch === null || patch === undefined) {
      return null;
    }

    this.rememberHostState(room, hostGameState);

    return {
      roomCode: room.code,
      gameId: hostGameState.gameId,
      roundNumber: hostGameState.roundNumber,
      phase: hostGameState.phase,
      updatedAt: hostGameState.updatedAt,
      message: hostGameState.message,
      patch
    };
  }

  /** Remembers what the host now has, for the next diff. */
  private rememberHostState(
    room: RoomRecord,
    hostGameState: NonNullable<ReturnType<GameRuntime["getPublicGameState"]>>
  ): void {
    this.lastHostStateByRoom.set(room.code, {
      roundNumber: hostGameState.roundNumber,
      phase: hostGameState.phase,
      state: hostGameState.state
    });
  }

  /** Broadcast tuning the selected game asked for, if any. */
  private getBroadcastPolicy(gameId: string) {
    return this.gameRegistry.get(gameId)?.manifest.broadcast;
  }

  private shouldEmit(
    cache: Map<string, number>,
    roomCode: string,
    phase: string,
    nowMs: number,
    intervalMs: number
  ): boolean {
    const isLivePhase = phase === "playing" || phase === "locked";

    if (!isLivePhase || intervalMs <= 0) {
      cache.delete(roomCode);
      return true;
    }

    const lastEmittedAtMs = cache.get(roomCode) ?? Number.NEGATIVE_INFINITY;

    if (nowMs - lastEmittedAtMs < intervalMs) {
      return false;
    }

    cache.set(roomCode, nowMs);
    return true;
  }

  private shouldEmitHostState(
    roomCode: string,
    gameId: string,
    phase: string,
    nowMs: number
  ): boolean {
    const interval =
      this.getBroadcastPolicy(gameId)?.hostStateIntervalMs ??
      defaultHostStateIntervalMs;

    return this.shouldEmit(this.lastHostEmitAtByRoom, roomCode, phase, nowMs, interval);
  }

  private shouldEmitControllerState(
    roomCode: string,
    gameId: string,
    phase: string,
    nowMs: number
  ): boolean {
    const interval =
      this.getBroadcastPolicy(gameId)?.controllerStateIntervalMs ??
      defaultControllerStateIntervalMs;

    return this.shouldEmit(
      this.lastControllerEmitAtByRoom,
      roomCode,
      phase,
      nowMs,
      interval
    );
  }
}
