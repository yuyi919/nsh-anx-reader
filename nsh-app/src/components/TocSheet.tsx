import { List, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import type { TocItem } from "../core/types";
import { currentBook, currentChapterIndex, isTocOpen, setTocOpen } from "../store/readerStore";
import { Sheet } from "../ui/Sheet";

export interface TocSheetProps {
  onSelectChapter: (chapterIndex: number) => void;
}

/**
 * Table of contents drawer using virtualized <List> for books with hundreds of chapters.
 */
export function TocSheet(props: TocSheetProps) {
  const items = () => currentBook()?.toc ?? [];

  return (
    <Sheet open={isTocOpen()} onOpenChange={setTocOpen} title="目录" side="left">
      <List
        each={items()}
        keyExtractor={(item: TocItem) => item.id}
        estimatedItemSize={48}
        class="flex-1"
        contentClass="p-2"
      >
        {(item) => {
          const isCurrent = () => item().chapterIndex === currentChapterIndex();
          return (
            <BaseButton
              selected={isCurrent()}
              accessibilityLabel={item().title}
              testID={`toc-item-${item().chapterIndex}`}
              onPress={() => props.onSelectChapter(item().chapterIndex)}
              class="flex-row items-center justify-between gap-2 rounded-(--radius-inset) px-3 py-2.5 transition-colors duration-150 hover:bg-muted active:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
              classList={{
                "bg-accent": isCurrent(),
                "bg-transparent": !isCurrent(),
              }}
            >
              <Text
                numberOfLines={1}
                class={`flex-1 text-sm ${
                  isCurrent() ? "font-semibold text-accent-foreground" : "text-popover-foreground"
                }`}
              >
                {item().title}
              </Text>
              <Text class="font-mono text-xs text-muted-foreground tabular-nums">
                {`${item().chapterIndex + 1}`}
              </Text>
            </BaseButton>
          );
        }}
      </List>
    </Sheet>
  );
}
