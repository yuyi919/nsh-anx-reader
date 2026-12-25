import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOrderedCopyText,
  computeBookProgressPercent,
  filterVisibleBlocks,
  findReflowTargetPosition,
  makeBlockId,
  resolveHideImages,
  selectAllTextBlocks,
  splitTextIntoBlocks,
  toggleBlockSelection,
} from "./blockEngine";
import type { Chapter, ContentBlock } from "./types";

function makeSampleChapterBlocks(bookId = "b1", ch = 0): ContentBlock[] {
  return [
    { id: makeBlockId(bookId, ch, 0), order: 0, kind: "heading", level: 1, text: "Chapter One" },
    { id: makeBlockId(bookId, ch, 1), order: 1, kind: "paragraph", text: "First paragraph." },
    { id: makeBlockId(bookId, ch, 2), order: 2, kind: "image", src: "data:image/png;base64,AA==", alt: "Map" },
    { id: makeBlockId(bookId, ch, 3), order: 3, kind: "paragraph", text: "Second paragraph." },
    { id: makeBlockId(bookId, ch, 4), order: 4, kind: "image", src: "data:image/svg+xml;base64,AA==", alt: "Diagram" },
    { id: makeBlockId(bookId, ch, 5), order: 5, kind: "paragraph", text: "Third paragraph." },
    { id: makeBlockId(bookId, ch, 6), order: 6, kind: "image", src: "data:image/png;base64,BB==", alt: "Tail image" },
  ];
}

test("splitTextIntoBlocks splits strictly by newline and assigns stable sequential IDs", () => {
  const blocks = splitTextIntoBlocks(
    "Line one\r\n\r\n  Line   two  \n   \nLine three\n",
    "paragraph",
    "bookA",
    2,
    10,
  );
  assert.equal(blocks.length, 3);
  assert.deepEqual(
    blocks.map((b) => ({ id: b.id, order: b.order, text: b.text })),
    [
      { id: "bookA:ch2:b10", order: 10, text: "Line one" },
      { id: "bookA:ch2:b11", order: 11, text: "Line two" },
      { id: "bookA:ch2:b12", order: 12, text: "Line three" },
    ],
  );
});

test("resolveHideImages respects per-book override over global default", () => {
  const settings = {
    globalHideImages: true,
    bookHideImages: {
      "book-show": "show" as const,
      "book-hide": "hide" as const,
      "book-inherit": "inherit" as const,
    },
  };
  assert.equal(resolveHideImages("book-show", settings), false);
  assert.equal(resolveHideImages("book-hide", settings), true);
  assert.equal(resolveHideImages("book-inherit", settings), true);
  assert.equal(resolveHideImages("book-unset", settings), true);

  const globalOff = { ...settings, globalHideImages: false };
  assert.equal(resolveHideImages("book-hide", globalOff), true);
  assert.equal(resolveHideImages("book-unset", globalOff), false);
});

test("filterVisibleBlocks omits all image nodes so List allocates zero blank height", () => {
  const raw = makeSampleChapterBlocks();
  const visible = filterVisibleBlocks(raw, true);
  assert.equal(visible.length, 4);
  assert.equal(visible.some((b) => b.kind === "image"), false);
  assert.deepEqual(
    visible.map((b) => b.order),
    [0, 1, 3, 5],
  );
});

test("findReflowTargetPosition preserves exact text block & pixel offset across hide/show toggle", () => {
  const raw = makeSampleChapterBlocks();
  const hidden = filterVisibleBlocks(raw, true);

  // User is reading "Second paragraph." (raw index 3, offset 24pt) and enables hideImages.
  const afterHide = findReflowTargetPosition(raw, hidden, { index: 3, offset: 24 });
  assert.deepEqual(afterHide, { index: 2, offset: 24 });
  assert.equal(hidden[afterHide.index].id, raw[3].id);

  // User then disables hideImages again: should map back to raw index 3 with offset 24pt.
  const afterShow = findReflowTargetPosition(hidden, raw, afterHide);
  assert.deepEqual(afterShow, { index: 3, offset: 24 });
  assert.equal(raw[afterShow.index].id, hidden[afterHide.index].id);
});

test("findReflowTargetPosition anchors cleanly when viewport top was an image block", () => {
  const raw = makeSampleChapterBlocks();
  const hidden = filterVisibleBlocks(raw, true);

  // Anchored on middle image (order 2) -> moves to following text block (order 3, hidden index 2).
  const midTarget = findReflowTargetPosition(raw, hidden, { index: 2, offset: 40 });
  assert.deepEqual(midTarget, { index: 2, offset: 0 });
  assert.equal(hidden[midTarget.index].order, 3);

  // Anchored on trailing image (order 6) -> falls back to last surviving text block (order 5, hidden index 3).
  const tailTarget = findReflowTargetPosition(raw, hidden, { index: 6, offset: 12 });
  assert.deepEqual(tailTarget, { index: 3, offset: 0 });
  assert.equal(hidden[tailTarget.index].order, 5);
});

test("infinite multi-select by block.id copies strictly in original book order with newline join", () => {
  const longChapter: ContentBlock[] = [];
  for (let i = 0; i < 220; i++) {
    if (i % 25 === 5) {
      longChapter.push({
        id: makeBlockId("long", 0, i),
        order: i,
        kind: "image",
        src: "data:image/png;base64,AA==",
        alt: `Img ${i}`,
      });
    } else {
      longChapter.push({
        id: makeBlockId("long", 0, i),
        order: i,
        kind: "paragraph",
        text: `Block #${i}`,
      });
    }
  }

  // Simulate user tapping across multiple screens out of order: #190, #4, #102, #4 (deselect), #12, #0.
  let selected: ReadonlySet<string> = new Set();
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 190));
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 4));
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 102));
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 4));
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 12));
  selected = toggleBlockSelection(selected, makeBlockId("long", 0, 0));

  const copied = buildOrderedCopyText(longChapter, selected);
  assert.equal(copied.count, 4);
  assert.equal(copied.text, "Block #0\nBlock #12\nBlock #102\nBlock #190");
});

test("selectAllTextBlocks selects every text block in chapter while skipping images", () => {
  const raw = makeSampleChapterBlocks();
  const all = selectAllTextBlocks(raw);
  assert.equal(all.size, 4);
  assert.equal(all.has(raw[2].id), false);

  const copied = buildOrderedCopyText(raw, all);
  assert.equal(copied.count, 4);
  assert.equal(copied.text, "Chapter One\nFirst paragraph.\nSecond paragraph.\nThird paragraph.");
});

test("computeBookProgressPercent produces clamped 0..100 values", () => {
  const chapters: Chapter[] = [
    { index: 0, id: "c0", href: "c0.xhtml", title: "C0", blocks: makeSampleChapterBlocks("b1", 0) },
    { index: 1, id: "c1", href: "c1.xhtml", title: "C1", blocks: makeSampleChapterBlocks("b1", 1) },
  ];
  assert.equal(computeBookProgressPercent(chapters, 0, 0, 10), 0);
  assert.equal(computeBookProgressPercent(chapters, 0, 9, 10), 50);
  assert.equal(computeBookProgressPercent(chapters, 1, 9, 10), 100);
});
