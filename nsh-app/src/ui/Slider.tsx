import { Text, View } from "nsh";
import { Slider as BaseSlider } from "nsh/base";

export interface SliderProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  testID?: string;
  onChange: (value: number) => void;
}

/**
 * Styled Slider wrapping nsh/base Slider with full track, indicator, range, and thumb tokens.
 */
export function Slider(props: SliderProps) {
  return (
    <View class="gap-2 py-1">
      <View class="flex-row items-center justify-between">
        <Text class="text-sm font-medium text-foreground">{props.label}</Text>
        <Text class="font-mono text-xs text-muted-foreground tabular-nums">{props.valueLabel}</Text>
      </View>
      <BaseSlider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        accessibilityLabel={props.label}
        testID={props.testID}
        onChange={({ value }) => {
          const next = Array.isArray(value) ? value[0] : value;
          props.onChange(next);
        }}
        class="h-8 flex-row items-center"
        trackClass="h-2 flex-1 rounded-full bg-muted px-2"
        indicatorClass="h-full"
        rangeClass="-ml-2 rounded-full bg-primary"
        thumbClass="size-5 rounded-full border-2 border-primary bg-card focus-visible:outline-2 focus-visible:outline-ring"
      />
    </View>
  );
}
