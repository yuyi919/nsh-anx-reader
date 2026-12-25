export const isAvailable = false;

export const BackHandler = {
  on(_event: "press", _handler: () => void): () => void {
    return () => {};
  },
};

export const Haptics = {
  impact(_style: "light" | "medium" | "heavy"): void {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(15);
    }
  },
};
