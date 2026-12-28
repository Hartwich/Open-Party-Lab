const PERFORMANCE_MODE_STORAGE_KEY = "open-party-lab.host-performance-mode";

export const HOST_PERFORMANCE_MODE_EVENT = "opl:performance-mode-change";
export const HOST_PERFORMANCE_MODE_ATTRIBUTE = "data-opl-performance-mode";

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function readHostPerformanceMode(): boolean {
  if (!hasLocalStorage()) return false;
  return window.localStorage.getItem(PERFORMANCE_MODE_STORAGE_KEY) === "1";
}

function applyAttribute(enabled: boolean): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  document.documentElement.setAttribute(HOST_PERFORMANCE_MODE_ATTRIBUTE, enabled ? "1" : "0");
}

export function installHostPerformanceModeAttribute(): void {
  applyAttribute(readHostPerformanceMode());
}

export function setHostPerformanceMode(enabled: boolean): boolean {
  if (hasLocalStorage()) {
    window.localStorage.setItem(PERFORMANCE_MODE_STORAGE_KEY, enabled ? "1" : "0");
  }
  applyAttribute(enabled);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(HOST_PERFORMANCE_MODE_EVENT, { detail: { enabled } }));
  }
  return enabled;
}
