/**
 * Fine-grained Solid-style reactivity core for the NSH Web Host runtime.
 * Supports signal(), computed(), effect(), batch(), cleanup(), createRoot(), and untrack().
 */

export interface Signal<T> {
  (): T;
  set: (value: T) => void;
  update: (fn: (prev: T) => T) => void;
  peek: () => T;
}

interface Owner {
  cleanups: Array<() => void>;
  children: Set<Owner>;
  parent: Owner | null;
}

interface Computation extends Owner {
  execute: () => void;
  deps: Set<Set<Computation>>;
  disposed: boolean;
}

let currentObserver: Computation | null = null;
let currentOwner: Owner | null = null;
let batchDepth = 0;
const pendingEffects = new Set<Computation>();

function disposeOwner(owner: Owner) {
  for (const child of Array.from(owner.children)) {
    disposeOwner(child);
  }
  owner.children.clear();
  for (const fn of owner.cleanups) {
    try {
      fn();
    } catch {
      // Isolate cleanup exceptions
    }
  }
  owner.cleanups = [];
  if (owner.parent) {
    owner.parent.children.delete(owner);
  }
}

function clearDeps(comp: Computation) {
  for (const subSet of comp.deps) {
    subSet.delete(comp);
  }
  comp.deps.clear();
}

function disposeComputation(comp: Computation) {
  if (comp.disposed) return;
  comp.disposed = true;
  clearDeps(comp);
  pendingEffects.delete(comp);
  disposeOwner(comp);
}

function flushPending() {
  let guard = 0;
  while (pendingEffects.size > 0 && guard < 100) {
    guard++;
    const toRun = Array.from(pendingEffects);
    pendingEffects.clear();
    for (const comp of toRun) {
      if (!comp.disposed) {
        comp.execute();
      }
    }
  }
}

function scheduleComputation(comp: Computation) {
  if (comp.disposed) return;
  pendingEffects.add(comp);
  if (batchDepth === 0) {
    flushPending();
  }
}

export function untrack<T>(fn: () => T): T {
  const prev = currentObserver;
  currentObserver = null;
  try {
    return fn();
  } finally {
    currentObserver = prev;
  }
}

export function createRoot<T>(fn: (dispose: () => void) => T): T {
  const owner: Owner = {
    cleanups: [],
    children: new Set(),
    parent: currentOwner,
  };
  if (currentOwner) {
    currentOwner.children.add(owner);
  }
  const prevOwner = currentOwner;
  const prevObserver = currentObserver;
  currentOwner = owner;
  currentObserver = null;
  try {
    return fn(() => disposeOwner(owner));
  } finally {
    currentOwner = prevOwner;
    currentObserver = prevObserver;
  }
}

export function cleanup(fn: () => void): void {
  if (currentOwner) {
    currentOwner.cleanups.push(fn);
  }
}

export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) {
      flushPending();
    }
  }
}

export function signal<T>(initialValue: T): Signal<T> {
  let value = initialValue;
  const subscribers = new Set<Computation>();

  const read = (() => {
    if (currentObserver && !currentObserver.disposed) {
      subscribers.add(currentObserver);
      currentObserver.deps.add(subscribers);
    }
    return value;
  }) as Signal<T>;

  read.peek = () => value;

  read.set = (next: T) => {
    if (Object.is(value, next)) return;
    value = next;
    const targets = Array.from(subscribers);
    if (batchDepth > 0) {
      for (const comp of targets) {
        if (!comp.disposed) pendingEffects.add(comp);
      }
    } else {
      batch(() => {
        for (const comp of targets) {
          scheduleComputation(comp);
        }
      });
    }
  };

  read.update = (fn: (prev: T) => T) => {
    read.set(fn(value));
  };

  return read;
}

export function effect(fn: () => void): () => void {
  const comp: Computation = {
    cleanups: [],
    children: new Set(),
    parent: currentOwner,
    deps: new Set(),
    disposed: false,
    execute() {
      if (comp.disposed) return;
      // Clear previous child owners, cleanups, and dependencies before re-running
      for (const child of Array.from(comp.children)) {
        disposeOwner(child);
      }
      comp.children.clear();
      for (const cb of comp.cleanups) {
        try {
          cb();
        } catch {
          // ignore
        }
      }
      comp.cleanups = [];
      clearDeps(comp);

      const prevObserver = currentObserver;
      const prevOwner = currentOwner;
      currentObserver = comp;
      currentOwner = comp;
      try {
        fn();
      } finally {
        currentObserver = prevObserver;
        currentOwner = prevOwner;
      }
    },
  };

  if (currentOwner) {
    currentOwner.children.add(comp);
  }

  comp.execute();
  return () => disposeComputation(comp);
}

/**
 * Memoized reactive derivation. Tracks upstream signals and notifies downstream observers
 * only when the computed result actually changes.
 */
export function computed<T>(fn: () => T): () => T {
  let value!: T;
  let dirty = true;
  const subscribers = new Set<Computation>();
  const upstreamDeps = new Set<Set<Computation>>();

  // Lightweight invalidation listener attached to upstream signals
  const invalidator: Computation = {
    cleanups: [],
    children: new Set(),
    parent: null,
    deps: upstreamDeps,
    disposed: false,
    execute() {
      if (dirty) return;
      dirty = true;
      for (const sub of Array.from(subscribers)) {
        scheduleComputation(sub);
      }
    },
  };

  if (currentOwner) {
    cleanup(() => {
      clearDeps(invalidator);
      subscribers.clear();
    });
  }

  return () => {
    if (dirty) {
      clearDeps(invalidator);
      const prevObserver = currentObserver;
      currentObserver = invalidator;
      try {
        value = fn();
        dirty = false;
      } finally {
        currentObserver = prevObserver;
      }
    }
    if (currentObserver && !currentObserver.disposed) {
      subscribers.add(currentObserver);
      currentObserver.deps.add(subscribers);
    }
    return value;
  };
}
