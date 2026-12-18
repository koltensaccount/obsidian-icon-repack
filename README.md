# Icon Repack for Obsidian

Icon Repack is an optional icon pack for Obsidian and FineNotes. It applies the 1.75 px icon redesign to matching icons, pen glyphs, and Settings illustrations. Your existing FineNotes installation works with this pack.

## Install with BRAT

1. Install and enable [BRAT](https://community.obsidian.md/plugins/obsidian42-brat) from Obsidian's Community plugins.
2. Open the command palette and run `BRAT: Add a beta plugin for testing`.
3. Paste `https://github.com/koltensaccount/obsidian-icon-repack`, select the latest release, and enable the plugin.

Disable Icon Repack from Community plugins at any time to restore the original artwork.

## Install manually

1. Extract the `icon-repack` folder into your vault's `.obsidian/plugins` folder. The folder contains `main.js`, `manifest.json`, and `styles.css`.
2. Reload Obsidian. Open Settings, go to Community plugins, and enable Icon Repack.
3. Disable Icon Repack at any time to restore the original artwork.

## Coverage

- The pack ships 2,474 named icons, 28 direct SVG replacements, 24 Settings illustrations, 41 tiles, and 5 embed previews. The file `artwork/finenotes-designs.json` stores the FineNotes source artwork and its variants.
- The plugin applies a replacement only when the artwork is valid and matches a known rendered icon. A missing or malformed entry leaves the original icon visible.
- The 5 pen designs require the exact known original drawing and paint structure. Each pen keeps the selected ink color beneath a transparent material overlay, and low-contrast ink keeps its rim. If FineNotes changes a pen drawing, that pen keeps the FineNotes original.
- Settings previews follow the current setting. The pack uses the stock artwork for Compact UI Style.

Obsidian 1.14.4 desktop works with an unmodified build of [FineNotes main at 0b4e9fce](https://github.com/Joost-8/FineNotes/commit/0b4e9fce96829f564070b3437a9d8b093fb35588). Mobile support is untested.

## Build

Run `npm run build` to regenerate the bundled `main.js` and `npm run check` to check the bundle. The build uses Node.js. The bundled Obsidian plugin has no runtime package dependencies.

The 5 shading maps in `artwork/pen-materials/` bundle into `main.js`. After you change a pen silhouette or its lighting in `artwork/render-pens.cjs`, run `npm run render:pens` with Playwright Chromium installed, then rebuild. Normal builds use the checked-in maps.

## Test

Run `npm ci`, `npx playwright install chromium --only-shell`, and then `npm test`. The browser suite reports pass or fail for SVG validation across the catalog, direct-drawing matches, computed pen colors after redraws, the 3 eraser modes, live states for the Settings illustrations, and restoration of the originals.

The direct-drawing and Settings tests use fixtures from the supported FineNotes baseline. Unrecognized drawings from newer FineNotes versions fall back to stock artwork. Set `REPACK_BUNDLE` when running `npx playwright test` to check a previously built bundle against the same suite.

See [Lucide and Feather notices](LICENSE-LUCIDE) and [FineNotes' MIT notice](LICENSE-FINENOTES).
