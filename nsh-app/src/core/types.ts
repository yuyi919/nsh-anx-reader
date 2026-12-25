/**
 * Core domain models shared across EPUB parsing, block layout, and stores.
 */

export type TextBlockKind = "heading" | "paragraph" | "quote" | "code";

export interface TextContentBlock {
  /** Stable domain id: `${bookId}:ch${chapterIndex}:b${order}`. */
  id: string;
  /** Original monotonically increasing reading order inside the chapter. */
  order: number;
  kind: TextBlockKind;
  /** Heading level (1-6) when kind === "heading". */
  level?: number;
  /** Plain text content for one newline-delimited block. */
  text: string;
}

export interface ImageContentBlock {
  /** Stable domain id: `${bookId}:ch${chapterIndex}:b${order}`. */
  id: string;
  /** Original monotonically increasing reading order inside the chapter. */
  order: number;
  kind: "image";
  /** Data URI (`data:image/...;base64,...`) ready for NSH <Image>. */
  src: string;
  /** Alt text or caption description for accessibility. */
  alt: string;
  /** Width / height ratio when known from SVG or attributes. */
  aspectRatio?: number;
}

export type ContentBlock = TextContentBlock | ImageContentBlock;

export interface Chapter {
  index: number;
  id: string;
  href: string;
  title: string;
  blocks: ContentBlock[];
}

export interface TocItem {
  id: string;
  title: string;
  href: string;
  chapterIndex: number;
  depth: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  language: string;
  coverDataUrl?: string;
  addedAt: number;
  chapters: Chapter[];
  toc: TocItem[];
}

export type ReaderThemeMode = "light" | "sepia" | "dark";

export type BookHideImagesOverride = "inherit" | "show" | "hide";

export interface ReaderSettings {
  fontSize: number;
  lineHeight: number;
  themeMode: ReaderThemeMode;
  /** Global default for hiding EPUB inline images (<img> / <svg>). */
  globalHideImages: boolean;
  /** Per-book override keyed by book.id. */
  bookHideImages: Record<string, BookHideImagesOverride>;
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  /** Stable block id anchored at viewport start. */
  blockId: string;
  /** Pixel/point offset within the anchored block. */
  offset: number;
  /** Overall reading percentage (0-100). */
  percent: number;
  updatedAt: number;
}

export interface ScrollPosition {
  index: number;
  offset: number;
}

export interface OrderedCopyResult {
  text: string;
  count: number;
}
