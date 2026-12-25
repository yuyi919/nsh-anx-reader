import { createNavStack } from "nsh/base";

export type AppRoute =
  | { name: "bookshelf" }
  | { name: "reader"; bookId: string };

/** Module-level navigation stack shared across pages. */
export const nav = createNavStack<AppRoute>([{ name: "bookshelf" }]);
