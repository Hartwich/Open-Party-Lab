/**
 * What a game owns on the shared screen.
 *
 * The platform provides the room, the catalog, the round lifecycle and the
 * shared libraries. Everything a player looks at *during* a game — the intro,
 * the playfield and the result screen — belongs to the game itself.
 *
 * Before this contract existed the platform carried a scoreboard scene, a
 * round-intro scene and a growing chain of `if (gameId === "…")` checks that
 * suppressed them for the three games that had outgrown them. Those checks are
 * now declarations a game makes about itself.
 */

/** Lifecycle screens a game can take over from the platform. */
export type HostOwnedScreen = "round_intro" | "result";

/**
 * Platform chrome a game can opt out of.
 *
 * Defaults are permissive: a game that declares nothing gets the full chrome,
 * which is the right behaviour for a simple game that has no reason to hide it.
 */
export interface GameHostChromeOptions {
  /** QR / join card. Off for games that need the whole screen in the lobby. */
  joinOverlay?: boolean;
  /** Room code, connection and player-count strip in the corner. */
  hud?: boolean;
  /** Room code inside scene headers. Off for games that show it themselves. */
  roomCode?: boolean;
  /** Whether the join card stays visible once a round has finished. */
  joinOverlayWhenFinished?: boolean;
}

export const defaultHostChrome: Required<GameHostChromeOptions> = {
  joinOverlay: true,
  hud: true,
  roomCode: true,
  joinOverlayWhenFinished: true
};

/** Resolves a game's chrome preferences against the platform defaults. */
export function resolveHostChrome(
  options: GameHostChromeOptions | undefined
): Required<GameHostChromeOptions> {
  return { ...defaultHostChrome, ...options };
}

/**
 * Phone chrome a game can opt out of.
 *
 * Layouts that fill the screen — gamepads, joysticks, drawing boards — used to
 * be listed by id inside the controller page. A game now states what it needs.
 */
/** Corner or edge anchor when a game chooses a floating fullscreen button. */
export type ControllerFullscreenAnchor =
  | "top-right"
  | "top-left"
  | "top-center"
  | "bottom-right"
  | "bottom-left"
  | "bottom-center";

/** Per-game placement and sizing for the shared controller fullscreen button. */
export interface GameControllerFullscreenButtonOptions {
  /** Edge/corner anchor when floating (setting this opts into floating mode). */
  anchor?: ControllerFullscreenAnchor;
  /** Button diameter in CSS pixels (clamped to 32..56). */
  size?: number;
  /** Horizontal offset from the anchored edge in CSS pixels. */
  offsetX?: number;
  /** Vertical offset from the anchored edge in CSS pixels. */
  offsetY?: number;
  /** Force floating mode even when the layout provides an inline slot. */
  floating?: boolean;
}

export interface GameControllerChromeOptions {
  /** Hide title, phase, score and sign-out; the layout owns the screen. */
  minimal?: boolean;
  /** Wider frame, for gamepad-style and dense board layouts. */
  wide?: boolean;
  /** No frame at all. */
  bare?: boolean;
  /** Keep the frame but drop the phase subtitle. */
  hideSubtitle?: boolean;
  /** Keep scores exclusive to the shared host screen. */
  hideScore?: boolean;
  /** Optional placement/size override for the shared controller fullscreen button. */
  fullscreenButton?: GameControllerFullscreenButtonOptions;
}

export const defaultControllerChrome: Required<Omit<GameControllerChromeOptions, "fullscreenButton">> = {
  minimal: false,
  wide: false,
  bare: false,
  hideSubtitle: false,
  hideScore: false
};

export type ResolvedControllerChrome = Required<Omit<GameControllerChromeOptions, "fullscreenButton">> & {
  fullscreenButton?: GameControllerFullscreenButtonOptions;
};

/** Resolves a game's phone chrome against the platform defaults. */
export function resolveControllerChrome(
  options: GameControllerChromeOptions | undefined
): ResolvedControllerChrome {
  return { ...defaultControllerChrome, ...options };
}

/**
 * Catalog appearance.
 *
 * `accent` is the only required value; the platform derives card surfaces and
 * tints from it so every catalog entry keeps the same lightness.
 */
/**
 * Catalog glyphs the platform can draw.
 *
 * A game picks a name from this list instead of the platform keeping a table of
 * game ids — that table is exactly what the decoupling work removed. The set is
 * deliberately small and pictorial: the catalog should read as a shelf of
 * boxes, not as a list of words.
 */
export type GameGlyphName =
  | "swords"
  | "brush"
  | "cards"
  | "chat"
  | "cannon"
  | "car"
  | "bird"
  | "mask"
  | "bolt"
  | "sparkles"
  | "wand"
  | "tower"
  | "drama"
  | "question"
  | "ghost"
  | "hand"
  | "grid"
  | "puck"
  | "star";

export interface GameVisualDefinition {
  /** `#rrggbb`. Muted, earthy hues read best on the warm paper background. */
  accent: string;
  /** Short category word above the title, e.g. "Arena", "Words". */
  eyebrow?: string;
  /** Catalog glyph. Falls back to the abstract mark when omitted. */
  icon?: GameGlyphName;
  /** Optional SVG served from the game's public assets. Wins over `icon`. */
  iconPath?: string;
}

/**
 * Broadcast tuning.
 *
 * Two games needed hand-written exceptions in the state broadcaster: one sends
 * large per-tick state that compresses well into deltas, the other floods the
 * controllers. Both are now numbers a game declares.
 */
export interface GameBroadcastPolicy {
  /** Deliver discrete state changes reliably; do not throttle or drop their confirmations. */
  reliableState?: boolean;
  /** Minimum gap between host state emits while playing. */
  hostStateIntervalMs?: number;
  /** Minimum gap between controller state emits while playing. */
  controllerStateIntervalMs?: number;
  /**
   * Whether the server may send incremental host patches instead of full
   * state. The game's protocol package must define the patch shape.
   */
  supportsHostPatches?: boolean;
  /**
   * Skip the immediate state broadcast after a player input while the round is
   * playing, and let the next tick carry it instead.
   *
   * For games whose inputs only take effect inside `tick` (a stick that sets a
   * direction), that broadcast carries nothing new, costs a full state build per
   * input and knocks the host stream off its tick rhythm. Phase changes are
   * never deferred, and games without a `tick` ignore the flag.
   */
  deferInputBroadcastToTick?: boolean;
}

/**
 * Background music.
 *
 * The platform owns the synthesiser and a set of generic instrument templates;
 * a game picks one and tunes it. This keeps the audio engine shared without the
 * platform holding a table of game ids.
 */
export interface GameAudioTrack {
  /** Instrument template: "lobby", "battle", "chase", "arcade", "gentle", … */
  profile: string;
  bpm?: number;
  rootMidi?: number;
  masterGain?: number;
  /** Duration of the transition into this track. Defaults to 0.45 seconds. */
  crossfadeSeconds?: number;
}

export interface GameAudioDefinition {
  track: GameAudioTrack;
  /** Overrides keyed by the public game state's `stage` field. */
  trackByStage?: Readonly<Record<string, GameAudioTrack>>;
  /**
   * Per-setting overrides, so a game can swap its track when a lobby setting
   * changes — theme pickers, difficulty, and so on.
   */
  trackBySetting?: {
    settingKey: string;
    values: Readonly<Record<string, GameAudioTrack>>;
  };
}

/** Resolves the track for the current lobby settings. */
export function resolveGameAudioTrack(
  audio: GameAudioDefinition | undefined,
  settings: Readonly<Record<string, string | number | boolean>> | undefined,
  stage?: string
): GameAudioTrack | undefined {
  if (!audio) {
    return undefined;
  }

  if (stage && audio.trackByStage?.[stage]) return audio.trackByStage[stage];

  const override = audio.trackBySetting;

  if (override && settings) {
    const value = settings[override.settingKey];

    if (value !== undefined) {
      const track = override.values[String(value)];

      if (track) {
        return track;
      }
    }
  }

  return audio.track;
}
