import { Text, View } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";

export interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  testID?: string;
  onChange: (checked: boolean) => void;
}

/**
 * Styled Switch wrapping nsh/base Switch with explicit track and thumb styling.
 */
export function Switch(props: SwitchProps) {
  return (
    <View class="flex-row items-center justify-between gap-4 py-2">
      <View class="flex-1 gap-0.5">
        <Text class="text-sm font-medium text-foreground">{props.label}</Text>
        <If when={props.description}>
          {(desc: () => string) => <Text class="text-xs text-muted-foreground">{desc()}</Text>}
        </If>
      </View>
      <BaseSwitch
        checked={props.checked}
        disabled={props.disabled}
        accessibilityLabel={props.label}
        testID={props.testID}
        onChange={({ checked }) => props.onChange(checked)}
        class="items-center justify-center"
        trackClass="h-6 w-11 rounded-full bg-muted p-0.5 transition-colors duration-150 checked:bg-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 motion-reduce:transition-none"
        thumbClass="size-5 rounded-full bg-card transition-transform duration-150 checked:translate-x-5 motion-reduce:transition-none"
      />
    </View>
  );
}
