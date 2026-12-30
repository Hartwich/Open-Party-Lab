import { memo, useEffect, useRef, useState } from "react";
import { getChaosKommandoText } from "../../i18n/chaosKommandoText.js";
import { ReadyPanel } from "../common/ReadyPanel.js";
import { FullscreenButton } from "../common/FullscreenButton.js";
import type { ChaosKommandoLayoutModel } from "./models.js";

interface StickVector {
  x: number;
  y: number;
}

interface StickPadProps {
  label: string;
  accentColor: string;
  disabled: boolean;
  resetKey: string;
  onChange: (x: number, y: number) => void;
  size: string;
}

interface ControlVector {
  x: number;
  y: number;
}

const DEADZONE = 0.12;

function readableControlInk(color: string): string {
  if (!/^#[\da-f]{6}$/i.test(color)) return "var(--ink)";
  const channels = [1, 3, 5].map((at) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.179 ? "#000000" : "#ffffff";
}

function clampUnit(x: number, y: number): StickVector {
  const magnitude = Math.hypot(x, y);

  if (magnitude <= 0.0001) {
    return { x: 0, y: 0 };
  }

  if (magnitude <= 1) {
    return { x, y };
  }

  return {
    x: x / magnitude,
    y: y / magnitude
  };
}

function hasMeaningfulStickChange(previous: ControlVector, next: ControlVector): boolean {
  return Math.abs(previous.x - next.x) > 0.015 || Math.abs(previous.y - next.y) > 0.015;
}

function applyResponseMapping(x: number, y: number): ControlVector {
  const clamped = clampUnit(x, y);
  const magnitude = Math.hypot(clamped.x, clamped.y);

  if (magnitude <= DEADZONE) {
    return { x: 0, y: 0 };
  }

  const normalizedX = clamped.x / magnitude;
  const normalizedY = clamped.y / magnitude;
  const scaledMagnitude = (magnitude - DEADZONE) / (1 - DEADZONE);

  return {
    x: normalizedX * scaledMagnitude,
    y: normalizedY * scaledMagnitude
  };
}

const StickPad = memo(function StickPad({ label, accentColor, disabled, resetKey, onChange, size }: StickPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const lastVectorRef = useRef<ControlVector>({ x: 0, y: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  function emitMove(nextVector: ControlVector): void {
    if (!hasMeaningfulStickChange(lastVectorRef.current, nextVector)) {
      return;
    }

    lastVectorRef.current = nextVector;
    onChangeRef.current(nextVector.x, nextVector.y);
  }

  useEffect(() => {
    pointerIdRef.current = null;
    setOffset({ x: 0, y: 0 });
    if (lastVectorRef.current.x !== 0 || lastVectorRef.current.y !== 0) {
      lastVectorRef.current = { x: 0, y: 0 };
      onChangeRef.current(0, 0);
    }
  }, [disabled, resetKey]);

  useEffect(() => {
    return () => {
      if (lastVectorRef.current.x !== 0 || lastVectorRef.current.y !== 0) {
        onChangeRef.current(0, 0);
      }
    };
  }, []);

  function update(clientX: number, clientY: number): void {
    const pad = padRef.current;

    if (!pad) {
      return;
    }

    const rect = pad.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const range = Math.min(rect.width, rect.height) * 0.32;
    const rawX = (clientX - centerX) / range;
    const rawY = (clientY - centerY) / range;
    const display = clampUnit(rawX, rawY);
    const nextVector = applyResponseMapping(rawX, rawY);

    setOffset({
      x: display.x * range,
      y: display.y * range
    });
    emitMove(nextVector);
  }

  function reset(): void {
    pointerIdRef.current = null;
    setOffset({ x: 0, y: 0 });
    if (lastVectorRef.current.x !== 0 || lastVectorRef.current.y !== 0) {
      lastVectorRef.current = { x: 0, y: 0 };
      onChangeRef.current(0, 0);
    }
  }

  return (
    <div
      ref={padRef}
      onPointerDown={(event) => {
        if (disabled) {
          return;
        }

        pointerIdRef.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (disabled || pointerIdRef.current !== event.pointerId) {
          return;
        }

        event.preventDefault();
        update(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (pointerIdRef.current === event.pointerId) {
          reset();
        }
      }}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
      style={{
        position: "relative",
        width: size,
        aspectRatio: "1 / 1",
        borderRadius: "999px",
        border: `1px solid ${accentColor}`,
        background: disabled
          ? "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--line-strong) 70%, transparent) 0%, color-mix(in srgb, var(--paper) 96%, transparent) 78%)"
          : "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--accent) 18%, transparent) 0%, color-mix(in srgb, var(--paper) 96%, transparent) 78%)",
        boxShadow: disabled ? "none" : "0 18px 42px color-mix(in srgb, var(--accent) 18%, transparent)",
        touchAction: "none",
        userSelect: "none"
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "16%",
          borderRadius: "999px",
          border: "1px solid color-mix(in srgb, var(--muted) 16%, transparent)"
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: "34%",
          borderRadius: "999px",
          border: "1px solid color-mix(in srgb, var(--muted) 12%, transparent)"
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: "36%",
          aspectRatio: "1 / 1",
          borderRadius: "999px",
          transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
          background: accentColor,
          display: "grid",
          placeItems: "center",
          color: readableControlInk(accentColor),
          opacity: disabled ? 0.45 : 1,
          fontWeight: 900,
          letterSpacing: "0.02em",
          fontSize: "0.64rem",
          lineHeight: 1.15,
          whiteSpace: "pre-line"
        }}
      >
        {label.replace(" / ", "\n")}
      </div>
    </div>
  );
}, (previousProps, nextProps) =>
  previousProps.label === nextProps.label &&
  previousProps.accentColor === nextProps.accentColor &&
  previousProps.disabled === nextProps.disabled &&
  previousProps.resetKey === nextProps.resetKey &&
  previousProps.size === nextProps.size
);

/**
 * Muss mit `chargeWindowMs` im Chaos-Kommando-Server uebereinstimmen, sonst
 * zeigt der Balken volle Kraft an, bevor der Server sie erreicht hat.
 */
const chargeWindowMs = 1_750;

export function ChaosKommandoLayout({ model }: { model: ChaosKommandoLayoutModel }) {
  const text = getChaosKommandoText(model.language);
  const controlColor = model.accentColor ?? "#ae4938";
  const fireDisabled = model.fireDisabled ?? model.disabled;
  const [hudMode, setHudMode] = useState<"kommando" | "steuerung">("steuerung");
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== "undefined" ? window.innerHeight >= window.innerWidth : true
  );
  const [isCharging, setIsCharging] = useState(false);
  const [chargePct, setChargePct] = useState(0);
  const chargingSinceRef = useRef<number | null>(null);
  const endChargeRef = useRef<() => void>(() => undefined);
  const selectedWeapon = model.weapons.find((weapon) => weapon.selected) ?? null;
  const canOpenArsenalFromFire =
    !selectedWeapon && !model.disabled && model.isLocalPlayersTurn && model.weapons.length > 0;
  const fireButtonDisabled = !canOpenArsenalFromFire && fireDisabled;

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const handleResize = () => {
      setIsPortrait(window.innerHeight >= window.innerWidth);
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    chargingSinceRef.current = null;
    setIsCharging(false);
    setChargePct(0);
    setHudMode("steuerung");
  }, [model.resetKey, model.disabled]);

  useEffect(() => {
    if (!isCharging || chargingSinceRef.current === null) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (chargingSinceRef.current === null) {
        setChargePct(0);
        return;
      }

      setChargePct(Math.min(1, (Date.now() - chargingSinceRef.current) / chargeWindowMs));
    }, 40);

    return () => {
      window.clearInterval(timer);
    };
  }, [isCharging, model.resetKey]);

  useEffect(() => {
    if (model.fireMode !== "charged") {
      chargingSinceRef.current = null;
      setIsCharging(false);
      setChargePct(0);
    }
  }, [model.fireMode]);

  function beginCharge(): void {
    if (model.fireDisabled ?? model.disabled) {
      return;
    }

    chargingSinceRef.current = Date.now();
    setIsCharging(true);
    setChargePct(0);
    model.onFireStart();
  }

  // Firefox auf Android liefert `pointerup` nicht zuverlaessig am Button,
  // wenn der Finger waehrend des Haltens wandert. Global mitlauschen.
  useEffect(() => {
    if (!isCharging || typeof window === "undefined") {
      return undefined;
    }

    const release = () => {
      endChargeRef.current();
    };

    for (const event of ["pointerup", "pointercancel", "touchend", "touchcancel", "blur"]) {
      window.addEventListener(event, release);
    }

    return () => {
      for (const event of ["pointerup", "pointercancel", "touchend", "touchcancel", "blur"]) {
        window.removeEventListener(event, release);
      }
    };
  }, [isCharging]);

  function endCharge(): void {
    if (chargingSinceRef.current === null) {
      return;
    }

    chargingSinceRef.current = null;
    setIsCharging(false);
    setChargePct(0);
    model.onFireEnd();
  }

  endChargeRef.current = endCharge;

  function handleFirePointerDown(event: React.PointerEvent<HTMLButtonElement>): void {
    if (model.fireDisabled ?? model.disabled) {
      return;
    }

    event.preventDefault();

    if (model.fireMode === "instant") {
      model.onFireStart();
      return;
    }

    // setPointerCapture wirft in manchen mobilen Browsern fuer Touch-Pointer.
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Pointer Capture ist optional. */
    }

    beginCharge();
  }

  function handleFirePointerUp(): void {
    if (model.fireMode !== "charged") {
      return;
    }

    endCharge();
  }

  const layoutGap = "clamp(8px, 2.2vw, 12px)";
  const chipGap = "clamp(6px, 1.8vw, 8px)";
  const panelGap = "clamp(8px, 2.2vw, 12px)";
  const panelPadding = isPortrait ? "clamp(10px, 3vw, 14px)" : "clamp(12px, 2vw, 16px)";
  const panelRadius = "clamp(18px, 4.5vw, 22px)";
  const tileRadius = "clamp(14px, 3.6vw, 18px)";
  const iconSize = isPortrait ? "clamp(48px, 14vw, 60px)" : "clamp(48px, 8vw, 60px)";
  const stickSize = isPortrait ? "min(31vw, 24vh, 168px)" : "min(29vw, 48vh, 250px)";
  const fireSize = isPortrait ? "min(24vw, 17vh, 118px)" : "min(19vw, 28vh, 148px)";
  const weaponColumns = isPortrait ? "repeat(4, minmax(0, 1fr))" : "repeat(5, minmax(0, 1fr))";
  const arsenalTabLabel = selectedWeapon ? `${text.arsenal} · ${selectedWeapon.label}` : `${text.arsenal} · ${text.chooseWeapon}`;

  return (
    <div style={{ display: "grid", gap: layoutGap, width: "100%" }}>
      {model.ready ? <ReadyPanel ready={model.ready} /> : null}
      <div
        role="status"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          padding: "8px 12px",
          borderRadius: 16,
          border: "1px solid color-mix(in srgb, var(--muted) 16%, transparent)",
          background: "color-mix(in srgb, var(--surface) 64%, transparent)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              flexShrink: 0,
              background: model.isLocalPlayersTurn && !model.disabled ? controlColor : "var(--muted)"
            }}
          />
          <strong
            style={{
              fontSize: "0.84rem",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis"
            }}
          >
            {model.subtitle} · {model.turnOwnerLabel}
          </strong>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {model.stats?.map((stat) => (
            <span key={stat.label} style={statChipStyle(stat.highlighted ? controlColor : "var(--muted)")}>
              <strong>{stat.value}</strong> {stat.label}
            </span>
          ))}
          <span style={statChipStyle("var(--muted)")}>{model.windLabel}</span>
          <FullscreenButton variant="inline" size={32} />
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1.25fr",
          gap: chipGap,
          padding: "4px",
          borderRadius: 999,
          border: "1px solid color-mix(in srgb, var(--muted) 16%, transparent)",
          background: "color-mix(in srgb, var(--surface) 76%, transparent)"
        }}
      >
        <button
          type="button"
          onClick={() => setHudMode("steuerung")}
          style={modeToggleStyle(hudMode === "steuerung", controlColor)}
        >
          {text.controls}
        </button>

        <button
          type="button"
          onClick={() => setHudMode("kommando")}
          style={{
            ...modeToggleStyle(
              hudMode === "kommando",
              canOpenArsenalFromFire ? "var(--accent)" : selectedWeapon?.accentColor ?? model.accentColor
            ),
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }}
        >
          {arsenalTabLabel}
        </button>
      </div>

      {hudMode === "kommando" ? (
        <div
          style={{
            display: "grid",
            gap: panelGap,
            padding: panelPadding,
            borderRadius: panelRadius,
            border: "1px solid color-mix(in srgb, var(--muted) 16%, transparent)",
            background: "linear-gradient(180deg, color-mix(in srgb, var(--surface) 88%, transparent) 0%, color-mix(in srgb, var(--accent-strong) 98%, transparent) 100%)"
          }}
        >
          <div style={weaponInfoStyle}>
            <strong style={{ fontSize: "0.94rem" }}>
              {selectedWeapon ? selectedWeapon.label : text.chooseWeapon}
            </strong>
            <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
              {selectedWeapon ? selectedWeapon.subtitle : model.fireHint}
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gap: "clamp(6px, 2vw, 10px)",
              gridTemplateColumns: weaponColumns,
              alignItems: "stretch"
            }}
          >
            {model.weapons.map((weapon) => (
              <button
                key={weapon.id}
                type="button"
                disabled={weapon.disabled}
                aria-label={`${weapon.label}, ${weapon.ammoLabel}`}
                onClick={() => { weapon.onSelect(); setHudMode("steuerung"); }}
                style={{
                  position: "relative",
                  display: "grid",
                  justifyItems: "center",
                  alignContent: "space-between",
                  gap: 4,
                  width: "100%",
                  minHeight: "clamp(72px, 19vw, 88px)",
                  padding: "clamp(16px, 4vw, 18px) 6px 7px",
                  borderRadius: tileRadius,
                  border: weapon.selected
                    ? `1.5px solid ${weapon.accentColor ?? "var(--danger)"}`
                    : "1px solid color-mix(in srgb, var(--muted) 16%, transparent)",
                  background: weapon.selected
                    ? "linear-gradient(180deg, color-mix(in srgb, var(--danger) 18%, transparent) 0%, color-mix(in srgb, var(--surface) 72%, transparent) 100%)"
                    : "color-mix(in srgb, var(--surface) 68%, transparent)",
                  color: "var(--ink)",
                  opacity: weapon.disabled ? 0.42 : 1
                }}
              >
                <span style={ammoBadgeStyle(weapon.selected ? weapon.accentColor ?? "var(--danger)" : "var(--muted)")}>
                  {weapon.ammoLabel}
                </span>
                {weapon.iconPath ? (
                  <img
                    src={weapon.iconPath}
                    alt=""
                    style={{
                      width: iconSize,
                      height: "clamp(30px, 8vw, 38px)",
                      objectFit: "contain",
                      filter: weapon.disabled ? "grayscale(1)" : "none"
                    }}
                  />
                ) : null}
                <span
                  style={{
                    width: "100%",
                    fontSize: "0.62rem",
                    fontWeight: 800,
                    lineHeight: 1.1,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    textAlign: "center",
                    opacity: 0.9
                  }}
                >
                  {weapon.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: layoutGap }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
              alignItems: "center",
              gap: isPortrait ? "clamp(8px, 2.4vw, 12px)" : "clamp(14px, 2vw, 18px)"
            }}
          >
          <div style={{ display: "grid", justifyItems: "center" }}>
            <StickPad
              label={text.move}
              accentColor={model.accentColor ?? "var(--accent)"}
              disabled={model.disabled}
              resetKey={model.resetKey}
              onChange={model.onMoveChange}
              size={stickSize}
            />
          </div>

          <div style={{ display: "grid", justifyItems: "center" }}>
            <button
              type="button"
              disabled={fireButtonDisabled}
              onLostPointerCapture={handleFirePointerUp}
              onClick={() => {
                if (canOpenArsenalFromFire) {
                  setHudMode("kommando");
                }
              }}
              onKeyDown={(event) => {
                if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                  event.preventDefault();
                  if (canOpenArsenalFromFire) {
                    setHudMode("kommando");
                  } else {
                    model.fireMode === "charged" ? beginCharge() : model.onFireStart();
                  }
                }
              }}
              onKeyUp={(event) => {
                if ((event.key === " " || event.key === "Enter") && !canOpenArsenalFromFire) endCharge();
              }}
              onPointerDown={(event) => {
                if (canOpenArsenalFromFire) return;
                handleFirePointerDown(event);
              }}
              onPointerUp={() => {
                if (!canOpenArsenalFromFire) handleFirePointerUp();
              }}
              onPointerCancel={() => {
                if (!canOpenArsenalFromFire) handleFirePointerUp();
              }}
              onContextMenu={(event) => event.preventDefault()}
              style={{
                position: "relative",
                width: fireSize,
                aspectRatio: "1 / 1",
                borderRadius: "999px",
                overflow: "hidden",
                border: canOpenArsenalFromFire
                  ? `2px dashed ${controlColor}`
                  : "1px solid color-mix(in srgb, var(--danger) 34%, transparent)",
                background: fireButtonDisabled
                  ? "var(--surface-raised)"
                  : canOpenArsenalFromFire
                    ? `color-mix(in srgb, ${controlColor} 22%, var(--surface))`
                    : controlColor,
                color: fireButtonDisabled
                  ? "var(--ink-soft)"
                  : canOpenArsenalFromFire
                    ? "var(--ink)"
                    : readableControlInk(controlColor),
                boxShadow: fireButtonDisabled ? "none" : "0 14px 32px color-mix(in srgb, var(--danger) 20%, transparent)",
                touchAction: "none",
                userSelect: "none",
                WebkitUserSelect: "none",
                WebkitTouchCallout: "none"
              }}
            >
              {model.fireMode === "charged" && !canOpenArsenalFromFire ? (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    transform: `scaleY(${chargePct})`,
                    transformOrigin: "bottom",
                    background: "linear-gradient(180deg, color-mix(in srgb, var(--danger-soft) 16%, transparent) 0%, color-mix(in srgb, var(--danger-soft) 46%, transparent) 100%)",
                    pointerEvents: "none"
                  }}
                />
              ) : null}

              <div
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "grid",
                  placeItems: "center",
                  width: "100%",
                  height: "100%",
                  fontWeight: 900,
                  fontSize: "clamp(0.72rem, 2.2vw, 0.82rem)",
                  letterSpacing: "0.06em",
                  textAlign: "center",
                  padding: "clamp(6px, 1.8vw, 10px)"
                }}
              >
                {canOpenArsenalFromFire ? text.pickWeapon : model.fireLabel}
              </div>
            </button>
          </div>

          <div style={{ display: "grid", justifyItems: "center" }}>
            <StickPad
              label={text.aim}
              accentColor="var(--danger)"
              disabled={model.disabled}
              resetKey={model.resetKey}
              onChange={model.onAimChange}
              size={stickSize}
            />
          </div>
        </div>

      {/* Contextual single-row mobility & rope strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: model.ropeAttached
            ? "repeat(3, minmax(0, 1fr))"
            : model.onBackflip && model.onRopeToggle
              ? "repeat(3, minmax(0, 1fr))"
              : model.onBackflip || model.onRopeToggle
                ? "repeat(2, minmax(0, 1fr))"
                : "1fr",
          gap: 8
        }}
      >
        {model.ropeAttached ? (
          <>
            <button
              type="button"
              disabled={model.ropeDisabled ?? model.disabled}
              onClick={() => {
                model.onRopeToggle?.();
                setHudMode("steuerung");
              }}
              style={toggleStyle(true, model.accentColor)}
            >
              {text.release}
            </button>
            <button
              type="button"
              disabled={model.disabled}
              aria-pressed={model.ropeReeling}
              onPointerDown={(event) => {
                event.preventDefault();
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {}
                model.onReelChange?.(-1);
              }}
              onPointerUp={() => model.onReelChange?.(0)}
              onPointerCancel={() => model.onReelChange?.(0)}
              onLostPointerCapture={() => model.onReelChange?.(0)}
              onBlur={() => model.onReelChange?.(0)}
              onKeyDown={(event) => {
                if ((event.key === " " || event.key === "Enter") && !event.repeat) {
                  event.preventDefault();
                  model.onReelChange?.(-1);
                }
              }}
              onKeyUp={(event) => {
                if (event.key === " " || event.key === "Enter") model.onReelChange?.(0);
              }}
              style={{ ...toggleStyle(Boolean(model.ropeReeling), model.accentColor), touchAction: "none" }}
            >
              {text.pull}
            </button>
            <button
              type="button"
              disabled={model.disabled}
              onClick={model.onJump}
              style={toggleStyle(false, model.accentColor)}
            >
              {text.launch}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={model.disabled}
              onClick={model.onJump}
              style={toggleStyle(false, model.accentColor)}
            >
              {text.hop}
            </button>
            {model.onBackflip ? (
              <button
                type="button"
                disabled={model.disabled}
                onClick={model.onBackflip}
                style={toggleStyle(false, model.accentColor)}
              >
                {text.backflip}
              </button>
            ) : null}
            {model.onRopeToggle ? (
              <button
                type="button"
                disabled={model.ropeDisabled ?? model.disabled}
                onClick={() => {
                  model.onRopeToggle?.();
                  setHudMode("steuerung");
                }}
                style={toggleStyle(false, model.accentColor)}
              >
                {model.ropeUsesLabel ? `${text.hook} (${model.ropeUsesLabel})` : text.hook}
              </button>
            ) : null}
          </>
        )}
      </div>

      {model.fuseSeconds !== undefined && model.onSetFuse ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", justifyContent: "center" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)" }}>{text.fuse}</span>
          {[1, 2, 3, 4, 5].map((seconds) => (
            <button
              key={seconds}
              type="button"
              disabled={fireDisabled}
              onClick={() => model.onSetFuse?.(seconds)}
              style={toggleStyle(seconds === model.fuseSeconds, model.accentColor)}
            >
              {seconds}s
            </button>
          ))}
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "8px 12px",
          borderRadius: 14,
          border: "1px solid color-mix(in srgb, var(--muted) 12%, transparent)",
          background: "color-mix(in srgb, var(--surface) 48%, transparent)"
        }}
      >
        <div style={{ minWidth: 0, fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.25 }}>
          {selectedWeapon ? (
            <>
              <strong style={{ color: "var(--ink)" }}>{selectedWeapon.label}: </strong>
              <span>{model.fireHint}</span>
            </>
          ) : (
            <span>{model.fireHint ?? text.chooseWeapon}</span>
          )}
        </div>
        {model.onEndTurn ? (
          <button
            type="button"
            disabled={model.disabled || !model.isLocalPlayersTurn}
            onClick={model.onEndTurn}
            style={{
              ...toggleStyle(false, "var(--muted)"),
              flexShrink: 0,
              fontSize: "0.7rem",
              padding: "7px 11px"
            }}
          >
            {text.endTurn}
          </button>
        ) : null}
      </div>
        </div>
      )}
    </div>
  );
}

function modeToggleStyle(active: boolean, color: string | undefined) {
  const resolvedColor = color ?? "var(--accent)";

  return {
    borderRadius: 999,
    padding: "clamp(10px, 2.8vw, 12px) clamp(14px, 4vw, 16px)",
    border: `1px solid ${active ? resolvedColor : "transparent"}`,
    background: active ? `${resolvedColor}26` : "transparent",
    color: "var(--ink)",
    fontWeight: 800,
    fontSize: "clamp(0.76rem, 2.2vw, 0.84rem)",
    letterSpacing: "0.06em"
  } as const;
}

function toggleStyle(active: boolean, color: string | undefined) {
  const resolvedColor = color ?? "var(--accent)";

  return {
    borderRadius: 999,
    padding: "clamp(9px, 2.4vw, 10px) clamp(12px, 3.6vw, 16px)",
    border: `1px solid ${active ? resolvedColor : "color-mix(in srgb, var(--muted) 18%, transparent)"}`,
    background: active ? `${resolvedColor}22` : "color-mix(in srgb, var(--surface) 60%, transparent)",
    color: "var(--ink)",
    fontWeight: 800,
    fontSize: "clamp(0.74rem, 2.1vw, 0.82rem)",
    letterSpacing: "0.06em"
  } as const;
}

function statChipStyle(color: string) {
  return {
    borderRadius: 999,
    padding: "clamp(6px, 1.7vw, 7px) clamp(10px, 3vw, 11px)",
    background: `${color}1f`,
    color: "var(--ink)",
    border: `1px solid ${color}55`,
    fontSize: "clamp(0.74rem, 2vw, 0.8rem)"
  } as const;
}

const weaponInfoStyle = {
  display: "grid",
  gap: 4,
  padding: "clamp(10px, 2.8vw, 12px) clamp(12px, 3.4vw, 14px)",
  borderRadius: 18,
  border: "1px solid color-mix(in srgb, var(--muted) 12%, transparent)",
  background: "color-mix(in srgb, var(--surface) 56%, transparent)"
} as const;

function ammoBadgeStyle(color: string) {
  return {
    position: "absolute",
    top: "clamp(8px, 2.2vw, 10px)",
    left: "clamp(8px, 2.2vw, 10px)",
    borderRadius: 999,
    padding: "clamp(2px, 0.7vw, 3px) clamp(5px, 1.5vw, 6px)",
    minWidth: 0,
    textAlign: "center",
    background: `${color}1f`,
    border: `1px solid ${color}4d`,
    color: "var(--ink)",
    fontWeight: 800,
    fontSize: "clamp(0.62rem, 1.8vw, 0.68rem)",
    lineHeight: 1
  } as const;
}
