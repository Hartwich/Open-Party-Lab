import { useEffect, useMemo, useState } from "react";
import { resolveGameMaxPlayers, resolveGameMinPlayers } from "@open-party-lab/game-core";
import {
  canManagePlayerRoster,
  hasActiveRound,
  hasPendingHostControlRequest,
  languageLabels,
  supportedLanguages,
  type AvailableGameDto,
  type PlayerSnapshot,
  type RoomHostPreferencesRequest,
  type RoomSnapshot,
  type SupportedLanguage
} from "@open-party-lab/protocol";
import { themeNames, type ThemeName } from "@open-party-lab/ui-kit";
import { getControllerText } from "../../i18n/controllerText.js";

function useHostControlCountdown(room: RoomSnapshot): number {
  const expiresAt = room.hostControl.pendingRequest?.expiresAt ?? null;
  const [remaining, setRemaining] = useState(() =>
    expiresAt === null ? 0 : Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
  );

  useEffect(() => {
    if (expiresAt === null) {
      setRemaining(0);
      return;
    }

    const update = () => setRemaining(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    update();
    const handle = setInterval(update, 1000);
    return () => clearInterval(handle);
  }, [expiresAt]);

  return remaining;
}

const labelStyle = {
  margin: 0,
  fontSize: ".72rem",
  letterSpacing: "1.4px",
  textTransform: "uppercase",
  color: "var(--muted)"
} as const;

const secondaryActionStyle = {
  minHeight: 46,
  padding: "0 14px",
  borderRadius: "var(--radius-md)",
  border: "1px solid var(--line)",
  background: "var(--surface-muted)",
  color: "var(--ink)",
  fontWeight: 600,
  width: "100%"
} as const;

function chipStyle(selected: boolean) {
  return {
    minHeight: 40,
    padding: "0 12px",
    borderRadius: "var(--radius-md)",
    border: selected ? "2px solid var(--accent)" : "1px solid var(--line)",
    background: selected ? "var(--accent-soft)" : "var(--surface-muted)",
    color: "var(--ink)",
    fontWeight: selected ? 700 : 500,
    fontSize: "0.86rem"
  } as const;
}

function gameFitsPlayerCount(game: AvailableGameDto, playerCount: number): boolean {
  const min = resolveGameMinPlayers(game, undefined);
  const max = resolveGameMaxPlayers(game, undefined);
  if (playerCount === 0) {
    return min === 0;
  }
  return playerCount >= min && playerCount <= max;
}

export interface HostGameCatalogProps {
  room: RoomSnapshot;
  onSelectGame: (gameId: string) => void;
}

/**
 * Compact 2-column game picker shown only when the controlling phone has no
 * game selected yet. Avoids duplicating multi-line descriptions from the TV.
 */
export function HostGameCatalog({ room, onSelectGame }: HostGameCatalogProps) {
  const text = getControllerText(room.language);
  const playerCount = room.players.length;
  const matchingCount = useMemo(
    () => room.availableGames.filter((game) => gameFitsPlayerCount(game, playerCount)).length,
    [room.availableGames, playerCount]
  );
  const [filterMode, setFilterMode] = useState<"matching" | "all">(
    playerCount > 0 && matchingCount > 0 ? "matching" : "all"
  );
  const [query, setQuery] = useState("");

  const effectiveFilter = matchingCount > 0 ? filterMode : "all";
  const visibleGames = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return room.availableGames.filter((game) => {
      if (effectiveFilter === "matching" && !gameFitsPlayerCount(game, playerCount)) {
        return false;
      }
      if (normalized && !game.displayName.toLowerCase().includes(normalized)) {
        return false;
      }
      return true;
    });
  }, [effectiveFilter, playerCount, query, room.availableGames]);

  return (
    <section style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {matchingCount > 0 ? (
          <button
            type="button"
            aria-pressed={effectiveFilter === "matching"}
            onClick={() => setFilterMode("matching")}
            style={chipStyle(effectiveFilter === "matching")}
          >
            {text.hostFilterMatching(matchingCount)}
          </button>
        ) : null}
        <button
          type="button"
          aria-pressed={effectiveFilter === "all"}
          onClick={() => setFilterMode("all")}
          style={chipStyle(effectiveFilter === "all")}
        >
          {text.hostFilterAll}
        </button>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={text.hostSearchPlaceholder}
          aria-label={text.hostSearchPlaceholder}
          style={{
            flex: "1 1 130px",
            minWidth: 110,
            minHeight: 40,
            padding: "0 12px",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--line)",
            background: "var(--surface)",
            color: "var(--ink)",
            fontSize: "0.88rem"
          }}
        />
      </div>

      <div className="lobby-catalog-grid">
        {visibleGames.map((game) => {
          const min = resolveGameMinPlayers(game, undefined);
          const max = resolveGameMaxPlayers(game, undefined);
          const fits = gameFitsPlayerCount(game, playerCount);
          const accent = game.visual?.accent ?? "var(--accent)";

          return (
            <button
              key={game.id}
              type="button"
              className={`lobby-game-tile${fits ? "" : " is-outside"}`}
              style={{ "--tile-accent": accent } as React.CSSProperties}
              onClick={() => onSelectGame(game.id)}
            >
              <span className="lobby-game-tile-name">{game.displayName}</span>
              <span className="lobby-game-tile-meta">{min}–{max}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export interface HostTakeoverFooterProps {
  room: RoomSnapshot;
  player: PlayerSnapshot | null;
  onRequestControl: () => void;
  onCancelRequest: () => void;
}

/**
 * Quiet, unobtrusive takeover strip placed BELOW the main lobby actions so
 * players aren't encouraged to steal control by mistake.
 */
export function HostTakeoverFooter({
  room,
  player,
  onRequestControl,
  onCancelRequest
}: HostTakeoverFooterProps) {
  const text = getControllerText(room.language);
  const playerId = player?.id ?? null;
  const requestPending = hasPendingHostControlRequest(room.hostControl, playerId);
  const otherHolder = room.hostControl.holderPlayerId ? room.hostControl.holderName : null;
  const remainingSeconds = useHostControlCountdown(room);

  if (requestPending) {
    return (
      <div className="lobby-takeover-footer">
        <span>{text.hostControlPendingCountdown(remainingSeconds)}</span>
        <button type="button" className="lobby-takeover-link" onClick={onCancelRequest}>
          {text.hostControlCancel}
        </button>
      </div>
    );
  }

  if (otherHolder) {
    return (
      <div className="lobby-takeover-footer">
        <span>👑 {otherHolder}</span>
        <button type="button" className="lobby-takeover-link" onClick={onRequestControl}>
          {text.hostControlRequestShort}
        </button>
      </div>
    );
  }

  return (
    <div className="lobby-takeover-footer">
      <button type="button" className="lobby-takeover-link" onClick={onRequestControl}>
        👑 {text.hostControlTake}
      </button>
    </div>
  );
}

export interface HostRoomSheetProps {
  open: boolean;
  room: RoomSnapshot;
  player: PlayerSnapshot | null;
  onClose: () => void;
  onSetTheme: (theme: ThemeName) => void;
  onSetLanguage: (language: SupportedLanguage) => void;
  onSetHostPreferences: (patch: Omit<RoomHostPreferencesRequest, "roomCode" | "wifiQrAvailable">) => void;
  onTransferControl: (targetPlayerId: string) => void;
  onKickPlayer: (playerId: string) => void;
  onReleaseControl: () => void;
  onLeaveRoom: () => void;
}

/**
 * Secondary room & TV controls sheet for the controlling phone. Keeps the main
 * lobby focused on picking a game or readying up.
 */
export function HostRoomSheet({
  open,
  room,
  player,
  onClose,
  onSetTheme,
  onSetLanguage,
  onSetHostPreferences,
  onTransferControl,
  onKickPlayer,
  onReleaseControl,
  onLeaveRoom
}: HostRoomSheetProps) {
  const text = getControllerText(room.language);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const prefs = room.hostPreferences;
  const canManageRoster = canManagePlayerRoster(room) && !hasActiveRound(room);

  useEffect(() => {
    if (!open) setConfirmLeave(false);
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="lobby-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={text.hostRoomSettings}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lobby-sheet">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <strong style={{ fontFamily: "var(--font-display)", fontSize: "1.15rem", fontWeight: 500 }}>
            {text.hostRoomSettings}
          </strong>
          <button type="button" className="lobby-takeover-link" onClick={onClose}>
            ✕
          </button>
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <p style={labelStyle}>{text.themeLabel}</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {themeNames.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={room.theme === name}
                onClick={() => onSetTheme(name)}
                style={chipStyle(room.theme === name)}
              >
                {name === "dark" ? text.themeDark : text.themeLight}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <p style={labelStyle}>{text.languageLabel}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {supportedLanguages.map((language) => (
              <button
                key={language}
                type="button"
                aria-pressed={room.language === language}
                onClick={() => onSetLanguage(language)}
                style={{ ...chipStyle(room.language === language), flex: "1 0 auto" }}
              >
                {languageLabels[language]}
              </button>
            ))}
          </div>
        </div>

        {prefs ? (
          <div style={{ display: "grid", gap: 10 }}>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--muted)" }}>
                <span>{text.musicVolumeLabel}</span>
                <span>{Math.round(prefs.musicVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.musicVolume * 100)}
                onChange={(event) =>
                  onSetHostPreferences({ musicVolume: Number(event.target.value) / 100 })
                }
                style={{ width: "100%", accentColor: "var(--accent)" }}
              />
            </label>

            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--muted)" }}>
                <span>{text.sfxVolumeLabel}</span>
                <span>{Math.round(prefs.sfxVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.sfxVolume * 100)}
                onChange={(event) =>
                  onSetHostPreferences({ sfxVolume: Number(event.target.value) / 100 })
                }
                style={{ width: "100%", accentColor: "var(--accent)" }}
              />
            </label>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                aria-pressed={prefs.autoHostFirstPlayer}
                onClick={() =>
                  onSetHostPreferences({ autoHostFirstPlayer: !prefs.autoHostFirstPlayer })
                }
                style={{ ...chipStyle(prefs.autoHostFirstPlayer), flex: "1 1 160px" }}
              >
                {text.autoHostFirstLabel}
              </button>
              {prefs.wifiQrAvailable ? (
                <button
                  type="button"
                  aria-pressed={prefs.wifiModalOpen}
                  onClick={() => onSetHostPreferences({ wifiModalOpen: !prefs.wifiModalOpen })}
                  style={{ ...chipStyle(prefs.wifiModalOpen), flex: "1 1 140px" }}
                >
                  {text.hostWifiQrToggle}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {room.players.length > 0 ? (
          <div style={{ display: "grid", gap: 6 }}>
            <p style={labelStyle}>
              {text.players} ({room.players.length})
            </p>
            {room.players.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 42,
                  padding: "0 10px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--line)",
                  background: "var(--surface-muted)"
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: entry.color,
                    flex: "0 0 auto",
                    opacity: entry.connected ? 1 : 0.4
                  }}
                />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.9rem" }}>
                  {entry.name}
                </span>
                {entry.id !== player?.id && entry.connected ? (
                  <button
                    type="button"
                    onClick={() => {
                      onTransferControl(entry.id);
                      onClose();
                    }}
                    style={{
                      minHeight: 32,
                      padding: "0 8px",
                      borderRadius: 8,
                      border: "1px solid var(--line)",
                      background: "var(--surface)",
                      color: "var(--ink)",
                      fontSize: "0.78rem",
                      fontWeight: 600
                    }}
                  >
                    👑 {text.hostControlTransfer}
                  </button>
                ) : null}
                {canManageRoster && entry.id !== player?.id ? (
                  <button
                    type="button"
                    aria-label={text.hostControlKick(entry.name)}
                    onClick={() => onKickPlayer(entry.id)}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      border: "1px solid var(--danger)",
                      background: "var(--danger-soft)",
                      color: "var(--danger)",
                      fontSize: "1rem",
                      lineHeight: 1
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div style={{ display: "grid", gap: 8 }}>
          <button
            type="button"
            style={secondaryActionStyle}
            onClick={() => {
              onClose();
              onReleaseControl();
            }}
          >
            {text.hostControlRelease}
          </button>
          <button
            type="button"
            style={{
              ...secondaryActionStyle,
              borderColor: "var(--danger)",
              background: confirmLeave ? "var(--danger)" : "var(--danger-soft)",
              color: confirmLeave ? "#fff" : "var(--ink)"
            }}
            onClick={() => {
              if (!confirmLeave) {
                setConfirmLeave(true);
                return;
              }
              onClose();
              onLeaveRoom();
            }}
          >
            {confirmLeave ? text.leaveRoomConfirm : text.leaveRoom}
          </button>
        </div>
      </div>
    </div>
  );
}
