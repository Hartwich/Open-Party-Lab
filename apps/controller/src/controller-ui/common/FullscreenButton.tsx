import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PropsWithChildren
} from "react";
import type { GameControllerFullscreenButtonOptions } from "@open-party-lab/game-core";
import type { SupportedLanguage } from "@open-party-lab/protocol";
import { getControllerText } from "../../i18n/controllerText.js";
import {
  enterFullscreen,
  exitFullscreen,
  isAppleMobile,
  isFullscreenActive,
  isStandaloneDisplayMode,
  supportsFullscreen,
  type FullscreenDocument
} from "../../app/fullscreenOverlay.js";

const MIN_SIZE = 32;
const MAX_SIZE = 56;
const DEFAULT_FLOATING_SIZE = 40;
const DEFAULT_INLINE_SIZE = 38;
const DEFAULT_OFFSET = 10;

function clampSize(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.round(Math.max(MIN_SIZE, Math.min(MAX_SIZE, value)));
}

function isForceFloating(placement: GameControllerFullscreenButtonOptions | undefined): boolean {
  if (!placement) return false;
  return Boolean(
    placement.floating === true
    || placement.anchor !== undefined
    || placement.offsetX !== undefined
    || placement.offsetY !== undefined
  );
}

interface FullscreenContextValue {
  active: boolean;
  standalone: boolean;
  supported: boolean;
  language: SupportedLanguage;
  placement?: GameControllerFullscreenButtonOptions;
  forceFloating: boolean;
  toggle: () => Promise<void>;
  registerInline: () => () => void;
  setGamePlacement: (next: GameControllerFullscreenButtonOptions | undefined) => void;
}

const FullscreenContext = createContext<FullscreenContextValue | null>(null);

/** Marks children as living inside a container (like ControllerFrame) that already docked an inline button. */
export const FullscreenFrameContext = createContext<boolean>(false);

export function useSetGameFullscreenPlacement(): (next: GameControllerFullscreenButtonOptions | undefined) => void {
  const ctx = useContext(FullscreenContext);
  return ctx?.setGamePlacement ?? (() => {});
}

function resolveFloatingPositionStyle(
  placement: GameControllerFullscreenButtonOptions | undefined,
  hasHostMenu: boolean
): CSSProperties {
  const anchor = placement?.anchor ?? "top-right";
  const offsetX = typeof placement?.offsetX === "number" && Number.isFinite(placement.offsetX)
    ? placement.offsetX
    : DEFAULT_OFFSET;
  const offsetY = typeof placement?.offsetY === "number" && Number.isFinite(placement.offsetY)
    ? placement.offsetY
    : DEFAULT_OFFSET;
  const hostMenuClearance = anchor === "bottom-right" && hasHostMenu ? 62 : 0;

  const style: CSSProperties = {
    position: "fixed",
    zIndex: 60
  };

  if (anchor.startsWith("top-")) {
    style.top = `calc(${offsetY}px + env(safe-area-inset-top, 0px))`;
  } else {
    style.bottom = `calc(${offsetY}px + env(safe-area-inset-bottom, 0px))`;
  }

  if (anchor.endsWith("-left")) {
    style.left = `calc(${offsetX}px + env(safe-area-inset-left, 0px))`;
  } else if (anchor.endsWith("-center")) {
    style.left = "50%";
    style.transform = offsetX !== 0 ? `translateX(calc(-50% + ${offsetX}px))` : "translateX(-50%)";
  } else {
    style.right = `calc(${offsetX + hostMenuClearance}px + env(safe-area-inset-right, 0px))`;
  }

  return style;
}

function FullscreenIcon({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 4H4v4" />
      <path d="M16 4h4v4" />
      <path d="M20 16v4h-4" />
      <path d="M4 16v4h4" />
      <path d="M9 9 4 4" />
      <path d="M15 9 20 4" />
      <path d="M15 15 20 20" />
      <path d="M9 15 4 20" />
    </svg>
  );
}

interface FullscreenButtonBaseProps {
  variant?: "inline" | "floating";
  size?: number;
  className?: string;
  style?: CSSProperties;
  ignoreFrameContext?: boolean;
}

function FullscreenButtonVisual({
  size,
  className,
  style,
  active,
  supported,
  language,
  onClick
}: {
  size: number;
  className?: string;
  style?: CSSProperties;
  active: boolean;
  supported: boolean;
  language: SupportedLanguage;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const text = getControllerText(language);
  const isHelpTrigger = !active && !supported;
  const label = isHelpTrigger
    ? text.fullscreenHelp
    : active
      ? `${text.exitFullscreen} (F)`
      : `${text.fullscreen} (F)`;
  const title = isHelpTrigger
    ? text.fullscreenHelp
    : active
      ? text.exitFullscreenHint
      : text.fullscreenHint;
  const iconSize = Math.round(size * 0.48);

  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-pressed={isHelpTrigger ? undefined : active}
      aria-haspopup={isHelpTrigger ? "dialog" : undefined}
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        event.currentTarget.blur();
        onClick();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      style={{
        position: "relative",
        display: "grid",
        placeItems: "center",
        flex: "0 0 auto",
        width: size,
        height: size,
        padding: 0,
        borderRadius: "999px",
        border: `1px solid ${active ? "var(--accent-strong)" : hovered ? "var(--accent)" : "var(--line)"}`,
        background: active ? "var(--accent)" : "var(--surface)",
        color: active ? "var(--on-accent)" : "var(--ink)",
        boxShadow: hovered || active ? "var(--shadow-panel)" : "var(--shadow-card)",
        cursor: "pointer",
        touchAction: "manipulation",
        outline: "none",
        transition: "transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease, background 160ms ease, color 160ms ease",
        ...style
      }}
    >
      <span
        data-controller-fullscreen-icon
        style={{
          display: "grid",
          placeItems: "center",
          transition: "transform 180ms ease",
          transform: hovered
            ? active ? "rotate(58deg)" : "rotate(18deg)"
            : active ? "rotate(45deg)" : "rotate(0deg)"
        }}
      >
        <FullscreenIcon size={iconSize} />
      </span>
    </button>
  );
}

export function FullscreenButton({
  variant = "inline",
  size,
  className,
  style,
  ignoreFrameContext = false
}: FullscreenButtonBaseProps) {
  const ctx = useContext(FullscreenContext);
  const insideFrame = useContext(FullscreenFrameContext);
  const shouldRenderInline = Boolean(
    ctx
    && variant === "inline"
    && !ctx.standalone
    && !ctx.forceFloating
    && (ignoreFrameContext || !insideFrame)
  );

  useLayoutEffect(() => {
    if (!shouldRenderInline || !ctx) {
      return undefined;
    }
    return ctx.registerInline();
  }, [shouldRenderInline, ctx?.registerInline]);

  if (!ctx || ctx.standalone || variant !== "inline" || !shouldRenderInline) {
    return null;
  }

  const resolvedSize = clampSize(ctx.placement?.size ?? size, DEFAULT_INLINE_SIZE);
  return (
    <FullscreenButtonVisual
      size={resolvedSize}
      className={className}
      style={style}
      active={ctx.active}
      supported={ctx.supported}
      language={ctx.language}
      onClick={() => void ctx.toggle()}
    />
  );
}

interface FullscreenProviderProps extends PropsWithChildren {
  language: SupportedLanguage;
  hasHostMenu?: boolean;
}

export function FullscreenProvider({ language, hasHostMenu = false, children }: FullscreenProviderProps) {
  const [gamePlacement, setGamePlacementState] = useState<GameControllerFullscreenButtonOptions | undefined>(undefined);
  const [active, setActive] = useState(() =>
    typeof document !== "undefined" ? isFullscreenActive(document as FullscreenDocument) : false
  );
  const [standalone, setStandalone] = useState(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return false;
    return isStandaloneDisplayMode(
      window.matchMedia("(display-mode: standalone)").matches,
      window.matchMedia("(display-mode: fullscreen)").matches,
      document as FullscreenDocument
    );
  });
  const [supported, setSupported] = useState(() =>
    typeof document !== "undefined" ? supportsFullscreen(document as FullscreenDocument) : false
  );
  const [inlineCount, setInlineCount] = useState(0);
  const [helpFailed, setHelpFailed] = useState<boolean | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const lastHelpTriggerRef = useRef<HTMLElement | null>(null);

  const registerInline = useCallback(() => {
    setInlineCount((count) => count + 1);
    return () => {
      setInlineCount((count) => Math.max(0, count - 1));
    };
  }, []);

  const setGamePlacement = useCallback((next: GameControllerFullscreenButtonOptions | undefined) => {
    setGamePlacementState((current) => {
      if (
        current === next
        || (
          current?.anchor === next?.anchor
          && current?.size === next?.size
          && current?.offsetX === next?.offsetX
          && current?.offsetY === next?.offsetY
          && current?.floating === next?.floating
        )
      ) {
        return current;
      }
      return next;
    });
  }, []);

  const syncBrowserState = useCallback(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const targetDocument = document as FullscreenDocument;
    setActive(isFullscreenActive(targetDocument));
    setSupported(supportsFullscreen(targetDocument));
    setStandalone(
      isStandaloneDisplayMode(
        window.matchMedia("(display-mode: standalone)").matches,
        window.matchMedia("(display-mode: fullscreen)").matches,
        targetDocument
      )
    );
  }, []);

  const showHelp = useCallback((failed: boolean) => {
    lastHelpTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setHelpFailed(failed);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (helpFailed !== null && !dialog.open) {
      dialog.showModal();
    } else if (helpFailed === null && dialog.open) {
      dialog.close();
    }
  }, [helpFailed]);

  const toggle = useCallback(async () => {
    if (standalone || dialogRef.current?.open) return;
    const targetDocument = document as FullscreenDocument;
    try {
      if (isFullscreenActive(targetDocument)) {
        await exitFullscreen(targetDocument);
        return;
      }
      if (!supportsFullscreen(targetDocument)) {
        showHelp(false);
        return;
      }
      await enterFullscreen(targetDocument);
    } catch {
      showHelp(true);
    } finally {
      syncBrowserState();
    }
  }, [standalone, showHelp, syncBrowserState]);

  useEffect(() => {
    const targetDocument = document as FullscreenDocument;
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const fullscreenQuery = window.matchMedia("(display-mode: fullscreen)");
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || dialogRef.current?.open) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName;
      const isFormField =
        tagName === "INPUT"
        || tagName === "TEXTAREA"
        || tagName === "SELECT"
        || target?.isContentEditable === true;
      if (isFormField || event.key.toLowerCase() !== "f") {
        return;
      }
      event.preventDefault();
      void toggle();
    };

    targetDocument.addEventListener("fullscreenchange", syncBrowserState);
    targetDocument.addEventListener("webkitfullscreenchange", syncBrowserState as EventListener);
    standaloneQuery.addEventListener("change", syncBrowserState);
    fullscreenQuery.addEventListener("change", syncBrowserState);
    window.addEventListener("keydown", handleKeydown);
    syncBrowserState();

    return () => {
      targetDocument.removeEventListener("fullscreenchange", syncBrowserState);
      targetDocument.removeEventListener("webkitfullscreenchange", syncBrowserState as EventListener);
      standaloneQuery.removeEventListener("change", syncBrowserState);
      fullscreenQuery.removeEventListener("change", syncBrowserState);
      window.removeEventListener("keydown", handleKeydown);
    };
  }, [syncBrowserState, toggle]);

  const forceFloating = isForceFloating(gamePlacement);
  const showFloating = !standalone && (forceFloating || inlineCount === 0);
  const floatingSize = clampSize(gamePlacement?.size, DEFAULT_FLOATING_SIZE);
  const text = getControllerText(language);

  const value = useMemo<FullscreenContextValue>(() => ({
    active,
    standalone,
    supported,
    language,
    placement: gamePlacement,
    forceFloating,
    toggle,
    registerInline,
    setGamePlacement
  }), [active, standalone, supported, language, gamePlacement, forceFloating, toggle, registerInline, setGamePlacement]);

  return (
    <FullscreenContext.Provider value={value}>
      {children}
      {showFloating ? (
        <FullscreenButtonVisual
          size={floatingSize}
          style={resolveFloatingPositionStyle(gamePlacement, hasHostMenu)}
          active={active}
          supported={supported}
          language={language}
          onClick={() => void toggle()}
        />
      ) : null}
      <dialog
        ref={dialogRef}
        aria-labelledby="controller-fullscreen-help-title"
        aria-describedby="controller-fullscreen-help-body"
        onClose={() => {
          setHelpFailed(null);
          lastHelpTriggerRef.current?.focus();
        }}
        style={{
          width: "min(360px, calc(100vw - 48px))",
          maxHeight: "calc(100dvh - 64px)",
          boxSizing: "border-box",
          overflowY: "auto",
          padding: 24,
          border: "1px solid var(--line)",
          borderRadius: 20,
          background: "var(--surface)",
          color: "var(--ink)",
          fontFamily: "var(--font-body)",
          boxShadow: "var(--shadow-panel)"
        }}
      >
        <h2 id="controller-fullscreen-help-title" style={{ margin: "0 0 12px", fontSize: "1.25rem" }}>
          {isAppleMobile() ? text.fullscreenInstallTitle : text.fullscreen}
        </h2>
        <p id="controller-fullscreen-help-body" style={{ margin: "0 0 20px", lineHeight: 1.5, whiteSpace: "pre-line" }}>
          {isAppleMobile()
            ? text.fullscreenInstallBody
            : helpFailed ? text.fullscreenFailed : text.fullscreenUnavailable}
        </p>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          style={{
            minHeight: 44,
            width: "100%",
            border: "1px solid var(--accent-strong)",
            borderRadius: 12,
            background: "var(--accent)",
            color: "var(--on-accent)",
            font: "inherit",
            cursor: "pointer"
          }}
        >
          {text.fullscreenHelpClose}
        </button>
      </dialog>
    </FullscreenContext.Provider>
  );
}
