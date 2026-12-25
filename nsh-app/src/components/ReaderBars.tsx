import { platform, safeArea, Text, View } from "nsh";
import {
  currentBook,
  currentChapter,
  currentChapterIndex,
  isHideImagesActive,
  readingProgressFor,
} from "../store/readerStore";
import { Button, IconButton } from "../ui/Button";

export interface ReaderBarsProps {
  visible: boolean;
  onBack: () => void;
  onOpenToc: () => void;
  onOpenSettings: () => void;
  onQuickToggleHideImages: () => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
}

/**
 * Top and bottom reader overlay bars shown when the user taps the reading canvas.
 */
export function ReaderBars(props: ReaderBarsProps) {
  const hasPrev = () => currentChapterIndex() > 0;
  const hasNext = () => {
    const total = currentBook()?.chapters.length ?? 0;
    return currentChapterIndex() < total - 1;
  };
  const progressText = () => {
    const book = currentBook();
    if (!book) return "0%";
    const saved = readingProgressFor(book.id);
    return `${saved?.percent ?? 0}%`;
  };

  return (
    <If when={props.visible}>
      <View class="pointer-events-box-none absolute inset-0 justify-between">
        {/* Top bar */}
        <View
          class="border-b border-border bg-card/95 px-4 pb-3"
          style={{ paddingTop: platform.desktop ? 12 : safeArea().top + 10 }}
        >
          <View class="flex-row items-center justify-between gap-3">
            <View class="flex-1 flex-row items-center gap-2">
              <IconButton
                icon="chevron-left"
                accessibilityLabel="返回书架"
                testID="reader-back-btn"
                onPress={props.onBack}
              />
              <View class="flex-1">
                <Text numberOfLines={1} class="text-sm font-semibold text-foreground">
                  {currentBook()?.title ?? ""}
                </Text>
                <Text numberOfLines={1} class="text-xs text-muted-foreground">
                  {currentChapter()?.title ?? ""}
                </Text>
              </View>
            </View>

            <View class="flex-row items-center gap-1.5">
              <IconButton
                icon={isHideImagesActive() ? "image-off" : "image"}
                variant={isHideImagesActive() ? "primary" : "ghost"}
                accessibilityLabel={isHideImagesActive() ? "当前已隐藏图片，点击显示" : "隐藏正文图片"}
                testID="quick-hide-images-btn"
                onPress={props.onQuickToggleHideImages}
              />
              <IconButton
                icon="list"
                accessibilityLabel="目录"
                testID="open-toc-btn"
                onPress={props.onOpenToc}
              />
              <IconButton
                icon="settings"
                accessibilityLabel="阅读设置"
                testID="open-settings-btn"
                onPress={props.onOpenSettings}
              />
            </View>
          </View>
        </View>

        {/* Bottom navigation & progress bar */}
        <View
          class="border-t border-border bg-card/95 px-4 pt-3"
          style={{ paddingBottom: platform.desktop ? 12 : safeArea().bottom + 12 }}
        >
          <View class="mx-auto w-full max-w-3xl flex-row items-center justify-between gap-3">
            <Button
              label="上一章"
              icon="chevron-left"
              variant="outline"
              size="sm"
              disabled={!hasPrev()}
              testID="prev-chapter-btn"
              onPress={props.onPrevChapter}
            />

            <View class="items-center gap-0.5">
              <Text class="font-mono text-xs font-medium text-foreground tabular-nums">
                {`${currentChapterIndex() + 1} / ${currentBook()?.chapters.length ?? 1} · ${progressText()}`}
              </Text>
              <Text class="text-xs text-muted-foreground">长按任意段落启动块级多选复制</Text>
            </View>

            <Button
              label="下一章"
              icon="chevron-right"
              variant="outline"
              size="sm"
              disabled={!hasNext()}
              testID="next-chapter-btn"
              onPress={props.onNextChapter}
            />
          </View>
        </View>
      </View>
    </If>
  );
}
