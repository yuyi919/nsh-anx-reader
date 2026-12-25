import { Buffer } from "buffer";
import { makeBlockId, splitTextIntoBlocks } from "./blockEngine";
import type { Book, Chapter, ContentBlock } from "./types";

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
}

const COVER_SVG = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 240">` +
    `<rect width="300" height="240" fill="#234e42"/>` +
    `<rect x="16" y="14" width="268" height="212" rx="8" fill="none" stroke="#8dc7b5" stroke-opacity="0.45" stroke-width="1.5"/>` +
    `<circle cx="150" cy="82" r="34" fill="#2f6f5e"/>` +
    `<path d="M104 98 Q150 52 196 98 T250 86" fill="none" stroke="#e4eee9" stroke-width="2.5" stroke-linecap="round"/>` +
    `<path d="M96 116 Q150 78 204 116" fill="none" stroke="#9ed8c7" stroke-width="1.8" stroke-linecap="round"/>` +
    `<text x="150" y="164" text-anchor="middle" fill="#f8f7f4" font-family="serif" font-size="24" font-weight="600">风与纸页</text>` +
    `<text x="150" y="192" text-anchor="middle" fill="#b7dcd0" font-family="sans-serif" font-size="12">Anx Reader NSH 示例书</text>` +
    `</svg>`,
);

const ILLUSTRATION_MAP = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320">` +
    `<rect width="640" height="320" rx="12" fill="#eef3ef"/>` +
    `<path d="M0 245 Q160 175 320 220 T640 190 L640 320 L0 320 Z" fill="#cde0d6"/>` +
    `<path d="M0 272 Q220 220 440 264 T640 240 L640 320 L0 320 Z" fill="#9bc2b2"/>` +
    `<circle cx="492" cy="88" r="34" fill="#2f6f5e" fill-opacity="0.22"/>` +
    `<circle cx="492" cy="88" r="18" fill="#2f6f5e"/>` +
    `<text x="36" y="54" fill="#1e4b3f" font-family="sans-serif" font-size="18" font-weight="600">插图 1 · 海岸线与纸张纹理</text>` +
    `<text x="36" y="80" fill="#4f6b62" font-family="sans-serif" font-size="13">在阅读设置中开启「隐藏正文图片」可立即折叠此图且不留空白</text>` +
    `</svg>`,
);

const ILLUSTRATION_LAYOUT = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300">` +
    `<rect width="640" height="300" rx="12" fill="#f3efe6"/>` +
    `<rect x="44" y="42" width="160" height="216" rx="8" fill="#ffffff" stroke="#d5cec0" stroke-width="1.5"/>` +
    `<rect x="64" y="68" width="120" height="10" rx="4" fill="#2f6f5e"/>` +
    `<rect x="64" y="92" width="108" height="7" rx="3" fill="#b7b1a4"/>` +
    `<rect x="64" y="108" width="116" height="7" rx="3" fill="#b7b1a4"/>` +
    `<rect x="64" y="124" width="94" height="7" rx="3" fill="#b7b1a4"/>` +
    `<rect x="64" y="148" width="120" height="62" rx="6" fill="#dceee7" stroke="#2f6f5e" stroke-dasharray="4 4"/>` +
    `<rect x="244" y="42" width="352" height="216" rx="8" fill="#ffffff" stroke="#d5cec0" stroke-width="1.5"/>` +
    `<text x="272" y="96" fill="#1c1b18" font-family="sans-serif" font-size="18" font-weight="600">插图 2 · 虚拟化列表重排示意</text>` +
    `<text x="272" y="132" fill="#67635a" font-family="sans-serif" font-size="14">隐藏图片时直接从 List 数据源剔除图片块</text>` +
    `<text x="272" y="158" fill="#67635a" font-family="sans-serif" font-size="14">并通过锚点索引维持当前阅读段落不大幅跳动</text>` +
    `</svg>`,
);

const ILLUSTRATION_SELECTION = svgDataUri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260">` +
    `<rect width="640" height="260" rx="12" fill="#e9f1ed"/>` +
    `<rect x="48" y="38" width="544" height="48" rx="8" fill="#dceee7" stroke="#2f6f5e" stroke-width="2"/>` +
    `<rect x="48" y="102" width="544" height="48" rx="8" fill="#ffffff" stroke="#d6d2c8" stroke-width="1"/>` +
    `<rect x="48" y="166" width="544" height="48" rx="8" fill="#dceee7" stroke="#2f6f5e" stroke-width="2"/>` +
    `<text x="72" y="68" fill="#1e4b3f" font-family="sans-serif" font-size="15" font-weight="600">已选块 #1 · 长按任意正文段落启动块级多选模式</text>` +
    `<text x="72" y="132" fill="#67635a" font-family="sans-serif" font-size="15">未选块 #2 · 跨屏滚动回收单元格，状态按 block.id 隔离</text>` +
    `<text x="72" y="196" fill="#1e4b3f" font-family="sans-serif" font-size="15" font-weight="600">已选块 #3 · 复制时按书中原始顺序用换行符拼接</text>` +
    `</svg>`,
);

interface RawDraftItem {
  kind: "heading" | "paragraph" | "quote" | "image";
  text?: string;
  level?: number;
  src?: string;
  alt?: string;
  aspectRatio?: number;
}

function buildChapter(
  bookId: string,
  chapterIndex: number,
  title: string,
  drafts: RawDraftItem[],
): Chapter {
  const blocks: ContentBlock[] = [];
  let order = 0;

  for (const item of drafts) {
    if (item.kind === "image" && item.src) {
      blocks.push({
        id: makeBlockId(bookId, chapterIndex, order),
        order,
        kind: "image",
        src: item.src,
        alt: item.alt ?? "插图",
        aspectRatio: item.aspectRatio,
      });
      order += 1;
    } else if (item.text) {
      const created = splitTextIntoBlocks(
        item.text,
        item.kind === "image" ? "paragraph" : item.kind,
        bookId,
        chapterIndex,
        order,
        item.level,
      );
      for (const block of created) {
        blocks.push(block);
        order = block.order + 1;
      }
    }
  }

  return {
    index: chapterIndex,
    id: `sample-ch-${chapterIndex}`,
    href: `chapter-${chapterIndex + 1}.xhtml`,
    title,
    blocks,
  };
}

/**
 * Built-in illustrated sample EPUB book so users can immediately test virtualized scrolling,
 * image-hide zero-blank reflow, and long-press block-level infinite multi-select copy.
 */
export function createSampleBook(): Book {
  const bookId = "sample-wind-and-paper";

  const chapter0 = buildChapter(bookId, 0, "第一章 · 纸页与静默阅读", [
    { kind: "heading", level: 1, text: "第一章 · 纸页与静默阅读" },
    {
      kind: "paragraph",
      text: "清晨的海风拂过窗台，把桌面上摊开的书页轻轻吹起一角。好的电子书阅读器应当像一张微温的纸，退到文字背后，把注意力完整地交还给读者。\n当一本书包含数百个章节与上万个段落时，阅读器既需要极低的内存占用，也需要在手指轻滑时保持丝滑的帧率。",
    },
    {
      kind: "image",
      src: ILLUSTRATION_MAP,
      alt: "插图 1：海岸线与纸张纹理",
      aspectRatio: 640 / 320,
    },
    {
      kind: "paragraph",
      text: "在长章节阅读中，所有段落都会以换行符切分为独立的内容块，并通过 Native Shell 的虚拟化 List 按需挂载。屏幕之外的段落不会被一次性渲染，从而确保 Android 与桌面端都能保持轻盈响应。\n你可以试着点击屏幕中央呼出菜单，在「外观与设置」中开启「隐藏正文图片」开关，观察上方插图瞬间折叠且不留下任何空白高度。",
    },
    {
      kind: "quote",
      text: "排版的第一美德是克制：让行距呼吸，让字号顺眼，让多余的装饰消失。",
    },
    {
      kind: "paragraph",
      text: "长按任意一段正文，即可进入「块级无限多选复制」模式。进入后，你只需轻点想要摘录的段落，无论跨越多少屏幕、选中多少段，滚动离开再滚回来时选中状态依然牢牢绑定在该块的唯一 ID 上。\n点击浮动操作栏中的「复制为纯文本」，系统会严格按照这些段落在书中的原始顺序，以换行符拼接后写入剪贴板，并在完成后自动退出多选模式。",
    },
    {
      kind: "image",
      src: ILLUSTRATION_LAYOUT,
      alt: "插图 2：虚拟化列表重排示意",
      aspectRatio: 640 / 300,
    },
    {
      kind: "paragraph",
      text: "为了验证跨屏无限多选在虚拟化单元格复用时绝不串行，下面补充了连续的自然段落供滚动测试。\n第一段：窗外潮声渐起，远处的灯塔每隔五秒亮起一次柔和的琥珀色光斑。\n第二段：旧书店的木架上排满不同年代的译本，纸张边缘带着轻微的松香。\n第三段：翻过一页时，指腹能感受到纤维细腻的阻尼感，那是数字屏幕一直在追寻的质感。\n第四段：阅读进度会在你停留或切换章节时自动写入本地 Storage，下次打开立即回到同一段。\n第五段：无论是桌面宽屏还是 Android 手机，目录抽屉与设置面板都会自动贴合平台习惯。\n第六段：你可以先选中第一段，向下滚动经过插图再选中第六段，最后点击复制验证原始顺序。\n第七段：也可以在底部浮动栏一键「全选当前章」，快速把整章纯文本整洁地复制到剪贴板。\n第八段：在桌面端按下 Esc 键，或在 Android 上按下系统返回键，均可立刻取消多选并返回沉浸阅读。",
    },
  ]);

  const chapter1 = buildChapter(bookId, 1, "第二章 · 图文重排与锚点保持", [
    { kind: "heading", level: 1, text: "第二章 · 图文重排与锚点保持" },
    {
      kind: "paragraph",
      text: "不少技术书、漫画杂谈或扫描重排的 EPUB 文件中夹杂着大量装饰性分隔图或大尺寸 SVG 矢量图。在通勤专注速读文字时，隐藏正文图片可以大幅压缩翻页距离。\n如果只是简单把图片透明度设为 0 或保留固定高度容器，页面中间就会出现令人出戏的大片空白。",
    },
    {
      kind: "image",
      src: ILLUSTRATION_SELECTION,
      alt: "插图 3：块级多选与虚拟化复用",
      aspectRatio: 640 / 260,
    },
    {
      kind: "paragraph",
      text: "本阅读器在数据源层通过派生信号 `visibleBlocks` 直接过滤掉所有 `<img>` 与 `<svg>` 块。List 收到的数组长度同步收缩，原生 Taffy 布局引擎立即重新排列后续段落，彻底杜绝空白占位。\n切换开关之前，阅读器先调用 `ListRef.measureScrollPosition()` 捕获当前视口首块的索引与偏移，再映射到重排后的目标位置，避免视线剧烈跳动。",
    },
    {
      kind: "paragraph",
      text: "除了全局默认开关之外，你还可以在阅读设置中为当前这一本书单独指定「跟随全局 / 显示图片 / 隐藏图片」。这样图文绘本可以常显插图，而纯文字小说或资料集则默认隐藏装饰图。",
    },
  ]);

  const chapter2 = buildChapter(bookId, 2, "第三章 · 本地导入你的 EPUB", [
    { kind: "heading", level: 1, text: "第三章 · 本地导入你的 EPUB" },
    {
      kind: "paragraph",
      text: "返回书架后，点击右上角的「导入 EPUB」按钮即可选择设备本地的 `.epub` 文件。\n桌面端会调用原生 `FileDialog.openFiles`，Android 端则通过系统 `Picker.pickFiles` 安全读取所选文件。",
    },
    {
      kind: "paragraph",
      text: "EPUB 解析器完全使用纯 TypeScript 与 NSH 内置标准库 `zlib` / `buffer` 编写，直接解析 ZIP 中央目录、`META-INF/container.xml`、`content.opf`、EPUB 3 `nav.xhtml` 与 EPUB 2 `toc.ncx`。\n解析出的章节会按换行符切分为稳定块序列，并自动提取封面与内嵌图片供离线阅读。",
    },
  ]);

  const chapters = [chapter0, chapter1, chapter2];

  return {
    id: bookId,
    title: "风与纸页",
    author: "Anx Reader NSH 示例书",
    language: "zh",
    coverDataUrl: COVER_SVG,
    addedAt: 1735000000000,
    chapters,
    toc: chapters.map((ch) => ({
      id: `toc-${ch.index}`,
      title: ch.title,
      href: ch.href,
      chapterIndex: ch.index,
      depth: 0,
    })),
  };
}
