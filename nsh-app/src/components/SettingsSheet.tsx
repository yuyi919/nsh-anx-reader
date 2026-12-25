import { Scroll, Text, View } from "nsh";
import type { Book, BookHideImagesOverride, ReaderThemeMode } from "../core/types";
import {
  currentBook,
  currentBookHideImagesOverride,
  isHideImagesActive,
  isSettingsOpen,
  readerSettings,
  setFontSize,
  setLineHeight,
  setReaderThemeMode,
  setSettingsOpen,
} from "../store/readerStore";
import { SegmentedControl, type SegmentedOption } from "../ui/SegmentedControl";
import { Sheet } from "../ui/Sheet";
import { Slider } from "../ui/Slider";
import { Switch } from "../ui/Switch";

export interface SettingsSheetProps {
  onToggleGlobalHideImages: (hide: boolean) => void;
  onChangeBookHideImages: (override: BookHideImagesOverride) => void;
}

const THEME_OPTIONS: readonly SegmentedOption<ReaderThemeMode>[] = [
  { value: "light", label: "浅色" },
  { value: "sepia", label: "纸张" },
  { value: "dark", label: "深色" },
];

const BOOK_IMAGE_OPTIONS: readonly SegmentedOption<BookHideImagesOverride>[] = [
  { value: "inherit", label: "跟随全局" },
  { value: "show", label: "本书显示" },
  { value: "hide", label: "本书隐藏" },
];

/**
 * Reader appearance & image-hiding settings panel.
 */
export function SettingsSheet(props: SettingsSheetProps) {
  return (
    <Sheet open={isSettingsOpen()} onOpenChange={setSettingsOpen} title="阅读设置">
      <Scroll class="flex-1" contentClass="gap-6 p-4">
        {/* Theme presets */}
        <View class="gap-2">
          <Text class="text-sm font-medium text-foreground">主题外观</Text>
          <SegmentedControl
            options={THEME_OPTIONS}
            value={readerSettings().themeMode}
            accessibilityLabel="阅读主题"
            onChange={setReaderThemeMode}
          />
        </View>

        {/* Typography sliders */}
        <View class="gap-3 border-t border-border pt-4">
          <Slider
            label="字号"
            valueLabel={`${readerSettings().fontSize} pt`}
            value={readerSettings().fontSize}
            min={14}
            max={28}
            step={1}
            testID="font-size-slider"
            onChange={setFontSize}
          />
          <Slider
            label="行距"
            valueLabel={readerSettings().lineHeight.toFixed(2)}
            value={readerSettings().lineHeight}
            min={1.3}
            max={2.2}
            step={0.05}
            testID="line-height-slider"
            onChange={setLineHeight}
          />
        </View>

        {/* Custom Feature 1: EPUB Image Hiding (Global + Per-Book) */}
        <View class="gap-3 border-t border-border pt-4">
          <View class="gap-0.5">
            <Text class="text-sm font-semibold text-foreground">EPUB 正文图片</Text>
            <Text class="text-xs text-muted-foreground">
              {isHideImagesActive()
                ? "当前生效：已隐藏正文中的图片与 SVG（无空白占位）"
                : "当前生效：正常显示正文中的图片与 SVG"}
            </Text>
          </View>

          <Switch
            label="隐藏正文图片（全局默认）"
            description="开启后跳过 EPUB 中的 <img> 与 SVG 节点并重排，尽量保持当前阅读位置"
            checked={readerSettings().globalHideImages}
            testID="global-hide-images-switch"
            onChange={props.onToggleGlobalHideImages}
          />

          <If when={currentBook()}>
            {(book: () => Book) => (
              <View class="gap-2 pt-1">
                <Text class="text-xs font-medium text-muted-foreground">
                  {`单书设置：《${book().title}》`}
                </Text>
                <SegmentedControl
                  options={BOOK_IMAGE_OPTIONS}
                  value={currentBookHideImagesOverride()}
                  accessibilityLabel="单书隐藏正文图片策略"
                  onChange={props.onChangeBookHideImages}
                />
              </View>
            )}
          </If>
        </View>
      </Scroll>
    </Sheet>
  );
}
