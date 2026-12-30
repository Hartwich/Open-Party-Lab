import type { HostGame } from "@open-party-lab/game-core";
import { externalHostGameLoaders } from "./.generated/externalGames.js";

/**
 * Loaded games, keyed by id.
 *
 * Games are code-split and loaded dynamically when selected in a room or
 * launched, keeping initial host startup lean even with 20+ installed games.
 */
export const hostGameRegistry: Record<string, HostGame> = {};

const inFlightHostGameLoads = new Map<string, Promise<HostGame | null>>();

export function hasKnownHostGame(gameId: string | null | undefined): boolean {
  return Boolean(gameId && Object.prototype.hasOwnProperty.call(externalHostGameLoaders, gameId));
}

export function isHostGameLoaded(gameId: string | null | undefined): boolean {
  return Boolean(gameId && Object.prototype.hasOwnProperty.call(hostGameRegistry, gameId));
}

export async function loadHostGame(gameId: string): Promise<HostGame | null> {
  if (Object.prototype.hasOwnProperty.call(hostGameRegistry, gameId)) {
    return hostGameRegistry[gameId];
  }

  const loader = externalHostGameLoaders[gameId];
  if (!loader) {
    return null;
  }

  const existing = inFlightHostGameLoads.get(gameId);
  if (existing) {
    return existing;
  }

  const promise = loader()
    .then((game) => {
      hostGameRegistry[game.id] = game;
      hostGameRegistry[gameId] = game;
      return game;
    })
    .catch((error) => {
      console.error(`[host] Failed to load game "${gameId}":`, error);
      return null;
    })
    .finally(() => {
      inFlightHostGameLoads.delete(gameId);
    });

  inFlightHostGameLoads.set(gameId, promise);
  return promise;
}
