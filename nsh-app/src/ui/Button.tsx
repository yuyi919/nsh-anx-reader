import { platform, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Icon, type IconName, type IconTone } from "./Icon";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export interface ButtonProps {
  label: string;
  icon?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
  onPress: () => void;
}

const VARIANT_SURFACE: Record<ButtonVariant, string> = {
  primary: "bg-primary hover:bg-primary/90 active:bg-primary/80",
  secondary: "bg-secondary hover:bg-muted active:bg-muted",
  outline: "border border-border bg-card hover:bg-muted active:bg-muted",
  ghost: "bg-transparent hover:bg-muted active:bg-muted",
  danger: "border border-destructive/40 bg-transparent hover:bg-destructive/10 active:bg-destructive/15",
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground font-medium",
  secondary: "text-secondary-foreground font-medium",
  outline: "text-foreground font-medium",
  ghost: "text-foreground font-medium",
  danger: "text-destructive font-medium",
};

const VARIANT_ICON_TONE: Record<ButtonVariant, IconTone> = {
  primary: "primary-foreground",
  secondary: "foreground",
  outline: "foreground",
  ghost: "foreground",
  danger: "destructive",
};

/**
 * App-owned Button wrapping nsh/base Button with desktop/Android touch sizing and token motion.
 */
export function Button(props: ButtonProps) {
  const variant = () => props.variant ?? "secondary";
  const sizeClass = () => {
    if (props.size === "sm") {
      return platform.desktop ? "h-8 px-3 gap-1.5" : "h-10 px-3.5 gap-1.5";
    }
    return platform.desktop ? "h-9 px-4 gap-2" : "h-11 px-4 gap-2";
  };

  return (
    <BaseButton
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      testID={props.testID}
      onPress={props.onPress}
      class={`flex-row items-center justify-center rounded-(--radius) transition-all duration-150 active:scale-(--press-scale) focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 motion-reduce:transition-none ${sizeClass()} ${VARIANT_SURFACE[variant()]} ${props.class ?? ""}`}
    >
      <If when={props.icon}>
        {(name: () => IconName) => <Icon name={name()} size={16} tone={VARIANT_ICON_TONE[variant()]} />}
      </If>
      <Text class={`text-sm ${VARIANT_TEXT[variant()]}`}>{props.label}</Text>
    </BaseButton>
  );
}

export interface IconButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  variant?: "ghost" | "outline" | "primary";
  tone?: IconTone;
  disabled?: boolean;
  selected?: boolean;
  testID?: string;
  class?: string;
  onPress: () => void;
}

/**
 * Icon-only button maintaining >= 44pt touch target on Android and compact 32pt frame on Desktop.
 */
export function IconButton(props: IconButtonProps) {
  const variant = () => props.variant ?? "ghost";
  const frameClass = () => (platform.desktop ? "size-8" : "size-11");
  const surfaceClass = () => {
    if (variant() === "primary") return "bg-primary hover:bg-primary/90 active:bg-primary/80";
    if (variant() === "outline") return "border border-border bg-card hover:bg-muted active:bg-muted";
    return "bg-transparent hover:bg-muted active:bg-muted";
  };
  const iconTone = (): IconTone => {
    if (props.tone) return props.tone;
    return variant() === "primary" ? "primary-foreground" : "foreground";
  };

  return (
    <BaseButton
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={props.onPress}
      class={`items-center justify-center rounded-(--radius) transition-all duration-150 active:scale-(--press-scale) focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-45 motion-reduce:transition-none ${frameClass()} ${surfaceClass()} ${props.class ?? ""}`}
    >
      <View class="items-center justify-center">
        <Icon name={props.icon} size={platform.desktop ? 18 : 20} tone={iconTone()} />
      </View>
    </BaseButton>
  );
}
