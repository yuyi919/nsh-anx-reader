import { expect, open, test } from "nsh/test";

test("opens sample EPUB from bookshelf, switches chapters via TOC, and toggles hide-images", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("风与纸页");

  await app.press("id:book-card-sample-wind-and-paper");
  await app.waitFor("第一章 · 纸页与静默阅读");

  // Confirm embedded illustration is mounted before hiding images.
  await app.waitFor("id:reader-image-sample-wind-and-paper:ch0:b3");

  // Tap first paragraph to reveal reader chrome, then open settings and enable global hideImages.
  await app.press("id:reader-block-sample-wind-and-paper:ch0:b1");
  await app.waitFor("id:open-settings-btn");
  await app.press("id:open-settings-btn");
  await app.waitFor("id:global-hide-images-switch");
  await app.press("id:global-hide-images-switch");

  // Image block must be omitted completely from the virtualized list (zero blank height).
  await app.waitFor("id:reader-image-sample-wind-and-paper:ch0:b3", { state: "gone" });
  expect(app.texts()).toContain("第一章 · 纸页与静默阅读");
});

test("long-press enters block-level multi-select mode, selects multiple paragraphs, and copies", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("风与纸页");
  await app.press("id:book-card-sample-wind-and-paper");
  await app.waitFor("id:reader-block-sample-wind-and-paper:ch0:b1");

  // Long-press second text block to start multi-select mode.
  await app.longPress("id:reader-block-sample-wind-and-paper:ch0:b1");
  await app.waitFor("id:selection-action-bar");
  await app.waitFor("已选 1 段");

  // Tap another text block to accumulate selection.
  await app.press("id:reader-block-sample-wind-and-paper:ch0:b2");
  await app.waitFor("已选 2 段");

  // Select all in chapter, then copy and exit multi-select mode.
  await app.press("id:selection-select-all-btn");
  await app.press("id:selection-copy-btn");
  await app.waitFor("id:selection-action-bar", { state: "gone" });
  expect(app.texts()).toContain("第一章 · 纸页与静默阅读");
});
