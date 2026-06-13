// ===== State =====
// Monitor: { id, name, width, height, padding, screenUuid, desktopUuid, tiles: [{id,x,y,w,h}] }
// padding = KWin's per-section gap; uuids are set when imported from a kwinrc file.
let monitors = [];
let activeMonitorIdx = 0;
let nextId = 1;
let nextMonitorId = 1;
let selectedTileId = null;
let editTileId = null;
let kwinrcText = null;      // original kwinrc content, kept for splice-back export
// kwinrc has no resolution — screens are UUID-only. Remember the resolution the
// user assigned to each screen UUID so re-imports stop falling back to 1920x1080.
let screenResolutions = {}; // { [screenUuid]: { width, height } }

// LocalStorage key
const STORAGE_KEY = 'kwin-tiling-editor-state';

// Settings (editor-wide)
let magnetMargin = 15;
let taskbarPadding = 40;
let currentScale = 1;

// DOM Elements
const monitorEl = document.getElementById('virtual-monitor');
const sidebarEl = document.getElementById('sidebar-list');
const aspectEl = document.getElementById('aspect-ratio');

// Inputs
const monitorSelect = document.getElementById('monitor-select');
const inputMonW = document.getElementById('monitor-w');
const inputMonH = document.getElementById('monitor-h');
const inputGap = document.getElementById('setting-gap');
const inputMagnet = document.getElementById('setting-magnet');
const inputTaskbar = document.getElementById('setting-taskbar');

// Buttons
const btnAddTile = document.getElementById('btn-add-tile');
const btnNew = document.getElementById('btn-new');
const btnImport = document.getElementById('btn-import');
const btnExport = document.getElementById('btn-export');
const btnAddMonitor = document.getElementById('btn-add-monitor');
const btnRemoveMonitor = document.getElementById('btn-remove-monitor');

// Modals
const backdrop = document.getElementById('modal-backdrop');
const editModal = document.getElementById('edit-modal');
const importModal = document.getElementById('import-modal');
const exportModal = document.getElementById('export-modal');

document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    loadState();
    syncMonitorInputs();
    renderMonitorSelect();
    updateMonitorSettings();
    setupInteract();

    window.addEventListener('resize', updateMonitorSettings);
});

function activeMon() {
    return monitors[activeMonitorIdx];
}

// Tiling area = monitor minus taskbar. KWin tile geometry is relative to the
// available area (screen minus panels), so all fractions use this height.
function tilingAreaH(mon) {
    return Math.max(1, mon.height - taskbarPadding);
}

// Tiles are stored in absolute px. When a monitor's resolution changes, scale
// every tile so the layout (i.e. the fractions it represents) is preserved.
// The vertical axis scales by the tiling area, since the taskbar is a fixed px
// offset rather than a fraction of the screen.
function rescaleTiles(mon, oldW, oldH, newW, newH) {
    const sx = newW / oldW;
    const sy = Math.max(1, newH - taskbarPadding) / Math.max(1, oldH - taskbarPadding);
    const r2 = v => Math.round(v * 100) / 100;
    mon.tiles.forEach(t => {
        t.x = r2(t.x * sx);
        t.y = r2(t.y * sy);
        t.w = r2(t.w * sx);
        t.h = r2(t.h * sy);
    });
}

function createMonitor(width = 1920, height = 1080) {
    const mon = {
        id: nextMonitorId,
        name: `Monitor ${nextMonitorId}`,
        width, height,
        padding: 10,
        screenUuid: null,
        desktopUuid: null,
        tiles: [{ id: nextId++, x: 0, y: 0, w: width / 2, h: height - taskbarPadding }]
    };
    nextMonitorId++;
    return mon;
}

// Storage Functions
function saveState() {
    const state = {
        version: 4,
        monitors,
        activeMonitorIdx,
        nextId,
        nextMonitorId,
        kwinrcText,
        screenResolutions,
        settings: { magnetMargin, taskbarPadding }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const state = JSON.parse(saved);
            const legacyGap = state.settings?.gapSize ?? 10;
            screenResolutions = state.screenResolutions ?? {};

            if (state.settings) {
                magnetMargin = state.settings.magnetMargin ?? magnetMargin;
                taskbarPadding = state.settings.taskbarPadding ?? taskbarPadding;
                inputMagnet.value = magnetMargin;
                inputTaskbar.value = taskbarPadding;
            }

            if (Array.isArray(state.monitors) && state.monitors.length) {
                // v2 monitors lack padding/uuids — defaults fill them in
                monitors = state.monitors.map(m => ({
                    padding: legacyGap, screenUuid: null, desktopUuid: null, ...m
                }));
                activeMonitorIdx = Math.min(state.activeMonitorIdx ?? 0, monitors.length - 1);
                nextId = state.nextId || 1;
                nextMonitorId = state.nextMonitorId || (monitors.length + 1);
                kwinrcText = state.kwinrcText ?? null;
                return;
            }

            // Migrate v1 single-monitor state
            if (Array.isArray(state.tiles)) {
                nextId = state.nextId || 1;
                monitors = [{
                    id: nextMonitorId++,
                    name: 'Monitor 1',
                    width: state.settings?.monitorW ?? 1920,
                    height: state.settings?.monitorH ?? 1080,
                    padding: legacyGap,
                    screenUuid: null,
                    desktopUuid: null,
                    tiles: state.tiles
                }];
                activeMonitorIdx = 0;
                saveState();
                return;
            }
        }
    } catch (e) {
        console.error('Failed to load state from localStorage', e);
    }

    monitors = [createMonitor()];
    activeMonitorIdx = 0;
}

function syncMonitorInputs() {
    const mon = activeMon();
    inputMonW.value = mon.width;
    inputMonH.value = mon.height;
    inputGap.value = mon.padding;
}

function renderMonitorSelect() {
    monitorSelect.innerHTML = '';
    monitors.forEach((mon, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = `${mon.name} (${mon.width}x${mon.height})`;
        monitorSelect.appendChild(opt);
    });
    monitorSelect.value = activeMonitorIdx;
}

function setActiveMonitor(idx) {
    activeMonitorIdx = idx;
    selectedTileId = null;
    syncMonitorInputs();
    renderMonitorSelect();
    updateMonitorSettings();
}

function setupEventListeners() {
    monitorSelect.addEventListener('change', (e) => {
        setActiveMonitor(parseInt(e.target.value) || 0);
    });

    btnAddMonitor.addEventListener('click', () => {
        monitors.push(createMonitor());
        setActiveMonitor(monitors.length - 1);
        saveState();
    });

    btnRemoveMonitor.addEventListener('click', () => {
        if (monitors.length <= 1) {
            alert('At least one monitor is required.');
            return;
        }
        if (confirm(`Remove ${activeMon().name} and its layout?`)) {
            monitors.splice(activeMonitorIdx, 1);
            setActiveMonitor(Math.min(activeMonitorIdx, monitors.length - 1));
            saveState();
        }
    });

    inputMonW.addEventListener('change', () => { updateMonitorSettings(); renderMonitorSelect(); saveState(); });
    inputMonH.addEventListener('change', () => { updateMonitorSettings(); renderMonitorSelect(); saveState(); });
    inputGap.addEventListener('change', (e) => { activeMon().padding = parseInt(e.target.value) || 0; saveState(); });
    inputMagnet.addEventListener('change', (e) => { magnetMargin = parseInt(e.target.value) || 0; saveState(); });
    inputTaskbar.addEventListener('change', (e) => {
        taskbarPadding = parseInt(e.target.value) || 0;
        updateTaskbarVisuals();
        saveState();
    });

    btnAddTile.addEventListener('click', () => {
        const mon = activeMon();
        const size = Math.min(mon.width, mon.height) / 3;
        addTile(mon.width / 2 - size / 2, mon.height / 2 - size / 2, size, size);
    });

    btnNew.addEventListener('click', () => {
        if (confirm(`Clear layout for ${activeMon().name}?`)) {
            activeMon().tiles = [];
            render();
            saveState();
        }
    });

    btnImport.addEventListener('click', () => {
        document.getElementById('import-textarea').value = '';
        showModal(importModal);
    });

    btnExport.addEventListener('click', () => {
        document.getElementById('export-textarea').value = buildExportText();
        showModal(exportModal);
    });

    // Edit Modal Actions
    document.getElementById('btn-cancel-edit').addEventListener('click', hideModals);
    document.getElementById('btn-delete-tile').addEventListener('click', () => {
        if (editTileId !== null) {
            deleteTile(editTileId);
        }
    });
    document.getElementById('btn-save-edit').addEventListener('click', () => {
        const tile = activeMon().tiles.find(t => t.id === editTileId);
        if (tile) {
            tile.x = parseInt(document.getElementById('edit-x').value) || 0;
            tile.y = parseInt(document.getElementById('edit-y').value) || 0;
            tile.w = parseInt(document.getElementById('edit-w').value) || 100;
            tile.h = parseInt(document.getElementById('edit-h').value) || 100;
            hideModals();
            render();
            saveState();
        }
    });
    document.getElementById('btn-split-h').addEventListener('click', () => splitTile('h'));
    document.getElementById('btn-split-v').addEventListener('click', () => splitTile('v'));

    // Import/Export Modal Actions
    document.getElementById('btn-cancel-import').addEventListener('click', hideModals);
    document.getElementById('btn-close-export').addEventListener('click', hideModals);
    document.getElementById('btn-copy-export').addEventListener('click', () => {
        const ta = document.getElementById('export-textarea');
        ta.select();
        document.execCommand('copy');
        alert("Copied to clipboard!");
    });
    const importFileInput = document.getElementById('import-file');
    importFileInput.addEventListener('change', () => {
        const file = importFileInput.files[0];
        if (!file) return;
        file.text().then(text => {
            document.getElementById('import-textarea').value = text;
        });
    });

    document.getElementById('btn-confirm-import').addEventListener('click', () => {
        const raw = document.getElementById('import-textarea').value;

        // Full kwinrc (or multiple [Tiling] sections): rebuild the monitor list
        const sections = parseKwinrcSections(raw);
        if (sections.length > 1) {
            if (!confirm(`Found ${sections.length} tiling layouts. Replace the current monitor list with them?`)) {
                return;
            }
            const baseW = activeMon().width, baseH = activeMon().height;
            // kwinrc carries no resolution: reuse the one previously assigned to
            // each screen UUID, else fall back to the active monitor's size.
            monitors = sections.map(s => {
                const res = screenResolutions[s.screenUuid] || { width: baseW, height: baseH };
                return sectionToMonitor(s, res.width, res.height);
            });
            kwinrcText = raw;
            hideModals();
            setActiveMonitor(0);
            saveState();
            return;
        }

        // Single [Tiling] section with header: load into the active monitor, keep its uuids
        if (sections.length === 1) {
            const s = sections[0];
            const mon = activeMon();
            // Restore the resolution last assigned to this screen, if we know it.
            const res = screenResolutions[s.screenUuid] || { width: mon.width, height: mon.height };
            mon.width = res.width;
            mon.height = res.height;
            const replacement = sectionToMonitor(s, mon.width, mon.height);
            mon.tiles = replacement.tiles;
            mon.padding = replacement.padding;
            mon.screenUuid = s.screenUuid;
            mon.desktopUuid = s.desktopUuid;
            selectedTileId = null;
            hideModals();
            syncMonitorInputs();
            render();
            saveState();
            return;
        }

        // Headerless: tiles= line, raw KWin JSON tree, or this editor's legacy format
        try {
            const parsed = parseImportText(raw);
            if (!importLayout(parsed.obj)) {
                alert('Unrecognized format. Paste your kwinrc file, a [Tiling] section, or a tiles= JSON value.');
                return;
            }
            if (parsed.padding !== null) {
                activeMon().padding = parsed.padding;
                inputGap.value = parsed.padding;
            }
            hideModals();
            render();
            saveState();
        } catch (e) {
            alert('Failed to parse JSON: ' + e.message);
        }
    });
}

// ===== KWin format conversion =====
// Real KWin (Plasma 6) kwinrc format, per [Tiling][screen-uuid][desktop-uuid]:
//   padding=4
//   tiles={"layoutDirection":"horizontal","tiles":[{"width":0.25},{"layoutDirection":"vertical","tiles":[{"height":0.5},{"height":0.5}],"width":0.5},{"width":0.25}]}
// Sizes are fractions of the parent; "floating" children carry fractional x/y/width/height.

function round6(v) {
    return Math.round(v * 1e6) / 1e6;
}

function coversRect(t, rect, tol) {
    return Math.abs(t.x - rect.x) <= tol &&
           Math.abs(t.y - rect.y) <= tol &&
           Math.abs((t.x + t.w) - (rect.x + rect.w)) <= tol &&
           Math.abs((t.y + t.h) - (rect.y + rect.h)) <= tol;
}

// Find positions along one axis where the group splits cleanly in two,
// with `tol` slack so editor gaps between tiles don't break the cut.
function findCuts(group, pos, size, rectPos, rectSize, tol) {
    const cuts = [];
    for (const t of group) {
        for (const c of [t[pos], t[pos] + t[size]]) {
            if (c <= rectPos + tol || c >= rectPos + rectSize - tol) continue;
            const before = group.filter(g => g[pos] + g[size] <= c + tol);
            const after = group.filter(g => g[pos] >= c - tol);
            if (!before.length || !after.length || before.length + after.length !== group.length) continue;
            // Center the cut inside the gap so each side absorbs half of it
            const beforeMax = Math.max(...before.map(g => g[pos] + g[size]));
            const afterMin = Math.min(...after.map(g => g[pos]));
            const refined = (beforeMax + afterMin) / 2;
            if (!cuts.some(c2 => Math.abs(c2 - refined) <= tol)) cuts.push(refined);
        }
    }
    return cuts.sort((a, b) => a - b);
}

// Recursive guillotine decomposition. Returns a KWin node ({} for a leaf,
// the parent attaches the width/height fraction), or null if the group
// cannot be expressed as nested h/v splits.
function buildKwinNode(group, rect, tol) {
    if (group.length === 1) {
        return coversRect(group[0], rect, tol) ? {} : null;
    }
    for (const horizontal of [true, false]) {
        const pos = horizontal ? 'x' : 'y';
        const size = horizontal ? 'w' : 'h';
        const rectPos = horizontal ? rect.x : rect.y;
        const rectSize = horizontal ? rect.w : rect.h;
        const cuts = findCuts(group, pos, size, rectPos, rectSize, tol);
        if (!cuts.length) continue;

        const bounds = [rectPos, ...cuts, rectPos + rectSize];
        const children = [];
        let ok = true;
        for (let i = 0; i < bounds.length - 1 && ok; i++) {
            const lo = bounds[i], hi = bounds[i + 1];
            const sub = group.filter(t => {
                const mid = t[pos] + t[size] / 2;
                return mid > lo && mid < hi;
            });
            if (!sub.length) { ok = false; break; }
            const subRect = horizontal
                ? { x: lo, y: rect.y, w: hi - lo, h: rect.h }
                : { x: rect.x, y: lo, w: rect.w, h: hi - lo };
            const child = buildKwinNode(sub, subRect, tol);
            if (!child) { ok = false; break; }
            child[horizontal ? 'width' : 'height'] = round6((hi - lo) / rectSize);
            children.push(child);
        }
        if (ok) return { layoutDirection: horizontal ? 'horizontal' : 'vertical', tiles: children };
    }
    return null;
}

function tilesToKwinTree(tilesArr, areaW, areaH, gap = 0) {
    if (!tilesArr.length) return { layoutDirection: 'horizontal', tiles: [] };

    // Tolerance: half a gap on each side of a cut, plus slack for hand-placed
    // tiles. Capped below half the minimum tile size (50px).
    const tol = Math.min(gap + 4, 24);
    let node = buildKwinNode(tilesArr, { x: 0, y: 0, w: areaW, h: areaH }, tol);
    if (node && !node.layoutDirection) {
        node = { layoutDirection: 'horizontal', tiles: [{ ...node, width: 1 }] };
    }
    if (node) return node;

    // Not guillotine-decomposable: export as floating, exactly how KWin
    // stores free-form custom layouts.
    return {
        layoutDirection: 'floating',
        tiles: tilesArr.map(t => ({
            height: round6(t.h / areaH),
            width: round6(t.w / areaW),
            x: round6(t.x / areaW),
            y: round6(t.y / areaH)
        }))
    };
}

function monTilesJson(mon) {
    return JSON.stringify(tilesToKwinTree(mon.tiles, mon.width, tilingAreaH(mon), mon.padding));
}

function buildExportText() {
    // A kwinrc was imported: splice the edited layouts back into it so the
    // whole file can be pasted/saved over the original.
    if (kwinrcText) {
        const { text, matchedIds } = spliceKwinrc(kwinrcText, monitors);
        const unmatched = monitors.filter(m => !matchedIds.has(m.id));
        if (!unmatched.length) return text;
        const extra = unmatched.map(mon => [
            `# ${mon.name} (${mon.width}x${mon.height}) — not in the imported kwinrc.`,
            `# Assign real UUIDs to use it: [Tiling][<screen-uuid>][<desktop-uuid>]`,
            `# padding=${mon.padding}`,
            `# tiles=${monTilesJson(mon)}`
        ].join('\n'));
        return text.replace(/\n*$/, '\n\n') + extra.join('\n\n');
    }

    // No kwinrc imported: one block per monitor, with real section headers
    // when the monitor has uuids
    return monitors.map(mon => {
        const header = mon.screenUuid
            ? `[Tiling][${mon.screenUuid}]${mon.desktopUuid ? `[${mon.desktopUuid}]` : ''}`
            : `# ${mon.name} (${mon.width}x${mon.height})\n# Paste into ~/.config/kwinrc under [Tiling][<screen-uuid>][<desktop-uuid>]`;
        return [
            header,
            `padding=${mon.padding}`,
            `tiles=${monTilesJson(mon)}`
        ].join('\n');
    }).join('\n\n');
}

// ----- kwinrc file handling -----

const TILING_SECTION_RE = /^\[Tiling\]\[([^\]]+)\](?:\[([^\]]+)\])?\s*$/;

// Extract all [Tiling][screen][desktop] sections that carry a tiles= layout
function parseKwinrcSections(text) {
    const sections = [];
    let cur = null;
    for (const line of text.split(/\r?\n/)) {
        const h = line.match(TILING_SECTION_RE);
        if (h) {
            cur = { screenUuid: h[1], desktopUuid: h[2] ?? null, padding: null, tiles: null };
            sections.push(cur);
            continue;
        }
        if (/^\[/.test(line)) { cur = null; continue; }
        if (!cur) continue;
        const p = line.match(/^padding\s*=\s*(\d+)/);
        if (p) cur.padding = parseInt(p[1]);
        const t = line.match(/^tiles\s*=\s*(\{.*\})/);
        if (t) {
            try { cur.tiles = JSON.parse(t[1]); } catch (e) { cur.tiles = null; }
        }
    }
    return sections.filter(s => s.tiles && s.tiles.layoutDirection && Array.isArray(s.tiles.tiles));
}

function sectionToMonitor(s, width, height) {
    const mon = {
        id: nextMonitorId++,
        name: `Layout ${s.desktopUuid ? s.desktopUuid.slice(0, 8) : s.screenUuid.slice(0, 8)}`,
        width, height,
        padding: s.padding ?? 0,
        screenUuid: s.screenUuid,
        desktopUuid: s.desktopUuid,
        tiles: []
    };
    const rects = [];
    if (s.tiles.tiles.length) {
        kwinNodeToRects(s.tiles, { x: 0, y: 0, w: width, h: tilingAreaH(mon) }, rects);
    }
    mon.tiles = rects.map(r => ({
        id: nextId++,
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        w: Math.round(r.w * 100) / 100,
        h: Math.round(r.h * 100) / 100
    }));
    return mon;
}

// Rewrite padding=/tiles= inside each [Tiling] section that matches an
// edited monitor; every other line of the file passes through untouched.
function spliceKwinrc(text, mons) {
    const lines = text.split(/\r?\n/);
    const out = [];
    const matchedIds = new Set();
    let i = 0;
    while (i < lines.length) {
        const h = lines[i].match(TILING_SECTION_RE);
        if (!h) { out.push(lines[i]); i++; continue; }

        const mon = mons.find(m =>
            m.screenUuid === h[1] && (m.desktopUuid ?? null) === (h[2] ?? null));
        out.push(lines[i]); i++;

        const body = [];
        while (i < lines.length && !/^\[/.test(lines[i])) { body.push(lines[i]); i++; }
        if (!mon) { out.push(...body); continue; }

        matchedIds.add(mon.id);
        let wroteTiles = false;
        for (const bl of body) {
            if (/^padding\s*=/.test(bl)) out.push(`padding=${mon.padding}`);
            else if (/^tiles\s*=/.test(bl)) { out.push(`tiles=${monTilesJson(mon)}`); wroteTiles = true; }
            else out.push(bl);
        }
        if (!wroteTiles) {
            // Insert before the trailing blank lines that separate sections
            let insertAt = out.length;
            while (insertAt > 0 && out[insertAt - 1] === '') insertAt--;
            out.splice(insertAt, 0, `tiles=${monTilesJson(mon)}`);
        }
    }
    return { text: out.join('\n'), matchedIds };
}

// Accepts a kwinrc snippet (padding=/tiles= lines), a raw KWin tiles JSON
// tree, or the legacy {layout:{tiles:[...]}} export of this editor.
function parseImportText(raw) {
    const text = raw.trim();
    const tilesLine = text.match(/tiles\s*=\s*(\{.*\})/);
    const paddingLine = text.match(/padding\s*=\s*(\d+)/);
    const obj = JSON.parse(tilesLine ? tilesLine[1] : text);
    return { obj, padding: paddingLine ? parseInt(paddingLine[1]) : null };
}

function kwinNodeToRects(node, rect, out) {
    const children = Array.isArray(node.tiles) ? node.tiles : [];
    const dir = node.layoutDirection;

    if (dir === 'floating') {
        for (const c of children) {
            const r = {
                x: rect.x + (c.x ?? 0) * rect.w,
                y: rect.y + (c.y ?? 0) * rect.h,
                w: (c.width ?? 1) * rect.w,
                h: (c.height ?? 1) * rect.h
            };
            if (c.layoutDirection && Array.isArray(c.tiles) && c.tiles.length) {
                kwinNodeToRects(c, r, out);
            } else {
                out.push(r);
            }
        }
        return;
    }

    const horizontal = dir === 'horizontal';
    const sizeKey = horizontal ? 'width' : 'height';
    let shares = children.map(c => typeof c[sizeKey] === 'number' ? c[sizeKey] : null);
    const missing = shares.filter(s => s === null).length;
    if (missing) {
        const used = shares.reduce((a, s) => a + (s ?? 0), 0);
        const fill = Math.max(0, 1 - used) / missing;
        shares = shares.map(s => s ?? fill);
    }

    let offset = horizontal ? rect.x : rect.y;
    children.forEach((c, i) => {
        const span = shares[i] * (horizontal ? rect.w : rect.h);
        const r = horizontal
            ? { x: offset, y: rect.y, w: span, h: rect.h }
            : { x: rect.x, y: offset, w: rect.w, h: span };
        if (c.layoutDirection && Array.isArray(c.tiles) && c.tiles.length) {
            kwinNodeToRects(c, r, out);
        } else {
            out.push(r);
        }
        offset += span;
    });
}

function importLayout(obj) {
    const mon = activeMon();
    const rects = [];

    if (obj && obj.layoutDirection && Array.isArray(obj.tiles)) {
        if (obj.tiles.length) {
            kwinNodeToRects(obj, { x: 0, y: 0, w: mon.width, h: tilingAreaH(mon) }, rects);
        }
    } else if (obj && obj.layout && Array.isArray(obj.layout.tiles)) {
        // Legacy export format of this editor
        for (const t of obj.layout.tiles) {
            rects.push({
                x: t.x ?? (t.relativeGeometry ? t.relativeGeometry.x * mon.width : 0),
                y: t.y ?? (t.relativeGeometry ? t.relativeGeometry.y * mon.height : 0),
                w: t.width ?? (t.relativeGeometry ? t.relativeGeometry.width * mon.width : 100),
                h: t.height ?? (t.relativeGeometry ? t.relativeGeometry.height * mon.height : 100)
            });
        }
    } else {
        return false;
    }

    mon.tiles = rects.map(r => ({
        id: nextId++,
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        w: Math.round(r.w * 100) / 100,
        h: Math.round(r.h * 100) / 100
    }));
    selectedTileId = null;
    return true;
}

function updateMonitorSettings() {
    const mon = activeMon();
    const newW = parseInt(inputMonW.value) || 1920;
    const newH = parseInt(inputMonH.value) || 1080;

    // A genuine resolution change (typed into the size inputs) rescales the
    // layout so the tiles keep their proportions instead of staying pinned to
    // their old pixel coordinates. Other callers pass the unchanged size.
    if ((newW !== mon.width || newH !== mon.height) && mon.tiles.length) {
        rescaleTiles(mon, mon.width, mon.height, newW, newH);
    }
    mon.width = newW;
    mon.height = newH;
    // Remember this resolution for the screen so future kwinrc imports reuse it.
    if (mon.screenUuid) {
        screenResolutions[mon.screenUuid] = { width: newW, height: newH };
    }

    // Calculate aspect ratio
    const ratio = mon.width / mon.height;
    let aspectText = "";

    const commonRatios = [
        { label: "16:9", val: 16/9 },
        { label: "16:10", val: 16/10 },
        { label: "21:9", val: 21/9 },
        { label: "21:9", val: 64/27 },
        { label: "21:9", val: 43/18 },
        { label: "32:9", val: 32/9 },
        { label: "4:3", val: 4/3 },
        { label: "5:4", val: 5/4 },
        { label: "1:1", val: 1 }
    ];

    let found = false;
    for (const r of commonRatios) {
        if (Math.abs(ratio - r.val) < 0.015) {
            aspectText = r.label;
            found = true;
            break;
        }
    }

    if (!found) {
        const gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
        const d = gcd(mon.width, mon.height);
        aspectText = `${mon.width/d}:${mon.height/d}`;
    }

    aspectEl.innerText = aspectText;

    // Calculate scale to fit canvas
    const container = document.getElementById('canvas-container');
    const cw = container.clientWidth - 80;
    const ch = container.clientHeight - 80;

    const scale = Math.max(0.02, Math.min(cw / mon.width, ch / mon.height));
    currentScale = scale;

    monitorEl.style.width = `${mon.width}px`;
    monitorEl.style.height = `${mon.height}px`;
    monitorEl.style.transform = `scale(${scale})`;
    // Tile labels live inside the scaled monitor, so a small scale (e.g. a 4K or
    // ultrawide display) shrinks them to nothing. Counter-scale by 1/scale to
    // keep tile names a constant, readable on-screen size at any resolution.
    monitorEl.style.setProperty('--label-scale', 1 / scale);

    // Keep the wrapper's layout box in sync with the scaled visual size,
    // otherwise the unscaled element overflows the canvas container
    const wrapper = document.getElementById('monitor-wrapper');
    wrapper.style.width = `${mon.width * scale}px`;
    wrapper.style.height = `${mon.height * scale}px`;

    updateTaskbarVisuals();
    render();
    saveState();
}

function updateTaskbarVisuals() {
    const overlay = document.getElementById('taskbar-overlay');
    if(overlay) {
        overlay.style.height = `${taskbarPadding}px`;
        overlay.style.display = taskbarPadding > 0 ? 'flex' : 'none';

        // Hide icons if taskbar is too small
        const content = overlay.querySelector('.taskbar-content');
        if (content) {
            content.style.display = taskbarPadding >= 24 ? 'flex' : 'none';
        }
    }
}

function addTile(x, y, w, h) {
    const newTile = { id: nextId++, x, y, w, h };
    activeMon().tiles.push(newTile);
    selectedTileId = newTile.id;
    render();
    saveState();
}

function deleteTile(id) {
    const mon = activeMon();
    mon.tiles = mon.tiles.filter(t => t.id !== id);
    hideModals();
    render();
    saveState();
}

function splitTile(dir) {
    const tile = activeMon().tiles.find(t => t.id === editTileId);
    if (!tile) return;
    const gap = activeMon().padding;

    if (dir === 'h') {
        const newW = (tile.w - gap) / 2;
        tile.w = newW;
        addTile(tile.x + newW + gap, tile.y, newW, tile.h);
    } else {
        // Split vertically (top and bottom)
        const newH = (tile.h - gap) / 2;
        tile.h = newH;
        addTile(tile.x, tile.y + newH + gap, tile.w, newH);
    }
    hideModals();
}

function render() {
    // Render Virtual Monitor (keep the taskbar overlay element)
    monitorEl.querySelectorAll('.tile').forEach(el => el.remove());
    activeMon().tiles.forEach(t => {
        const el = document.createElement('div');
        el.className = 'tile' + (t.id === selectedTileId ? ' selected' : '');
        el.id = `tile-${t.id}`;
        el.style.left = `${t.x}px`;
        el.style.top = `${t.y}px`;
        el.style.width = `${t.w}px`;
        el.style.height = `${t.h}px`;

        el.innerHTML = `
            <div class="tile-label">Tile ${t.id}</div>
            <div class="tile-dims">${Math.round(t.w)}x${Math.round(t.h)}</div>
        `;

        el.addEventListener('mousedown', () => {
            selectedTileId = t.id;
            renderSidebar();
            document.querySelectorAll('.tile').forEach(tc => tc.classList.remove('selected'));
            el.classList.add('selected');
        });

        el.addEventListener('dblclick', () => openEditModal(t.id));

        monitorEl.appendChild(el);
    });

    renderSidebar();
}

function renderSidebar() {
    sidebarEl.innerHTML = '';
    activeMon().tiles.forEach(t => {
        const el = document.createElement('div');
        el.className = 'sidebar-item' + (t.id === selectedTileId ? ' selected' : '');
        el.innerHTML = `
            <span class="sidebar-item-name">Tile ${t.id}</span>
            <span class="sidebar-item-dims">${Math.round(t.w)} x ${Math.round(t.h)}</span>
        `;

        el.addEventListener('click', () => {
            selectedTileId = t.id;
            render();
        });

        el.addEventListener('dblclick', () => openEditModal(t.id));

        sidebarEl.appendChild(el);
    });
}

function openEditModal(id) {
    editTileId = id;
    const tile = activeMon().tiles.find(t => t.id === id);
    if (!tile) return;

    document.getElementById('edit-tile-id').innerText = `#${id}`;
    document.getElementById('edit-w').value = Math.round(tile.w);
    document.getElementById('edit-h').value = Math.round(tile.h);
    document.getElementById('edit-x').value = Math.round(tile.x);
    document.getElementById('edit-y').value = Math.round(tile.y);

    showModal(editModal);
}

function showModal(modal) {
    backdrop.classList.remove('hidden');
    modal.classList.remove('hidden');
}

function hideModals() {
    backdrop.classList.add('hidden');
    editModal.classList.add('hidden');
    importModal.classList.add('hidden');
    exportModal.classList.add('hidden');
    editTileId = null;
}

// Interact.js setup for Drag and Resize
function setupInteract() {
    interact('.tile')
        .draggable({
            modifiers: [
                interact.modifiers.snap({
                    targets: [
                        function (x, y, interaction) {
                            return getSnapTarget(x, y, interaction.element, 'drag');
                        }
                    ],
                    range: () => magnetMargin * currentScale,
                    relativePoints: [ { x: 0, y: 0 } ]
                })
            ],
            listeners: {
                move(event) {
                    const mon = activeMon();
                    const id = parseInt(event.target.id.replace('tile-', ''));
                    const tile = mon.tiles.find(t => t.id === id);
                    if(!tile) return;

                    tile.x += event.dx / currentScale;
                    tile.y += event.dy / currentScale;

                    // Restrict to monitor bounds (above taskbar)
                    tile.x = Math.max(0, Math.min(tile.x, mon.width - tile.w));
                    tile.y = Math.max(0, Math.min(tile.y, mon.height - taskbarPadding - tile.h));

                    renderTile(tile);
                },
                end(event) {
                    renderSidebar();
                    saveState();
                }
            }
        })
        .resizable({
            edges: { left: true, right: true, bottom: true, top: true },
            listeners: {
                move(event) {
                    const mon = activeMon();
                    const id = parseInt(event.target.id.replace('tile-', ''));
                    const tile = mon.tiles.find(t => t.id === id);
                    if(!tile) return;

                    tile.w += event.deltaRect.width / currentScale;
                    tile.h += event.deltaRect.height / currentScale;
                    tile.x += event.deltaRect.left / currentScale;
                    tile.y += event.deltaRect.top / currentScale;

                    // Enforce minimum dimensions
                    tile.w = Math.max(50, tile.w);
                    tile.h = Math.max(50, tile.h);

                    // Restrict to monitor bounds (above taskbar)
                    if (tile.x < 0) { tile.w += tile.x; tile.x = 0; }
                    if (tile.y < 0) { tile.h += tile.y; tile.y = 0; }
                    if (tile.x + tile.w > mon.width) tile.w = mon.width - tile.x;
                    if (tile.y + tile.h > mon.height - taskbarPadding) tile.h = mon.height - taskbarPadding - tile.y;

                    renderTile(tile);
                },
                end(event) {
                    renderSidebar();
                    saveState();
                }
            }
        });
}

function renderTile(tile) {
    const el = document.getElementById(`tile-${tile.id}`);
    if (el) {
        el.style.width = `${tile.w}px`;
        el.style.height = `${tile.h}px`;
        el.style.left = `${tile.x}px`;
        el.style.top = `${tile.y}px`;
        el.querySelector('.tile-dims').innerText = `${Math.round(tile.w)}x${Math.round(tile.h)}`;
    }
}

// Custom snapping logic to snap to edges of other tiles + the monitor's gap
function getSnapTarget(x, y, element, action) {
    const mon = activeMon();
    const gap = mon.padding;
    const id = parseInt(element.id.replace('tile-', ''));
    const w = parseFloat(element.style.width);
    const h = parseFloat(element.style.height);

    let targetX = x;
    let targetY = y;

    for (const t of mon.tiles) {
        if (t.id === id) continue;

        // Horizontal snap (Left of moving element to Right of target)
        if (Math.abs(x - (t.x + t.w + gap)) < magnetMargin) targetX = t.x + t.w + gap;
        // Horizontal snap (Right of moving element to Left of target)
        if (Math.abs((x + w) - (t.x - gap)) < magnetMargin) targetX = t.x - gap - w;

        // Vertical snap (Top of moving element to Bottom of target)
        if (Math.abs(y - (t.y + t.h + gap)) < magnetMargin) targetY = t.y + t.h + gap;
        // Vertical snap (Bottom of moving element to Top of target)
        if (Math.abs((y + h) - (t.y - gap)) < magnetMargin) targetY = t.y - gap - h;
    }

    // Snap to taskbar
    const taskbarY = mon.height - taskbarPadding;
    if (Math.abs((y + h) - (taskbarY - gap)) < magnetMargin) {
        targetY = taskbarY - gap - h;
    } else if (Math.abs((y + h) - taskbarY) < magnetMargin) {
        // Snap exactly to taskbar without gap if user prefers
        targetY = taskbarY - h;
    }

    return { x: targetX, y: targetY };
}
