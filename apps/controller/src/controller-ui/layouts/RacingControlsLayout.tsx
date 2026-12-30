import { useEffect, useRef, useState } from "react";
import type {
  RacingControlKey,
  RacingControlsLayoutModel,
  RacingControlsState,
  RacingTelemetryModel
} from "./models.js";
import { getControllerText, type ControllerText } from "../../i18n/controllerText.js";
import { FullscreenButton } from "../common/FullscreenButton.js";

interface RacingControlsLayoutProps {
  model: RacingControlsLayoutModel;
}

interface ThumbOffset {
  x: number;
  y: number;
  active: boolean;
}

interface Vector2 {
  x: number;
  y: number;
}

const deadzone = 0.14;
const kartSteerDeadzone = 0.08;
const driveThreshold = 0.28;
const steeringEpsilon = 0.015;

const idleControls: RacingControlsState = {
  steering: 0,
  throttle: false,
  brake: false,
  drift: false,
  boost: false,
  fire: false
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampMagnitude(x: number, y: number): Vector2 {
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

function applyDeadzone(x: number, y: number): Vector2 {
  const clamped = clampMagnitude(x, y);
  const magnitude = Math.hypot(clamped.x, clamped.y);

  if (magnitude <= deadzone) {
    return { x: 0, y: 0 };
  }

  const scaledMagnitude = (magnitude - deadzone) / (1 - deadzone);

  return {
    x: (clamped.x / magnitude) * scaledMagnitude,
    y: (clamped.y / magnitude) * scaledMagnitude
  };
}

function sameControls(a: RacingControlsState, b: RacingControlsState): boolean {
  return (
    Math.abs(a.steering - b.steering) <= steeringEpsilon &&
    a.throttle === b.throttle &&
    a.brake === b.brake &&
    a.drift === b.drift &&
    a.boost === b.boost &&
    a.fire === b.fire
  );
}

function resolveDriveControls(x: number, y: number): Pick<RacingControlsState, "steering" | "throttle" | "brake"> {
  const shaped = applyDeadzone(x, y);
  const steering = Math.abs(shaped.x) <= steeringEpsilon ? 0 : shaped.x;

  return {
    steering,
    throttle: shaped.y < -driveThreshold,
    brake: shaped.y > driveThreshold
  };
}

function shapeKartSteering(rawX: number): number {
  const clamped = clamp(rawX, -1, 1);
  if (Math.abs(clamped) <= kartSteerDeadzone) {
    return 0;
  }
  const scaled = (Math.abs(clamped) - kartSteerDeadzone) / (1 - kartSteerDeadzone);
  // Slight exponential curve gives fine control near center and crisp full-lock at edges.
  const curved = Math.pow(scaled, 1.15);
  return Math.sign(clamped) * curved;
}

interface RacingStickProps {
  text: ControllerText["inputs"];
  disabled: boolean;
  accentColor: string;
  steering: number;
  throttle: boolean;
  brake: boolean;
  onDriveChange: (controls: Pick<RacingControlsState, "steering" | "throttle" | "brake">) => void;
}

function RacingStick({ disabled, accentColor, steering, throttle, brake, onDriveChange, text }: RacingStickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [thumbOffset, setThumbOffset] = useState<ThumbOffset>({ x: 0, y: 0, active: false });

  function updateStick(clientX: number, clientY: number): void {
    const pad = padRef.current;

    if (!pad) {
      return;
    }

    const rect = pad.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxDistance = Math.min(rect.width, rect.height) * 0.34;
    const rawX = maxDistance > 0 ? (clientX - centerX) / maxDistance : 0;
    const rawY = maxDistance > 0 ? (clientY - centerY) / maxDistance : 0;
    const display = clampMagnitude(rawX, rawY);

    setThumbOffset({
      x: display.x * maxDistance,
      y: display.y * maxDistance,
      active: display.x !== 0 || display.y !== 0
    });
    onDriveChange(resolveDriveControls(rawX, rawY));
  }

  function resetStick(): void {
    pointerIdRef.current = null;
    setThumbOffset({ x: 0, y: 0, active: false });
    onDriveChange({
      steering: 0,
      throttle: false,
      brake: false
    });
  }

  function beginPointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (disabled) {
      return;
    }

    event.preventDefault();
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateStick(event.clientX, event.clientY);
  }

  function movePointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (disabled || pointerIdRef.current !== event.pointerId) {
      return;
    }

    event.preventDefault();
    updateStick(event.clientX, event.clientY);
  }

  function endPointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }

    resetStick();
  }

  const label = throttle ? "GAS" : brake ? "REV" : "DRIVE";

  return (
    <div
      style={{
        display: "grid",
        placeItems: "center",
        gap: 10,
        minWidth: 0
      }}
    >
      <div
        ref={padRef}
        aria-label={text.driveStick}
        role="application"
        onPointerDown={beginPointer}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onLostPointerCapture={endPointer}
        style={{
          position: "relative",
          width: "min(43vw, 62dvh, 270px)",
          minWidth: 150,
          aspectRatio: "1 / 1",
          borderRadius: "999px",
          touchAction: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
          background: disabled
            ? "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--surface-raised) 82%, transparent) 0%, color-mix(in srgb, var(--paper) 96%, transparent) 72%)"
            : "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--accent) 20%, transparent) 0%, color-mix(in srgb, var(--paper) 96%, transparent) 74%)",
          border: `1px solid ${disabled ? "color-mix(in srgb, var(--muted) 22%, transparent)" : accentColor}`,
          boxShadow: disabled
            ? "inset 0 0 0 1px color-mix(in srgb, var(--muted) 10%, transparent)"
            : "inset 0 0 0 1px color-mix(in srgb, var(--accent) 14%, transparent), 0 22px 48px color-mix(in srgb, var(--paper) 36%, transparent)"
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "10%",
            right: "10%",
            top: "50%",
            height: 2,
            background: "color-mix(in srgb, var(--ink-soft) 12%, transparent)"
          }}
        />
        <div
          style={{
            position: "absolute",
            top: "10%",
            bottom: "10%",
            left: "50%",
            width: 2,
            background: "color-mix(in srgb, var(--ink-soft) 12%, transparent)"
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: "19%",
            borderRadius: "999px",
            border: "1px solid color-mix(in srgb, var(--muted) 18%, transparent)"
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: "36%",
            borderRadius: "999px",
            border: "1px solid color-mix(in srgb, var(--muted) 14%, transparent)"
          }}
        />
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: "29%",
            aspectRatio: "1 / 1",
            transform: `translate(calc(-50% + ${thumbOffset.x}px), calc(-50% + ${thumbOffset.y}px))`,
            borderRadius: "999px",
            background: disabled
              ? "linear-gradient(180deg, color-mix(in srgb, var(--line-strong) 86%, transparent) 0%, color-mix(in srgb, var(--surface-raised) 98%, transparent) 100%)"
              : `linear-gradient(180deg, ${accentColor} 0%, color-mix(in srgb, var(--accent-strong) 94%, transparent) 100%)`,
            border: "1px solid color-mix(in srgb, var(--ink-soft) 24%, transparent)",
            boxShadow: thumbOffset.active
              ? "0 16px 34px color-mix(in srgb, var(--accent-strong) 34%, transparent)"
              : "0 10px 24px color-mix(in srgb, var(--surface) 28%, transparent)",
            display: "grid",
            placeItems: "center",
            color: "var(--ink)",
            fontWeight: 950,
            fontSize: "clamp(0.68rem, 2.2vw, 0.9rem)",
            letterSpacing: "0.06em",
            transition: pointerIdRef.current === null ? "transform 100ms ease-out, box-shadow 140ms ease-out" : "none"
          }}
        >
          {label}
        </div>
      </div>
      <div
        style={{
          minHeight: 18,
          color: "color-mix(in srgb, var(--ink-soft) 74%, transparent)",
          fontSize: "clamp(0.72rem, 2.5vw, 0.92rem)",
          fontWeight: 800,
          letterSpacing: "0.06em"
        }}
      >
        {steering < -0.18 ? text.left : steering > 0.18 ? text.right : throttle ? text.forward : brake ? text.reverse : text.ready}
      </div>
    </div>
  );
}

interface TriangleButtonProps {
  label: string;
  control: RacingControlKey;
  active: boolean;
  disabled: boolean;
  color: string;
  clipPath: string;
  style: React.CSSProperties;
  labelTop: string;
  onChange: (control: RacingControlKey, active: boolean) => void;
}

function TriangleButton({
  label,
  control,
  active,
  disabled,
  color,
  clipPath,
  style,
  labelTop,
  onChange
}: TriangleButtonProps) {
  const pointerIdRef = useRef<number | null>(null);

  function press(event: React.PointerEvent<HTMLButtonElement>): void {
    if (disabled) {
      return;
    }

    event.preventDefault();
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onChange(control, true);
  }

  function release(event: React.PointerEvent<HTMLButtonElement>): void {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }

    pointerIdRef.current = null;
    onChange(control, false);
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      style={{
        position: "absolute",
        padding: 0,
        border: "3px solid color-mix(in srgb, var(--paper) 92%, transparent)",
        clipPath,
        background: disabled
          ? "linear-gradient(180deg, color-mix(in srgb, var(--line-strong) 90%, transparent) 0%, color-mix(in srgb, var(--surface-raised) 98%, transparent) 100%)"
          : active
            ? `linear-gradient(180deg, ${color} 0%, ${color} 100%)`
            : `linear-gradient(180deg, ${color} 0%, ${color} 100%)`,
        color: "var(--ink)",
        fontWeight: 950,
        fontSize: "clamp(0.72rem, 2.6vw, 1.02rem)",
        letterSpacing: "0.04em",
        textShadow: "0 2px 8px color-mix(in srgb, var(--paper) 48%, transparent)",
        boxShadow: active ? `0 0 26px ${color}` : "0 18px 34px color-mix(in srgb, var(--paper) 24%, transparent)",
        touchAction: "none",
        WebkitTapHighlightColor: "transparent",
        ...style
      }}
    >
      <span
        style={{
          position: "absolute",
          left: "50%",
          top: labelTop,
          transform: "translate(-50%, -50%)",
          lineHeight: 1,
          whiteSpace: "nowrap"
        }}
      >
        {label}
      </span>
    </button>
  );
}

interface ActionTriangleProps {
  text: ControllerText["inputs"];
  controls: RacingControlsState;
  disabled: boolean;
  onButtonChange: (control: RacingControlKey, active: boolean) => void;
}

function ActionTriangle({ controls, disabled, onButtonChange, text }: ActionTriangleProps) {
  return (
    <div
      aria-label={text.raceActions}
      style={{
        position: "relative",
        width: "min(43vw, 60dvh, 280px)",
        minWidth: 156,
        aspectRatio: "1 / 0.92",
        filter: "drop-shadow(0 20px 34px color-mix(in srgb, var(--paper) 34%, transparent))"
      }}
    >
      <TriangleButton
        label={text.boost}
        control="boost"
        active={controls.boost}
        disabled={disabled}
        color="var(--sage)"
        clipPath="polygon(50% 0%, 100% 100%, 0% 100%)"
        labelTop="72%"
        style={{
          left: "24%",
          top: "0%",
          width: "52%",
          height: "58%",
          zIndex: 3
        }}
        onChange={onButtonChange}
      />
      <TriangleButton
        label={text.fire}
        control="fire"
        active={controls.fire}
        disabled={disabled}
        color="var(--danger)"
        clipPath="polygon(0% 100%, 100% 100%, 94% 0%)"
        labelTop="76%"
        style={{
          left: "0%",
          bottom: "0%",
          width: "55%",
          height: "54%",
          zIndex: 2
        }}
        onChange={onButtonChange}
      />
      <TriangleButton
        label={text.drift}
        control="drift"
        active={controls.drift}
        disabled={disabled}
        color="var(--accent)"
        clipPath="polygon(6% 0%, 100% 100%, 0% 100%)"
        labelTop="76%"
        style={{
          right: "0%",
          bottom: "0%",
          width: "55%",
          height: "54%",
          zIndex: 2
        }}
        onChange={onButtonChange}
      />
    </div>
  );
}

// ============================================================================
// Mario Kart mode layout
// ============================================================================

const driftTierColors: Record<0 | 1 | 2 | 3, string> = {
  0: "var(--accent)",
  1: "#38bdf8",
  2: "#fb923c",
  3: "#d946ef"
};

interface HoldButtonProps {
  active: boolean;
  disabled: boolean;
  onChange: (active: boolean) => void;
  ariaLabel: string;
  style: React.CSSProperties;
  children: React.ReactNode;
}

function HoldButton({ active, disabled, onChange, ariaLabel, style, children }: HoldButtonProps) {
  const pointerIdRef = useRef<number | null>(null);

  function press(event: React.PointerEvent<HTMLButtonElement>): void {
    if (disabled) {
      return;
    }
    event.preventDefault();
    pointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onChange(true);
  }

  function release(event: React.PointerEvent<HTMLButtonElement>): void {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }
    pointerIdRef.current = null;
    onChange(false);
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={active}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      style={{
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTapHighlightColor: "transparent",
        cursor: disabled ? "default" : "pointer",
        transform: active && !disabled ? "scale(0.96)" : "scale(1)",
        transition: "transform 70ms ease-out",
        ...style
      }}
    >
      {children}
    </button>
  );
}

interface KartSteeringPadProps {
  text: ControllerText["inputs"];
  disabled: boolean;
  accentColor: string;
  steering: number;
  onSteerChange: (steering: number) => void;
}

function KartSteeringPad({ text, disabled, accentColor, steering, onSteerChange }: KartSteeringPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  function updateSteer(clientX: number): void {
    const pad = padRef.current;
    if (!pad) {
      return;
    }
    const rect = pad.getBoundingClientRect();
    const halfWidth = Math.max(1, rect.width * 0.42);
    const centerX = rect.left + rect.width / 2;
    const raw = (clientX - centerX) / halfWidth;
    onSteerChange(shapeKartSteering(raw));
  }

  function beginPointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (disabled) {
      return;
    }
    event.preventDefault();
    pointerIdRef.current = event.pointerId;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSteer(event.clientX);
  }

  function movePointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (disabled || pointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    updateSteer(event.clientX);
  }

  function endPointer(event: React.PointerEvent<HTMLDivElement>): void {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }
    pointerIdRef.current = null;
    setDragging(false);
    onSteerChange(0);
  }

  const wheelDeg = Math.round(steering * 58);
  const leftActive = steering < -0.12;
  const rightActive = steering > 0.12;

  return (
    <div
      ref={padRef}
      role="application"
      aria-label={text.steer}
      onPointerDown={beginPointer}
      onPointerMove={movePointer}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onLostPointerCapture={endPointer}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 150,
        borderRadius: 24,
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
        background: disabled
          ? "color-mix(in srgb, var(--surface-raised) 70%, transparent)"
          : `radial-gradient(circle at ${50 + steering * 28}% 50%, color-mix(in srgb, ${accentColor} 28%, transparent) 0%, color-mix(in srgb, var(--surface) 92%, transparent) 78%)`,
        border: `2px solid ${disabled ? "color-mix(in srgb, var(--line) 80%, transparent)" : dragging ? accentColor : `color-mix(in srgb, ${accentColor} 58%, var(--line))`}`,
        boxShadow: dragging && !disabled ? `inset 0 0 28px color-mix(in srgb, ${accentColor} 22%, transparent)` : "none"
      }}
    >
      {/* Left & Right directional zones */}
      <div
        style={{
          position: "absolute",
          inset: "0 50% 0 0",
          background: leftActive
            ? `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 26%, transparent) 0%, transparent 100%)`
            : "transparent",
          pointerEvents: "none"
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: "0 0 0 50%",
          background: rightActive
            ? `linear-gradient(270deg, color-mix(in srgb, ${accentColor} 26%, transparent) 0%, transparent 100%)`
            : "transparent",
          pointerEvents: "none"
        }}
      />

      {/* Horizontal track & center tick */}
      <div
        style={{
          position: "absolute",
          left: "10%",
          right: "10%",
          top: "50%",
          height: 6,
          transform: "translateY(-50%)",
          borderRadius: 999,
          background: "color-mix(in srgb, var(--ink-soft) 14%, transparent)",
          pointerEvents: "none"
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "18%",
          bottom: "18%",
          width: 2,
          transform: "translateX(-50%)",
          background: "color-mix(in srgb, var(--ink-soft) 14%, transparent)",
          pointerEvents: "none"
        }}
      />

      {/* Left/Right arrows */}
      <span
        style={{
          position: "absolute",
          left: 16,
          top: "50%",
          transform: "translateY(-50%)",
          fontSize: "clamp(1.2rem, 4vw, 1.8rem)",
          fontWeight: 900,
          color: leftActive ? accentColor : "color-mix(in srgb, var(--ink-soft) 38%, transparent)",
          pointerEvents: "none"
        }}
      >
        ◀
      </span>
      <span
        style={{
          position: "absolute",
          right: 16,
          top: "50%",
          transform: "translateY(-50%)",
          fontSize: "clamp(1.2rem, 4vw, 1.8rem)",
          fontWeight: 900,
          color: rightActive ? accentColor : "color-mix(in srgb, var(--ink-soft) 38%, transparent)",
          pointerEvents: "none"
        }}
      >
        ▶
      </span>

      {/* Rotating Steering Wheel Puck */}
      <div
        style={{
          position: "relative",
          width: "min(34vw, 42dvh, 132px)",
          aspectRatio: "1 / 1",
          transform: `translateX(${steering * 38}%) rotate(${wheelDeg}deg)`,
          transition: dragging ? "none" : "transform 110ms ease-out",
          borderRadius: "999px",
          border: `6px solid ${disabled ? "var(--line-strong)" : accentColor}`,
          background: "color-mix(in srgb, var(--paper) 90%, transparent)",
          boxShadow: disabled ? "none" : `0 10px 26px color-mix(in srgb, ${accentColor} 30%, transparent)`,
          display: "grid",
          placeItems: "center",
          pointerEvents: "none"
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 8,
            right: 8,
            height: 5,
            borderRadius: 4,
            background: disabled ? "var(--line-strong)" : "color-mix(in srgb, var(--ink-soft) 45%, transparent)"
          }}
        />
        <div
          style={{
            position: "absolute",
            top: "50%",
            bottom: 8,
            width: 5,
            borderRadius: 4,
            background: disabled ? "var(--line-strong)" : "color-mix(in srgb, var(--ink-soft) 45%, transparent)"
          }}
        />
        <div
          style={{
            width: "30%",
            aspectRatio: "1 / 1",
            borderRadius: "999px",
            background: disabled ? "var(--surface-raised)" : accentColor,
            border: "2px solid var(--paper)"
          }}
        />
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 10,
          left: "50%",
          transform: "translateX(-50%)",
          fontSize: "0.72rem",
          fontWeight: 900,
          letterSpacing: "0.1em",
          color: "color-mix(in srgb, var(--ink-soft) 72%, transparent)",
          pointerEvents: "none",
          whiteSpace: "nowrap"
        }}
      >
        {leftActive ? text.left : rightActive ? text.right : text.steer}
      </div>
    </div>
  );
}

interface KartControlsLayoutProps {
  model: RacingControlsLayoutModel;
  text: ControllerText["inputs"];
  accentColor: string;
}

function KartControlsLayout({ model, text, accentColor }: KartControlsLayoutProps) {
  const [controls, setControls] = useState<RacingControlsState>(idleControls);
  const [autoGas, setAutoGas] = useState(true);
  const [manualGas, setManualGas] = useState(false);
  const [countdownGas, setCountdownGas] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [steering, setSteering] = useState(0);
  const [driftHeld, setDriftHeld] = useState(false);
  const [fireHeld, setFireHeld] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== "undefined" ? window.innerHeight > window.innerWidth * 1.05 : false
  );

  useEffect(() => {
    function onResize(): void {
      setIsPortrait(window.innerHeight > window.innerWidth * 1.05);
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const controlsRef = useRef(controls);
  const onControlsChangeRef = useRef(model.onControlsChange);
  const keyStateRef = useRef({ left: false, right: false, up: false, down: false, drift: false, fire: false });

  useEffect(() => {
    onControlsChangeRef.current = model.onControlsChange;
  }, [model.onControlsChange]);

  const countdownMode = Boolean(model.countdownThrottleEnabled);
  const telemetry: RacingTelemetryModel = model.telemetry ?? {};

  // Reset transient inputs when round/phase changes.
  useEffect(() => {
    setManualGas(false);
    setCountdownGas(false);
    setBrakeHeld(false);
    setSteering(0);
    setDriftHeld(false);
    setFireHeld(false);
    keyStateRef.current = { left: false, right: false, up: false, down: false, drift: false, fire: false };
    controlsRef.current = idleControls;
    setControls(idleControls);
    onControlsChangeRef.current(idleControls);
  }, [model.resetKey]);

  // Recompute unified control snapshot whenever any input state changes.
  useEffect(() => {
    const next: RacingControlsState = countdownMode
      ? {
          steering: 0,
          throttle: countdownGas,
          brake: false,
          drift: false,
          boost: false,
          fire: false
        }
      : model.disabled
        ? idleControls
        : {
            steering,
            throttle: autoGas ? !brakeHeld : manualGas && !brakeHeld,
            brake: brakeHeld,
            drift: driftHeld,
            boost: false,
            fire: fireHeld
          };

    if (sameControls(controlsRef.current, next)) {
      return;
    }
    controlsRef.current = next;
    setControls(next);
    onControlsChangeRef.current(next);
  }, [
    model.disabled,
    countdownMode,
    countdownGas,
    autoGas,
    manualGas,
    brakeHeld,
    steering,
    driftHeld,
    fireHeld
  ]);

  // Desktop keyboard fallback for convenience in browser testing & desktop play.
  useEffect(() => {
    function syncKeys(): void {
      const k = keyStateRef.current;
      const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      setSteering(steer);
      setBrakeHeld(k.down);
      setDriftHeld(k.drift);
      setFireHeld(k.fire);
      if (countdownMode) {
        setCountdownGas(k.up);
      } else {
        setManualGas(k.up);
      }
    }

    function onKeyDown(e: KeyboardEvent): void {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;
      let handled = true;
      if (code === "ArrowLeft" || code === "KeyA") keyStateRef.current.left = true;
      else if (code === "ArrowRight" || code === "KeyD") keyStateRef.current.right = true;
      else if (code === "ArrowUp" || code === "KeyW") keyStateRef.current.up = true;
      else if (code === "ArrowDown" || code === "KeyS") keyStateRef.current.down = true;
      else if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") keyStateRef.current.drift = true;
      else if (code === "KeyE" || code === "KeyF" || code === "Enter") keyStateRef.current.fire = true;
      else handled = false;
      if (handled) syncKeys();
    }

    function onKeyUp(e: KeyboardEvent): void {
      const code = e.code;
      let handled = true;
      if (code === "ArrowLeft" || code === "KeyA") keyStateRef.current.left = false;
      else if (code === "ArrowRight" || code === "KeyD") keyStateRef.current.right = false;
      else if (code === "ArrowUp" || code === "KeyW") keyStateRef.current.up = false;
      else if (code === "ArrowDown" || code === "KeyS") keyStateRef.current.down = false;
      else if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") keyStateRef.current.drift = false;
      else if (code === "KeyE" || code === "KeyF" || code === "Enter") keyStateRef.current.fire = false;
      else handled = false;
      if (handled) syncKeys();
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [countdownMode]);

  useEffect(() => {
    return () => {
      onControlsChangeRef.current(idleControls);
    };
  }, []);

  const driftTier = telemetry.driftTier ?? 0;
  const driftColor = driftTierColors[driftTier];
  const driftCharge = clamp(telemetry.driftCharge ?? 0, 0, 1);
  const item = telemetry.item ?? null;

  const rankBadge = telemetry.rank
    ? `${telemetry.rank}/${telemetry.totalRacers ?? telemetry.rank}`
    : "—";
  const lapBadge = telemetry.lap
    ? `${text.lap} ${telemetry.lap}/${telemetry.totalLaps ?? 3}`
    : `${text.lap} —`;
  const coinBadge = `${telemetry.coins ?? 0}`;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateRows: "auto 1fr",
        gap: 10,
        width: "100%",
        height: isPortrait ? "min(86dvh, 700px)" : "min(86dvh, 460px)",
        minHeight: isPortrait ? 420 : 260,
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none"
      }}
    >
      {/* Top Telemetry & Auto-Gas Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          padding: "6px 8px 6px 10px",
          borderRadius: 14,
          background: "color-mix(in srgb, var(--surface) 88%, transparent)",
          border: "1px solid var(--line)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              background: accentColor,
              color: "#ffffff",
              fontWeight: 950,
              fontSize: "0.88rem",
              letterSpacing: "0.04em",
              textShadow: "0 1px 2px rgba(0,0,0,0.35)"
            }}
          >
            #{rankBadge}
          </span>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              background: "var(--surface-raised)",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              fontWeight: 800,
              fontSize: "0.8rem"
            }}
          >
            {lapBadge}
          </span>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              background: "var(--surface-raised)",
              border: "1px solid var(--line)",
              color: "#f59e0b",
              fontWeight: 900,
              fontSize: "0.82rem"
            }}
          >
            🪙 {coinBadge}
          </span>
          {telemetry.wrongWay ? (
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                background: "var(--danger)",
                color: "#ffffff",
                fontWeight: 950,
                fontSize: "0.78rem",
                letterSpacing: "0.05em"
              }}
            >
              ⚠ {text.wrongWay}
            </span>
          ) : null}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flex: "0 0 auto" }}>
          <button
            type="button"
            onClick={() => setAutoGas((prev) => !prev)}
            aria-pressed={autoGas}
            style={{
              padding: "5px 11px",
              borderRadius: 999,
              border: `1px solid ${autoGas ? "var(--sage)" : "var(--line-strong)"}`,
              background: autoGas
                ? "color-mix(in srgb, var(--sage) 22%, var(--surface))"
                : "var(--surface-raised)",
              color: "var(--ink)",
              fontWeight: 850,
              fontSize: "0.74rem",
              letterSpacing: "0.05em",
              cursor: "pointer"
            }}
          >
            {text.autoGas}: {autoGas ? "ON" : "OFF"}
          </button>
          <FullscreenButton variant="inline" size={34} />
        </div>
      </div>

      {/* Main Split Controls */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isPortrait ? "1fr" : "minmax(145px, 1.05fr) minmax(165px, 1fr)",
          gridTemplateRows: isPortrait ? "minmax(180px, 1fr) auto" : "1fr",
          gap: 12,
          minHeight: 0,
          alignItems: "stretch"
        }}
      >
        {/* Left / Top: Steering Pad */}
        <KartSteeringPad
          text={text}
          disabled={model.disabled || countdownMode}
          accentColor={accentColor}
          steering={controls.steering}
          onSteerChange={setSteering}
        />

        {/* Right / Bottom: Item + Drift + Gas/Brake */}
        <div
          style={{
            display: "grid",
            gridTemplateRows: isPortrait ? "minmax(112px, 130px) auto" : "1fr auto",
            gap: 10,
            minHeight: 0
          }}
        >
          {/* Top Action Row: Item + Drift */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
              minHeight: 0
            }}
          >
            {/* ITEM button */}
            <HoldButton
              active={controls.fire}
              disabled={model.disabled}
              onChange={setFireHeld}
              ariaLabel={text.item}
              style={{
                position: "relative",
                borderRadius: 20,
                border: `2px solid ${
                  model.disabled
                    ? "var(--line)"
                    : item
                      ? item.color
                      : "var(--line-strong)"
                }`,
                background: model.disabled
                  ? "var(--surface-raised)"
                  : item
                    ? `linear-gradient(180deg, color-mix(in srgb, ${item.color} 28%, var(--surface)) 0%, var(--surface) 100%)`
                    : "var(--surface)",
                boxShadow: item && !model.disabled
                  ? controls.fire
                    ? `0 0 24px ${item.color}`
                    : `0 8px 20px color-mix(in srgb, ${item.color} 24%, transparent)`
                  : "none",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                padding: 8,
                color: "var(--ink)"
              }}
            >
              <span style={{ fontSize: "clamp(1.6rem, 5vw, 2.5rem)", lineHeight: 1 }}>
                {item ? item.icon : "🎁"}
              </span>
              <span
                style={{
                  fontWeight: 900,
                  fontSize: "clamp(0.68rem, 2.2vw, 0.86rem)",
                  letterSpacing: "0.05em",
                  textAlign: "center",
                  lineHeight: 1.1
                }}
              >
                {item ? item.label : text.item}
              </span>
              {item && typeof item.charges === "number" && item.charges > 1 ? (
                <span
                  style={{
                    position: "absolute",
                    top: 8,
                    right: 8,
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: item.color,
                    color: "#ffffff",
                    fontWeight: 950,
                    fontSize: "0.75rem"
                  }}
                >
                  ×{item.charges}
                </span>
              ) : null}
              {item?.roulette ? (
                <span
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    width: 9,
                    height: 9,
                    borderRadius: "999px",
                    background: "#fde047",
                    boxShadow: "0 0 10px #fde047"
                  }}
                />
              ) : null}
            </HoldButton>

            {/* DRIFT / HOP button */}
            <HoldButton
              active={controls.drift}
              disabled={model.disabled}
              onChange={setDriftHeld}
              ariaLabel={text.hopDrift}
              style={{
                position: "relative",
                overflow: "hidden",
                borderRadius: 20,
                border: `2px solid ${
                  model.disabled
                    ? "var(--line)"
                    : controls.drift
                      ? driftColor
                      : "color-mix(in srgb, var(--accent) 60%, var(--line))"
                }`,
                background: model.disabled
                  ? "var(--surface-raised)"
                  : controls.drift
                    ? `linear-gradient(180deg, color-mix(in srgb, ${driftColor} 36%, var(--surface)) 0%, var(--surface) 100%)`
                    : "color-mix(in srgb, var(--accent) 12%, var(--surface))",
                boxShadow: controls.drift && !model.disabled ? `0 0 26px ${driftColor}` : "none",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: 8,
                color: "var(--ink)"
              }}
            >
              {/* Drift charge fill at bottom */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: `${Math.round(driftCharge * 100)}%`,
                  background: `color-mix(in srgb, ${driftColor} 28%, transparent)`,
                  pointerEvents: "none"
                }}
              />
              <span style={{ position: "relative", fontSize: "clamp(1.4rem, 4.4vw, 2.1rem)", lineHeight: 1 }}>
                {driftTier >= 3 ? "🟣" : driftTier === 2 ? "🟠" : driftTier === 1 ? "🔵" : "⚡"}
              </span>
              <span
                style={{
                  position: "relative",
                  fontWeight: 950,
                  fontSize: "clamp(0.7rem, 2.3vw, 0.9rem)",
                  letterSpacing: "0.05em",
                  textAlign: "center"
                }}
              >
                {text.hopDrift}
              </span>
            </HoldButton>
          </div>

          {/* Bottom Pedal Bar */}
          {countdownMode ? (
            <HoldButton
              active={countdownGas}
              disabled={false}
              onChange={setCountdownGas}
              ariaLabel={text.startBoost}
              style={{
                height: 54,
                borderRadius: 16,
                border: `2px solid ${countdownGas ? "#22c55e" : "#f59e0b"}`,
                background: countdownGas
                  ? "linear-gradient(180deg, #22c55e 0%, #16a34a 100%)"
                  : "linear-gradient(180deg, color-mix(in srgb, #f59e0b 28%, var(--surface)) 0%, var(--surface) 100%)",
                color: countdownGas ? "#ffffff" : "var(--ink)",
                fontWeight: 950,
                fontSize: "0.95rem",
                letterSpacing: "0.07em",
                boxShadow: countdownGas ? "0 0 22px rgba(34,197,94,0.6)" : "none"
              }}
            >
              🚀 {text.startBoost}
            </HoldButton>
          ) : autoGas ? (
            <HoldButton
              active={controls.brake}
              disabled={model.disabled}
              onChange={setBrakeHeld}
              ariaLabel={text.brake}
              style={{
                height: 52,
                borderRadius: 16,
                border: `2px solid ${controls.brake ? "var(--danger)" : "var(--line-strong)"}`,
                background: controls.brake
                  ? "color-mix(in srgb, var(--danger) 35%, var(--surface))"
                  : "var(--surface-raised)",
                color: "var(--ink)",
                fontWeight: 900,
                fontSize: "0.9rem",
                letterSpacing: "0.07em"
              }}
            >
              🛑 {text.brake}
            </HoldButton>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 10 }}>
              <HoldButton
                active={controls.brake}
                disabled={model.disabled}
                onChange={setBrakeHeld}
                ariaLabel={text.brake}
                style={{
                  height: 52,
                  borderRadius: 16,
                  border: `2px solid ${controls.brake ? "var(--danger)" : "var(--line-strong)"}`,
                  background: controls.brake
                    ? "color-mix(in srgb, var(--danger) 35%, var(--surface))"
                    : "var(--surface-raised)",
                  color: "var(--ink)",
                  fontWeight: 900,
                  fontSize: "0.85rem",
                  letterSpacing: "0.06em"
                }}
              >
                {text.brake}
              </HoldButton>
              <HoldButton
                active={controls.throttle}
                disabled={model.disabled}
                onChange={setManualGas}
                ariaLabel={text.gas}
                style={{
                  height: 52,
                  borderRadius: 16,
                  border: `2px solid ${controls.throttle ? "var(--sage)" : "var(--line-strong)"}`,
                  background: controls.throttle
                    ? "color-mix(in srgb, var(--sage) 36%, var(--surface))"
                    : "var(--surface-raised)",
                  color: "var(--ink)",
                  fontWeight: 950,
                  fontSize: "0.92rem",
                  letterSpacing: "0.08em"
                }}
              >
                {text.gas}
              </HoldButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RacingControlsLayout({ model }: RacingControlsLayoutProps) {
  const text = getControllerText(model.language).inputs;
  const accentColor = model.accentColor ?? "var(--accent)";

  if (model.mode === "kart") {
    return <KartControlsLayout model={model} text={text} accentColor={accentColor} />;
  }

  return <ClassicRacingControlsLayout model={model} text={text} accentColor={accentColor} />;
}

function ClassicRacingControlsLayout({
  model,
  text,
  accentColor
}: {
  model: RacingControlsLayoutModel;
  text: ControllerText["inputs"];
  accentColor: string;
}) {
  const [controls, setControls] = useState<RacingControlsState>(idleControls);
  const controlsRef = useRef(controls);
  const onControlsChangeRef = useRef(model.onControlsChange);

  useEffect(() => {
    onControlsChangeRef.current = model.onControlsChange;
  }, [model.onControlsChange]);

  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  function emitControls(nextControls: RacingControlsState): void {
    if (sameControls(controlsRef.current, nextControls)) {
      return;
    }

    controlsRef.current = nextControls;
    setControls(nextControls);
    onControlsChangeRef.current(nextControls);
  }

  useEffect(() => {
    controlsRef.current = idleControls;
    setControls(idleControls);
    onControlsChangeRef.current(idleControls);
  }, [model.resetKey, model.disabled]);

  useEffect(() => {
    return () => {
      onControlsChangeRef.current(idleControls);
    };
  }, []);

  function updateDrive(driveControls: Pick<RacingControlsState, "steering" | "throttle" | "brake">): void {
    emitControls({
      ...controlsRef.current,
      ...driveControls
    });
  }

  function updateButton(control: RacingControlKey, active: boolean): void {
    emitControls({
      ...controlsRef.current,
      [control]: active
    });
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(156px, 1fr) minmax(156px, 1fr)",
        alignItems: "center",
        justifyItems: "center",
        gap: 14,
        height: "min(80dvh, 430px)",
        minHeight: 240,
        width: "100%",
        touchAction: "none"
      }}
    >
      <RacingStick
        text={text}
        disabled={model.disabled}
        accentColor={accentColor}
        steering={controls.steering}
        throttle={controls.throttle}
        brake={controls.brake}
        onDriveChange={updateDrive}
      />
      <ActionTriangle controls={controls} disabled={model.disabled} onButtonChange={updateButton} text={text} />
    </div>
  );
}
