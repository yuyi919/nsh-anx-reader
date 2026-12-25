import {
  appendChildren,
  attachPressHandlers,
  bindAccessibility,
  bindElementClasses,
  type NshChild,
} from "./dom";
import { cleanup, createRoot, effect, signal } from "./reactivity";

// ---------- NavStack & NavPage ----------

export interface NavStackState<R> {
  routes: () => readonly R[];
  push: (route: R) => void;
  pop: () => void;
  replace: (route: R) => void;
}

export function createNavStack<R>(initialRoutes: R[]): NavStackState<R> {
  const stack = signal<R[]>([...initialRoutes]);
  return {
    routes: () => stack(),
    push(route: R) {
      stack.update((prev) => [...prev, route]);
    },
    pop() {
      stack.update((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    },
    replace(route: R) {
      stack.update((prev) => [...prev.slice(0, -1), route]);
    },
  };
}

export function NavStack<R>(props: {
  state: NavStackState<R>;
  class?: string;
  children: (route: R) => NshChild;
}): HTMLElement {
  const host = document.createElement("div");
  bindElementClasses(host, "nsh-view relative overflow-hidden", props);

  interface StackFrame {
    route: R;
    el: HTMLElement;
    dispose: () => void;
  }
  const frames: StackFrame[] = [];

  effect(() => {
    const routes = props.state.routes();

    // Pop removed routes
    while (frames.length > routes.length) {
      const removed = frames.pop();
      if (removed) {
        removed.dispose();
        removed.el.remove();
      }
    }

    // Replace changed frames or push new ones
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      if (frames[i] && frames[i].route === route) {
        continue;
      }
      if (frames[i]) {
        frames[i].dispose();
        frames[i].el.remove();
      }
      const wrapper = document.createElement("div");
      wrapper.className = "nsh-view absolute inset-0";
      let disposeFn = () => {};
      createRoot((dispose) => {
        disposeFn = dispose;
        appendChildren(wrapper, props.children(route));
      });
      frames[i] = { route, el: wrapper, dispose: disposeFn };
      host.appendChild(wrapper);
    }

    // Show only the topmost screen
    for (let i = 0; i < frames.length; i++) {
      const isTop = i === frames.length - 1;
      frames[i].el.style.display = isTop ? "flex" : "none";
      frames[i].el.setAttribute("aria-hidden", isTop ? "false" : "true");
    }
  });

  cleanup(() => {
    for (const f of frames) {
      f.dispose();
    }
    frames.length = 0;
  });

  return host;
}

export function NavPage(props: {
  title?: string;
  header?: NshChild;
  headerVisible?: boolean;
  popOnBack?: boolean;
  onBackPress?: () => void;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  el.className = "nsh-view flex-1 overflow-hidden";

  if (props.header !== undefined && props.headerVisible !== false) {
    const headerHost = document.createElement("div");
    headerHost.className = "nsh-view shrink-0";
    appendChildren(headerHost, props.header);
    el.appendChild(headerHost);
  }

  const body = document.createElement("main");
  body.className = "nsh-view flex-1 overflow-hidden relative";
  appendChildren(body, props.children);
  el.appendChild(body);
  return el;
}

// ---------- Button ----------

export function Button(props: {
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
  classList?: Record<string, boolean>;
  onPress?: () => void;
  children?: NshChild;
}): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  bindElementClasses(btn, "nsh-view select-none cursor-pointer", props);
  bindAccessibility(btn, props);

  effect(() => {
    btn.disabled = Boolean(props.disabled);
    if (props.selected !== undefined) {
      btn.setAttribute("aria-selected", props.selected ? "true" : "false");
    }
  });

  attachPressHandlers(btn, props, { stopPropagation: true });
  appendChildren(btn, props.children);
  return btn;
}

// ---------- Switch ----------

export function Switch(props: {
  checked?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
  trackClass?: string;
  thumbClass?: string;
  onChange?: (e: { checked: boolean }) => void;
}): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("role", "switch");
  bindElementClasses(btn, "nsh-view cursor-pointer shrink-0", props);
  bindAccessibility(btn, props);

  const track = document.createElement("span");
  const thumb = document.createElement("span");
  track.appendChild(thumb);
  btn.appendChild(track);

  effect(() => {
    const isChecked = Boolean(props.checked);
    btn.disabled = Boolean(props.disabled);
    btn.setAttribute("aria-checked", isChecked ? "true" : "false");
    track.className = `nsh-view justify-center ${props.trackClass ?? ""} ${
      isChecked ? "!bg-primary" : ""
    }`;
    thumb.className = `block ${props.thumbClass ?? ""} ${
      isChecked ? "translate-x-5" : "translate-x-0"
    }`;
  });

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (props.disabled) return;
    props.onChange?.({ checked: !Boolean(props.checked) });
  });

  return btn;
}

// ---------- Slider ----------

export function Slider(props: {
  value: number;
  min: number;
  max: number;
  step?: number;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
  trackClass?: string;
  indicatorClass?: string;
  rangeClass?: string;
  thumbClass?: string;
  onChange?: (e: { value: number }) => void;
}): HTMLElement {
  const wrapper = document.createElement("div");
  bindElementClasses(wrapper, "nsh-view relative w-full justify-center", props);

  const track = document.createElement("div");
  track.className = `relative flex-1 overflow-visible ${props.trackClass ?? "h-2 rounded-full bg-muted"}`;

  const fill = document.createElement("div");
  fill.className = "absolute inset-y-0 left-0 rounded-full bg-primary";

  const thumb = document.createElement("div");
  thumb.className = `pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${
    props.thumbClass ?? "size-5 rounded-full border-2 border-primary bg-card"
  }`;

  const input = document.createElement("input");
  input.type = "range";
  input.className = "absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0";

  track.appendChild(fill);
  track.appendChild(thumb);
  wrapper.appendChild(track);
  wrapper.appendChild(input);

  effect(() => {
    const min = props.min;
    const max = props.max;
    const step = props.step ?? 1;
    const val = props.value;
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;

    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(val);
    if (props.accessibilityLabel) input.setAttribute("aria-label", props.accessibilityLabel);
    if (props.testID) input.setAttribute("data-testid", props.testID);

    fill.style.width = `${pct}%`;
    thumb.style.left = `${pct}%`;
  });

  input.addEventListener("input", () => {
    const parsed = Number(input.value);
    if (!Number.isNaN(parsed)) {
      props.onChange?.({ value: parsed });
    }
  });

  return wrapper;
}

// ---------- ToggleGroup & Toggle ----------

export function ToggleGroup(props: {
  axis?: "horizontal" | "vertical";
  accessibilityLabel?: string;
  class?: string;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("role", "group");
  bindElementClasses(el, "nsh-view", props);
  bindAccessibility(el, props);
  appendChildren(el, props.children);
  return el;
}

export function Toggle(props: {
  pressed?: boolean;
  accessibilityLabel?: string;
  class?: string;
  onChange?: (e: { pressed: boolean }) => void;
  children?: NshChild;
}): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  bindElementClasses(btn, "nsh-view cursor-pointer select-none", props);
  bindAccessibility(btn, props);

  effect(() => {
    btn.setAttribute("aria-pressed", props.pressed ? "true" : "false");
  });

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    props.onChange?.({ pressed: true });
  });

  appendChildren(btn, props.children);
  return btn;
}

// ---------- Sheet ----------

export function Sheet(props: {
  open: boolean;
  onOpenChange: (e: { open: boolean }) => void;
  side?: "left" | "right" | "bottom";
  closeOnEscape?: boolean;
  closeOnBackdropPress?: boolean;
  closeOnSwipe?: boolean;
  accessibilityLabel?: string;
  backdropClass?: string;
  popupClass?: string;
  children?: NshChild;
}): Comment {
  const anchor = document.createComment("nsh-sheet");
  let portalEl: HTMLElement | null = null;
  let disposeContent: (() => void) | null = null;
  let escListener: ((e: KeyboardEvent) => void) | null = null;

  const unmountPortal = () => {
    if (escListener) {
      window.removeEventListener("keydown", escListener);
      escListener = null;
    }
    if (disposeContent) {
      disposeContent();
      disposeContent = null;
    }
    if (portalEl) {
      portalEl.remove();
      portalEl = null;
    }
  };

  effect(() => {
    const isOpen = Boolean(props.open);
    if (!isOpen) {
      unmountPortal();
      return;
    }
    if (portalEl) return;

    const side = props.side ?? "right";
    const container = document.createElement("div");
    container.className = "fixed inset-0 z-40 flex";
    if (side === "right") container.className += " justify-end";
    else if (side === "bottom") container.className += " items-end justify-center";
    else container.className += " justify-start";

    const backdrop = document.createElement("div");
    backdrop.className = `absolute inset-0 ${props.backdropClass ?? "bg-foreground/25"}`;
    if (props.closeOnBackdropPress !== false) {
      backdrop.addEventListener("click", () => props.onOpenChange({ open: false }));
    }

    const popup = document.createElement("div");
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-modal", "true");
    if (props.accessibilityLabel) {
      popup.setAttribute("aria-label", props.accessibilityLabel);
    }
    const sideSizeClass = side === "bottom" ? "w-full" : "h-full";
    popup.className = `nsh-view relative z-10 shadow-xl ${sideSizeClass} ${props.popupClass ?? "bg-popover"}`;

    createRoot((dispose) => {
      disposeContent = dispose;
      appendChildren(popup, props.children);
    });

    container.appendChild(backdrop);
    container.appendChild(popup);
    document.body.appendChild(container);
    portalEl = container;

    if (props.closeOnEscape !== false) {
      escListener = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          props.onOpenChange({ open: false });
        }
      };
      window.addEventListener("keydown", escListener);
    }
  });

  cleanup(unmountPortal);
  return anchor;
}

// ---------- AlertDialog ----------

export const AlertDialog = {
  show(options: {
    title: string;
    description?: string;
    actions: Array<{ id: string; label: string; role?: "cancel" | "destructive" | "default" }>;
  }): Promise<{ action: string }> {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className =
        "fixed inset-0 z-50 flex items-center justify-center bg-foreground/35 p-4";

      const dialog = document.createElement("div");
      dialog.setAttribute("role", "alertdialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-label", options.title);
      dialog.className =
        "nsh-view w-full max-w-sm gap-4 rounded-(--radius) border border-border bg-popover p-5 shadow-xl";

      const header = document.createElement("div");
      header.className = "nsh-view gap-1.5";
      const titleEl = document.createElement("div");
      titleEl.className = "text-base font-semibold text-popover-foreground";
      titleEl.textContent = options.title;
      header.appendChild(titleEl);

      if (options.description) {
        const descEl = document.createElement("div");
        descEl.className = "text-sm text-muted-foreground";
        descEl.textContent = options.description;
        header.appendChild(descEl);
      }
      dialog.appendChild(header);

      const footer = document.createElement("div");
      footer.className = "nsh-view flex-row justify-end gap-2";

      let settled = false;
      const finish = (action: string) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("keydown", onKeyDown);
        overlay.remove();
        resolve({ action });
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          const cancelAction = options.actions.find((a) => a.role === "cancel");
          finish(cancelAction?.id ?? "cancel");
        }
      };
      window.addEventListener("keydown", onKeyDown);

      for (const act of options.actions) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = act.label;
        const toneClass =
          act.role === "destructive"
            ? "bg-destructive text-destructive-foreground hover:opacity-90"
            : act.role === "cancel"
              ? "border border-border bg-card text-foreground hover:bg-muted"
              : "bg-primary text-primary-foreground hover:opacity-90";
        btn.className = `h-9 cursor-pointer rounded-(--radius) px-4 text-sm font-medium transition-all duration-150 ${toneClass}`;
        btn.addEventListener("click", () => finish(act.id));
        footer.appendChild(btn);
      }

      dialog.appendChild(footer);
      overlay.appendChild(dialog);
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
          const cancelAction = options.actions.find((a) => a.role === "cancel");
          finish(cancelAction?.id ?? "cancel");
        }
      });
      document.body.appendChild(overlay);
    });
  },
};

// ---------- ToastManager, ToastStack & Toast ----------

export interface ToastEntry {
  id: string;
  value: unknown;
  status: "starting" | "open" | "ending";
  expiresAt: number;
}

export class ToastManager {
  private entries: ToastEntry[] = [];

  push(id: string, value: unknown, options?: { timeout?: number }) {
    const timeout = options?.timeout ?? 2800;
    this.entries.push({
      id,
      value,
      status: "open",
      expiresAt: Date.now() + timeout,
    });
  }

  dismiss(id: string) {
    this.entries = this.entries.filter((e) => e.id !== id);
  }

  visible(limit = 3): ToastEntry[] {
    return this.entries.slice(-limit);
  }

  advance(paused: boolean): { changed: boolean } {
    if (paused) return { changed: false };
    const now = Date.now();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.expiresAt > now);
    return { changed: this.entries.length !== before };
  }
}

export function ToastStack(props: {
  placement?: string;
  class?: string;
  onExpandedChange?: (e: { expanded: boolean }) => void;
  onCancel?: () => void;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  bindElementClasses(el, "nsh-view gap-2 pointer-events-auto", props);
  el.addEventListener("mouseenter", () => props.onExpandedChange?.({ expanded: true }));
  el.addEventListener("mouseleave", () => props.onExpandedChange?.({ expanded: false }));
  appendChildren(el, props.children);
  return el;
}

export function Toast(props: {
  transitionStatus?: string;
  accessibilityLabel?: string;
  class?: string;
  onDismissRequest?: () => void;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  bindElementClasses(el, "nsh-view pointer-events-auto", props);
  bindAccessibility(el, props);
  el.addEventListener("click", () => props.onDismissRequest?.());
  appendChildren(el, props.children);
  return el;
}
