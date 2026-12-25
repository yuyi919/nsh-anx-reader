import type { ListRef } from "nsh";
import { computed, Image, List, platform, Text, View } from "nsh";
import type { ContentBlock, ImageContentBlock, TextContentBlock } from "../core/types";
import { currentVisibleBlocks, readerSettings } from "../store/readerStore";
import { isBlockSelected, isMultiSelectActive } from "../store/selectionStore";
import { Icon } from "../ui/Icon";

export interface ReaderBlockListProps {
  listRef: (node: ListRef) => void;
  onPressTextBlock: (blockId: string) => void;
  onLongPressTextBlock: (blockId: string) => void;
  onPressImageBlock: () => void;
  onScroll: () => void;
}

/**
 * Pure presentation cell for newline-delimited text blocks.
 * Holds ZERO local signals; selection state is read reactively from selectionStore by `block().id`.
 */
function TextBlockCell(props: {
  block: () => TextContentBlock;
  onPress: (blockId: string) => void;
  onLongPress: (blockId: string) => void;
}) {
  const selected = () => isBlockSelected(props.block().id);
  const selecting = () => isMultiSelectActive();

  const textStyle = () => {
    const { fontSize, lineHeight } = readerSettings();
    const block = props.block();
    if (block.kind === "heading") {
      const headingScale = block.level === 1 ? 1.45 : block.level === 2 ? 1.25 : 1.12;
      const size = Math.round(fontSize * headingScale);
      return {
        fontSize: size,
        lineHeight: Math.round(size * 1.38),
      };
    }
    if (block.kind === "code") {
      const codeSize = Math.max(13, fontSize - 2);
      return {
        fontSize: codeSize,
        lineHeight: Math.round(codeSize * 1.55),
      };
    }
    return {
      fontSize,
      lineHeight: Math.round(fontSize * lineHeight),
    };
  };

  const textClass = () => {
    const kind = props.block().kind;
    if (kind === "heading") return "font-semibold text-reader-ink";
    if (kind === "quote") return "italic text-reader-muted";
    if (kind === "code") return "font-mono text-reader-ink";
    return "text-reader-ink";
  };

  return (
    <View class="w-full items-center px-5 py-1.5">
      <View
        testID={`reader-block-${props.block().id}`}
        accessibilityLabel={props.block().text}
        accessibilityState={{ selected: selected() }}
        onPress={() => props.onPress(props.block().id)}
        onLongPress={() => props.onLongPress(props.block().id)}
        class="w-full max-w-3xl flex-row items-start gap-3 rounded-(--radius) border px-3 py-2 transition-colors duration-150 motion-reduce:transition-none"
        classList={{
          "border-selection-border bg-selection-surface": selected(),
          "border-transparent bg-transparent": !selected(),
          "bg-muted/40": !selected() && props.block().kind === "code",
          "bg-secondary/50": !selected() && props.block().kind === "quote",
        }}
      >
        <If when={selecting()}>
          <View class="pt-1">
            <Icon
              name={selected() ? "check-square" : "square"}
              size={18}
              tone={selected() ? "primary" : "muted"}
            />
          </View>
        </If>
        <Text class={`flex-1 ${textClass()}`} style={textStyle()}>
          {props.block().text}
        </Text>
      </View>
    </View>
  );
}

/**
 * Pure presentation cell for EPUB <img> and <svg> blocks.
 * Completely omitted from `currentVisibleBlocks()` when hideImages is active (zero height / reflow).
 */
function ImageBlockCell(props: {
  block: () => ImageContentBlock;
  onPress: () => void;
}) {
  const imageHeight = () => {
    const ratio = props.block().aspectRatio;
    const baseWidth = platform.desktop ? 640 : 320;
    if (ratio && ratio > 0) {
      return Math.max(120, Math.min(420, Math.round(baseWidth / ratio)));
    }
    return platform.desktop ? 280 : 220;
  };

  return (
    <View class="w-full items-center px-5 py-3">
      <View
        testID={`reader-image-${props.block().id}`}
        onPress={props.onPress}
        class="w-full max-w-3xl items-center gap-2 rounded-(--radius) border border-border bg-card p-3"
      >
        <Image
          src={props.block().src}
          accessibilityLabel={props.block().alt}
          style={{
            width: "100%",
            height: imageHeight(),
            objectFit: "contain",
          }}
        />
        <If when={props.block().alt}>
          <Text class="text-xs text-reader-muted">{props.block().alt}</Text>
        </If>
      </View>
    </View>
  );
}

/**
 * Virtualized chapter renderer built on NSH <List>.
 * Strictly follows NSH v0.11.0 recycling rules:
 * - No signal created inside row renderer.
 * - `computed(() => block().kind)` branches heterogeneous block types without rebuilding same-kind cells.
 * - Selection state is indexed by `block().id` in external `selectionStore`.
 */
export function ReaderBlockList(props: ReaderBlockListProps) {
  return (
    <List
      ref={props.listRef}
      each={currentVisibleBlocks()}
      keyExtractor={(block) => block.id}
      estimatedItemSize={88}
      scrollEventThrottle={120}
      onScroll={props.onScroll}
      testID="reader-block-list"
      class="flex-1 bg-reader-canvas"
      contentClass="pb-28 pt-6"
      empty={
        <View class="flex-1 items-center justify-center gap-2 p-8">
          <Text class="text-sm text-reader-muted">当前章节暂无可显示的文本内容</Text>
        </View>
      }
    >
      {(block) => {
        const kind = computed(() => block().kind);
        return kind() === "image" ? (
          <ImageBlockCell
            block={block as () => ImageContentBlock}
            onPress={props.onPressImageBlock}
          />
        ) : (
          <TextBlockCell
            block={block as () => TextContentBlock}
            onPress={props.onPressTextBlock}
            onLongPress={props.onLongPressTextBlock}
          />
        );
      }}
    </List>
  );
}
