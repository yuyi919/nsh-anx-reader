import { Overlay, safeArea, Text, View } from "nsh";
import { Toast, type ToastEntry, ToastStack } from "nsh/base";
import { dismissToast, setToastsExpanded, visibleToasts } from "../store/toastStore";
import { Icon } from "./Icon";

interface ToastPayload {
  title: string;
  tone: "default" | "error";
}

/**
 * Global non-blocking notification overlay built on nsh/base ToastStack & Toast.
 */
export function Toaster() {
  return (
    <Overlay
      class="inset-x-0 bottom-0 items-center px-4"
      style={{ paddingBottom: safeArea().bottom + 20 }}
    >
      <ToastStack
        placement="bottomCenter"
        class="w-80 max-w-full"
        onExpandedChange={(e) => setToastsExpanded(e.expanded)}
        onCancel={() => {
          const newest = visibleToasts()
            .filter((entry) => entry.status !== "ending")
            .at(-1);
          if (newest) dismissToast(newest.id);
        }}
      >
        <Each of={visibleToasts()} key={(entry: ToastEntry) => entry.id}>
          {(entry) => {
            const payload = () => entry().value as ToastPayload;
            return (
              <Toast
                transitionStatus={entry().status}
                accessibilityLabel={payload().title}
                onDismissRequest={() => dismissToast(entry().id)}
                class="flex-row items-center gap-2.5 rounded-(--radius) border border-border bg-popover px-4 py-3 shadow-md"
              >
                <Icon
                  name={payload().tone === "error" ? "x" : "check"}
                  size={16}
                  tone={payload().tone === "error" ? "destructive" : "primary"}
                />
                <Text class="flex-1 text-sm font-medium text-popover-foreground">
                  {payload().title}
                </Text>
              </Toast>
            );
          }}
        </Each>
      </ToastStack>
    </Overlay>
  );
}
