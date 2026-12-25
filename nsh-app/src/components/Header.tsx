import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { nav } from "../nav";
import { IconButton } from "../ui/Button";

export interface HeaderProps {
  title: string;
  subtitle?: string;
  trailing?: JSX.Element;
  onBack?: () => void;
}

/**
 * Desktop and Web page header. Android renders the native system header from NavPage `title`.
 */
export function Header(props: HeaderProps) {
  return (
    <View class="h-14 flex-row items-center justify-between gap-4 border-b border-border bg-card px-5">
      <View class="flex-1 flex-row items-center gap-3">
        <If when={nav.routes().length > 1}>
          <IconButton
            icon="chevron-left"
            accessibilityLabel="返回"
            onPress={() => (props.onBack ? props.onBack() : nav.pop())}
          />
        </If>
        <View class="flex-1 gap-0.5">
          <Text role="header" numberOfLines={1} class="text-base font-semibold text-foreground">
            {props.title}
          </Text>
          <If when={props.subtitle}>
            {(sub: () => string) => (
              <Text numberOfLines={1} class="text-xs text-muted-foreground">
                {sub()}
              </Text>
            )}
          </If>
        </View>
      </View>
      <If when={props.trailing}>
        {(slot: () => JSX.Element) => <View class="flex-row items-center gap-2">{slot()}</View>}
      </If>
    </View>
  );
}
