import { appendChildren, type NshChild } from "./dom";
import { effect } from "./reactivity";

export const isAvailable = false;

export const FileDialog = {
  async openFiles(_options?: unknown): Promise<string[]> {
    return [];
  },
};

export function Window(props: {
  id?: string;
  title?: string;
  children?: NshChild;
}): HTMLElement {
  const el = document.createElement("div");
  el.className = "nsh-view h-screen w-screen overflow-hidden bg-background text-foreground";
  effect(() => {
    if (props.title) {
      document.title = props.title;
    }
  });
  appendChildren(el, props.children);
  return el;
}
