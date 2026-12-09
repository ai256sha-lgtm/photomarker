---
name: add-or-update-theme
description: >-
  Guides adding a new camera timestamp/geotag marker theme (e.g., Tema 6+) or
  modifying an existing theme (Tema 1–5) in Photo Marker with 1:1 visual
  accuracy ("plek ketiplek"), Live WYSIWYG editing, API sync, and full-resolution
  Canvas export. Activate this skill whenever the user asks to create, edit,
  customize, or fix a marker theme or sends a reference template screenshot.
---

# Add or Update a Photo Marker Theme

Follow these exact steps to ensure any new or modified theme matches the user's reference image *plek ketiplek*, adapts automatically to Portrait and Landscape photos, supports Live WYSIWYG editing, syncs with Time/Location/Weather APIs, and exports sharply via HTML5 Canvas.

## Step 1: Measure the Reference Screenshot (If Provided)
When the user uploads a reference image:
1. Run a quick Python `PIL` + `numpy` script in `<artifactDir>/scratch/` to inspect exact `(W, H)` dimensions, crop zoomed regions of badges/maps/icons, and sample exact RGB values (titles, translucent card opacities, pins, borders).
2. View the zoomed crops with `read_file` to verify font style (condensed vs geometric vs monospace), icon shapes, and alignment.
3. Choose or define a responsive CSS unit scale relative to `min(W, H)` (e.g., `--u = minDim / 564`, `--u2 = minDim / 701`, `--u3 = minDim / 576`) so the overlay never overflows on either Portrait or Landscape photos.

## Step 2: Add DOM Overlay & Theme Tab (`index.html` & `styles.css`)
1. In `index.html`:
   - Add `<button type="button" class="theme-tab" data-theme="themeN">Tema N</button>` inside `.theme-switcher`.
   - Add `<div class="theme-layer themeN-layer" id="themeNLayer" hidden> ... </div>` inside `#photoStage`.
   - Give **every** visible text element a unique `id`, `class="... editable-text"`, `contenteditable="true"`, and `spellcheck="false"`.
   - For multi-color icons, pins, compasses, or mini-maps, use `<canvas>` elements so the exact same Canvas 2D drawing helper renders both live preview and HD export.
2. In `styles.css`:
   - Size all dimensions, paddings, font sizes, borders, and shadows using `calc(<px> * var(--u3))` (or custom `--uN` updated in `updateMarkerScale()`).
   - If bottom offsets differ between Portrait and Landscape, scope overrides with `.photo-stage[data-orientation="portrait"]` and `.photo-stage[data-orientation="landscape"]`.

## Step 3: Wire State, API Sync & Vector Canvas Exporter (`app.js`)
Update the following places in `app.js` (use `grep -n` to jump directly):
1. **`THEME_CONFIGS`**: Register `themeN` with `badgeLabel`, default `lat`, `lon`, `zoom`, `coneAngle`, `mapMode` (`'apple-osm'` or `'satellite'`), `customDateVal`, `customTimeVal`, and `texts` (mapping each editable DOM `id` to its default string).
2. **`themeLayers` & `refreshAllMapsAndIcons()`**: Register `#themeNLayer` and call any `<canvas>` icon/map renderers for `themeN`. If the theme has a clickable map/compass widget, attach `openMapSettingsOnWidgetClick`.
3. **Time & Location Sync**:
   - In `applyDateObjectToMarker(dateObj)`: Format and update `themeN`'s date/time text elements.
   - In `applyCoordsToAllThemes(lat, lon)` & `getActiveThemeCoordinateString()` & the coordinate `input` listener array: Connect `themeN`'s coordinate element(s).
   - In `updateFullLocation(lat, lon, opts)` (and `refreshTheme4And5TelemetryStrings` if showing compass/weather/altitude): Populate `themeN`'s street, city, altitude, and Open-Meteo weather fields.
4. **HD Canvas Export (`renderMarkedCanvasAtSize(outW, outH)`)**:
   - Add `if (state.activeTheme === 'themeN') { ... return outCanvas; }`.
   - Measure live DOM positions using `toOutRect(el)` so user-edited text widths and positions transfer 1:1 to `(outW, outH)`.
   - Render backgrounds, rounded cards, high-res offscreen mini-maps/icons, single-line text (`drawCenteredLine`), and wrapped multi-line text (`drawWrappedTextCanvas`) directly at `(outW, outH)` resolution.

## Step 4: Headless Chrome Visual Verification
1. Launch a temporary local HTTP server and headless `google-chrome` via CDP WebSocket (or `--screenshot`) in `<artifactDir>/scratch/`.
2. Unlock the PIN gate, switch to `themeN`, test both **Landscape** and **Portrait** (`#btnRotatePhoto`), capture screenshots, and inspect them with `read_file` to confirm zero clipping, zero overlap, and exact visual fidelity before committing or pushing.
