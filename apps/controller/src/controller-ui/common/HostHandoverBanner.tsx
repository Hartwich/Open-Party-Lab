import { useEffect, useState } from "react";
import {
  hostControlHandoverMs,
  isAskedToHandOverHostControl,
  type PlayerSnapshot,
  type RoomSnapshot
} from "@open-party-lab/protocol";
import { getControllerText } from "../../i18n/controllerText.js";

export interface HostHandoverBannerProps {
  room: RoomSnapshot | null;
  player: PlayerSnapshot | null;
  onResolve: (playerId: string, grant: boolean) => void;
}

/**
 * Compact global prompt shown to the current host-control holder — in both the
 * lobby and mid-game — whenever another player requests a handover.
 */
export function HostHandoverBanner({ room, player, onResolve }: HostHandoverBannerProps) {
  const request =
    room && isAskedToHandOverHostControl(room.hostControl, player?.id)
      ? room.hostControl.pendingRequest
      : null;
  const expiresAt = request?.expiresAt ?? null;
  const requestId = request ? `${request.playerId}:${request.requestedAt}` : null;
  const [remainingMs, setRemainingMs] = useState(0);

  useEffect(() => {
    if (!expiresAt) {
      setRemainingMs(0);
      return;
    }

    try {
      navigator.vibrate?.(40);
    } catch {
      // Vibration is optional.
    }

    const tick = () => setRemainingMs(Math.max(0, expiresAt - Date.now()));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [expiresAt, requestId]);

  if (!room || !request) {
    return null;
  }

  const text = getControllerText(room.language);
  const seconds = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / hostControlHandoverMs) * 100));

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label={text.hostControlHandoverTitle}
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
        zIndex: 80,
        maxWidth: 520,
        margin: "0 auto",
        display: "grid",
        gap: 10,
        padding: 14,
        borderRadius: 16,
        border: "2px solid var(--accent)",
        background: "var(--surface)",
        color: "var(--ink)",
        boxShadow: "var(--shadow-panel)"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <strong style={{ fontSize: "0.96rem" }}>
          {text.hostControlHandoverBody(request.playerName)}
        </strong>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem", color: "var(--muted)", flex: "0 0 auto" }}>
          {seconds}s
        </span>
      </div>
      <div
        aria-hidden="true"
        style={{
          height: 4,
          borderRadius: 99,
          background: "var(--surface-muted)",
          overflow: "hidden"
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${progressPct}%`,
            background: "var(--accent)",
            transition: "width 180ms linear"
          }}
        />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button
          type="button"
          onClick={() => onResolve(request.playerId, false)}
          style={{
            minHeight: 44,
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--line)",
            background: "var(--surface-muted)",
            color: "var(--ink)",
            fontWeight: 600
          }}
        >
          {text.hostControlHandoverKeep}
        </button>
        <button
          type="button"
          onClick={() => onResolve(request.playerId, true)}
          style={{
            minHeight: 44,
            borderRadius: "var(--radius-md)",
            border: 0,
            background: "var(--accent)",
            color: "var(--on-accent)",
            fontWeight: 700
          }}
        >
          {text.hostControlHandoverGive}
        </button>
      </div>
    </div>
  );
}
