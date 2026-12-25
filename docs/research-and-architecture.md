# Anx Reader NSH 调研记录与精简架构文档

> 记录日期：2026-12-24  
> 目标框架：`longbridge/nsh` **v0.11.0**（TSX 模式）  
> 目标平台：**Android / Desktop（macOS、Windows、Linux）及 NSH Web 宿主**（跳过 iOS）

---

## 一、`nsh` 最新版本调研存档（v0.11.0）

### 1. 版本与引擎现状
- **最新稳定版**：`v0.11.0`（2026-12-23 发布，包含 689 项变更）。
- **核心运行时**：
  - TSX 运行在 `quickjs-jit 0.15.3`（原生端）与浏览器 JS 引擎（Web 端），无 DOM、无 Node 私有 API、无 npm UI。
  - 布局引擎升级至 **Taffy 0.17**，渲染直接映射到各平台原生视图（Android Native Views、AppKit、Win32、GTK 4、Web HTML）。
  - 内置 11 个标准模块：`buffer`、`console`、`crypto`、`fs/promises`、`net`、`os`、`path`、`process`、`url`、`websocket`、`zlib`（其中 `zlib` 与 `buffer` 基于 LLRT 并在 Native / WASM 侧保持一致，支持 `inflateRawSync` 等同步解压）。
- **官方 Agent Skills**：已从 `https://github.com/longbridge/nsh` 完整拉取至 `.agents/skills/`：
  - `.agents/skills/nsh/`（`SKILL.md` + `references/tsx.md`、`coding-guides.md`、`tooling.md`、`tsx-recipe.md`、`mixed.md`、`rust*.md`）
  - `.agents/skills/nsh-design-guides/`（`SKILL.md` + `references/design-guides.md`）

### 2. v0.10 -> v0.11 关键 API 变更
| 领域 | v0.10 | v0.11（当前采用） |
| --- | --- | --- |
| 桌面文件/目录选择 | `Picker.pickFolder` / `pickSavePath` | `FileDialog.openFile` / `openFiles` / `openFolder` / `saveFile`（`nsh/desktop`），随后用 `fs/promises` 读取 |
| 桌面端导航转场 | `NavPage` 默认滑动 | 桌面端默认即时切换；如需滑动需显式 `<NavPage animation="slide">` |
| Android 平台目标 | API 35 | 默认目标 API 36；修复超大文本写入剪贴板崩溃（#7402）、大图内存优化、支持硬件键盘滚动 |
| 文本选区 | 点击外部控件会清空 | 点击外部工具栏按钮时保持选区不丢失（#7486） |
| 虚拟化 `List` | 单元格复用 ~49.8 µs | 单元格放置优化至 ~24.3 µs（#6804）；滚动期间暂停空闲 GC（#7420）；提供 `ListRef.measureScrollPosition()` 保持阅读位置 |

### 3. 虚拟化 `List` 与跨端（Android / Desktop）最佳实践
1. **组件体只运行一次**：NSH 采用 Solid 细粒度 Signal 模型，绝不在参数或函数体解构 `props` 或缓存 `signal()` 快照。
2. **单元格回收契约**：`<List each={items()} keyExtractor={(item) => item.id} estimatedItemSize={...}>` 的行渲染函数**每个物理复用单元格仅执行一次**。
   - **严禁**在行内创建 `signal()` 或 `const x = row().x`。
   - 所有逐行交互状态（如多选集合 `selectedBlockIds`）必须提升至外层 Store 按 `block.id` 索引。
   - 异构行（正文段落 / 标题 / 引用 / 代码 / 图片）通过 `computed(() => row().kind)` 分流，避免同类复用时重建子树。
3. **阅读位置锚点保持**：切换「隐藏正文图片」前调用 `await listRef.measureScrollPosition()` 获取 `{ index, offset }`，依据块 `id` / `order` 映射到重排后的新索引，通过 `listRef.scrollToIndex({ index, viewOffset: -offset, animated: false })` 还原视口位置。
4. **平台适配（Android + Desktop，跳过 iOS）**：
   - 使用 `platform.desktop` 区分桌面紧凑控件密度与 Android 触控目标尺寸（`>= 48dp`）；
   - 页面同时提供 `title`（Android 系统标题栏）与 `header`（Desktop / Web 顶栏）；
   - 桌面端使用 `FileDialog.openFiles` 导入本地 EPUB，Android / Web 使用 `Picker.pickFiles`；
   - Android 订阅 `BackHandler.on("press", ...)` 处理多选退出与返回；
   - 不编写任何 `ios={{...}}` 或 `ios:` 专属分支。

---

## 二、Anx Reader 原版调研存档（含本期暂缓模块）

原版 `Anxcye/anx-reader`（Flutter）具备以下完整模块，本文档保留其技术调研结论，供后续迭代扩展：

### 1. 本期保留并落地的核心闭环 + 定制能力
- **EPUB 本地导入与解析**：纯 TS 读取 ZIP 中央目录 + `zlib.inflateRawSync` 解压 -> `META-INF/container.xml` -> `content.opf`（元数据、封面、Spine）-> `nav.xhtml` / `toc.ncx` 目录树 -> XHTML 内容解析为强类型分块数组。
- **书架与阅读器核心体验**：
  - 书架网格（封面 / 默认排版封面、书名、作者、阅读进度百分比、本地 EPUB 导入、长按/菜单移除确认）；
  - 阅读页（虚拟化 `List` 长章节渲染、目录抽屉快速切换、基础字体大小/行高/主题切换（浅色/羊皮纸/深色）、阅读进度自动持久化至 `Storage`）。
- **定制功能 1：EPUB 图片隐藏开关**：
  - 支持全局默认开关 + 单书独立覆写（跟随全局 / 显示图片 / 隐藏图片），状态持久化至 `Storage`；
  - 开启后在派生序列 `visibleBlocks = computed(...)` 中直接剔除 `kind === "image"`（含 `<img>` 与 `<svg>`）节点，零占位高度触发重排；
  - 切换前后通过 `measureScrollPosition()` + 锚点映射算法尽量保持当前阅读位置不跳动。
- **定制功能 2：长按启动「块级无限多选复制」**：
  - 文本内容按换行符（段落 / `\n`）切分为带稳定 `id` 与递增 `order` 的独立文本块；
  - 长按任意文本块进入多选模式并自动选中当前块；
  - 多选模式下点击任意文本块切换选中态，状态按 `block.id` 索引存储在 `selectionStore` 的 `ReadonlySet<string>` 中，跨屏滚动回收不丢失、不串行、无数量上限；
  - 浮动操作栏展示已选块数，提供「全选当前章」「复制为纯文本」「退出」；复制时严格按书中原始 `order` 用 `\n` 拼接写入 `Clipboard.writeText`，提示并退出多选模式。

### 2. 本期精简裁剪模块（调研归档，后续按需恢复）
为聚焦核心阅读闭环与两项定制功能，本期主动裁剪以下重型模块，仅保留调研方案存档：
- **MOBI / AZW3 解析（已裁剪，不实现 `mobiParser.ts`）**：
  - 调研结论：MOBI/AZW3 基于 PalmDB（PDB Header + Record Offset Table）与 PalmDOC LZ77 压缩或 Huff/CDIC 编码，AZW3（KF8）额外包含 FDST 流表与压缩 HTML 片段。在 NSH 中若后续需要高性能支持，推荐采用 **Mixed 模式** 在 `ext/` 下编写 Rust `nshm` crate（如基于 `mobi` / `zip` / `quick-xml`）替代纯 QuickJS 解析。
- **WebDAV 云同步（已裁剪，不实现 `syncStore`）**：
  - 调研结论：Anx Reader 通过 WebDAV（`PROPFIND` / `GET` / `PUT` / `MKCOL`）同步书库文件与 SQLite 数据库。在 NSH 中可直接用全局 `fetch` 配合 `nsh.json` 的 `capabilities.network` 授权目标 Host，并在本地维护 `manifest.json` 冲突时间戳。
- **笔记 / 高亮 / 书签系统（已裁剪，不实现 `annotationStore`、`NotesPage`）**：
  - 调研结论：Anx Reader 支持多色高亮、段落批注、书签与 Markdown/CSV 导出。后续可直接复用现有 `ContentBlock.id` 作为稳定锚点（类似 CFI 块定位），在 `annotationStore` 中按 `Record<blockId, Annotation[]>` 挂载，零侵入适配虚拟化 `List`。
- **独立 Vite 预览壳（已裁剪）**：
  - 调研结论：`nsh` 原生支持 `--target web` 宿主，无需为预览维护两套 UI 代码；本项目仅维护 `nsh-app/` 一份纯粹的 `nsh v0.11.0` 工程，并以 `node:test` 对 `nsh-app/src/core/` 纯逻辑做快速回归验证。

---

## 三、目录结构与验证命令

```text
.agents/skills/           # 官方 longbridge/nsh & nsh-design-guides skills
docs/
  research-and-architecture.md
nsh-app/                  # 纯粹的 nsh v0.11.0 跨端工程（Android + Desktop + Web 宿主）
  nsh.json                # 应用元数据、theme.json 引用、Capabilities
  theme.json              # 语义化亮/暗主题 Token
  DESIGN.md               # 视觉规范与页面 Motion Inventory
  App.tsx                 # 应用壳（Window + NavStack + Toaster + 快捷键）
  App.test.tsx            # nsh/test 无头集成测试
  src/
    core/                 # 纯 TS 核心层（ZIP/EPUB 解析、按换行分块、重排锚点、多选保序拼接）
    nav.ts                # 导航栈状态
    store/                # libraryStore / readerStore / selectionStore / toastStore
    ui/                   # 基于 nsh/base 封装的统一样式控制层（全语义 Token + Lucide SVG Icon）
    components/           # Header / BookCard / ReaderBlockList / ReaderBars / SelectionActionBar / TocSheet / SettingsSheet
    pages/                # BookshelfPage / ReaderPage
```

### 验证命令
- **当前环境（纯逻辑单测）**：
  ```sh
  npx --yes tsx --test nsh-app/src/core/epubParser.test.ts nsh-app/src/core/blockEngine.test.ts
  ```
- **具备 `nsh v0.11.0` CLI 的本地环境**：
  ```sh
  cd nsh-app
  nsh check
  nsh build
  nsh test
  nsh run --target android   # 或 macos / windows / linux / web
  ```
