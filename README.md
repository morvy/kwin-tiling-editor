# KWin Tiling Layout Editor

A web-based visual editor for **KDE Plasma 6** custom tiling layouts. Drag, resize,
split and snap tiles on a virtual monitor, then export a `~/.config/kwinrc`-ready
`[Tiling]` configuration. Pure static site — no build, no backend.

> ⚡ **Fully vibecoded miniproject** — designed and built end-to-end with
> [Claude Code](https://claude.com/claude-code).

**Live:** https://morvy.github.io/kwin-tiling-editor/

## Why

The main advantage over hand-editing `kwinrc` or KWin's built-in tile editor:

- **Pixel-perfect tiling** — place and size tiles to exact pixels (or clean
  fractions) instead of nudging dividers by eye.
- **Easy overlapping tiles** — freely create tiles that overlap, which the
  built-in editor makes awkward.

## Features

- Visual tile editing with drag, resize, magnet-snapping and configurable gaps.
- Multi-monitor layouts — import a whole `kwinrc` and each `[Tiling]` section
  becomes a monitor entry.
- Resolution-aware: tiles are stored as fractions, so changing a monitor's
  resolution rescales the layout while keeping its proportions. Per-screen
  resolutions are remembered across imports (kwinrc itself stores no resolution).
- Import a full `kwinrc`, a single `[Tiling]` section, or a raw `tiles=` JSON value.
- Export the updated `kwinrc` (splice-back) or per-monitor `[Tiling]` blocks.
- State persists in the browser via `localStorage`.

## Usage

1. Set each monitor's resolution and gap in the toolbar.
2. Insert / split / drag / resize tiles to design the layout.
3. **Export JSON** → copy the result over `~/.config/kwinrc` (back it up first).
4. Reload KWin so it picks up the new layout — KWin reads tiles only at startup:
   - **Wayland:** log out and back in.
   - **X11:** `kwin_x11 --replace &`
   - A plain `qdbus6 org.kde.KWin /KWin reconfigure` does **not** reload tile layouts.

> Save the file while KWin is not actively rewriting its `[Tiling]` section
> (i.e. don't adjust tiles in the live session just before saving), or your edit
> can be clobbered before the restart.

## Run locally

No build step. Either open `index.html` directly, or serve it:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

(`interact.js` and the Inter font load from a CDN, so an internet connection is
needed the first time.)

## License

[MIT](LICENSE)
