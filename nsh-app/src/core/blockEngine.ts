import type {
  Chapter,
  ContentBlock,
  OrderedCopyResult,
  ReaderSettings,
  ScrollPosition,
  TextBlockKind,
  TextContentBlock,
} from "./types";

/**
 * Type guard identifying selectable text blocks (excludes images).
 */
export function isTextBlock(block: ContentBlock): block is TextContentBlock {
  return block.kind !== "image";
}

/**
 * Builds a deterministic, stable block id keyed by book, chapter, and original order.
 */
export function makeBlockId(bookId: string, chapterIndex: number, order: number): string {
  return `${bookId}:ch${chapterIndex}:b${order}`;
}

/**
 * Splits raw text strictly by newline (`\n`) into selectable text blocks.
 * Empty / whitespace-only lines are omitted so every block is meaningful to read and copy.
 */
export function splitTextIntoBlocks(
  rawText: string,
  kind: TextBlockKind,
  bookId: string,
  chapterIndex: number,
  startOrder: number,
  level?: number,
): TextContentBlock[] {
  const normalized = rawText.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const result: TextContentBlock[] = [];
  let order = startOrder;

  for (const rawLine of lines) {
    const cleaned = kind === "code" ? rawLine.trimEnd() : rawLine.replace(/[ \t]+/g, " ").trim();
    if (!cleaned.trim()) continue;
    result.push({
      id: makeBlockId(bookId, chapterIndex, order),
      order,
      kind,
      ...(level !== undefined ? { level } : {}),
      text: cleaned,
    });
    order += 1;
  }

  return result;
}

/**
 * Resolves effective image-hiding preference for a given book:
 * per-book override ("show" | "hide") takes precedence over globalHideImages.
 */
export function resolveHideImages(
  bookId: string,
  settings: Pick<ReaderSettings, "globalHideImages" | "bookHideImages">,
): boolean {
  const override = settings.bookHideImages[bookId];
  if (override === "hide") return true;
  if (override === "show") return false;
  return settings.globalHideImages;
}

/**
 * Filters a chapter's blocks for rendering.
 * When `hideImages` is true, image blocks are completely omitted from the List source array
 * so zero placeholder height is allocated and true reflow occurs.
 */
export function filterVisibleBlocks(
  blocks: readonly ContentBlock[],
  hideImages: boolean,
): ContentBlock[] {
  if (!hideImages) return blocks.slice();
  return blocks.filter((block) => block.kind !== "image");
}

/**
 * Maps a scroll position from `oldVisible` into `nextVisible` after toggling `hideImages`,
 * keeping the user anchored to the same block (and pixel offset) or the nearest surviving block.
 */
export function findReflowTargetPosition(
  oldVisible: readonly ContentBlock[],
  nextVisible: readonly ContentBlock[],
  currentPos: ScrollPosition | null,
): ScrollPosition {
  if (nextVisible.length === 0) {
    return { index: 0, offset: 0 };
  }
  if (!currentPos || oldVisible.length === 0) {
    return { index: 0, offset: 0 };
  }

  const clampedOldIndex = Math.max(0, Math.min(currentPos.index, oldVisible.length - 1));
  const anchor = oldVisible[clampedOldIndex];

  // Exact match: keep the exact block and intra-block scroll offset.
  const exactIndex = nextVisible.findIndex((item) => item.id === anchor.id);
  if (exactIndex >= 0) {
    return { index: exactIndex, offset: currentPos.offset };
  }

  // Anchor was an image block that just got hidden: pick the nearest following block by order.
  const nextAfter = nextVisible.findIndex((item) => item.order > anchor.order);
  if (nextAfter >= 0) {
    return { index: nextAfter, offset: 0 };
  }

  // Fallback when hidden image was at the end of the chapter: anchor to the last surviving block.
  return { index: nextVisible.length - 1, offset: 0 };
}

/**
 * Immutably toggles a block id inside a ReadonlySet (used by selectionStore for List-safe O(1) lookup).
 */
export function toggleBlockSelection(
  selectedIds: ReadonlySet<string>,
  blockId: string,
): ReadonlySet<string> {
  const next = new Set(selectedIds);
  if (next.has(blockId)) {
    next.delete(blockId);
  } else {
    next.add(blockId);
  }
  return next;
}

/**
 * Selects every text block in the chapter (works across unmounted virtualized rows).
 */
export function selectAllTextBlocks(chapterBlocks: readonly ContentBlock[]): ReadonlySet<string> {
  const next = new Set<string>();
  for (const block of chapterBlocks) {
    if (isTextBlock(block)) {
      next.add(block.id);
    }
  }
  return next;
}

/**
 * Builds the plain-text clipboard payload for selected blocks, strictly sorted by their
 * original book order and joined with `\n`, regardless of the order in which blocks were tapped.
 */
export function buildOrderedCopyText(
  chapterBlocks: readonly ContentBlock[],
  selectedIds: ReadonlySet<string>,
): OrderedCopyResult {
  if (selectedIds.size === 0) {
    return { text: "", count: 0 };
  }

  const matched: TextContentBlock[] = [];
  for (const block of chapterBlocks) {
    if (isTextBlock(block) && selectedIds.has(block.id)) {
      matched.push(block);
    }
  }

  matched.sort((a, b) => a.order - b.order);

  return {
    text: matched.map((block) => block.text).join("\n"),
    count: matched.length,
  };
}

/**
 * Estimates whole-book reading completion percentage (0-100) based on chapter and block position.
 */
export function computeBookProgressPercent(
  chapters: readonly Chapter[],
  chapterIndex: number,
  visibleIndex: number,
  visibleCount: number,
): number {
  if (chapters.length === 0) return 0;
  const safeChapter = Math.max(0, Math.min(chapterIndex, chapters.length - 1));
  const chapterFraction =
    visibleCount <= 1 ? 1 : Math.max(0, Math.min(1, visibleIndex / (visibleCount - 1)));
  const rawPercent = ((safeChapter + chapterFraction) / chapters.length) * 100;
  return Math.max(0, Math.min(100, Math.round(rawPercent)));
}
