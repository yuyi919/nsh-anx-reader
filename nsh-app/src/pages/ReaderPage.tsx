import type { ListRef } from "nsh";
import { cleanup, keymap, View } from "nsh";
import { NavPage } from "nsh/base";
import { BackHandler } from "nsh/mobile";
import { ReaderBars } from "../components/ReaderBars";
import { ReaderBlockList } from "../components/ReaderBlockList";
import { SelectionActionBar } from "../components/SelectionActionBar";
import { SettingsSheet } from "../components/SettingsSheet";
import { TocSheet } from "../components/TocSheet";
import type { BookHideImagesOverride, ScrollPosition } from "../core/types";
import { nav } from "../nav";
import {
  currentBook,
  currentChapterIndex,
  currentRawBlocks,
  currentVisibleBlocks,
  goToChapter,
  isHideImagesActive,
  isReaderChromeVisible,
  isSettingsOpen,
  isTocOpen,
  openBookInReader,
  saveReadingProgress,
  setBookHideImagesOverride,
  setGlobalHideImages,
  setReaderChromeVisible,
  setSettingsOpen,
  setTocOpen,
  toggleReaderChrome,
} from "../store/readerStore";
import {
  copySelectedBlocksToClipboard,
  enterMultiSelect,
  exitMultiSelect,
  isMultiSelectActive,
  toggleSelectedBlock,
} from "../store/selectionStore";
import { showToast } from "../store/toastStore";

export interface ReaderPageProps {
  bookId: string;
}

/**
 * Core reading screen:
 * - Virtualized chapter blocks via ReaderBlockList (<List>)
 * - Custom Feature 1: Global / per-book EPUB hide-images toggle with zero-blank reflow & anchor preservation
 * - Custom Feature 2: Long-press block-level infinite multi-select copy indexed by block.id
 */
export function ReaderPage(props: ReaderPageProps) {
  let listRef: ListRef | undefined;
  let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;

  // Initialize active book & restore saved scroll anchor on first frame.
  const savedProgress = openBookInReader(props.bookId);

  const restoreScrollTarget = (target: ScrollPosition) => {
    requestAnimationFrame(() => {
      listRef?.scrollToIndex({
        index: target.index,
        viewOffset: -target.offset,
        animated: false,
      });
    });
  };

  if (savedProgress) {
    const initialVisible = currentVisibleBlocks();
    const savedIndex = initialVisible.findIndex((b) => b.id === savedProgress.blockId);
    if (savedIndex >= 0) {
      restoreScrollTarget({ index: savedIndex, offset: savedProgress.offset });
    }
  }

  const flushReadingProgress = async () => {
    const book = currentBook();
    if (!book || !listRef) return;
    const pos = await listRef.measureScrollPosition();
    if (pos) {
      saveReadingProgress(book.id, currentChapterIndex(), pos);
    }
  };

  const handleScroll = () => {
    if (scrollSaveTimer !== null) {
      clearTimeout(scrollSaveTimer);
    }
    scrollSaveTimer = setTimeout(() => {
      scrollSaveTimer = null;
      void flushReadingProgress();
    }, 350);
  };

  const handleLeaveReader = () => {
    void flushReadingProgress();
    exitMultiSelect();
    nav.pop();
  };

  const handleSwitchChapter = (nextIndex: number) => {
    exitMultiSelect();
    goToChapter(nextIndex);
    restoreScrollTarget({ index: 0, offset: 0 });
  };

  const handleToggleGlobalHideImages = async (hide: boolean) => {
    const pos = listRef ? await listRef.measureScrollPosition() : null;
    const target = setGlobalHideImages(hide, pos);
    restoreScrollTarget(target);
    const book = currentBook();
    if (book) {
      saveReadingProgress(book.id, currentChapterIndex(), target);
    }
    showToast(hide ? "已隐藏正文图片并重排" : "已恢复显示正文图片");
  };

  const handleChangeBookHideImages = async (override: BookHideImagesOverride) => {
    const book = currentBook();
    if (!book) return;
    const pos = listRef ? await listRef.measureScrollPosition() : null;
    const target = setBookHideImagesOverride(book.id, override, pos);
    restoreScrollTarget(target);
    saveReadingProgress(book.id, currentChapterIndex(), target);
    const label =
      override === "hide"
        ? "本书已设为隐藏正文图片"
        : override === "show"
          ? "本书已设为显示正文图片"
          : "本书已恢复跟随全局设置";
    showToast(label);
  };

  const handleQuickToggleHideImages = () => {
    const nextHide = !isHideImagesActive();
    void handleChangeBookHideImages(nextHide ? "hide" : "show");
  };

  const handlePressTextBlock = (blockId: string) => {
    if (isMultiSelectActive()) {
      toggleSelectedBlock(blockId);
      return;
    }
    toggleReaderChrome();
  };

  const handleLongPressTextBlock = (blockId: string) => {
    setReaderChromeVisible(false);
    setTocOpen(false);
    setSettingsOpen(false);
    enterMultiSelect(blockId);
  };

  // Desktop keyboard shortcuts & Android BackHandler integration.
  keymap.bind("escape", () => {
    if (isMultiSelectActive()) {
      exitMultiSelect();
      return;
    }
    if (isReaderChromeVisible()) {
      setReaderChromeVisible(false);
    }
  });

  keymap.bind("mod+c", () => {
    if (isMultiSelectActive()) {
      void copySelectedBlocksToClipboard(currentRawBlocks());
    }
  });

  keymap.bind("arrowleft", () => {
    if (!isMultiSelectActive() && currentChapterIndex() > 0) {
      handleSwitchChapter(currentChapterIndex() - 1);
    }
  });

  keymap.bind("arrowright", () => {
    const total = currentBook()?.chapters.length ?? 0;
    if (!isMultiSelectActive() && currentChapterIndex() < total - 1) {
      handleSwitchChapter(currentChapterIndex() + 1);
    }
  });

  const stopBack = BackHandler.on("press", () => {
    if (isMultiSelectActive()) {
      exitMultiSelect();
      return;
    }
    if (isTocOpen()) {
      setTocOpen(false);
      return;
    }
    if (isSettingsOpen()) {
      setSettingsOpen(false);
      return;
    }
    handleLeaveReader();
  });

  cleanup(() => {
    stopBack();
    if (scrollSaveTimer !== null) {
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = null;
    }
    exitMultiSelect();
  });

  return (
    <NavPage
      title={currentBook()?.title ?? "阅读"}
      headerVisible={false}
      popOnBack={!isMultiSelectActive() && !isTocOpen() && !isSettingsOpen()}
      onBackPress={() => {
        if (isMultiSelectActive()) {
          exitMultiSelect();
        } else if (isTocOpen()) {
          setTocOpen(false);
        } else if (isSettingsOpen()) {
          setSettingsOpen(false);
        }
      }}
    >
      <View class="flex-1 bg-reader-canvas">
        <ReaderBlockList
          listRef={(node) => {
            listRef = node;
          }}
          onPressTextBlock={handlePressTextBlock}
          onLongPressTextBlock={handleLongPressTextBlock}
          onPressImageBlock={() => {
            if (!isMultiSelectActive()) toggleReaderChrome();
          }}
          onScroll={handleScroll}
        />

        <ReaderBars
          visible={isReaderChromeVisible() && !isMultiSelectActive()}
          onBack={handleLeaveReader}
          onOpenToc={() => {
            setReaderChromeVisible(false);
            setTocOpen(true);
          }}
          onOpenSettings={() => {
            setReaderChromeVisible(false);
            setSettingsOpen(true);
          }}
          onQuickToggleHideImages={handleQuickToggleHideImages}
          onPrevChapter={() => handleSwitchChapter(currentChapterIndex() - 1)}
          onNextChapter={() => handleSwitchChapter(currentChapterIndex() + 1)}
        />

        <SelectionActionBar />

        <TocSheet onSelectChapter={handleSwitchChapter} />

        <SettingsSheet
          onToggleGlobalHideImages={(hide) => void handleToggleGlobalHideImages(hide)}
          onChangeBookHideImages={(override) => void handleChangeBookHideImages(override)}
        />
      </View>
    </NavPage>
  );
}
