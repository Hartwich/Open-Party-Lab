import type { HostSocketClient } from "./hostSocketClient.js";
import { getHostText } from "../i18n/hostText.js";

export function mountConnectionOverlay(client: HostSocketClient): () => void {
  const banner = document.createElement("div");
  banner.setAttribute("role", "status");
  banner.setAttribute("aria-live", "polite");
  banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:10000;padding:14px 20px;background:var(--paper-deep,#f6dfac);color:var(--text-main,#352436);text-align:center;font:700 18px system-ui;box-shadow:0 2px 12px #0002;pointer-events:none";
  banner.hidden = true;
  document.body.append(banner);

  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  const unsubscribe = client.subscribe((state) => {
    const offline = !state.connected && Boolean(state.room);
    banner.textContent = getHostText(state.preferredLanguage).reconnectingToRoom;

    if (!offline) {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      banner.hidden = true;
      return;
    }

    if (banner.hidden && !graceTimer) {
      graceTimer = setTimeout(() => {
        graceTimer = null;
        const latest = client.getState();
        if (!latest.connected && latest.room) {
          banner.hidden = false;
        }
      }, 600);
    }
  });

  return () => {
    if (graceTimer) clearTimeout(graceTimer);
    unsubscribe();
    banner.remove();
  };
}
