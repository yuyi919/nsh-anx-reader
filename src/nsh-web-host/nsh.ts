import baseTheme from "../../nsh-app/theme.json";
import {
  __nsh_h,
  appendChildren,
  attachPressHandlers,
  bindAccessibility,
  bindElementClasses,
  bindElementStyle,
  type NshChild,
} from "./dom";
import { batch, cleanup, computed, createRoot, effect, type Signal, signal } from "./reactivity";

export { __nsh_h, batch, cleanup, computed, createRoot, effect, signal };
export type { NshChild, Signal };

export namespace JSX {
  export type Element = NshChild;
}

export interface ListRef {
  scrollToIndex: (opts: { index: number; viewOffset?: number; animated?: boolean }) => void;
  measureScrollPosition: () => Promise<{ index: number; offset: number } | null>;
}

interface ThemeSpec {
  cssVars?: {
    theme?: Record<string, string | number>;
    light?: Record<string, string>;
    dark?: Record<string, string>;
  };
}

// ---------- Platform & Viewport ----------

export const platform = {
  os: "web" as const,
  desktop: true,
  mobile: false,
  android: false,
  ios: false,
  web: true,
};

const winSize = signal({
  width: typeof window !== "undefined" ? window.innerWidth : 1280,
  height: typeof window !== "undefined" ? window.innerHeight : 800,
});

if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    winSize.set({ width: window.innerWidth, height: window.innerHeight });
  });
}

export const windowSize = () => winSize();
export const safeArea = () => ({ top: 0, right: 0, bottom: 0, left: 0 });

// ---------- Theme Engine ----------

let activeColorScheme: "light" | "dark" = "light";
let activeThemeOverride: ThemeSpec | null = null;
const themeVersion = signal(0);

function getActivePalette(): Record<string, string> {
  const baseLight = baseTheme.cssVars.light as Record<string, string>;
  const baseDark = baseTheme.cssVars.dark as Record<string, string>;
  const base = activeColorScheme === "dark" ? baseDark : baseLight;
  const override =
    activeColorScheme === "dark"
      ? activeThemeOverride?.cssVars?.dark
      : activeThemeOverride?.cssVars?.light;
  return { ...base, ...(override ?? {}) };
}

function applyThemeToDocument() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", activeColorScheme === "dark");
  root.style.colorScheme = activeColorScheme;

  const themeVars = {
    ...(baseTheme.cssVars.theme as Record<string, string | number>),
    ...(activeThemeOverride?.cssVars?.theme ?? {}),
  };
  for (const [k, v] of Object.entries(themeVars)) {
    root.style.setProperty(`--${k}`, String(v));
  }

  const palette = getActivePalette();
  for (const [k, v] of Object.entries(palette)) {
    root.style.setProperty(`--${k}`, v);
  }
  themeVersion.update((v) => v + 1);
}

applyThemeToDocument();

export function setColorScheme(scheme: "light" | "dark" | "system") {
  if (scheme === "system") {
    const prefersDark =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    activeColorScheme = prefersDark ? "dark" : "light";
  } else {
    activeColorScheme = scheme;
  }
  applyThemeToDocument();
}

export function setTheme(theme: ThemeSpec | null) {
  activeThemeOverride = theme;
  applyThemeToDocument();
}

export function token(name: string): string {
  themeVersion();
  const palette = getActivePalette();
  return palette[name] ?? palette.foreground ?? "#1c1b18";
}

// ---------- Keymap ----------

function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split("+");
  const keyPart = parts[parts.length - 1];
  const needsMod = parts.includes("mod");
  const hasMod = e.metaKey || e.ctrlKey;
  if (needsMod !== hasMod) return false;
  if (e.altKey && !parts.includes("alt")) return false;
  const pressed = e.key.toLowerCase();
  return pressed === keyPart;
}

export const keymap = {
  bind(combo: string, handler: () => void): () => void {
    const listener = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (matchesCombo(e, combo)) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener("keydown", listener);
    const unbind = () => window.removeEventListener("keydown", listener);
    cleanup(unbind);
    return unbind;
  },
};

// ---------- System Modules (Storage, Clipboard, Picker) ----------

export const Storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    window.localStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    window.localStorage.removeItem(key);
  },
};

export const Clipboard = {
  async writeText(text: string): Promise<"ok" | "failed"> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return "ok";
      }
    } catch {
      // Fallback below for restricted iframe/headless contexts
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied ? "ok" : "failed";
    } catch {
      return "failed";
    }
  },
};

export const Picker = {
  pickFiles(options?: { multiple?: boolean }): Promise<File[]> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".epub,application/epub+zip";
      input.multiple = Boolean(options?.multiple);
      input.style.position = "fixed";
      input.style.left = "-9999px";
      document.body.appendChild(input);

      let settled = false;
      const done = (files: File[]) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(files);
      };

      input.addEventListener("change", () => {
        done(Array.from(input.files ?? []));
      });
      input.addEventListener("cancel", () => {
        done([]);
      });

      input.click();
    });
  },
};

// ---------- Mount Registry ----------

let rootFactory: (() => NshChild) | null = null;
let mountedContainer: HTMLElement | null = null;
let disposeMountedRoot: (() => void) | null = null;

function mountIntoContainer(container: HTMLElement, factory: () => NshChild) {
  if (disposeMountedRoot) {
    disposeMountedRoot();
    disposeMountedRoot = null;
  }
  container.innerHTML = "";
  createRoot((dispose) => {
    disposeMountedRoot = dispose;
    const node = factory();
    appendChildren(container, node);
  });
}

export function mount(factory: () => NshChild): void {
  rootFactory = factory;
  if (mountedContainer) {
    mountIntoContainer(mountedContainer, factory);
  }
}

export function attachNshWebHost(container: HTMLElement): () => void {
  mountedContainer = container;
  if (rootFactory) {
    mountIntoContainer(container, rootFactory);
  }
  return () => {
    if (disposeMountedRoot) {
      disposeMountedRoot();
      disposeMountedRoot = null;
    }
    if (mountedContainer === container) {
      mountedContainer = null;
    }
  };
}

// ---------- Control Flow (<If>, <Each>) ----------

export function If<T>(props: {
  when: T | false | null | undefined;
  else?: NshChild;
  children?: NshChild | ((value: () => NonNullable<T>) => NshChild);
}): NshChild {
  const marker = document.createComment("nsh-if");
  let currentNodes: Node[] = [];
  let disposeBranch: (() => void) | null = null;
  let activeKind: "none" | "truthy" | "else" = "none";
  let valueSignal: Signal<NonNullable<T>> | null = null;

  const replaceNodes = (nextNodes: Node[]) => {
    const parent = marker.parentNode;
    if (parent) {
      for (const n of currentNodes) {
        if (n.parentNode === parent) parent.removeChild(n);
      }
      const anchor = marker.nextSibling;
      for (const n of nextNodes) {
        parent.insertBefore(n, anchor);
      }
    }
    currentNodes = nextNodes;
  };

  effect(() => {
    const val = props.when;
    if (val) {
      if (activeKind === "truthy" && valueSignal) {
        valueSignal.set(val as NonNullable<T>);
        return;
      }
      if (disposeBranch) {
        disposeBranch();
        disposeBranch = null;
      }
      activeKind = "truthy";
      let nextNodes: Node[] = [];
      createRoot((dispose) => {
        disposeBranch = dispose;
        const child = props.children;
        const host = document.createDocumentFragment();
        if (typeof child === "function") {
          valueSignal = signal(val as NonNullable<T>);
          appendChildren(host, (child as (v: () => NonNullable<T>) => NshChild)(valueSignal));
        } else {
          valueSignal = null;
          appendChildren(host, child);
        }
        nextNodes = Array.from(host.childNodes);
      });
      replaceNodes(nextNodes);
    } else {
      valueSignal = null;
      if (activeKind === "else") return;
      if (disposeBranch) {
        disposeBranch();
        disposeBranch = null;
      }
      activeKind = "else";
      let nextNodes: Node[] = [];
      if (props.else !== undefined) {
        createRoot((dispose) => {
          disposeBranch = dispose;
          const host = document.createDocumentFragment();
          appendChildren(host, props.else);
          nextNodes = Array.from(host.childNodes);
        });
      }
      replaceNodes(nextNodes);
    }
  });

  cleanup(() => {
    if (disposeBranch) {
      disposeBranch();
      disposeBranch = null;
    }
  });

  return [marker, ...currentNodes];
}

export function Each<T>(props: {
  of: readonly T[];
  key: (item: T, index: number) => string;
  children: (item: () => T) => NshChild;
}): NshChild {
  const marker = document.createComment("nsh-each");
  interface Entry {
    itemSignal: Signal<T>;
    nodes: Node[];
    dispose: () => void;
  }
  const entries = new Map<string, Entry>();
  let orderedKeys: string[] = [];

  effect(() => {
    const list = props.of ?? [];
    const nextKeys: string[] = [];
    const nextKeySet = new Set<string>();

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const k = props.key(item, i);
      nextKeys.push(k);
      nextKeySet.add(k);

      const existing = entries.get(k);
      if (existing) {
        existing.itemSignal.set(item);
      } else {
        let createdNodes: Node[] = [];
        let disposeFn = () => {};
        const itemSignal = signal(item);
        createRoot((dispose) => {
          disposeFn = dispose;
          const host = document.createDocumentFragment();
          appendChildren(host, props.children(itemSignal));
          createdNodes = Array.from(host.childNodes);
        });
        entries.set(k, { itemSignal, nodes: createdNodes, dispose: disposeFn });
      }
    }

    // Dispose removed items
    for (const oldKey of orderedKeys) {
      if (!nextKeySet.has(oldKey)) {
        const entry = entries.get(oldKey);
        if (entry) {
          entry.dispose();
          for (const node of entry.nodes) {
            node.parentNode?.removeChild(node);
          }
          entries.delete(oldKey);
        }
      }
    }

    orderedKeys = nextKeys;
    const parent = marker.parentNode;
    if (parent) {
      let cursor: Node = marker;
      for (const k of orderedKeys) {
        const entry = entries.get(k);
        if (!entry) continue;
        for (const node of entry.nodes) {
          if (cursor.nextSibling !== node) {
            parent.insertBefore(node, cursor.nextSibling);
          }
          cursor = node;
        }
      }
    }
  });

  cleanup(() => {
    for (const entry of entries.values()) {
      entry.dispose();
    }
    entries.clear();
  });

  const initialNodes: Node[] = [marker];
  for (const k of orderedKeys) {
    const entry = entries.get(k);
    if (entry) initialNodes.push(...entry.nodes);
  }
  return initialNodes;
}

// ---------- UI Primitives ----------

export function View(props: {
  class?: string;
  classList?: Record<string, boolean>;
  style?: Record<string, unknown>;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean };
  role?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  bindElementClasses(el, "nsh-view", props);
  bindElementStyle(el, () => props.style);
  bindAccessibility(el, props);
  attachPressHandlers(el, props);
  appendChildren(el, props.children);
  return el;
}

export function Text(props: {
  class?: string;
  classList?: Record<string, boolean>;
  style?: Record<string, unknown>;
  numberOfLines?: number;
  role?: string;
  testID?: string;
  accessibilityLabel?: string;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("span");
  bindElementClasses(el, "nsh-text", props);
  bindElementStyle(el, () => props.style);
  bindAccessibility(el, props);

  effect(() => {
    const lines = props.numberOfLines;
    if (lines && lines > 0) {
      el.style.display = "-webkit-box";
      el.style.webkitBoxOrient = "vertical";
      el.style.webkitLineClamp = String(lines);
      el.style.overflow = "hidden";
    } else {
      el.style.removeProperty("-webkit-box-orient");
      el.style.removeProperty("-webkit-line-clamp");
    }
  });

  appendChildren(el, props.children);
  return el;
}

function tintSvgDataUri(src: string, tintColor: string): string | null {
  if (!src.startsWith("data:image/svg+xml,")) return null;
  try {
    const decoded = decodeURIComponent(src.slice("data:image/svg+xml,".length));
    const replaced = decoded.replace(/currentColor/g, tintColor);
    return `data:image/svg+xml,${encodeURIComponent(replaced)}`;
  } catch {
    return null;
  }
}

export function Image(props: {
  src: string;
  class?: string;
  style?: Record<string, unknown>;
  accessibilityLabel?: string;
  testID?: string;
}): HTMLElement {
  const img = document.createElement("img");
  img.draggable = false;
  bindElementClasses(img, "nsh-image", props);
  bindElementStyle(img, () => props.style);

  effect(() => {
    const src = props.src ?? "";
    const tintColor = props.style?.tintColor as string | undefined;
    if (tintColor) {
      const tinted = tintSvgDataUri(src, tintColor);
      img.src = tinted ?? src;
    } else {
      img.src = src;
    }
  });

  effect(() => {
    img.alt = props.accessibilityLabel ?? "";
  });

  effect(() => {
    if (props.testID) img.setAttribute("data-testid", props.testID);
  });

  return img;
}

export function Scroll(props: {
  class?: string;
  contentClass?: string;
  style?: Record<string, unknown>;
  testID?: string;
  children?: NshChild;
}): HTMLElement {
  const outer = document.createElement("div");
  bindElementClasses(outer, "nsh-scroll", props);
  bindElementStyle(outer, () => props.style);
  bindAccessibility(outer, props);

  const inner = document.createElement("div");
  bindElementClasses(inner, "nsh-scroll-content", {
    get class() {
      return props.contentClass;
    },
  });
  appendChildren(inner, props.children);
  outer.appendChild(inner);
  return outer;
}

export function List<T>(props: {
  each: readonly T[];
  keyExtractor: (item: T, index: number) => string;
  numColumns?: number;
  estimatedItemSize?: number;
  scrollEventThrottle?: number;
  onScroll?: () => void;
  ref?: (node: ListRef) => void;
  class?: string;
  contentClass?: string;
  empty?: NshChild;
  testID?: string;
  children: (item: () => T) => NshChild;
}): HTMLElement {
  const scroller = document.createElement("div");
  bindElementClasses(scroller, "nsh-scroll", props);
  bindAccessibility(scroller, props);

  const content = document.createElement("div");
  bindElementClasses(content, "nsh-scroll-content", {
    get class() {
      return props.contentClass;
    },
  });
  scroller.appendChild(content);

  // Empty state container
  const emptyHost = document.createElement("div");
  emptyHost.className = "nsh-view flex-1";
  let emptyMounted = false;
  let disposeEmpty: (() => void) | null = null;

  interface RowEntry {
    wrapper: HTMLElement;
    itemSignal: Signal<T>;
    dispose: () => void;
  }
  const rows = new Map<string, RowEntry>();
  let orderedKeys: string[] = [];

  effect(() => {
    const cols = props.numColumns ?? 1;
    if (cols > 1) {
      content.style.display = "grid";
      content.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      content.style.alignItems = "start";
    } else {
      content.style.display = "flex";
      content.style.flexDirection = "column";
      content.style.removeProperty("grid-template-columns");
      content.style.removeProperty("align-items");
    }
  });

  effect(() => {
    const items = props.each ?? [];

    if (items.length === 0) {
      // Remove all existing rows
      for (const k of orderedKeys) {
        const entry = rows.get(k);
        if (entry) {
          entry.dispose();
          entry.wrapper.remove();
          rows.delete(k);
        }
      }
      orderedKeys = [];

      if (!emptyMounted && props.empty !== undefined) {
        emptyMounted = true;
        emptyHost.innerHTML = "";
        createRoot((dispose) => {
          disposeEmpty = dispose;
          appendChildren(emptyHost, props.empty);
        });
        content.style.display = "flex";
        content.style.flexDirection = "column";
        content.appendChild(emptyHost);
      }
      return;
    }

    if (emptyMounted) {
      emptyMounted = false;
      if (disposeEmpty) {
        disposeEmpty();
        disposeEmpty = null;
      }
      emptyHost.remove();
    }

    const nextKeys: string[] = [];
    const nextKeySet = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const key = props.keyExtractor(item, i);
      nextKeys.push(key);
      nextKeySet.add(key);

      const existing = rows.get(key);
      if (existing) {
        existing.itemSignal.set(item);
        existing.wrapper.dataset.nshIndex = String(i);
      } else {
        const wrapper = document.createElement("div");
        wrapper.className = "nsh-list-item";
        wrapper.dataset.nshIndex = String(i);
        const itemSignal = signal(item);
        let disposeFn = () => {};
        createRoot((dispose) => {
          disposeFn = dispose;
          appendChildren(wrapper, props.children(itemSignal));
        });
        rows.set(key, { wrapper, itemSignal, dispose: disposeFn });
      }
    }

    for (const oldKey of orderedKeys) {
      if (!nextKeySet.has(oldKey)) {
        const entry = rows.get(oldKey);
        if (entry) {
          entry.dispose();
          entry.wrapper.remove();
          rows.delete(oldKey);
        }
      }
    }

    orderedKeys = nextKeys;
    for (let i = 0; i < orderedKeys.length; i++) {
      const entry = rows.get(orderedKeys[i]);
      if (!entry) continue;
      const currentAtIndex = content.children[i];
      if (currentAtIndex !== entry.wrapper) {
        content.insertBefore(entry.wrapper, currentAtIndex ?? null);
      }
    }
  });

  if (typeof props.onScroll === "function") {
    let lastFire = 0;
    scroller.addEventListener(
      "scroll",
      () => {
        const now = Date.now();
        const throttle = props.scrollEventThrottle ?? 60;
        if (now - lastFire >= throttle) {
          lastFire = now;
          props.onScroll?.();
        }
      },
      { passive: true },
    );
  }

  const refObj: ListRef = {
    scrollToIndex({ index, viewOffset = 0, animated = false }) {
      const key = orderedKeys[Math.max(0, Math.min(index, orderedKeys.length - 1))];
      const entry = key ? rows.get(key) : undefined;
      if (!entry) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const rowRect = entry.wrapper.getBoundingClientRect();
      const rowTopInScroller = rowRect.top - scrollerRect.top + scroller.scrollTop;
      const targetTop = Math.max(0, rowTopInScroller - viewOffset);
      scroller.scrollTo({
        top: targetTop,
        behavior: animated ? "smooth" : "auto",
      });
    },
    async measureScrollPosition() {
      if (orderedKeys.length === 0) return null;
      const scrollerRect = scroller.getBoundingClientRect();
      for (let i = 0; i < orderedKeys.length; i++) {
        const entry = rows.get(orderedKeys[i]);
        if (!entry) continue;
        const rect = entry.wrapper.getBoundingClientRect();
        if (rect.bottom > scrollerRect.top + 1) {
          const offset = Math.max(0, Math.round(scrollerRect.top - rect.top));
          return { index: i, offset };
        }
      }
      return { index: orderedKeys.length - 1, offset: 0 };
    },
  };

  if (typeof props.ref === "function") {
    props.ref(refObj);
  }

  cleanup(() => {
    if (disposeEmpty) disposeEmpty();
    for (const entry of rows.values()) {
      entry.dispose();
    }
    rows.clear();
  });

  return scroller;
}

export function Overlay(props: {
  class?: string;
  style?: Record<string, unknown>;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  bindElementClasses(el, "nsh-view fixed pointer-events-none z-50", props);
  bindElementStyle(el, () => props.style);
  appendChildren(el, props.children);
  return el;
}
