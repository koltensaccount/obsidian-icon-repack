# Icon Repack for Obsidian

An optional icon pack for Obsidian and FineNotes. It applies the 1.75 px redesign to matching icons, pen glyphs, and Settings illustrations. Your existing FineNotes installation works with the pack.

## Install with BRAT

1. Install and enable [BRAT](https://community.obsidian.md/plugins/obsidian42-brat) from Obsidian’s Community plugins.
2. Open the command palette and run **BRAT: Add a beta plugin for testing**.
3. Paste `https://github.com/koltensaccount/obsidian-icon-repack`, select the latest release, and enable the plugin.

Disable **Icon Repack** from Community plugins any time to restore the original artwork.

## Install manually

1. Extract the `icon-repack` folder into your vault’s `.obsidian/plugins` folder. It contains `main.js`, `manifest.json`, and `styles.css`.
2. Reload Obsidian. Open **Settings → Community plugins** and enable **Icon Repack**.
3. Disable **Icon Repack** any time to restore the original artwork.

## Coverage

- The pack ships 1,901 named icons, 27 artwork entries for directly drawn SVGs, and 18 redesigned Settings illustrations. `artwork/finenotes-designs.json` preserves the FineNotes source artwork and its variants.
- A replacement is applied only when its artwork is valid and the rendered icon can be identified. A missing or malformed entry leaves the corresponding original visible.
- The five pen designs require the exact known original drawing and paint structure. The selected ink color and contrast rim are carried through. If FineNotes changes a pen drawing, that pen retains FineNotes’ original.
- Settings previews continue to follow the current setting. The pack uses the stock artwork for Compact UI Style and for Simple Look when individual UI bars are shown, since those states have no equivalent in the redesign.

Desktop compatibility was verified in Obsidian 1.14.4 with an unmodified build of [FineNotes main at 0b4e9fce](https://github.com/Joost-8/FineNotes/commit/0b4e9fce96829f564070b3437a9d8b093fb35588). Mobile remains unverified.

## Build

Run `npm run build` to regenerate the bundled `main.js` and `npm run check` to check the bundle. The build uses Node.js and has no package dependencies.

See [Lucide and Feather notices](LICENSE-LUCIDE) and [FineNotes’ MIT notice](LICENSE-FINENOTES).
