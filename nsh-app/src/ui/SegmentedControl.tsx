import { platform, Text } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  accessibilityLabel: string;
  onChange: (value: T) => void;
}

/**
 * Segmented control built on nsh/base ToggleGroup + Toggle for keyboard arrow navigation and ARIA state.
 */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const itemHeight = () => (platform.desktop ? "h-8" : "h-10");

  return (
    <ToggleGroup
      axis="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      class="flex-row items-center gap-1 rounded-(--radius) bg-muted p-1"
    >
      <Each of={props.options} key={(opt) => opt.value}>
        {(opt) => (
          <Toggle
            pressed={props.value === opt().value}
            onChange={({ pressed }) => {
              if (pressed) props.onChange(opt().value);
            }}
            accessibilityLabel={opt().label}
            class={`flex-1 items-center justify-center rounded-(--radius-inset) px-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-card motion-reduce:transition-none ${itemHeight()}`}
          >
            <Text
              class={`text-xs font-medium ${
                props.value === opt().value ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              {opt().label}
            </Text>
          </Toggle>
        )}
      </Each>
    </ToggleGroup>
  );
}
