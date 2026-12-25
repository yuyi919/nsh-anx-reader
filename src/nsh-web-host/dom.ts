import { createRoot, effect } from "./reactivity";

export type NshChild =
  | Node
  | string
  | number
  | boolean
  | null
  | undefined
  | NshChild[]
  | (() => NshChild);

export type NshComponent<P = Record<string, unknown>> = (props: P) => NshChild;

const UNITLESS_CSS_PROPS = new Set([
  "opacity",
  "zIndex",
  "flex",
  "flexGrow",
  "flexShrink",
  "fontWeight",
  "order",
  "lineClamp",
  "scale",
]);

/**
 * Core JSX factory emitted by the Vite NSH TSX plugin for `nsh-app/**\/*.tsx`.
 */
export function __nsh_h<P extends Record<string, unknown>>(
  type: NshComponent<P>,
  props: P | null,
): NshChild {
  return type((props ?? {}) as P);
}

/**
 * Flattens any nested NSH child value into an array of real DOM Nodes.
 */
function flattenToNodes(value: NshChild, out: Node[] = []): Node[] {
  if (value === null || value === undefined || typeof value === "boolean") {
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      flattenToNodes(item, out);
    }
    return out;
  }
  if (typeof value === "function") {
    const marker = document.createComment("nsh-dyn");
    out.push(marker);
    let currentNodes: Node[] = [];
    let disposeChildRoot: (() => void) | null = null;

    effect(() => {
      if (disposeChildRoot) {
        disposeChildRoot();
        disposeChildRoot = null;
      }
      const nextValue = value();
      let nextNodes: Node[] = [];
      createRoot((dispose) => {
        disposeChildRoot = dispose;
        nextNodes = flattenToNodes(nextValue);
      });

      const parent = marker.parentNode;
      if (parent) {
        for (const oldNode of currentNodes) {
          if (oldNode.parentNode === parent) {
            parent.removeChild(oldNode);
          }
        }
        const anchor = marker.nextSibling;
        for (const node of nextNodes) {
          parent.insertBefore(node, anchor);
        }
      }
      currentNodes = nextNodes;
    });

    // Ensure nodes created during initial synchronous effect run are returned after marker
    if (currentNodes.length > 0 && !marker.parentNode) {
      for (const n of currentNodes) {
        out.push(n);
      }
    }
    return out;
  }
  if (value instanceof Node) {
    out.push(value);
    return out;
  }
  out.push(document.createTextNode(String(value)));
  return out;
}

/**
 * Mounts reactive or static NshChild content inside a parent DOM element.
 */
export function appendChildren(parent: Node, child: NshChild): void {
  const nodes = flattenToNodes(child);
  for (const node of nodes) {
    parent.appendChild(node);
  }
}

/**
 * Reactively applies base class, `props.class`, and `props.classList` onto an HTMLElement.
 */
export function bindElementClasses(
  el: HTMLElement,
  baseClass: string,
  props: { class?: string; classList?: Record<string, boolean> },
): void {
  effect(() => {
    const parts: string[] = [];
    if (baseClass) parts.push(baseClass);
    if (props.class) parts.push(props.class);
    const list = props.classList;
    if (list) {
      for (const [key, enabled] of Object.entries(list)) {
        if (enabled && key) parts.push(key);
      }
    }
    el.className = parts.join(" ");
  });
}

/**
 * Reactively applies an inline NSH style object onto an HTMLElement, appending `px` for numeric lengths.
 */
export function bindElementStyle(
  el: HTMLElement,
  getStyle: () => Record<string, unknown> | undefined,
): void {
  let prevKeys: string[] = [];
  effect(() => {
    const style = getStyle();
    for (const key of prevKeys) {
      el.style.removeProperty(key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`));
    }
    prevKeys = [];
    if (!style) return;
    for (const [key, raw] of Object.entries(style)) {
      if (raw === undefined || raw === null || key === "tintColor") continue;
      prevKeys.push(key);
      const cssKey = key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      if (typeof raw === "number" && !UNITLESS_CSS_PROPS.has(key)) {
        el.style.setProperty(cssKey, `${raw}px`);
      } else {
        el.style.setProperty(cssKey, String(raw));
      }
    }
  });
}

/**
 * Reactively binds accessibility & testID attributes.
 */
export function bindAccessibility(
  el: HTMLElement,
  props: {
    testID?: string;
    accessibilityLabel?: string;
    role?: string;
    accessibilityState?: { selected?: boolean; disabled?: boolean; checked?: boolean };
  },
): void {
  effect(() => {
    if (props.testID) {
      el.setAttribute("data-testid", props.testID);
    } else {
      el.removeAttribute("data-testid");
    }
  });
  effect(() => {
    if (props.accessibilityLabel) {
      el.setAttribute("aria-label", props.accessibilityLabel);
    } else {
      el.removeAttribute("aria-label");
    }
  });
  effect(() => {
    if (props.role) {
      const mappedRole = props.role === "header" ? "heading" : props.role;
      el.setAttribute("role", mappedRole);
      if (mappedRole === "button" && !el.hasAttribute("tabindex")) {
        el.tabIndex = 0;
      }
    }
  });
  effect(() => {
    const state = props.accessibilityState;
    if (!state) return;
    if (state.selected !== undefined) {
      el.setAttribute("aria-selected", state.selected ? "true" : "false");
      el.setAttribute("data-selected", state.selected ? "true" : "false");
    }
    if (state.disabled !== undefined) {
      el.setAttribute("aria-disabled", state.disabled ? "true" : "false");
    }
  });
}

/**
 * Attaches NSH `onPress` and `onLongPress` semantics to a DOM element:
 * - Supports 450ms press-and-hold (touch & desktop mouse) without firing `onPress` afterward
 * - Cancels long-press if pointer moves > 8px (scrolling)
 * - Also maps right-click (`contextmenu`) to `onLongPress` on desktop for quick access
 * - Supports Enter/Space keyboard activation when element has role="button"
 */
export function attachPressHandlers(
  el: HTMLElement,
  props: {
    onPress?: () => void;
    onLongPress?: () => void;
    disabled?: boolean;
  },
  options?: { stopPropagation?: boolean },
): void {
  const hasPress = typeof props.onPress === "function";
  const hasLongPress = typeof props.onLongPress === "function";
  if (!hasPress && !hasLongPress) return;

  el.style.cursor = "pointer";

  let timer: ReturnType<typeof setTimeout> | null = null;
  let longPressTriggered = false;
  let startX = 0;
  let startY = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  if (hasLongPress) {
    el.style.userSelect = "none";
    el.addEventListener("pointerdown", (e) => {
      if (props.disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      longPressTriggered = false;
      startX = e.clientX;
      startY = e.clientY;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        longPressTriggered = true;
        props.onLongPress?.();
      }, 450);
    });

    el.addEventListener("pointermove", (e) => {
      if (timer === null) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
        clearTimer();
      }
    });

    el.addEventListener("pointerup", () => {
      clearTimer();
    });

    el.addEventListener("pointercancel", () => {
      clearTimer();
    });

    el.addEventListener("contextmenu", (e) => {
      if (props.disabled) return;
      e.preventDefault();
      clearTimer();
      props.onLongPress?.();
    });
  }

  if (hasPress) {
    el.addEventListener("click", (e) => {
      if (options?.stopPropagation) {
        e.stopPropagation();
      }
      if (props.disabled) return;
      if (longPressTriggered) {
        longPressTriggered = false;
        e.preventDefault();
        return;
      }
      props.onPress?.();
    });

    if (el.tagName !== "BUTTON") {
      el.addEventListener("keydown", (e) => {
        if (props.disabled) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          props.onPress?.();
        }
      });
    }
  }
}
