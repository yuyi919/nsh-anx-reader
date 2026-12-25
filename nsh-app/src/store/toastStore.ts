import { signal } from "nsh";
import { type ToastEntry, ToastManager } from "nsh/base";

export interface ToastPayload {
  title: string;
  tone: "default" | "error";
}

const manager = new ToastManager();
const shown = signal<ToastEntry[]>([]);
const expanded = signal(false);
let tickerId: ReturnType<typeof setInterval> | null = null;

function sync() {
  const next = manager.visible(3);
  shown.set(next);
  if (next.length === 0 && tickerId !== null) {
    clearInterval(tickerId);
    tickerId = null;
  }
}

function ensureTicker() {
  if (tickerId !== null) return;
  tickerId = setInterval(() => {
    if (manager.advance(expanded()).changed) {
      sync();
    }
  }, 60);
}

/** Active toasts to render inside Toaster (tracked where read). */
export const visibleToasts = () => shown();

/** Updates hover/expanded state from ToastStack. */
export function setToastsExpanded(next: boolean) {
  expanded.set(next);
}

/** Shows a non-blocking toast notification. */
export function showToast(title: string, tone: "default" | "error" = "default") {
  const id = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  manager.push(id, { title, tone } satisfies ToastPayload, { timeout: 2800 });
  sync();
  ensureTicker();
}

/** Dismisses a specific toast by id. */
export function dismissToast(id: string) {
  manager.dismiss(id);
  sync();
}
