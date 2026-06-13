# KWin Tiling Editor Design

## Overview
A web-based visual editor for KDE Plasma (5.27+) tiling layouts, designed to be hosted statically on GitHub Pages. 

## Architecture
- **Tech Stack:** Vanilla JavaScript, HTML5, CSS3.
- **Libraries:** `interact.js` (for robust drag-and-drop and resizing without a full framework).
- **Hosting:** GitHub Pages (static files).

## Components

### 1. User Interface Layout
- **Header:** 
  - Import Config (Paste JSON or upload file)
  - Export Config (Download JSON)
  - Create New (Reset canvas)
- **Sidebar (Left):** 
  - Hierarchical list of all current tiles.
  - Displays tile dimensions (width/height in pixels or percentages).
  - Clicking a tile in the sidebar highlights it on the virtual monitor.
- **Main Canvas (Virtual Monitor):**
  - **Controls:** Inputs for Monitor Width, Height (pixels), with a calculated Aspect Ratio. Gap size and Magnet Margin inputs.
  - **Canvas Area:** A scaled-down box representing the screen.
  - **Tiles:** Rendered as colored/glassmorphic boxes showing their current pixel resolution inside the monitor area.

### 2. Interactions & Features
- **Creating Tiles:** An "Insert Tile" button places a new tile on the screen.
- **Manipulating Tiles:** `interact.js` allows dragging the edges or corners of any tile to resize it.
- **Magnet & Gaps:** Custom logic snaps a dragged tile's edge to another tile if it enters the "magnet margin", leaving the exact configured "gap" between them.
- **Double-Click Action:** Double-clicking a tile (in canvas or sidebar) opens a modal to:
  - Manually enter exact Width/Height/X/Y.
  - Split the tile horizontally or vertically.
  - Delete the tile.

## Data Flow
- The application maintains a central state object representing the layout tree (similar to KDE Plasma's `tiles` hierarchy).
- UI changes (resizing, adding, splitting) update the central state.
- The central state re-renders the Canvas and Sidebar.
- Exporting serializes the central state into the KWin-compatible JSON string.
- Importing parses the KWin JSON string and builds the central state.
