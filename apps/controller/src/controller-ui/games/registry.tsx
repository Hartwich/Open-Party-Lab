import type { ControllerLayoutKey } from "@open-party-lab/game-core";
import type { ControllerAppState } from "../../app/controllerSocketClient.js";
import type {
  ControllerLayoutModel,
  ReadyLayoutModel
} from "../layouts/models.js";
import { getControllerText } from "../../i18n/controllerText.js";
import { externalControllerGameLoaders } from "./.generated/externalGames.js";

export interface ControllerGameRenderContext {
  state: ControllerAppState;
  onInput: (input: unknown) => void;
  onSetReady?: (isReady: boolean) => void;
}

export interface ControllerGameRegistration {
  id: string;
  layoutKey: ControllerLayoutKey;
  buildLayout(context: ControllerGameRenderContext): ControllerLayoutModel;
}

function buildAutoReadyModel(
  context: ControllerGameRenderContext,
  label?: string
): ReadyLayoutModel | undefined {
  const { state, onSetReady } = context;
  const text = getControllerText(state.room?.language ?? state.preferredLanguage);
  const gameId = state.room?.selectedGameId;
  const selectedGame = gameId ? state.room?.availableGames.find((entry) => entry.id === gameId) : undefined;

  if (
    !selectedGame ||
    selectedGame.roundCompletionMode !== "wait_for_ready" ||
    state.game?.phase !== "finished" ||
    !state.room ||
    !state.player ||
    !onSetReady
  ) {
    return undefined;
  }

  const playerId = state.player.id;
  const currentPlayerReady = Boolean(
    state.room.players.find((player) => player.id === playerId)?.isReady ?? state.player.isReady
  );
  const readyCount = state.room.players.filter((player) => player.isReady).length;
  const playerCount = state.room.players.length;

  return {
    currentPlayerReady,
    readyCount,
    playerCount,
    label: label ?? text.ready,
    description: text.nextRoundDescription(readyCount, playerCount),
    language: state.room.language,
    onToggleReady: () => onSetReady(!currentPlayerReady)
  };
}

function withAutoReady(
  model: ControllerLayoutModel,
  context: ControllerGameRenderContext,
  label?: string
): ControllerLayoutModel {
  if ("ready" in model && model.ready) {
    return model;
  }

  const ready = buildAutoReadyModel(context, label);

  if (!ready) {
    return model;
  }

  return {
    ...model,
    ready
  } as ControllerLayoutModel;
}

export const controllerGameRegistry: Record<string, ControllerGameRegistration> = {};

const inFlightControllerGameLoads = new Map<string, Promise<ControllerGameRegistration | null>>();

export function hasKnownControllerGame(gameId: string | null | undefined): boolean {
  return Boolean(gameId && Object.prototype.hasOwnProperty.call(externalControllerGameLoaders, gameId));
}

function wrapRegistration(registration: ControllerGameRegistration): ControllerGameRegistration {
  return {
    ...registration,
    buildLayout(context: ControllerGameRenderContext) {
      return withAutoReady({
        ...registration.buildLayout(context),
        language: context.state.room?.language ?? context.state.preferredLanguage
      } as ControllerLayoutModel, context);
    }
  };
}

export async function loadControllerGame(gameId: string): Promise<ControllerGameRegistration | null> {
  if (Object.prototype.hasOwnProperty.call(controllerGameRegistry, gameId)) {
    return controllerGameRegistry[gameId];
  }

  const loader = externalControllerGameLoaders[gameId];
  if (!loader) {
    return null;
  }

  const existing = inFlightControllerGameLoads.get(gameId);
  if (existing) {
    return existing;
  }

  const promise = loader()
    .then((registration) => {
      const wrapped = wrapRegistration(registration);
      controllerGameRegistry[registration.id] = wrapped;
      controllerGameRegistry[gameId] = wrapped;
      return wrapped;
    })
    .catch((error) => {
      console.error(`[controller] Failed to load game "${gameId}":`, error);
      return null;
    })
    .finally(() => {
      inFlightControllerGameLoads.delete(gameId);
    });

  inFlightControllerGameLoads.set(gameId, promise);
  return promise;
}
