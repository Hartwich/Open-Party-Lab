import type { ButtonHTMLAttributes, PropsWithChildren } from "react";

export function BigButton({
  children,
  style,
  onClick,
  ...buttonProps
}: PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button
      {...buttonProps}
      onClick={(event) => {
        try {
          navigator.vibrate?.(15);
        } catch {
          // Haptics are optional.
        }
        onClick?.(event);
      }}
      style={{
        width: "100%",
        minHeight: 220,
        border: 0,
        borderRadius: "32px",
        background: "linear-gradient(160deg, var(--accent) 0%, var(--accent-strong) 100%)",
        color: "var(--on-accent)",
        fontSize: "clamp(2rem, 9vw, 4rem)",
        fontWeight: 900,
        boxShadow: "var(--button-shadow)",
        ...style
      }}
    >
      {children}
    </button>
  );
}
