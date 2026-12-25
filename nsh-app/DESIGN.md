# Anx Reader NSH Design Specification

## 1. Visual Language & Targets
- **Targets**: Desktop (macOS, Windows, Linux, desktop Web) and Android (mobile Web follows Android idiom). iOS is intentionally out of scope.
- **Palette**: Quiet editorial paper-and-ink tones rooted in `theme.json` semantic tokens (`background`, `reader-canvas`, `reader-ink`, `primary`, `selection-surface`, `selection-border`). Zero raw hex or palette classes inside presentation code.
- **Reader Presets**: Light (paper), Sepia (warm parchment applied via `setTheme` override on `reader-canvas` / `reader-ink`), and Dark (charcoal ink).
- **Typography & Density**:
  - Desktop: compact controls (`32pt` buttons, `16pt` icons, `max-w-3xl` centered reading column).
  - Android: touch-first controls (`44–48dp` targets, bottom/edge sheets, system header via `NavPage.title` + `BackHandler`).
- **UI Layer (`src/ui/`)**: Every interactive primitive (`Button`, `IconButton`, `Switch`, `Slider`, `Sheet`, `SegmentedControl`, `Toaster`) wraps its `nsh/base` counterpart; icons are Lucide SVG `data:image/svg+xml` rendered via `Icon` with `tintColor`.

## 2. Motion Inventory

Motion is defined upfront with consistent short durations (`150ms` for crisp press/selection feedback, `200ms` for bar/panel transitions) and respects `motion-reduce:transition-none`.

| Screen | State Change | Tool & Tokens |
| --- | --- | --- |
| Global | Button / IconButton hover & press | `transition-all duration-150 active:scale-(--press-scale) motion-reduce:transition-none` |
| Global | Switch thumb toggle | `transition-colors duration-150` on track + `transition-transform duration-150 checked:translate-x-5` on thumb |
| Global | Toast enter & dismiss | `nsh/base` `ToastStack` + `Toast` native transition status |
| BookshelfPage | BookCard hover elevation & press scale | `transition-all duration-150 hover:border-primary/40 active:scale-(--press-scale)` |
| BookshelfPage | Delete book confirmation | Native `AlertDialog.show` |
| ReaderPage | Tap reader canvas to toggle top/bottom chrome | `transition-opacity duration-200` on `ReaderBars` |
| ReaderPage | Open / close TOC drawer | `nsh/base` `Sheet` (`side="left"`, backdrop dim on Android, Escape / swipe dismissal) |
| ReaderPage | Open / close Reading Settings panel | `nsh/base` `Sheet` (`side="bottom"` on Android, `side="right"` on Desktop) |
| ReaderPage | Hide-images toggle reflow | Instant zero-blank omission from `List` `each` + non-animated anchor restore (`scrollToIndex(..., animated: false)`) so reading position never jolts |
| ReaderPage | Long-press enter multi-select & tap block toggle | `transition-colors duration-150` on block surface (`bg-selection-surface border-selection-border`) + Android `Haptics.impact("medium")` + floating `SelectionActionBar` |
