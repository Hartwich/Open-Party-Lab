import { useEffect, useState } from "react";
import { hasHostControl } from "@open-party-lab/protocol";
import { ControllerPage } from "../pages/ControllerPage.js";
import { HostGameMenu } from "../controller-ui/common/HostGameMenu.js";
import { HostHandoverBanner } from "../controller-ui/common/HostHandoverBanner.js";
import { FullscreenProvider } from "../controller-ui/common/FullscreenButton.js";
import { JoinPage } from "../pages/JoinPage.js";
import { LobbyPage } from "../pages/LobbyPage.js";
import { NotFoundPage } from "../pages/NotFoundPage.js";
import { ReconnectPage } from "../pages/ReconnectPage.js";
import { SafeAreaLayout } from "../controller-ui/layout/SafeAreaLayout.js";
import { useWakeHint } from "../hooks/useWakeHint.js";
import { mountControllerDebugOverlay } from "./debugOverlay.js";
import { readPrefilledRoomCode } from "./deviceSession.js";
import { ControllerSocketClient, type ControllerAppState } from "./controllerSocketClient.js";
import { getProfileText } from "../i18n/profileText.js";
import { loadControllerGame } from "../controller-ui/games/registry.js";

function resolveDefaultServerUrl(): string {
  if (import.meta.env.PROD || window.location.port === "3000") {
    return window.location.origin;
  }

  const hostname = window.location.hostname;

  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
    return "http://localhost:3000";
  }

  const host = hostname.includes(":") ? `[${hostname}]` : hostname;
  const protocol = window.location.protocol === "https:" ? "https:" : "http:";
  return `${protocol}//${host}:3000`;
}

const controllerClient = new ControllerSocketClient(import.meta.env.VITE_SERVER_URL ?? resolveDefaultServerUrl());

// HostGameMenu owns the pause through an effect. Keep its callback stable so
// room snapshots do not run the cleanup (resume) and immediately pause again.
const setRoundPaused = (paused: boolean): void => controllerClient.setRoundPaused(paused);

function resolvePage(state: ControllerAppState): "join" | "reconnect" | "lobby" | "controller" | "missing" {
  if (!state.room || !state.player) {
    return state.hasStoredSession ? "reconnect" : "join";
  }

  if (state.room.selectedGameId && state.room.currentRound) {
    return "controller";
  }

  return "lobby";
}

export function ControllerApp() {
  const [state, setState] = useState(controllerClient.getState());
  const [showDisconnectUi, setShowDisconnectUi] = useState(false);
  const [showManualRetry, setShowManualRetry] = useState(false);

  useWakeHint(Boolean(state.room));

  const selectedGameId = state.room?.selectedGameId ?? null;
  useEffect(() => {
    if (selectedGameId) {
      // Preload the selected game controller module while players are in the lobby.
      void loadControllerGame(selectedGameId);
    }
  }, [selectedGameId]);

  useEffect(() => {
    controllerClient.connect();

    return controllerClient.subscribe((nextState) => {
      setState(nextState);
    });
  }, []);

  useEffect(() => {
    if (!state.room || state.connected) {
      setShowDisconnectUi(false);
      setShowManualRetry(false);
      return;
    }

    const bannerTimer = setTimeout(() => setShowDisconnectUi(true), 600);
    const retryTimer = setTimeout(() => setShowManualRetry(true), 2_500);
    return () => {
      clearTimeout(bannerTimer);
      clearTimeout(retryTimer);
    };
  }, [state.connected, state.room]);

  useEffect(() => {
    return mountControllerDebugOverlay(controllerClient);
  }, []);

  const page = resolvePage(state);
  const language = state.room?.language ?? state.preferredLanguage;
  const connectionText = getProfileText(language);
  const showHostGameMenu = page === "controller" && Boolean(state.room && hasHostControl(state.room.hostControl, state.player?.id));

  return (
    <FullscreenProvider language={language} hasHostMenu={showHostGameMenu}>
    <SafeAreaLayout>
      {state.room && ((showDisconnectUi && !state.connected) || !state.room.hostConnected) && (
        <div className="connection-banner" role="status" aria-live="polite" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <span>{!state.connected ? connectionText.reconnecting : connectionText.hostOffline}</span>
          {!state.connected && showManualRetry ? (
            <button
              type="button"
              onClick={() => controllerClient.reconnectNow()}
              style={{
                padding: "4px 12px",
                borderRadius: 999,
                border: "1px solid currentColor",
                background: "transparent",
                color: "inherit",
                fontWeight: 700,
                fontSize: "0.85rem"
              }}
            >
              {connectionText.reconnectNow}
            </button>
          ) : null}
        </div>
      )}
      <fieldset className="connection-content" disabled={Boolean(state.room) && showDisconnectUi && !state.connected}>
      {page === "join" ? (
        <JoinPage
          defaultRoomCode={readPrefilledRoomCode()}
          connected={state.connected}
          error={state.error}
          language={state.room?.language ?? state.preferredLanguage}
          onJoin={(roomCode, playerName) => controllerClient.joinRoom(roomCode, playerName)}
        />
      ) : null}

      {page === "reconnect" ? (
        <ReconnectPage
          connected={state.connected}
          storedSession={state.storedSession}
          error={state.error}
          language={state.room?.language ?? state.preferredLanguage}
          onReconnect={() => controllerClient.resumeSession()}
          onReset={() => controllerClient.clearStoredSession({ rotateDeviceId: true, disconnect: true })}
        />
      ) : null}

      {page === "lobby" ? (
        <LobbyPage
          room={state.room}
          player={state.player}
          error={state.error}
          onLeaveRoom={() => controllerClient.leaveRoom()}
          onSetReady={(isReady) => controllerClient.setReady(isReady)}
          onSetProfile={(name, avatar) => controllerClient.setProfile(name, avatar)}
          onSetPlayerSetup={(selectionKey, value) => controllerClient.setPlayerSetup(selectionKey, value)}
          onRequestHostControl={() => controllerClient.requestHostControl()}
          onCancelHostControl={() => controllerClient.cancelHostControlRequest()}
          onTransferHostControl={(targetPlayerId) => controllerClient.transferHostControl(targetPlayerId)}
          onReleaseHostControl={() => controllerClient.releaseHostControl()}
          onSetTheme={(theme) => controllerClient.setTheme(theme)}
          onSetLanguage={(language) => controllerClient.setRoomLanguage(language)}
          onSetHostPreferences={(patch) => controllerClient.setHostPreferences(patch)}
          onSelectGame={(gameId) => controllerClient.selectGame(gameId)}
          onHostAction={(gameId, action) => controllerClient.sendGameHostAction(gameId, action)}
          onStartRound={() => controllerClient.startRound()}
          onBackToMenu={() => controllerClient.returnToGameSelection()}
          onKickPlayer={(playerId) => controllerClient.kickPlayer(playerId)}
        />
      ) : null}

      {page === "controller" ? (
        <>
          <ControllerPage
            state={state}
            onLeaveRoom={() => controllerClient.leaveRoom()}
            onInput={(input) => controllerClient.sendInput(input)}
            onSetReady={(isReady) => controllerClient.setReady(isReady)}
          />
          {/* Only the phone driving the room gets this, and only while a round
              is running — it is the host's menu, not a player's. */}
          {state.room && hasHostControl(state.room.hostControl, state.player?.id) ? (
            <HostGameMenu
              room={state.room}
              onSetPaused={setRoundPaused}
              onSetTheme={(theme) => controllerClient.setTheme(theme)}
              onSetLanguage={(language) => controllerClient.setRoomLanguage(language)}
              onSetHostPreferences={(patch) => controllerClient.setHostPreferences(patch)}
              onBackToMenu={() => controllerClient.returnToGameSelection()}
              onReleaseControl={() => controllerClient.releaseHostControl()}
            />
          ) : null}
        </>
      ) : null}

      {page === "missing" ? <NotFoundPage language={state.room?.language ?? state.preferredLanguage} /> : null}
      <HostHandoverBanner
        room={state.room}
        player={state.player}
        onResolve={(playerId, grant) => controllerClient.resolveHostControl(playerId, grant)}
      />
      </fieldset>
    </SafeAreaLayout>
    </FullscreenProvider>
  );
}
