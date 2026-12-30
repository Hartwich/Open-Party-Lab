import type {
  ClientToServerEvents,
  GameStateEnvelope,
  PlayerSetupValue,
  PlayerSnapshot,
  RoomHostPreferencesRequest,
  RoomSnapshot,
  ScoreboardSnapshot,
  ServerToClientEvents,
  SupportedLanguage
} from "@open-party-lab/protocol";
import { applyThemeVariables, normalizeThemeName, type ThemeName } from "@open-party-lab/ui-kit";
import { io, type Socket } from "socket.io-client";
import { ServerClock, startServerClockSync } from "@open-party-lab/game-core";
import {
  getControllerText,
  readStoredControllerLanguage,
  writeStoredControllerLanguage
} from "../i18n/controllerText.js";
import {
  clearStoredControllerIdentity,
  getOrCreateDeviceId,
  loadReconnectToken,
  loadStoredSession,
  rotateDeviceId,
  saveStoredSession,
  type StoredControllerSession
} from "./deviceSession.js";

export interface ControllerAppState {
  getServerTime?: () => number;
  connected: boolean;
  room: RoomSnapshot | null;
  player: PlayerSnapshot | null;
  game: GameStateEnvelope | null;
  scoreboard: ScoreboardSnapshot | null;
  error: string | null;
  preferredLanguage: SupportedLanguage;
  hasStoredSession: boolean;
  storedSession: StoredControllerSession | null;
}

type ControllerStateListener = (state: ControllerAppState) => void;

const initialState: ControllerAppState = {
  connected: false,
  room: null,
  player: null,
  game: null,
  scoreboard: null,
  error: null,
  preferredLanguage: readStoredControllerLanguage(),
  hasStoredSession: false,
  storedSession: null
};

/** Writes the room's theme onto the document root. */
function applyControllerTheme(theme: unknown): void {
  if (typeof document === "undefined") {
    return;
  }

  applyThemeVariables(document.documentElement, normalizeThemeName(theme));
}

function shouldUseVolatileInput(input: unknown): boolean {
  if (!input || typeof input !== "object") {
    return false;
  }

  const { type: inputType, moveX, moveY, aimX, aimY, active } = input as {
    type?: unknown;
    moveX?: unknown;
    moveY?: unknown;
    aimX?: unknown;
    aimY?: unknown;
    active?: unknown;
  };

  // Releasing the stick must arrive: a dropped stop leaves the figure or
  // crosshair drifting until the player touches the stick again.
  if (
    (inputType === "move" && moveX === 0 && moveY === 0) ||
    (inputType === "aim" && aimX === 0 && aimY === 0)
  ) {
    return false;
  }

  // Held turn controls send transitions only; losing either edge changes the steering state.
  return inputType === "move" || (inputType === "turn" && typeof active !== "boolean") || inputType === "aim";
}

const CONTINUOUS_COALESCE_MS = 22;
const INPUT_OUTBOX_MAX = 8;
const INPUT_OUTBOX_TTL_MS = 2_500;

interface QueuedDiscreteInput {
  roomCode: string;
  playerId: string;
  roundNumber: number;
  input: unknown;
  queuedAt: number;
}

interface ContinuousChannelState {
  lastSentAt: number;
  timer?: ReturnType<typeof setTimeout>;
  pending?: { roomCode: string; playerId: string; input: unknown };
}

function getContinuousInputChannel(input: unknown): "move" | "aim" | null {
  if (!input || typeof input !== "object") {
    return null;
  }
  const type = (input as { type?: unknown }).type;
  return type === "move" || type === "aim" ? type : null;
}

function isZeroContinuousInput(input: unknown): boolean {
  if (!input || typeof input !== "object") {
    return false;
  }
  const { type, moveX, moveY, aimX, aimY } = input as {
    type?: unknown;
    moveX?: unknown;
    moveY?: unknown;
    aimX?: unknown;
    aimY?: unknown;
  };
  return (type === "move" && moveX === 0 && moveY === 0) || (type === "aim" && aimX === 0 && aimY === 0);
}

export class ControllerSocketClient {
  private readonly serverClock = new ServerClock();
  private stopClockSync?: () => void;
  private readonly socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private readonly listeners = new Set<ControllerStateListener>();
  private state: ControllerAppState = {
    ...initialState,
    getServerTime: this.serverClock.now,
    hasStoredSession: Boolean(loadStoredSession()),
    storedSession: loadStoredSession()
  };
  private listenersBound = false;
  private notifyScheduled = false;
  private sessionTerminated = false;
  private sessionTerminationPending = false;
  private resumePending = false;
  private resumeAttempt = 0;
  private resumeRetry?: ReturnType<typeof setTimeout>;
  private pendingInputs: QueuedDiscreteInput[] = [];
  private readonly continuousChannels: Record<"move" | "aim", ContinuousChannelState> = {
    move: { lastSentAt: 0 },
    aim: { lastSentAt: 0 }
  };

  constructor(private readonly serverUrl: string) {
    this.socket = io(serverUrl, {
      autoConnect: false,
      timeout: 3_500,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 200,
      reconnectionDelayMax: 1_500,
      randomizationFactor: 0.25,
      // WebSocket straight away instead of starting on HTTP long-polling and
      // upgrading later: polling adds a request round trip per message and
      // drops volatile packets while a request is in flight. Polling stays as
      // the fallback for networks that block WebSockets.
      transports: ["websocket", "polling"],
      tryAllTransports: true
    });
  }

  connect(): void {
    if (this.listenersBound) {
      this.socket.connect();
      return;
    }

    this.listenersBound = true;
    if (typeof document !== "undefined") document.documentElement.lang = this.state.preferredLanguage;
    this.socket.on("server:hello", ({ serverTime }) => this.serverClock.initialize(serverTime));
    this.socket.on("connect", () => {
      this.stopClockSync?.();
      this.stopClockSync = startServerClockSync(this.serverClock, (reply) => {
        this.socket.timeout(3000).emit("server:time", {}, (error, serverTime) => { if (!error) reply(serverTime); });
      });
      this.resumeAttempt = 0;
      if (this.socket.recovered && this.state.room && this.state.player && !this.sessionTerminated && !this.sessionTerminationPending) {
        this.updateState({ connected: true, error: null });
        this.flushPendingInputs();
        return;
      }
      const storedSession = this.sessionTerminated ? null : loadStoredSession();
      this.updateState({
        connected: !storedSession,
        error: this.sessionTerminated ? this.state.error : null,
        hasStoredSession: Boolean(storedSession),
        storedSession
      });
      if (storedSession && !this.sessionTerminated && !this.sessionTerminationPending) {
        this.resumeSession();
      }
    });

    this.socket.on("disconnect", (reason) => {
      this.stopClockSync?.();
      this.resumePending = false;
      clearTimeout(this.resumeRetry);
      this.updateState({ connected: false });
      // A termination message can be followed by a queued server disconnect.
      // Reopen the transport for the join screen too; the connect handler
      // keeps terminated identities from automatically resuming.
      if (reason === "io server disconnect" && !this.sessionTerminationPending) {
        this.socket.connect();
      }
    });

    this.socket.on("connect_error", (error) => {
      this.updateState({
        connected: false,
        error: `${getControllerText(this.state.preferredLanguage).connectionFailed}: ${error.message}`
      });
    });

    this.socket.on("room:state", ({ room }) => {
      if (this.sessionTerminated || this.sessionTerminationPending) {
        return;
      }

      const resolvedRoom = this.resolveRoomAvatars(room);
      const playerId = this.state.player?.id ?? this.state.storedSession?.playerId;
      const player = playerId
        ? resolvedRoom.players.find((entry) => entry.id === playerId) ?? this.state.player
        : this.state.player;

      writeStoredControllerLanguage(resolvedRoom.language);
      // The theme is a room setting the phone simply adopts.
      applyControllerTheme(resolvedRoom.theme);
      const currentGame =
        resolvedRoom.currentRound &&
        this.state.game?.gameId === resolvedRoom.currentRound.gameId &&
        this.state.game.roundNumber === resolvedRoom.currentRound.roundNumber
          ? this.state.game
          : null;
      if (!resolvedRoom.currentRound || !currentGame) {
        this.clearPendingInputs();
      }
      this.updateState({
        room: resolvedRoom,
        preferredLanguage: resolvedRoom.language,
        player: player ?? null,
        game: currentGame
      });
    });

    this.socket.on("game:state", ({ game }) => {
      if (this.sessionTerminated || this.sessionTerminationPending) {
        return;
      }

      this.updateState({ game });
    });

    this.socket.on("scoreboard:state", (scoreboard) => {
      if (this.sessionTerminated || this.sessionTerminationPending) {
        return;
      }

      this.updateState({ scoreboard });
    });

    this.socket.on("room:error", ({ message }) => {
      if (this.sessionTerminated || this.sessionTerminationPending) {
        return;
      }

      this.updateState({ error: message });
    });

    this.socket.on("room:closed", ({ message }) => {
      this.clearStoredSession({
        rotateDeviceId: true,
        disconnect: false,
        error: message
      });
    });

    this.socket.on("session:resumed", ({ room, player, reconnectToken }) => {
      if (this.sessionTerminated || this.sessionTerminationPending) return;
      this.sessionTerminated = false;
      this.sessionTerminationPending = false;
      const resolvedRoom = this.resolveRoomAvatars(room);
      const resolvedPlayer = this.resolvePlayerAvatar(player);
      const storedSession = this.persistSession(resolvedRoom.code, resolvedPlayer.id, resolvedPlayer.name, reconnectToken);
      writeStoredControllerLanguage(resolvedRoom.language);
      applyControllerTheme(resolvedRoom.theme);
      this.updateState({
        connected: true,
        room: resolvedRoom,
        player: resolvedPlayer,
        preferredLanguage: resolvedRoom.language,
        hasStoredSession: true,
        storedSession,
        game: resolvedRoom.currentRound?.gameId === this.state.game?.gameId &&
          resolvedRoom.currentRound?.roundNumber === this.state.game?.roundNumber ? this.state.game : null
      });
      this.flushPendingInputs();
    });

    this.socket.on("session:terminated", ({ reason, message }) => {
      this.clearStoredSession({
        rotateDeviceId: reason !== "replaced",
        preserveStoredIdentity: reason === "replaced",
        disconnect: true,
        error: message
      });
    });

    let probing = false;
    const probeOrReconnect = () => {
      if (document.visibilityState !== "visible" || this.sessionTerminated) return;
      if (!this.socket.connected) {
        this.socket.connect();
        return;
      }
      if (probing) return;
      probing = true;
      const socketId = this.socket.id;
      this.socket.timeout(1_500).emit("server:time", {}, (error) => {
        probing = false;
        if (error && this.socket.id === socketId && this.socket.connected && !this.sessionTerminated) {
          this.socket.disconnect();
          this.socket.connect();
        }
      });
    };
    window.addEventListener("online", probeOrReconnect);
    window.addEventListener("focus", probeOrReconnect);
    window.addEventListener("pageshow", probeOrReconnect);
    document.addEventListener("visibilitychange", probeOrReconnect);
    this.socket.connect();
  }

  subscribe(listener: ControllerStateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getState(): ControllerAppState {
    return this.state;
  }

  joinRoom(roomCode: string, playerName: string): void {
    if (!this.socket.connected) {
      this.socket.connect();
    }

    this.sessionTerminated = false;
    this.sessionTerminationPending = false;

    this.socket.emit(
      "room:join",
      {
        roomCode: roomCode.toUpperCase(),
        playerName,
        deviceId: getOrCreateDeviceId(),
        language: this.state.preferredLanguage
      },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        const storedSession = this.persistSession(
          result.data.room.code,
          result.data.player.id,
          result.data.player.name,
          result.data.reconnectToken
        );
        this.updateState({
          connected: true,
          room: result.data.room,
          player: result.data.player,
          preferredLanguage: result.data.room.language,
          hasStoredSession: true,
          storedSession,
          game: null,
          error: null
        });
        writeStoredControllerLanguage(result.data.room.language);
      }
    );
  }

  resumeSession(): void {
    if (this.resumePending || this.sessionTerminationPending) return;
    const reconnectToken = loadReconnectToken();

    if (!reconnectToken) {
      this.updateState({
        error: getControllerText(this.state.preferredLanguage).noSavedSession,
        hasStoredSession: false
      });
      return;
    }

    if (!this.socket.connected) {
      this.sessionTerminated = false;
      this.socket.connect();
      return;
    }

    this.sessionTerminated = false;
    this.sessionTerminationPending = false;

    this.resumePending = true;
    clearTimeout(this.resumeRetry);
    const socketId = this.socket.id;
    this.socket.timeout(3_000).emit(
      "session:resume",
      {
        reconnectToken,
        deviceId: getOrCreateDeviceId(),
        language: this.state.preferredLanguage
      },
      (error, result) => {
        if (this.socket.id !== socketId || this.sessionTerminated || this.sessionTerminationPending) return;
        this.resumePending = false;
        if (error) {
          this.updateState({ connected: false });
          const retryDelays = [400, 800, 1_500];
          const delay = retryDelays[Math.min(this.resumeAttempt, retryDelays.length - 1)];
          this.resumeAttempt += 1;
          this.resumeRetry = setTimeout(() => this.resumeSession(), delay);
          return;
        }
        if (!result.ok) {
          this.sessionTerminated = true;
          this.sessionTerminationPending = false;
          this.clearPendingInputs();
          clearStoredControllerIdentity();
          this.updateState({
            connected: this.socket.connected,
            error: result.error,
            hasStoredSession: false,
            storedSession: null,
            player: null,
            room: null,
            game: null,
            scoreboard: null
          });
          return;
        }

        this.resumeAttempt = 0;
        const resolvedRoom = this.resolveRoomAvatars(result.data.room);
        const resolvedPlayer = this.resolvePlayerAvatar(result.data.player);
        const storedSession = this.persistSession(
          resolvedRoom.code,
          resolvedPlayer.id,
          resolvedPlayer.name,
          result.data.reconnectToken
        );
        this.updateState({
          connected: true,
          room: resolvedRoom,
          player: resolvedPlayer,
          preferredLanguage: resolvedRoom.language,
          hasStoredSession: true,
          storedSession,
          error: null
        });
        writeStoredControllerLanguage(resolvedRoom.language);
        this.flushPendingInputs();
      }
    );
  }

  reconnectNow(): void {
    this.resumePending = false;
    clearTimeout(this.resumeRetry);
    this.resumeAttempt = 0;
    if (this.socket.connected) {
      if (loadStoredSession() && !this.sessionTerminated) {
        this.resumeSession();
        return;
      }
      this.socket.disconnect();
    }
    this.socket.connect();
  }

  leaveRoom(): void {
    if (!this.state.room || !this.state.player) {
      return;
    }

    if (!this.socket.connected) {
      this.socket.connect();
    }

    this.sessionTerminationPending = true;

    this.socket.emit(
      "room:leave",
      {
        roomCode: this.state.room.code
      },
      (result) => {
        if (!result.ok) {
          this.sessionTerminationPending = false;
          this.updateState({ error: result.error });
          return;
        }

        this.clearStoredSession({
          rotateDeviceId: true,
          disconnect: true,
          error: getControllerText(this.state.preferredLanguage).leftRoom
        });
      }
    );
  }

  clearStoredSession(options?: {
    rotateDeviceId?: boolean;
    preserveStoredIdentity?: boolean;
    disconnect?: boolean;
    error?: string | null;
  }): void {
    this.sessionTerminated = true;
    this.sessionTerminationPending = false;
    this.resumePending = false;
    this.resumeAttempt = 0;
    this.clearPendingInputs();
    this.clearContinuousTimers();
    clearTimeout(this.resumeRetry);

    // Other tabs share localStorage. Replacing this tab must not erase the
    // identity the new controller just resumed.
    if (!options?.preserveStoredIdentity) clearStoredControllerIdentity();

    if (options?.rotateDeviceId) {
      rotateDeviceId();
    }

    this.updateState({
      hasStoredSession: false,
      storedSession: null,
      player: null,
      room: null,
      game: null,
      scoreboard: null,
      error: options?.error ?? null
    });

    if (options?.disconnect !== false) {
      this.socket.disconnect();
      // End the old room session, then keep the join screen usable. The
      // terminated flag prevents this fresh connection restoring the room.
      this.socket.connect();
    }
  }

  setReady(isReady: boolean): void {
    const { room, player } = this.state;
    if (!room || !player) {
      return;
    }

    // Optimistic local toggle for immediate 0ms button feedback.
    this.updateState({
      player: { ...player, isReady },
      room: {
        ...room,
        players: room.players.map((entry) =>
          entry.id === player.id ? { ...entry, isReady } : entry
        )
      }
    });

    this.socket.emit("player:ready", {
      roomCode: room.code,
      playerId: player.id,
      isReady
    });
  }

  async setProfile(name: string, avatar: string | null): Promise<string | null> {
    const { room, player } = this.state;
    const text = getControllerText(this.state.preferredLanguage);
    if (!room || !player || !this.state.connected) {
      return text.waitingForReconnect;
    }
    return new Promise((resolve) => {
      this.socket.timeout(8_000).emit("player:set-profile", { roomCode: room.code, playerId: player.id, name, avatar }, (error, result) => {
        if (error) {
          resolve(text.tryAgainTimeout);
          return;
        }
        if (!result.ok) { resolve(result.error); return; }
        const resolvedRoom = this.resolveRoomAvatars(result.data.room);
        const resolvedPlayer = this.resolvePlayerAvatar(result.data.player);
        const storedSession = this.persistSession(room.code, player.id, resolvedPlayer.name, result.data.reconnectToken);
        this.updateState({ room: resolvedRoom, player: resolvedPlayer, storedSession, error: null });
        resolve(null);
      });
    });
  }

  selectCharacter(characterId: string): void {
    if (!this.state.room || !this.state.player) {
      return;
    }

    this.socket.emit("player:select-character", {
      roomCode: this.state.room.code,
      playerId: this.state.player.id,
      characterId
    });
  }

  setPlayerSetup(selectionKey: string, value: PlayerSetupValue): void {
    if (!this.state.room || !this.state.player) {
      return;
    }

    this.socket.emit(
      "player:set-setup",
      {
        roomCode: this.state.room.code,
        playerId: this.state.player.id,
        selectionKey,
        value
      },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({
          room: result.data.room,
          player: result.data.player,
          error: null
        });
      }
    );
  }

  // --- remote host control -------------------------------------------------

  /**
   * Takes the host controls.
   *
   * Free controls are handed over at once. If another player holds them, this
   * opens a handover they have thirty seconds to refuse; either way the outcome
   * arrives via `room:state` rather than from this call.
   */
  requestHostControl(): void {
    if (!this.state.room || !this.state.player) {
      return;
    }

    this.socket.emit(
      "host-control:request",
      { roomCode: this.state.room.code, playerId: this.state.player.id },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({ room: result.data.room, error: null });
      }
    );
  }

  /**
   * Answers a handover aimed at this phone.
   *
   * Only the player who currently holds the controls is being asked, so this is
   * how they keep or give them up before the thirty seconds run out.
   */
  resolveHostControl(playerId: string, grant: boolean): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit(
      "host-control:resolve",
      { roomCode: this.state.room.code, playerId, grant },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({ room: result.data.room, error: null });
      }
    );
  }

  /** Hands the controls back to the shared screen. */
  releaseHostControl(): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("host-control:release", { roomCode: this.state.room.code }, (result) => {
      if (!result.ok) {
        this.updateState({ error: result.error });
        return;
      }

      this.updateState({ room: result.data.room, error: null });
    });
  }

  /** Cancels this phone's pending takeover request. */
  cancelHostControlRequest(): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("host-control:cancel", { roomCode: this.state.room.code }, (result) => {
      if (!result.ok) {
        this.updateState({ error: result.error });
        return;
      }

      this.updateState({ room: result.data.room, error: null });
    });
  }

  /** Transfers host control directly to another connected player. */
  transferHostControl(targetPlayerId: string): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit(
      "host-control:transfer",
      { roomCode: this.state.room.code, targetPlayerId },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({ room: result.data.room, error: null });
      }
    );
  }

  /** Updates TV/audio/QR/auto-host preferences from the controlling phone. */
  setHostPreferences(patch: Omit<RoomHostPreferencesRequest, "roomCode" | "wifiQrAvailable">): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit(
      "room:set-host-preferences",
      { roomCode: this.state.room.code, ...patch },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({ room: result.data.room, error: null });
      }
    );
  }

  /** Host action: pick a game. Requires host control; the server enforces it. */
  selectGame(gameId: string | null): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("game:select", { roomCode: this.state.room.code, gameId });
  }

  /**
   * Host action: change the selected game's lobby settings.
   *
   * This is the same event the shared screen sends for a map or ruleset choice,
   * so a phone holding host control configures a game exactly as the screen
   * would. The server authorises it through the same check.
   */
  sendGameHostAction(gameId: string, action: unknown): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("game:host-action", { roomCode: this.state.room.code, gameId, action });
  }

  /**
   * Host action: switch the room's skin.
   *
   * Room-wide, exactly as from the shared screen — the server already
   * authorised the holder for this, the phone simply had no way to ask.
   */
  setTheme(theme: ThemeName): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("room:set-theme", { roomCode: this.state.room.code, theme }, (result) => {
      if (!result.ok) {
        this.updateState({ error: result.error });
        return;
      }

      this.updateState({ room: result.data.room, error: null });
    });
  }

  /** Host action: switch the room's language. */
  setRoomLanguage(language: SupportedLanguage): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit(
      "room:set-language",
      { roomCode: this.state.room.code, language },
      (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.updateState({ room: result.data.room, error: null });
      }
    );
  }

  /**
   * Host action: hold or release the running round.
   *
   * The phone pauses before opening the host menu, so reading the settings or
   * stepping back to the catalog does not cost everyone the round in progress.
   */
  setRoundPaused(paused: boolean): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("round:pause", { roomCode: this.state.room.code, paused });
  }

  /** Host action: start the current round. */
  startRound(): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("round:start", { roomCode: this.state.room.code });
  }

  /** Host action: abort the running round and return to the catalog. */
  returnToGameSelection(): void {
    const room = this.state.room;

    if (!room) {
      return;
    }

    if (room.currentRound && room.currentRound.phase !== "finished") {
      this.socket.emit("round:abort", { roomCode: room.code }, (result) => {
        if (!result.ok) {
          this.updateState({ error: result.error });
          return;
        }

        this.socket.emit("game:select", { roomCode: room.code, gameId: null });
      });
      return;
    }

    this.socket.emit("game:select", { roomCode: room.code, gameId: null });
  }

  /** Host action: remove a player from the room. */
  kickPlayer(playerId: string): void {
    if (!this.state.room) {
      return;
    }

    this.socket.emit("player:kick", { roomCode: this.state.room.code, playerId }, (result) => {
      if (!result.ok) {
        this.updateState({ error: result.error });
        return;
      }

      this.updateState({ room: result.data.room, error: null });
    });
  }

  sendInput(input: unknown): void {
    const room = this.state.room;
    const player = this.state.player;
    if (!room || !player) {
      return;
    }

    const isVolatile = shouldUseVolatileInput(input);
    if (!this.state.connected || !this.socket.connected) {
      if (!isVolatile && room.currentRound) {
        this.pendingInputs.push({
          roomCode: room.code,
          playerId: player.id,
          roundNumber: room.currentRound.roundNumber,
          input,
          queuedAt: Date.now()
        });
        if (this.pendingInputs.length > INPUT_OUTBOX_MAX) {
          this.pendingInputs.shift();
        }
      }
      return;
    }

    const channel = getContinuousInputChannel(input);
    if (channel) {
      const channelState = this.continuousChannels[channel];
      if (isZeroContinuousInput(input)) {
        if (channelState.timer) {
          clearTimeout(channelState.timer);
          channelState.timer = undefined;
        }
        channelState.pending = undefined;
        channelState.lastSentAt = Date.now();
        this.socket.emit("game:input", { roomCode: room.code, playerId: player.id, input });
        return;
      }

      if (isVolatile) {
        const elapsed = Date.now() - channelState.lastSentAt;
        if (elapsed >= CONTINUOUS_COALESCE_MS) {
          if (channelState.timer) {
            clearTimeout(channelState.timer);
            channelState.timer = undefined;
          }
          channelState.pending = undefined;
          channelState.lastSentAt = Date.now();
          this.socket.volatile.emit("game:input", { roomCode: room.code, playerId: player.id, input });
          return;
        }

        channelState.pending = { roomCode: room.code, playerId: player.id, input };
        if (!channelState.timer) {
          const waitMs = Math.max(1, CONTINUOUS_COALESCE_MS - elapsed);
          channelState.timer = setTimeout(() => {
            channelState.timer = undefined;
            const pending = channelState.pending;
            channelState.pending = undefined;
            if (pending && this.state.connected && this.socket.connected) {
              channelState.lastSentAt = Date.now();
              this.socket.volatile.emit("game:input", pending);
            }
          }, waitMs);
        }
        return;
      }
    }

    const emitter = isVolatile ? this.socket.volatile : this.socket;
    emitter.emit("game:input", {
      roomCode: room.code,
      playerId: player.id,
      input
    });
  }

  private clearPendingInputs(): void {
    this.pendingInputs = [];
  }

  private clearContinuousTimers(): void {
    for (const channel of ["move", "aim"] as const) {
      const state = this.continuousChannels[channel];
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = undefined;
      }
      state.pending = undefined;
    }
  }

  private flushPendingInputs(): void {
    if (!this.state.connected || !this.socket.connected || !this.state.room?.currentRound || !this.state.player) {
      return;
    }
    const nowMs = Date.now();
    const roomCode = this.state.room.code;
    const roundNumber = this.state.room.currentRound.roundNumber;
    const toSend = this.pendingInputs;
    this.pendingInputs = [];
    for (const entry of toSend) {
      if (
        entry.roomCode === roomCode &&
        entry.roundNumber === roundNumber &&
        nowMs - entry.queuedAt <= INPUT_OUTBOX_TTL_MS
      ) {
        this.socket.emit("game:input", {
          roomCode: entry.roomCode,
          playerId: entry.playerId,
          input: entry.input
        });
      }
    }
  }

  private resolveAvatarUrl(avatar: string | null | undefined): string | null | undefined {
    if (!avatar || !avatar.startsWith("/rooms/")) {
      return avatar;
    }
    const base = this.serverUrl.replace(/\/$/, "");
    if (typeof window !== "undefined" && base === window.location?.origin) {
      return avatar;
    }
    return `${base}${avatar}`;
  }

  private resolvePlayerAvatar(player: PlayerSnapshot): PlayerSnapshot {
    if (!player.avatar?.startsWith("/rooms/")) {
      return player;
    }
    return {
      ...player,
      avatar: this.resolveAvatarUrl(player.avatar)
    };
  }

  private resolveRoomAvatars(room: RoomSnapshot): RoomSnapshot {
    if (!room.players.some((player) => player.avatar?.startsWith("/rooms/"))) {
      return room;
    }
    return {
      ...room,
      players: room.players.map((player) => this.resolvePlayerAvatar(player))
    };
  }

  async savePerfLog(payload: unknown): Promise<{ ok: boolean; file?: string; error?: string }> {
    try {
      const response = await fetch(new URL("/debug/perf-log", this.serverUrl), {
        method: "POST",
        headers: {
          "content-type": "application/json; charset=utf-8"
        },
        body: JSON.stringify(payload)
      });

      const result = (await response.json()) as { file?: string; error?: string };

      if (!response.ok) {
        return {
          ok: false,
          error: result.error ?? `HTTP ${response.status}`
        };
      }

      return {
        ok: true,
        file: result.file
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler"
      };
    }
  }

  private updateState(patch: Partial<ControllerAppState>): void {
    this.state = { ...this.state, ...patch };
    if (patch.preferredLanguage && typeof document !== "undefined") {
      document.documentElement.lang = patch.preferredLanguage;
    }

    this.scheduleNotifyListeners();
  }

  private scheduleNotifyListeners(): void {
    if (this.notifyScheduled) {
      return;
    }

    this.notifyScheduled = true;

    const flush = () => {
      this.notifyScheduled = false;

      for (const listener of this.listeners) {
        listener(this.state);
      }
    };

    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(flush);
      return;
    }

    setTimeout(flush, 0);
  }

  private persistSession(
    roomCode: string,
    playerId: string,
    playerName: string,
    reconnectToken: string
  ): StoredControllerSession {
    const session = {
      reconnectToken,
      roomCode,
      playerId,
      playerName,
      savedAt: Date.now()
    };

    saveStoredSession(session);
    return session;
  }
}
