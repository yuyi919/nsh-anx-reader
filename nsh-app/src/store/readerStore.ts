import { batch, computed, setColorScheme, setTheme, signal, Storage } from "nsh";
import baseTheme from "../../theme.json";
import {
  computeBookProgressPercent,
  filterVisibleBlocks,
  findReflowTargetPosition,
  resolveHideImages,
} from "../core/blockEngine";
import type {
  BookHideImagesOverride,
  ContentBlock,
  ReaderSettings,
  ReaderThemeMode,
  ReadingProgress,
  ScrollPosition,
} from "../core/types";
import { bookById } from "./libraryStore";

const STORAGE_SETTINGS_KEY = "anx:settings:v1";
const STORAGE_PROGRESS_KEY = "anx:progress:v1";

const DEFAULT_SETTINGS: ReaderSettings = {
  fontSize: 18,
  lineHeight: 1.75,
  themeMode: "light",
  globalHideImages: false,
  bookHideImages: {},
};

const settings = signal<ReaderSettings>(DEFAULT_SETTINGS);
const progressByBook = signal<Record<string, ReadingProgress>>({});
const activeBookId = signal<string | null>(null);
const activeChapterIndex = signal<number>(0);
const chromeVisible = signal<boolean>(false);
const tocOpen = signal<boolean>(false);
const settingsOpen = signal<boolean>(false);

let hydrated = false;

/** Applies light, warm sepia paper, or dark theme natively via NSH theme APIs. */
function applyReaderTheme(mode: ReaderThemeMode) {
  if (mode === "dark") {
    setTheme(null);
    setColorScheme("dark");
    return;
  }

  setColorScheme("light");
  if (mode === "sepia") {
    setTheme({
      cssVars: {
        ...baseTheme.cssVars,
        light: {
          ...baseTheme.cssVars.light,
          background: "#f4ecd8",
          card: "#fbf5e6",
          popover: "#fbf5e6",
          secondary: "#ebe0c6",
          muted: "#e7dbc0",
          border: "#dcd0b3",
          "reader-canvas": "#f5ecd7",
          "reader-ink": "#382c1e",
          "reader-muted": "#7b6c55",
          "selection-surface": "#e3d6b4",
          "selection-border": "#7a5b2e",
          primary: "#7a5b2e",
        },
      },
    });
  } else {
    setTheme(null);
  }
}

async function persistSettings(next: ReaderSettings) {
  try {
    await Storage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors in constrained hosts.
  }
}

async function persistProgressMap(map: Record<string, ReadingProgress>) {
  try {
    await Storage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors in constrained hosts.
  }
}

/** Loads saved reader settings and per-book progress from NSH Storage. */
export async function hydrateReaderState(): Promise<void> {
  if (hydrated) return;
  hydrated = true;

  try {
    const rawSettings = await Storage.getItem(STORAGE_SETTINGS_KEY);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as Partial<ReaderSettings>;
      const merged: ReaderSettings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        bookHideImages: { ...(parsed.bookHideImages ?? {}) },
      };
      settings.set(merged);
      applyReaderTheme(merged.themeMode);
    } else {
      applyReaderTheme(DEFAULT_SETTINGS.themeMode);
    }
  } catch {
    applyReaderTheme(DEFAULT_SETTINGS.themeMode);
  }

  try {
    const rawProgress = await Storage.getItem(STORAGE_PROGRESS_KEY);
    if (rawProgress) {
      const parsed = JSON.parse(rawProgress) as Record<string, ReadingProgress>;
      if (parsed && typeof parsed === "object") {
        progressByBook.set(parsed);
      }
    }
  } catch {
    // Ignore malformed persisted progress.
  }
}

/** Current reader settings (tracked where read). */
export const readerSettings = () => settings();

/** Saved progress for one book (tracked where read). */
export const readingProgressFor = (bookId: string): ReadingProgress | undefined =>
  progressByBook()[bookId];

/** Currently opened book, if any (tracked where read). */
export const currentBook = computed(() => {
  const id = activeBookId();
  return id ? bookById(id) : undefined;
});

/** Current chapter index (tracked where read). */
export const currentChapterIndex = () => activeChapterIndex();

/** Currently active chapter (tracked where read). */
export const currentChapter = computed(() => {
  const book = currentBook();
  if (!book || book.chapters.length === 0) return undefined;
  const idx = Math.max(0, Math.min(activeChapterIndex(), book.chapters.length - 1));
  return book.chapters[idx];
});

/** Full unfiltered chapter blocks in original book order. */
export const currentRawBlocks = computed<ContentBlock[]>(() => currentChapter()?.blocks ?? []);

/** Effective hideImages flag for the active book (per-book override > global default). */
export const isHideImagesActive = computed<boolean>(() => {
  const id = activeBookId();
  const s = settings();
  if (!id) return s.globalHideImages;
  return resolveHideImages(id, s);
});

/** Per-book hideImages override value for the active book. */
export const currentBookHideImagesOverride = computed<BookHideImagesOverride>(() => {
  const id = activeBookId();
  if (!id) return "inherit";
  return settings().bookHideImages[id] ?? "inherit";
});

/**
 * Visible blocks passed to NSH <List>.
 * Omitting image blocks here guarantees zero placeholder height and real layout reflow.
 */
export const currentVisibleBlocks = computed<ContentBlock[]>(() =>
  filterVisibleBlocks(currentRawBlocks(), isHideImagesActive()),
);

/** Reader overlay chrome visibility (top/bottom bars). */
export const isReaderChromeVisible = () => chromeVisible();
export const setReaderChromeVisible = (visible: boolean) => chromeVisible.set(visible);
export const toggleReaderChrome = () => chromeVisible.update((v) => !v);

/** TOC sheet visibility. */
export const isTocOpen = () => tocOpen();
export const setTocOpen = (open: boolean) => tocOpen.set(open);

/** Reading settings sheet visibility. */
export const isSettingsOpen = () => settingsOpen();
export const setSettingsOpen = (open: boolean) => settingsOpen.set(open);

/** Opens a book and restores its saved chapter index; returns saved scroll anchor if present. */
export function openBookInReader(bookId: string): ReadingProgress | undefined {
  const saved = progressByBook()[bookId];
  batch(() => {
    activeBookId.set(bookId);
    activeChapterIndex.set(saved?.chapterIndex ?? 0);
    chromeVisible.set(false);
    tocOpen.set(false);
    settingsOpen.set(false);
  });
  return saved;
}

/** Switches to a target chapter and resets top/bottom overlays. */
export function goToChapter(chapterIndex: number) {
  const book = currentBook();
  if (!book) return;
  const clamped = Math.max(0, Math.min(chapterIndex, book.chapters.length - 1));
  batch(() => {
    activeChapterIndex.set(clamped);
    tocOpen.set(false);
  });
  const firstBlock = filterVisibleBlocks(
    book.chapters[clamped]?.blocks ?? [],
    isHideImagesActive(),
  )[0];
  if (firstBlock) {
    saveReadingProgress(book.id, clamped, { index: 0, offset: 0 });
  }
}

/** Updates font size (clamped 14-28pt) and persists settings. */
export function setFontSize(size: number) {
  const clamped = Math.max(14, Math.min(28, Math.round(size)));
  const next: ReaderSettings = { ...settings(), fontSize: clamped };
  settings.set(next);
  void persistSettings(next);
}

/** Updates line height multiplier (clamped 1.3-2.2) and persists settings. */
export function setLineHeight(multiplier: number) {
  const clamped = Math.max(1.3, Math.min(2.2, Math.round(multiplier * 20) / 20));
  const next: ReaderSettings = { ...settings(), lineHeight: clamped };
  settings.set(next);
  void persistSettings(next);
}

/** Switches reader theme preset (light / sepia / dark) and persists it. */
export function setReaderThemeMode(mode: ReaderThemeMode) {
  const next: ReaderSettings = { ...settings(), themeMode: mode };
  settings.set(next);
  applyReaderTheme(mode);
  void persistSettings(next);
}

/**
 * Updates global hideImages preference and computes the exact reflow scroll target
 * so the reader stays anchored without jumping.
 */
export function setGlobalHideImages(
  hide: boolean,
  currentPos: ScrollPosition | null,
): ScrollPosition {
  const oldVisible = currentVisibleBlocks();
  const next: ReaderSettings = { ...settings(), globalHideImages: hide };
  settings.set(next);
  void persistSettings(next);
  const nextVisible = currentVisibleBlocks();
  return findReflowTargetPosition(oldVisible, nextVisible, currentPos);
}

/**
 * Updates per-book hideImages override ("inherit" | "show" | "hide") and computes
 * the exact reflow scroll target for the current viewport.
 */
export function setBookHideImagesOverride(
  bookId: string,
  override: BookHideImagesOverride,
  currentPos: ScrollPosition | null,
): ScrollPosition {
  const oldVisible = currentVisibleBlocks();
  const nextMap = { ...settings().bookHideImages, [bookId]: override };
  const next: ReaderSettings = { ...settings(), bookHideImages: nextMap };
  settings.set(next);
  void persistSettings(next);
  const nextVisible = currentVisibleBlocks();
  return findReflowTargetPosition(oldVisible, nextVisible, currentPos);
}

/** Saves current reading position (chapter + blockId + offset + overall percent) to Storage. */
export function saveReadingProgress(
  bookId: string,
  chapterIndex: number,
  pos: ScrollPosition,
) {
  const book = bookById(bookId);
  if (!book) return;
  const visible = currentVisibleBlocks();
  const clampedIndex = Math.max(0, Math.min(pos.index, Math.max(0, visible.length - 1)));
  const anchorBlock = visible[clampedIndex];
  if (!anchorBlock) return;

  const percent = computeBookProgressPercent(
    book.chapters,
    chapterIndex,
    clampedIndex,
    visible.length,
  );

  const entry: ReadingProgress = {
    bookId,
    chapterIndex,
    blockId: anchorBlock.id,
    offset: Math.max(0, Math.round(pos.offset)),
    percent,
    updatedAt: Date.now(),
  };

  const nextMap = { ...progressByBook(), [bookId]: entry };
  progressByBook.set(nextMap);
  void persistProgressMap(nextMap);
}
