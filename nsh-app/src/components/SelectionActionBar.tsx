import { platform, safeArea, Text, View } from "nsh";
import { currentRawBlocks } from "../store/readerStore";
import {
  copySelectedBlocksToClipboard,
  exitMultiSelect,
  isMultiSelectActive,
  selectAllInChapter,
  selectedBlockCount,
} from "../store/selectionStore";
import { Button } from "../ui/Button";

/**
 * Floating bottom action bar for block-level infinite multi-select copy mode.
 */
export function SelectionActionBar() {
  return (
    <If when={isMultiSelectActive()}>
      <View
        testID="selection-action-bar"
        class="absolute inset-x-0 bottom-0 items-center px-4"
        style={{ paddingBottom: platform.desktop ? 16 : safeArea().bottom + 14 }}
      >
        <View class="w-full max-w-3xl gap-3 rounded-(--radius) border border-selection-border bg-popover p-3.5 shadow-lg">
          <View class="flex-row items-center justify-between gap-2">
            <Text class="font-mono text-sm font-semibold text-popover-foreground tabular-nums">
              {`已选 ${selectedBlockCount()} 段`}
            </Text>
            <Text class="text-xs text-muted-foreground">
              点击任意段落增删选中，复制时按原文顺序换行拼接
            </Text>
          </View>

          <View class="flex-row flex-wrap items-center justify-end gap-2">
            <Button
              label="取消"
              variant="ghost"
              size="sm"
              testID="selection-exit-btn"
              onPress={exitMultiSelect}
            />
            <Button
              label="全选当前章"
              icon="check-square"
              variant="outline"
              size="sm"
              testID="selection-select-all-btn"
              onPress={() => selectAllInChapter(currentRawBlocks())}
            />
            <Button
              label="复制为纯文本"
              icon="copy"
              variant="primary"
              size="sm"
              disabled={selectedBlockCount() === 0}
              testID="selection-copy-btn"
              onPress={() => void copySelectedBlocksToClipboard(currentRawBlocks())}
            />
          </View>
        </View>
      </View>
    </If>
  );
}
