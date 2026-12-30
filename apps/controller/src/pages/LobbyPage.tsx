import { useEffect, useState } from "react";
import {
  hasHostControl,
  type PlayerSetupValue,
  type PlayerSnapshot,
  type RoomHostPreferencesRequest,
  type RoomSnapshot,
  type SupportedLanguage
} from "@open-party-lab/protocol";
import type { ThemeName } from "@open-party-lab/ui-kit";
import { resolveGameMaxPlayers, resolveGameMinPlayers } from "@open-party-lab/game-core";
import {
  HostGameCatalog,
  HostRoomSheet,
  HostTakeoverFooter
} from "../controller-ui/common/HostControlPanel.js";
import { FullscreenButton } from "../controller-ui/common/FullscreenButton.js";
import { LobbySetupControls } from "../controller-ui/common/LobbySetupControls.js";
import { PlayerProfileEditor } from "../controller-ui/common/PlayerProfileEditor.js";
import { getControllerText } from "../i18n/controllerText.js";

type AvailableRoomGame = RoomSnapshot["availableGames"][number];
type PlayerSetup = NonNullable<AvailableRoomGame["playerSetup"]>;
type PlayerSetupOption = PlayerSetup["options"][number];

interface LobbyPageProps {
  room: RoomSnapshot | null;
  player: PlayerSnapshot | null;
  error: string | null;
  onLeaveRoom: () => void;
  onSetReady: (isReady: boolean) => void;
  onSetProfile: (name: string, avatar: string | null) => Promise<string | null>;
  onSetPlayerSetup: (selectionKey: string, value: PlayerSetupValue) => void;
  onRequestHostControl: () => void;
  onCancelHostControl: () => void;
  onTransferHostControl: (targetPlayerId: string) => void;
  onReleaseHostControl: () => void;
  onSetTheme: (theme: ThemeName) => void;
  onSetLanguage: (language: SupportedLanguage) => void;
  onSetHostPreferences: (patch: Omit<RoomHostPreferencesRequest, "roomCode" | "wifiQrAvailable">) => void;
  onSelectGame: (gameId: string) => void;
  onHostAction: (gameId: string, action: unknown) => void;
  onStartRound: () => void;
  onBackToMenu: () => void;
  onKickPlayer: (playerId: string) => void;
}

function getPlayerSetupVisual(option: PlayerSetupOption): NonNullable<PlayerSetupOption["visual"]> {
  return option.visual ?? {
    primaryColor: "var(--accent)",
    secondaryColor: "var(--accent-soft)",
    accentColor: "var(--amber)"
  };
}

function resolvePlayerSetupOptionPortrait(
  room: RoomSnapshot,
  option: PlayerSetupOption
): PlayerSetupOption {
  const mapping = option.portraitPathBySetting;
  if (!mapping) return option;
  const settingValue = room.selectedGameSettings?.[mapping.settingKey];
  const themedPortraitPath =
    settingValue === undefined ? undefined : mapping.values[String(settingValue)];
  return themedPortraitPath ? { ...option, portraitPath: themedPortraitPath } : option;
}

function getPlayerSetupSelectionKey(setup: PlayerSetup): string {
  return setup.selectionKey ?? "character";
}

function getPlayerSetupValue(player: PlayerSnapshot | null, setup: PlayerSetup): PlayerSetupValue | undefined {
  const selectionKey = getPlayerSetupSelectionKey(setup);
  const storedValue = player?.setupSelections?.[selectionKey];
  if (storedValue !== undefined) return storedValue;
  if (setup.kind === "choice" && selectionKey === "character") {
    return player?.selectedCharacterId ?? undefined;
  }
  if (setup.kind === "multi-select" && setup.defaultValue) {
    return [...setup.defaultValue];
  }
  return undefined;
}

function isPlayerSetupSelectionMissing(player: PlayerSnapshot | null, selectedGame: AvailableRoomGame | undefined): boolean {
  const setup = selectedGame?.playerSetup;
  if (!setup || setup.required !== true) return false;
  const validOptionIds = new Set(setup.options.map((option) => option.id));
  const value = getPlayerSetupValue(player, setup);
  if (setup.kind === "choice") {
    return typeof value !== "string" || !validOptionIds.has(value);
  }
  if (!Array.isArray(value)) return true;
  const uniqueValidValues = [...new Set(value)].filter((entry) => validOptionIds.has(entry));
  return uniqueValidValues.length < setup.minSelections || uniqueValidValues.length > setup.maxSelections;
}

function renderPlayerSetupIcon(option: PlayerSetupOption | undefined, index: number, size = 27) {
  if (!option) {
    return <span style={{ color: "var(--line-strong)", fontWeight: 900 }}>{index + 1}</span>;
  }
  const visual = getPlayerSetupVisual(option);
  if (option.iconPath) {
    return (
      <span
        style={{
          width: size,
          height: size,
          backgroundColor: visual.accentColor,
          WebkitMask: `url(${option.iconPath}) center / contain no-repeat`,
          mask: `url(${option.iconPath}) center / contain no-repeat`,
          filter: "drop-shadow(0 1px 4px rgba(60, 43, 26, 0.25))"
        }}
      />
    );
  }
  if (option.portraitPath) {
    return (
      <img
        src={option.portraitPath}
        alt=""
        width={size}
        height={size}
        style={{ borderRadius: 8, objectFit: "cover", border: "1px solid var(--line)" }}
      />
    );
  }
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        display: "grid",
        placeItems: "center",
        background: visual.primaryColor,
        color: "var(--on-accent)",
        fontWeight: 900
      }}
    >
      {option.name.slice(0, 1)}
    </span>
  );
}

function renderChoicePlayerSetupChooser(
  room: RoomSnapshot,
  selectedGame: AvailableRoomGame,
  currentPlayer: PlayerSnapshot | null,
  text: ReturnType<typeof getControllerText>,
  onSetPlayerSetup: (selectionKey: string, value: PlayerSetupValue) => void
) {
  const setup = selectedGame.playerSetup;
  if (!setup || setup.kind !== "choice" || setup.options.length === 0) return null;

  const selectionKey = getPlayerSetupSelectionKey(setup);
  const playersBySelectionId = new Map<string, PlayerSnapshot[]>();
  for (const player of room.players) {
    const value = getPlayerSetupValue(player, setup);
    if (typeof value !== "string") continue;
    const players = playersBySelectionId.get(value) ?? [];
    players.push(player);
    playersBySelectionId.set(value, players);
  }

  if (setup.assignment === "balanced-random") {
    const current = getPlayerSetupValue(currentPlayer, setup);
    return (
      <section style={{ display: "grid", gap: 8 }} aria-label={setup.title}>
        <strong>{setup.title}</strong>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
          {setup.options.map((option) => {
            const members = playersBySelectionId.get(option.id) ?? [];
            const selected = current === option.id;
            const minimum = setup.minPlayersPerOption ?? 0;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => { if (!selected) onSetPlayerSetup(selectionKey, option.id); }}
                style={{
                  display: "grid",
                  gap: 6,
                  alignContent: "start",
                  minHeight: 74,
                  padding: 12,
                  textAlign: "left",
                  color: "var(--text-main)",
                  background: selected ? "var(--accent-soft)" : "var(--surface)",
                  overflowWrap: "anywhere",
                  borderRadius: "var(--radius-md)",
                  border: selected ? "2px solid var(--accent)" : "1px solid var(--line)"
                }}
              >
                <strong>{selected ? "✓ " : ""}{option.name} · {members.length}</strong>
                {members.map((player) => (
                  <span key={player.id} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: "0.86rem" }}>
                    {player.avatar ? (
                      <img src={player.avatar} alt="" width={20} height={20} style={{ borderRadius: "50%", objectFit: "cover" }} />
                    ) : null}
                    {player.name}
                    {!player.connected ? <small>{player.presence}</small> : player.isReady ? (
                      <span aria-label={text.connectedReady} style={{ color: "var(--success)" }}>✓</span>
                    ) : null}
                  </span>
                ))}
                {members.length < minimum ? (
                  <small style={{ color: "var(--danger)" }}>{text.minRequired(minimum)}</small>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section style={{ display: "grid", gap: 8 }}>
      <strong style={{ fontSize: "0.9rem" }}>{setup.title ?? text.characterChooseTitle}</strong>
      <div style={{ display: "grid", gap: 8 }}>
        {setup.options.map((setupOption) => {
          const option = resolvePlayerSetupOptionPortrait(room, setupOption);
          const currentValue = getPlayerSetupValue(currentPlayer, setup);
          const selectedByCurrentPlayer = currentValue === option.id;
          const selectedPlayers = playersBySelectionId.get(option.id) ?? [];
          const visual = getPlayerSetupVisual(option);

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onSetPlayerSetup(selectionKey, option.id)}
              style={{
                border: selectedByCurrentPlayer ? `2px solid ${visual.accentColor}` : "1px solid var(--line)",
                borderRadius: "var(--radius-md)",
                background: selectedByCurrentPlayer ? "var(--accent-soft)" : "var(--surface)",
                padding: "10px 12px",
                color: "var(--text-main)",
                textAlign: "left"
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: option.portraitPath || option.iconPath ? "52px 1fr" : "1fr",
                  gap: 10,
                  alignItems: "center"
                }}
              >
                {option.portraitPath || option.iconPath ? (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 12,
                      display: "grid",
                      placeItems: "center",
                      border: "1px solid var(--line)",
                      background: "var(--surface-muted)"
                    }}
                  >
                    {renderPlayerSetupIcon(option, 0, option.portraitPath ? 52 : 28)}
                  </div>
                ) : null}
                <div style={{ display: "grid", gap: 2 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                    <strong>{option.name}</strong>
                    {selectedByCurrentPlayer ? (
                      <span style={{ color: "var(--success)", fontWeight: 700, fontSize: "0.84rem" }}>✓</span>
                    ) : null}
                  </div>
                  {option.description ? (
                    <span style={{ color: "var(--text-muted)", fontSize: "0.8rem", lineHeight: 1.35 }}>
                      {option.description}
                    </span>
                  ) : null}
                  {selectedPlayers.length > 0 ? (
                    <small style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
                      {selectedPlayers.map((entry) => entry.name).join(", ")}
                    </small>
                  ) : null}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function renderMultiSelectPlayerSetupChooser(
  selectedGame: AvailableRoomGame,
  currentPlayer: PlayerSnapshot | null,
  text: ReturnType<typeof getControllerText>,
  onSetPlayerSetup: (selectionKey: string, value: PlayerSetupValue) => void
) {
  const setup = selectedGame.playerSetup;
  if (!setup || setup.kind !== "multi-select" || setup.options.length === 0) return null;

  const selectionKey = getPlayerSetupSelectionKey(setup);
  const value = getPlayerSetupValue(currentPlayer, setup);
  const selectedIds = Array.isArray(value) ? value : [];
  const selectedSet = new Set(selectedIds);
  const optionsById = new Map(setup.options.map((option) => [option.id, option]));
  const slots = Array.from({ length: setup.maxSelections }, (_, index) => optionsById.get(selectedIds[index]));
  const canReady = selectedIds.length >= setup.minSelections && selectedIds.length <= setup.maxSelections;
  const toggleOption = (optionId: string) => {
    if (selectedSet.has(optionId)) {
      if (selectedIds.length <= setup.minSelections) return;
      onSetPlayerSetup(selectionKey, selectedIds.filter((entry) => entry !== optionId));
      return;
    }
    if (selectedIds.length >= setup.maxSelections) return;
    onSetPlayerSetup(selectionKey, [...selectedIds, optionId]);
  };

  return (
    <section style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <strong style={{ fontSize: "0.9rem" }}>{setup.title ?? text.setupChooseTitle}</strong>
        <small style={{ color: canReady ? "var(--muted)" : "var(--danger)" }}>
          {selectedIds.length}/{setup.maxSelections}
        </small>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {slots.map((option, index) => {
          const visual = option ? getPlayerSetupVisual(option) : null;
          return (
            <div
              key={`${option?.id ?? "empty"}:${index}`}
              title={option?.name}
              style={{
                minHeight: 48,
                borderRadius: 10,
                border: option ? `1px solid ${visual?.accentColor ?? "var(--accent)"}` : "1px dashed var(--line-strong)",
                background: option ? "var(--surface)" : "var(--surface-muted)",
                display: "grid",
                placeItems: "center"
              }}
            >
              {renderPlayerSetupIcon(option, index, 24)}
            </div>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {setup.options.map((option) => {
          const selected = selectedSet.has(option.id);
          const visual = getPlayerSetupVisual(option);
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => toggleOption(option.id)}
              style={{
                minHeight: 58,
                borderRadius: 10,
                border: selected ? `2px solid ${visual.accentColor}` : "1px solid var(--line)",
                background: selected ? "var(--surface)" : "var(--surface-muted)",
                color: "var(--text-main)",
                display: "grid",
                gap: 3,
                placeItems: "center",
                padding: "6px 4px"
              }}
            >
              {renderPlayerSetupIcon(option, 0, 24)}
              <small style={{ color: "var(--text-muted)", fontSize: 10, lineHeight: 1.1 }}>
                {option.name}
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function LobbyPage({
  room,
  player,
  error,
  onLeaveRoom,
  onSetReady,
  onSetProfile,
  onSetPlayerSetup,
  onRequestHostControl,
  onCancelHostControl,
  onTransferHostControl,
  onReleaseHostControl,
  onSetTheme,
  onSetLanguage,
  onSetHostPreferences,
  onSelectGame,
  onHostAction,
  onStartRound,
  onBackToMenu,
  onKickPlayer
}: LobbyPageProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!menuOpen) setConfirmLeave(false);
  }, [menuOpen]);

  const text = getControllerText(room?.language);
  const currentPlayer = room?.players.find((entry) => entry.id === player?.id) ?? player;
  const inControl = Boolean(room && hasHostControl(room.hostControl, currentPlayer?.id));
  const selectedGame = room?.availableGames.find((game) => game.id === room.selectedGameId);
  const playerCount = room?.players.length ?? 0;
  const readyCount = (room?.players ?? []).filter((entry) => entry.isReady).length;
  const minimumPlayers = selectedGame ? resolveGameMinPlayers(selectedGame, room?.selectedGameSettings) : 0;
  const maximumPlayers = selectedGame ? resolveGameMaxPlayers(selectedGame, room?.selectedGameSettings) : 0;
  const missingPlayers = Math.max(0, minimumPlayers - playerCount);
  const tooManyPlayers = Boolean(selectedGame && playerCount > maximumPlayers);
  const playerSetup = selectedGame?.playerSetup;
  const playerSetupSelectionMissing = isPlayerSetupSelectionMissing(currentPlayer, selectedGame);
  const setupBlockedLabel = playerSetup?.kind === "multi-select"
    ? playerSetup.readyBlockedLabel ?? text.chooseSetupFirst
    : text.chooseCharacterFirst;
  const setupNeedsConfirm = Boolean(
    selectedGame?.lobbySetup?.confirmation &&
    room?.selectedGameSettings?.[selectedGame.lobbySetup.confirmation.settingKey] !== true
  );
  const allReady = selectedGame
    ? (minimumPlayers === 0 && playerCount === 0) || (room?.players ?? []).every((entry) => entry.isReady)
    : false;
  const isAutoReadyGame = Boolean(
    selectedGame &&
    selectedGame.roundCompletionMode === "wait_for_ready" &&
    (playerCount > 0 || minimumPlayers > 0)
  );
  const canHostStart = Boolean(
    selectedGame && missingPlayers === 0 && !tooManyPlayers && !setupNeedsConfirm && allReady
  );
  const hostStartBlockedReason = missingPlayers > 0
    ? text.missingPlayersShort(missingPlayers)
    : tooManyPlayers
      ? text.tooManyPlayers(maximumPlayers)
      : setupNeedsConfirm
        ? text.confirmSetupHint
        : !allReady
          ? text.waitingForReady(readyCount, playerCount)
          : null;

  const readyButton = (compact = false) => (
    <button
      type="button"
      onClick={() => onSetReady(!(currentPlayer?.isReady ?? false))}
      disabled={playerSetupSelectionMissing}
      style={{
        border: 0,
        borderRadius: "var(--radius-md)",
        background: currentPlayer?.isReady ? "var(--success)" : "var(--accent)",
        color: "var(--on-accent)",
        padding: compact ? "14px 14px" : "15px 18px",
        fontWeight: 800,
        fontSize: compact ? "0.92rem" : "1rem",
        opacity: playerSetupSelectionMissing ? 0.55 : 1,
        width: compact ? "auto" : "100%",
        whiteSpace: compact ? "nowrap" : undefined
      }}
    >
      {playerSetupSelectionMissing
        ? setupBlockedLabel
        : currentPlayer?.isReady
          ? `${text.ready} ✓`
          : text.ready}
    </button>
  );

  return (
    <div className="lobby-shell">
      <header className="lobby-topbar">
        <span className="lobby-code-pill">
          {inControl ? <span aria-hidden="true">👑</span> : null}
          {room?.code ?? "----"}
        </span>
        <div className="lobby-topbar-actions">
          {currentPlayer ? (
            <button
              type="button"
              className="lobby-profile-pill"
              onClick={() => setProfileOpen(true)}
              aria-label={text.profileLabel}
            >
              {currentPlayer.avatar ? (
                <img
                  src={currentPlayer.avatar}
                  alt=""
                  width={28}
                  height={28}
                  style={{ borderRadius: "50%", objectFit: "cover", flex: "0 0 auto" }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    background: currentPlayer.color,
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    flex: "0 0 auto"
                  }}
                >
                  {currentPlayer.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="lobby-profile-pill-name">{currentPlayer.name}</span>
            </button>
          ) : null}
          <FullscreenButton variant="inline" size={38} className="lobby-icon-btn" />
          <button
            type="button"
            className="lobby-icon-btn"
            aria-label={inControl ? text.hostRoomSettings : text.leaveRoom}
            onClick={() => setMenuOpen(true)}
          >
            {inControl ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {error ? <p style={{ color: "var(--danger)", margin: 0, fontSize: "0.86rem" }}>{error}</p> : null}

      {room && !selectedGame ? (
        inControl ? (
          <HostGameCatalog room={room} onSelectGame={onSelectGame} />
        ) : (
          <div
            style={{
              padding: "36px 16px",
              textAlign: "center",
              color: "var(--muted)",
              fontSize: "0.96rem"
            }}
          >
            {text.hostControlWaitingForGame(room.hostControl.holderName)}
          </div>
        )
      ) : null}

      {room && selectedGame ? (
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {inControl ? (
              <button
                type="button"
                className="lobby-takeover-link"
                onClick={onBackToMenu}
                style={{ flex: "0 0 auto" }}
              >
                ← {text.hostOtherGames}
              </button>
            ) : null}
            <strong
              style={{
                flex: 1,
                minWidth: 0,
                fontFamily: "var(--font-display)",
                fontSize: "1.2rem",
                fontWeight: 500,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
            >
              {selectedGame.displayName}
            </strong>
            {playerCount > 0 ? (
              <span style={{ fontSize: "0.82rem", color: "var(--muted)", fontFamily: "var(--font-mono)", flex: "0 0 auto" }}>
                {readyCount}/{playerCount} ✓
              </span>
            ) : null}
          </div>

          {inControl ? (
            <LobbySetupControls
              game={selectedGame}
              shuffleLabel={text.shuffleTeams}
              settings={room.selectedGameSettings ?? {}}
              disabled={false}
              language={room.language}
              rulesLabel={text.hostShowRules}
              onHostAction={onHostAction}
            />
          ) : null}

          {playerSetup?.kind === "choice"
            ? renderChoicePlayerSetupChooser(room, selectedGame, currentPlayer, text, onSetPlayerSetup)
            : null}

          {playerSetup?.kind === "multi-select"
            ? renderMultiSelectPlayerSetupChooser(selectedGame, currentPlayer, text, onSetPlayerSetup)
            : null}
        </div>
      ) : null}

      {room && !inControl && !selectedGame ? (
        <HostTakeoverFooter
          room={room}
          player={currentPlayer}
          onRequestControl={onRequestHostControl}
          onCancelRequest={onCancelHostControl}
        />
      ) : null}

      {room && selectedGame ? (
        <div className="lobby-sticky-bar">
          <div className="lobby-sticky-inner">
            {!inControl ? (
              readyButton()
            ) : isAutoReadyGame ? (
              readyButton()
            ) : (
              <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
                {playerCount > 0 && !currentPlayer?.isReady && !playerSetupSelectionMissing ? readyButton(true) : null}
                <button
                  type="button"
                  onClick={onStartRound}
                  disabled={!canHostStart}
                  style={{
                    flex: 1,
                    border: canHostStart ? 0 : "1px solid var(--line)",
                    borderRadius: "var(--radius-md)",
                    background: canHostStart ? "var(--accent)" : "var(--surface-muted)",
                    color: canHostStart ? "var(--on-accent)" : "var(--muted)",
                    padding: "15px 18px",
                    fontWeight: 800,
                    fontSize: "0.98rem"
                  }}
                >
                  {canHostStart ? text.hostControlStartRound : hostStartBlockedReason ?? text.hostControlStartRound}
                </button>
              </div>
            )}

            {!inControl ? (
              <HostTakeoverFooter
                room={room}
                player={currentPlayer}
                onRequestControl={onRequestHostControl}
                onCancelRequest={onCancelHostControl}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {profileOpen && currentPlayer && room ? (
        <div
          className="lobby-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={text.profileLabel}
          onClick={(event) => {
            if (event.target === event.currentTarget) setProfileOpen(false);
          }}
        >
          <div className="lobby-sheet">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontFamily: "var(--font-display)", fontSize: "1.15rem", fontWeight: 500 }}>
                {text.profileLabel}
              </strong>
              <button type="button" className="lobby-takeover-link" onClick={() => setProfileOpen(false)}>
                ✕
              </button>
            </div>
            <PlayerProfileEditor
              key={currentPlayer.id}
              player={currentPlayer}
              language={room.language}
              defaultOpen
              onSave={async (name, avatar) => {
                const err = await onSetProfile(name, avatar);
                if (!err) setProfileOpen(false);
                return err;
              }}
            />
          </div>
        </div>
      ) : null}

      {room && inControl ? (
        <HostRoomSheet
          open={menuOpen}
          room={room}
          player={currentPlayer}
          onClose={() => setMenuOpen(false)}
          onSetTheme={onSetTheme}
          onSetLanguage={onSetLanguage}
          onSetHostPreferences={onSetHostPreferences}
          onTransferControl={onTransferHostControl}
          onKickPlayer={onKickPlayer}
          onReleaseControl={onReleaseHostControl}
          onLeaveRoom={onLeaveRoom}
        />
      ) : null}

      {menuOpen && !inControl ? (
        <div
          className="lobby-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={text.leaveRoom}
          onClick={(event) => {
            if (event.target === event.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="lobby-sheet">
            <button
              type="button"
              style={{
                minHeight: 48,
                padding: "0 16px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--danger)",
                background: confirmLeave ? "var(--danger)" : "var(--danger-soft)",
                color: confirmLeave ? "#fff" : "var(--ink)",
                fontWeight: 700,
                width: "100%"
              }}
              onClick={() => {
                if (!confirmLeave) {
                  setConfirmLeave(true);
                  return;
                }
                setMenuOpen(false);
                onLeaveRoom();
              }}
            >
              {confirmLeave ? text.leaveRoomConfirm : text.leaveRoom}
            </button>
            <button
              type="button"
              className="lobby-takeover-link"
              style={{ width: "100%", minHeight: 44 }}
              onClick={() => setMenuOpen(false)}
            >
              {text.hostControlCancel}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
