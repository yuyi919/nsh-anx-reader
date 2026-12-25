import type { JSX } from "nsh";
import { platform, Text, View } from "nsh";
import { Sheet as BaseSheet } from "nsh/base";
import { IconButton } from "./Button";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  side?: "left" | "right" | "bottom";
  children: JSX.Element;
}

/**
 * App-owned Sheet wrapping nsh/base Sheet for TOC drawers and reading settings panels.
 */
export function Sheet(props: SheetProps) {
  const side = () => props.side ?? (platform.desktop ? "right" : "bottom");
  const popupGeometry = () => {
    const s = side();
    if (s === "left") {
      return "w-80 max-w-full border-r border-border bg-popover pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]";
    }
    if (s === "right") {
      return "w-88 max-w-full border-l border-border bg-popover pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]";
    }
    return "max-h-[82%] rounded-t-2xl border-t border-border bg-popover pb-[env(safe-area-inset-bottom)]";
  };

  return (
    <BaseSheet
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      side={side()}
      closeOnEscape
      closeOnBackdropPress
      closeOnSwipe={side() === "bottom"}
      accessibilityLabel={props.title}
      backdropClass={platform.desktop ? "bg-foreground/15" : "bg-foreground/40"}
      popupClass={popupGeometry()}
    >
      <View class="flex-1">
        <View class="flex-row items-center justify-between border-b border-border px-4 py-3">
          <Text role="header" class="text-base font-semibold text-popover-foreground">
            {props.title}
          </Text>
          <IconButton
            icon="x"
            accessibilityLabel="关闭"
            onPress={() => props.onOpenChange(false)}
          />
        </View>
        {props.children}
      </View>
    </BaseSheet>
  );
}
