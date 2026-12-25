import { batch, Clipboard, computed, signal } from "nsh";
import { Haptics, isAvailable as isMobileAvailable } from "nsh/mobile";
import {
  buildOrderedCopyText,
  selectAllTextBlocks,
  toggleBlockSelection,
} from "../core/blockEngine";
import type { ContentBlock } from "../core/types";
import { showToast } from "./toastStore";

/**
 * Block-level infinite multi-select state indexed strictly by stable `block.id`.
 * Because this state lives outside the virtualized <List>, recycled cells never leak selection state.
 */
const active = signal(false);
const selectedIds = signal<ReadonlySet<string>>(new Set());

/** Whether block-level multi-select copy mode is active (tracked where read). */
export const isMultiSelectActive = () => active();

/** Number of currently selected text blocks (tracked where read). */
export const selectedBlockCount = computed(() => selectedIds().size);

/** O(1) reactive lookup used inside <List> row bindings keyed by `block().id`. */
export const isBlockSelected = (blockId: string): boolean => selectedIds().has(blockId);

/**
 * Enters multi-select mode on long-press and automatically selects the pressed text block.
 */
export function enterMultiSelect(initialBlockId: string) {
  batch(() => {
    active.set(true);
    selectedIds.set(new Set([initialBlockId]));
  });
  if (isMobileAvailable) {
    Haptics.impact("medium");
  }
}

/**
 * Toggles one text block's selection state by its stable `block.id`.
 */
export function toggleSelectedBlock(blockId: string) {
  if (!active()) return;
  selectedIds.update((current) => toggleBlockSelection(current, blockId));
}

/**
 * Selects every text block in the entire chapter, including off-screen virtualized rows.
 */
export function selectAllInChapter(chapterBlocks: readonly ContentBlock[]) {
  const all = selectAllTextBlocks(chapterBlocks);
  batch(() => {
    active.set(true);
    selectedIds.set(all);
  });
}

/**
 * Exits multi-select mode and clears all selections.
 */
export function exitMultiSelect() {
  batch(() => {
    active.set(false);
    selectedIds.set(new Set());
  });
}

/**
 * Joins all selected text blocks in their original book order with `\n`,
 * writes plain text to the system clipboard, notifies the user, and exits multi-select mode.
 */
export async function copySelectedBlocksToClipboard(
  chapterBlocks: readonly ContentBlock[],
): Promise<boolean> {
  const { text, count } = buildOrderedCopyText(chapterBlocks, selectedIds());
  if (count === 0) {
    showToast("请先选择至少一段正文", "error");
    return false;
  }

  try {
    const status = await Clipboard.writeText(text);
    if (status === "failed") {
      showToast("写入剪贴板失败，请检查权限", "error");
      return false;
    }
    showToast(`已复制 ${count} 段纯文本到剪贴板`);
    exitMultiSelect();
    return true;
  } catch {
    showToast("写入剪贴板失败，请检查权限", "error");
    return false;
  }
}
