const { expect, test } = require("@playwright/test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const bundle = readFileSync(process.env.REPACK_BUNDLE ?? join(root, "main.js"), "utf8");
const named = require("../icons.json");
const inline = require("../inline-icons.json");
const penReference = require("../pen-reference.json");
const stockGates = require("./fixtures/settings-gates.json");

async function loadRepack(page, source = bundle) {
  await page.setContent('<main class="goodobsidian-test" style="--background-primary:white"></main>');
  await page.addStyleTag({ path: join(root, "styles.css") });
  await page.addStyleTag({ content: "* { transition: none !important; }" });
  await page.addScriptTag({ content: `(() => {
    const documentRoot = document.querySelector("main");
    const dispose = [];
    window.repackFineNotes = { settings: {} };
    class StubPlugin {
      app = { plugins: { getPlugin: (id) => id === "finenotes" ? window.repackFineNotes : null }, workspace: {
        containerEl: documentRoot, on() {},
        onLayoutReady(callback) { callback(); }, iterateAllLeaves() {},
      }};
      register(callback) { dispose.unshift(callback); }
      registerEvent() {}
    }
    const require = () => ({Plugin: StubPlugin});
    const module = {};
    ${source}
    const plugin = new module.exports();
    plugin.onload();
    window.repack = plugin.windows.get(window).view;
    window.disposeRepack = () => dispose.forEach(callback => callback());
  })();` });
  expect(await page.evaluate(() => typeof window.repack?.paint)).toBe("function");
}

test("all named and inline replacements pass browser SVG validation", async ({ page }) => {
  await loadRepack(page);
  const rejected = await page.evaluate(
    (ids) => ids.filter((id) => !window.repack.getTemplate(id)),
    [...Object.keys(named), ...Object.keys(inline)],
  );
  expect(rejected).toEqual([]);
});

test("rendering and fallback work when the browser has no CSS d property", async ({ page }) => {
  const badId = "lucide-search";
  const goodId = "lucide-eraser";
  const badPath = '<svg viewBox="0 0 24 24"><path d="M1 1L8 8L"/></svg>';
  const corruptBundle = bundle.replace(
    JSON.stringify(badId) + ": " + JSON.stringify(named[badId]),
    JSON.stringify(badId) + ": " + JSON.stringify(badPath),
  );
  await page.evaluate(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (name, value) => name === "d" ? false : supports(name, value);
  });
  await loadRepack(page, corruptBundle);
  const outcome = await page.evaluate(async ({ badId, goodId }) => {
    const host = document.querySelector("main");
    host.innerHTML = [goodId, badId].map((id) =>
      '<svg class="svg-icon ' + id + '" viewBox="0 0 24 24"><path d="M1 1H8"/></svg>',
    ).join("");
    await Promise.resolve();
    return [...host.children].map((svg) => svg.dataset.iconRepack ?? svg.firstElementChild.getAttribute("d"));
  }, { badId, goodId });
  expect(outcome).toEqual([goodId, "M1 1H8"]);
});

for (const [id, refs] of Object.entries(penReference)) {
  test(`${id} renders the saved ink after a redraw and retains the contrast rim`, async ({ page }) => {
    await loadRepack(page);
    const png = readFileSync(join(root, "artwork/pen-materials", id.split(":")[1] + ".png"), "base64");
    const results = await page.evaluate(async ({ id, refs, png }) => {
      const root = document.querySelector("main");
      const ns = "http://www.w3.org/2000/svg";
      function make(data, fromInk, toInk) {
        const svg = document.createElementNS(ns, data.tag);
        for (const [name, value] of Object.entries(data.attrs)) {
          svg.setAttribute(name, name === "fill" && value === fromInk ? toInk : value);
        }
        for (const child of data.children) svg.append(make(child, fromInk, toInk));
        return svg;
      }

      const colors = [
        { value: "#e03131", expected: "rgb(224, 49, 49)", bg: "#ffffff" },
        { value: "#2f9e44", expected: "rgb(47, 158, 68)", bg: "#ffffff" },
        { value: "#1a1a1a", expected: "rgb(26, 26, 26)", bg: "#ffffff" },
        { value: "#fff1cc", expected: "rgb(255, 241, 204)", stockRim: true, expectRim: true, bg: "#ffffff" },
        { value: "#000000", expected: "rgb(0, 0, 0)", stockRim: true, expectRim: false, bg: "#262626", dark: true },
        { value: "#1a1a1a", expected: "rgb(26, 26, 26)", stockRim: true, expectRim: false, bg: "#262626", dark: true },
        { value: "#262626", expected: "rgb(38, 38, 38)", stockRim: true, expectRim: true, bg: "#262626", dark: true },
        { value: "#000000", expected: "rgb(0, 0, 0)", stockRim: true, expectRim: true, bg: "#000000", dark: true },
      ];
      const cases = [];
      const outlinePaint = (element) => {
        const { stroke, strokeWidth, strokeLinecap, strokeLinejoin } = getComputedStyle(element);
        return { stroke, strokeWidth, strokeLinecap, strokeLinejoin };
      };
      for (const { value, expected, stockRim, expectRim, bg, dark } of colors) {
        document.body.classList.toggle("theme-dark", !!dark);
        root.style.backgroundColor = bg;
        root.style.color = dark ? "#dadada" : "#222222";
        const svg = make(refs[stockRim ? 1 : 0], stockRim ? "#ffffff" : "#1953b1", value);
        root.replaceChildren(svg);
        const stockPart = [...svg.children].find((part) => part.getAttribute("fill") === value);
        const expectedRimPaint = expectRim && outlinePaint(stockPart);
        await Promise.resolve();
        const base = [...svg.querySelectorAll("path, circle")].find(
          (part) => part.getAttribute("fill")?.includes("--icon-repack-ink") &&
            getComputedStyle(part).fill === expected,
        );
        const material = svg.querySelector("g > image");
        const parts = [...svg.querySelectorAll("path, circle, image")];
        const matches = material && material.getAttribute("href") === "data:image/png;base64," + png &&
          material.getAttribute("opacity") === "0.82" && material.getAttribute("pointer-events") === "none" &&
          parts.indexOf(material) === parts.indexOf(base) + 1 &&
          svg.querySelectorAll("image").length === 1;
        const rimPart = parts.find(
          (part, idx) => part.getAttribute("fill") === "none" &&
            part.getAttribute("d") === base?.getAttribute("d") &&
            idx > parts.indexOf(material),
        );
        const renderedRim = rimPart ? outlinePaint(rimPart) : null;
        const rimOk = expectRim
          ? JSON.stringify(renderedRim) === JSON.stringify(expectedRimPaint)
          : !rimPart;
        if (svg.getAttribute("data-icon-repack") !== id || !base || !matches || !rimOk) {
          cases.push({ color: value, bg, expectRim: !!expectRim, fills: [...svg.querySelectorAll("path, circle")].map(
            (part) => getComputedStyle(part).fill,
          ), expectedRimPaint, renderedRim });
        }
      }
      document.body.classList.remove("theme-dark");
      root.style.backgroundColor = "";
      root.style.color = "";
      return cases;
    }, { id, refs, png });
    expect(results).toEqual([]);
  });
}

test("Library and Writing Guides use their selected artwork and restore the originals", async ({ page }) => {
  await loadRepack(page);
  const ids = ["finenotes-library", "finenotes-writing-guides"];
  const result = await page.evaluate(async (ids) => {
    const root = document.querySelector("main");
    root.innerHTML = ids.map((id) =>
      '<svg class="svg-icon ' + id + '" viewBox="0 0 100 100"><path d="M1 2H3"/></svg>',
    ).join("");
    const before = root.innerHTML;
    await Promise.resolve();
    const [library, guides] = root.children;
    const rendered = {
      ids: [...root.children].map((svg) => svg.dataset.iconRepack),
      spines: library.querySelectorAll('rect[fill="currentColor"]').length,
      tilted: library.querySelector("path")?.getAttribute("fill-opacity"),
      dashed: guides.querySelector("path[stroke-dasharray]")?.getAttribute("stroke-dasharray"),
      strokes: guides.querySelectorAll("path").length,
    };
    window.disposeRepack();
    return { ...rendered, restored: before === root.innerHTML };
  }, ids);
  expect(result).toEqual({ ids, spines: 2, tilted: "0.34", dashed: "1 3.25", strokes: 3, restored: true });
});

test("every direct-drawn artwork fixture resolves to its own replacement", async ({ page }) => {
  await loadRepack(page);
  const fixtures = Object.entries(inline).filter(([id]) => !id.startsWith("pen-glyph:"));
  const missed = await page.evaluate(async (fixtures) => {
    const container = document.querySelector("main");
    const drawings = fixtures.map(([id, { before }]) => {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = before;
      const svg = wrapper.firstElementChild;
      if (id.startsWith("custom:eraser-")) svg.classList.add("svg-icon", "goodobsidian-eraser-glyph");
      container.append(wrapper);
      return [id, svg];
    });
    await Promise.resolve();
    return drawings.filter(([id, svg]) => svg.dataset.iconRepack !== id).map(([id]) => id);
  }, fixtures);
  expect(missed).toEqual([]);
});

test("the Library folder silhouette follows the live folder color and restores stock paint", async ({ page }) => {
  await loadRepack(page);
  // FineNotes paints the folder on its SVG root and changes --gob-folder in
  // place from the Style popover. Text color is independent of that tint.
  await page.addStyleTag({ content: `
    .goodobsidian-library-folder-art { color: white; }
    .goodobsidian-library-folder-back { fill: color-mix(in srgb, var(--gob-folder) 78%, black); }
  ` });
  const id = "custom:goodobsidian-library-folder-back";
  const before = inline[id].before.replace(
    ' fill="none"', ' class="goodobsidian-library-folder-back" preserveAspectRatio="none"',
  ).replace(' fill="currentColor"', '');
  const result = await page.evaluate(async ({ before }) => {
    const folder = document.createElement("div");
    folder.className = "goodobsidian-library-folder-art";
    folder.style.setProperty("--gob-folder", "#3eb3d2");
    folder.innerHTML = before;
    const svg = folder.firstElementChild;
    const stock = svg.firstElementChild;
    document.querySelector("main").append(folder);
    await Promise.resolve();
    const paint = () => getComputedStyle(svg.firstElementChild).fill;
    const first = paint();
    const firstExpected = getComputedStyle(svg).fill;
    const marker = svg.dataset.iconRepack;
    const changedDrawing = svg.firstElementChild.getAttribute("d") !== stock.getAttribute("d");
    folder.style.setProperty("--gob-folder", "#ec894a");
    const second = paint();
    const secondExpected = getComputedStyle(svg).fill;
    window.disposeRepack();
    return { marker, changedDrawing, tintChanged: first !== second, colorsMatch:
      first === firstExpected && second === secondExpected, restored: svg.firstElementChild === stock };
  }, { before });
  expect(result).toEqual({ marker: id, changedDrawing: true, tintChanged: true, colorsMatch: true, restored: true });
});

test("Fill previews the saved color in existing and newly rendered FineNotes controls", async ({ page }) => {
  await loadRepack(page);
  const colors = await page.evaluate(async () => {
    const markup = '<svg class="svg-icon lucide-paint-bucket" viewBox="0 0 24 24"><path d="M1 1h4"/></svg>';
    const menu = document.createElement("div");
    menu.className = "goodobsidian-popover";
    const firstRow = menu.appendChild(document.createElement("button"));
    firstRow.dataset.moreItem = "fill";
    firstRow.innerHTML = markup;
    document.body.append(menu);
    const stock = document.createElement("div");
    stock.innerHTML = markup;
    document.body.append(stock);
    const paint = (holder) => [...holder.querySelectorAll('path[fill*="--icon-repack-ink"]')]
      .map((path) => getComputedStyle(path).fill);

    window.repackFineNotes.settings.fillColor = "#e03131";
    await Promise.resolve();
    const original = paint(firstRow);
    const outsideFineNotes = stock.firstElementChild.style.getPropertyValue("--icon-repack-ink");
    window.repackFineNotes.settings.fillColor = "#2f9e44";
    const newRow = menu.appendChild(document.createElement("button"));
    newRow.dataset.item = "fill";
    newRow.innerHTML = markup;
    await Promise.resolve();
    return { original, updated: paint(firstRow), fresh: paint(newRow), outsideFineNotes };
  });
  expect(colors).toEqual({
    original: ["rgb(224, 49, 49)", "rgb(224, 49, 49)"],
    updated: ["rgb(47, 158, 68)", "rgb(47, 158, 68)"],
    fresh: ["rgb(47, 158, 68)", "rgb(47, 158, 68)"],
    outsideFineNotes: "",
  });
});

test("Laser pointer previews the saved color in existing and newly rendered FineNotes controls", async ({ page }) => {
  await loadRepack(page);
  const colors = await page.evaluate(async () => {
    const markup = '<svg class="svg-icon lucide-pointer" viewBox="0 0 24 24"><path d="M1 1h4"/></svg>';
    const pill = document.createElement("div");
    pill.className = "goodobsidian-options";
    const firstRow = pill.appendChild(document.createElement("span"));
    firstRow.innerHTML = markup;
    document.body.append(pill);
    const stock = document.createElement("div");
    stock.innerHTML = markup;
    document.body.append(stock);
    const paint = (holder) => [
      ...holder.querySelectorAll('path[stroke*="--icon-repack-laser"]'),
    ].map((el) => getComputedStyle(el).stroke).concat(
      [...holder.querySelectorAll('circle[fill*="--icon-repack-laser"]')].map((el) => getComputedStyle(el).fill),
    );

    window.repackFineNotes.settings.laserDefaultColor = "#2f9e44";
    await Promise.resolve();
    const original = paint(firstRow);
    const outsideFineNotes = stock.firstElementChild.style.getPropertyValue("--icon-repack-laser");
    window.repackFineNotes.settings.laserDefaultColor = "#0a84ff";
    const newRow = pill.appendChild(document.createElement("span"));
    newRow.innerHTML = markup;
    await Promise.resolve();
    return { original, updated: paint(firstRow), fresh: paint(newRow), outsideFineNotes };
  });
  expect(colors).toEqual({
    original: ["rgb(47, 158, 68)", "rgb(47, 158, 68)", "rgb(47, 158, 68)"],
    updated: ["rgb(10, 132, 255)", "rgb(10, 132, 255)", "rgb(10, 132, 255)"],
    fresh: ["rgb(10, 132, 255)", "rgb(10, 132, 255)", "rgb(10, 132, 255)"],
    outsideFineNotes: "",
  });
});

test("Laser options pill icon follows its live swatch even when settings differ", async ({ page }) => {
  await loadRepack(page);
  const colors = await page.evaluate(async () => {
    window.repackFineNotes.settings.laserDefaultColor = "#ff3b30";
    const pill = document.createElement("div");
    pill.className = "goodobsidian-options";
    pill.innerHTML =
      '<div class="goodobsidian-tool-note"><span class="goodobsidian-tool-note-icon">' +
      '<svg class="svg-icon lucide-pointer" viewBox="0 0 24 24"><path d="M1 1h4"/></svg>' +
      '</span><span>Laser pointer</span></div>' +
      '<button class="goodobsidian-shape-color clickable-icon goodobsidian-laser-color">' +
      '<span class="goodobsidian-text-disc" style="background: #2f9e44"></span></button>';
    document.body.append(pill);
    const paint = () => [
      ...pill.querySelectorAll('path[stroke*="--icon-repack-laser"]'),
    ].map((el) => getComputedStyle(el).stroke).concat(
      [...pill.querySelectorAll('circle[fill*="--icon-repack-laser"]')].map((el) => getComputedStyle(el).fill),
    );
    await Promise.resolve();
    const initial = paint();
    pill.querySelector(".goodobsidian-text-disc").style.background = "#0a84ff";
    pill.querySelector(".goodobsidian-laser-color").click();
    await Promise.resolve();
    const afterClick = paint();
    return { initial, afterClick };
  });
  expect(colors).toEqual({
    initial: ["rgb(47, 158, 68)", "rgb(47, 158, 68)", "rgb(47, 158, 68)"],
    afterClick: ["rgb(10, 132, 255)", "rgb(10, 132, 255)", "rgb(10, 132, 255)"],
  });
});

test("a changed pen keeps its original drawing and paint", async ({ page }) => {
  await loadRepack(page);
  const stock = await page.evaluate(async (template) => {
    const root = document.querySelector("main");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [name, value] of Object.entries(template.attrs)) svg.setAttribute(name, value);
    for (const child of template.children) {
      const part = document.createElementNS(svg.namespaceURI, child.tag);
      for (const [name, value] of Object.entries(child.attrs)) part.setAttribute(name, value);
      svg.append(part);
    }
    const changedStroke = svg.cloneNode(true);
    changedStroke.setAttribute("stroke-width", "2.4");
    svg.firstElementChild.setAttribute("d", "M1 1L20 20");
    const originals = [svg.outerHTML, changedStroke.outerHTML];
    root.append(svg, changedStroke);
    await Promise.resolve();
    return [svg.outerHTML, changedStroke.outerHTML].every((value, i) => value === originals[i]);
  }, penReference["pen-glyph:fountain"][0]);
  expect(stock).toBe(true);
});

test("all three eraser menu modes and their selected icons receive the matching replacement", async ({ page }) => {
  await loadRepack(page);
  const erasers = {
    "lucide-eraser": '<svg class="svg-icon lucide-eraser" viewBox="0 0 24 24"><path d="M1 1H8"/></svg>',
    "custom:eraser-whole-stroke": inline["custom:eraser-whole-stroke"].before,
    "custom:eraser-by-line": inline["custom:eraser-by-line"].before,
  };
  const results = await page.evaluate(async (erasers) => {
    const context = document.querySelector("main");
    const selected = document.createElement("div");
    selected.className = "goodobsidian-erasermode";
    context.append(selected);
    const rows = Object.entries(erasers).map(([id, stock]) => {
      const row = document.createElement("button");
      row.className = "goodobsidian-erasermode-row";
      if (id.startsWith("custom:")) {
        stock = stock.replace("<svg ", '<svg class="svg-icon goodobsidian-eraser-glyph" ');
      }
      row.innerHTML = stock;
      row.addEventListener("click", () => { selected.innerHTML = stock; });
      context.append(row);
      return [id, row];
    });
    await Promise.resolve();
    const actual = [];
    for (const [id, row] of rows) {
      row.click();
      await Promise.resolve();
      actual.push([id, row.firstElementChild.dataset.iconRepack, selected.firstElementChild.dataset.iconRepack]);
    }
    return actual;
  }, erasers);
  expect(results).toEqual(Object.keys(erasers).map((id) => [id, id, id]));
});

for (const [id, gates] of Object.entries(stockGates)) {
  test(`Settings illustration ${id} follows live state changes`, async ({ page }) => {
    await loadRepack(page);
    const failures = await page.evaluate(async ({ id, gates }) => {
      const row = document.createElement("div");
      row.dataset.mark = "art:" + id;
      row.innerHTML = '<svg class="goodobsidian-art-svg" viewBox="0 0 72 48"></svg>';
      const svg = row.firstElementChild;
      for (const gate of gates) {
        const stockPart = document.createElementNS(svg.namespaceURI, "rect");
        stockPart.dataset.when = gate;
        svg.append(stockPart);
      }
      const stockParts = Array.from(svg.children);
      document.querySelector("main").append(row);
      await Promise.resolve();
      const replacement = svg.querySelector("[data-repack-art]");
      if (!replacement) return ["missing replacement"];
      const actual = [];
      for (const activeGate of [...gates, null]) {
        for (const part of stockParts) part.classList.toggle("is-on", part.dataset.when === activeGate);
        await Promise.resolve();
        const expectedFallback = activeGate === "style=compact";
        if ((getComputedStyle(replacement).display === "none") !== expectedFallback) actual.push(activeGate);
        for (const part of replacement.querySelectorAll("[data-when]")) {
          const isActive = part.dataset.when === activeGate;
          const opacity = Number(getComputedStyle(part).opacity);
          if (part.classList.contains("is-on") !== isActive || (opacity > 0) !== isActive) {
            actual.push({ activeGate, part: part.dataset.when, opacity });
          }
        }
      }
      return actual;
    }, { id, gates });
    expect(failures).toEqual([]);
  });
}

test("bad and missing entries fall back individually and disable restores stock SVGs", async ({ page }) => {
  const brokenId = "lucide-search";
  const intactId = "lucide-eraser";
  const invalidSvg = '<svg viewBox="0 0 24 24"><path d="M1 1L"/></svg>';
  const corruptBundle = bundle.replace(
    JSON.stringify(brokenId) + ": " + JSON.stringify(named[brokenId]),
    JSON.stringify(brokenId) + ": " + JSON.stringify(invalidSvg),
  );
  expect(corruptBundle).not.toBe(bundle);
  await loadRepack(page, corruptBundle);
  const result = await page.evaluate(async ({ brokenId, intactId }) => {
    const root = document.querySelector("main");
    root.innerHTML = [brokenId, "lucide-pack-missing", intactId].map(
      (id) => '<svg class="svg-icon ' + id + '" viewBox="0 0 24 24"><path d="M1 1H8"/></svg>',
    ).join("");
    const elements = Array.from(root.children);
    const original = elements.map((svg) => svg.firstElementChild);
    await Promise.resolve();
    const observed = elements.map((svg) => svg.dataset.iconRepack ?? null);
    const brokenAndMissingIntact = elements.slice(0, 2).every((svg, i) => svg.firstElementChild === original[i]);
    window.disposeRepack();
    return { observed, brokenAndMissingIntact,
      allRestored: elements.every((svg, i) => !svg.dataset.iconRepack && svg.firstElementChild === original[i]) };
  }, { brokenId, intactId });
  expect(result).toEqual({ observed: [null, null, intactId], brokenAndMissingIntact: true, allRestored: true });
});

test("all 41 cohesive Settings tile cards render, animate on toggle, and restore cleanly", async ({ page }) => {
  const settingsArt = require("../settings-art.json");
  const iconKeys = Object.keys(settingsArt).filter((k) => k.startsWith("icon:"));
  expect(iconKeys.length).toBe(41);
  await loadRepack(page);
  const outcome = await page.evaluate(async (keys) => {
    const root = document.querySelector("main");
    const failed = [];
    for (const key of keys) {
      const item = document.createElement("div");
      item.className = "setting-item";
      item.innerHTML =
        `<div class="goodobsidian-mark goodobsidian-tile" data-mark="${key}">` +
        `<svg class="svg-icon lucide-${key.slice(5)}" viewBox="0 0 24 24"><path d="M1 1H8"/></svg></div>` +
        `<div class="checkbox-container is-enabled"></div>`;
      root.append(item);
    }
    await Promise.resolve();
    const tiles = Array.from(root.querySelectorAll(".goodobsidian-tile"));
    for (let i = 0; i < keys.length; i++) {
      const tile = tiles[i];
      const svg = tile.querySelector("svg");
      if (!tile.hasAttribute("data-repack-tile") || !svg.querySelector("[data-repack-art]") || svg.getAttribute("viewBox") !== "0 0 72 48") {
        failed.push("render:" + keys[i]);
      }
    }
    // Verify toggle animation responds to .is-enabled removal on lightbulb
    const bulbItem = root.querySelector('[data-mark="icon:lightbulb"]').closest(".setting-item");
    const glowOn = Number(getComputedStyle(bulbItem.querySelector(".ga-bulb-glow")).opacity);
    bulbItem.querySelector(".checkbox-container").classList.remove("is-enabled");
    const glowOff = Number(getComputedStyle(bulbItem.querySelector(".ga-bulb-glow")).opacity);
    if (!(glowOn > 0 && glowOff === 0)) failed.push(`toggle:${glowOn}->${glowOff}`);

    window.disposeRepack();
    for (let i = 0; i < keys.length; i++) {
      const tile = tiles[i];
      const svg = tile.querySelector("svg");
      if (tile.hasAttribute("data-repack-tile") || svg.getAttribute("viewBox") !== "0 0 24 24") {
        failed.push("restore:" + keys[i]);
      }
    }
    return failed;
  }, iconKeys);
  expect(outcome).toEqual([]);
});

test("all 5 redesigned Embed Pictures replace and restore cleanly", async ({ page }) => {
  await loadRepack(page);
  const outcome = await page.evaluate(async () => {
    const root = document.querySelector("main");
    const codes = [
      "![[Notebook]]",
      "![[Notebook#page=3]]",
      "![[Notebook#Region name]]",
      "![[Notebook#id=hw-…]]",
      "![](Notebook.notebook.md#page=3)",
    ];
    for (const code of codes) {
      const card = document.createElement("div");
      card.className = "goodobsidian-embed-card";
      card.innerHTML = `<svg class="goodobsidian-art-svg goodobsidian-embed-picture" viewBox="0 0 160 112" aria-label="${code}: test"><rect width="10" height="10"/></svg><code>${code}</code>`;
      root.append(card);
    }
    await Promise.resolve();
    const svgs = Array.from(root.querySelectorAll(".goodobsidian-embed-picture"));
    const failed = [];
    for (const svg of svgs) {
      if (!svg.querySelector("[data-repack-art]") || !svg.dataset.iconRepack?.startsWith("embed:")) {
        failed.push("render:" + svg.getAttribute("aria-label"));
      }
    }
    window.disposeRepack();
    for (const svg of svgs) {
      if (svg.querySelector("[data-repack-art]") || svg.dataset.iconRepack) {
        failed.push("restore:" + svg.getAttribute("aria-label"));
      }
    }
    return failed;
  });
  expect(outcome).toEqual([]);
});

test("Draw with finger in More panel gets pointing finger instead of laser wand", async ({ page }) => {
  await loadRepack(page);
  const result = await page.evaluate(async () => {
    const root = document.querySelector("main");
    root.innerHTML =
      '<div class="goodobsidian-more-panel"><span class="goodobsidian-more-icon">' +
      '<svg class="svg-icon lucide-pointer" viewBox="0 0 24 24"><path d="M1 1h4"/></svg>' +
      '</span></div>';
    await Promise.resolve();
    const svg = root.querySelector("svg");
    return { marker: svg.dataset.iconRepack, hasLaserCircle: !!svg.querySelector("circle") };
  });
  expect(result).toEqual({ marker: "repack-finger-pointer", hasLaserCircle: false });
});

test("FineNotes inline laser glyph uses custom laser pointer icon and preserves per-glyph color", async ({ page }) => {
  await loadRepack(page);
  const stockLaser = inline["custom:laser-glyph"].before;
  const result = await page.evaluate(async (stockLaser) => {
    window.repackFineNotes.settings.laserDefaultColor = "#ff3b30";
    const root = document.querySelector("main");
    const menuRow = document.createElement("button");
    menuRow.className = "goodobsidian-laser-row";
    menuRow.innerHTML = '<span class="goodobsidian-laser-row-icon">' + stockLaser + "</span>";
    const savedLaser = document.createElement("button");
    savedLaser.className = "goodobsidian-tool-pen";
    savedLaser.innerHTML = stockLaser
      .replaceAll("#ff3b30", "#0a84ff")
      .replace("<svg ", '<svg class="goodobsidian-tool-pen-glyph" ');
    const rimmedLaser = document.createElement("button");
    rimmedLaser.className = "goodobsidian-tool-pen";
    rimmedLaser.innerHTML = stockLaser
      .replaceAll('fill="#ff3b30"', 'fill="#ffffff" stroke="currentColor" stroke-width="1"')
      .replace('stroke="#ff3b30"', 'stroke="currentColor"');
    root.append(menuRow, savedLaser, rimmedLaser);
    await Promise.resolve();

    const paint = (holder) => [
      ...holder.querySelectorAll('path[stroke*="--icon-repack-laser"]'),
    ].map((el) => getComputedStyle(el).stroke).concat(
      [...holder.querySelectorAll('circle[fill*="--icon-repack-laser"]')].map((el) => getComputedStyle(el).fill),
    );
    const markers = [menuRow, savedLaser, rimmedLaser].map((el) => el.querySelector("svg").dataset.iconRepack);
    const colors = {
      menu: paint(menuRow),
      saved: paint(savedLaser),
      rimmed: paint(rimmedLaser),
    };
    window.disposeRepack();
    const restored = [menuRow, savedLaser, rimmedLaser].every((el) => {
      const svg = el.querySelector("svg");
      return !svg.dataset.iconRepack && !svg.style.getPropertyValue("--icon-repack-laser");
    });
    return { markers, colors, restored };
  }, stockLaser);
  expect(result).toEqual({
    markers: ["custom:laser-glyph", "custom:laser-glyph", "custom:laser-glyph"],
    colors: {
      menu: ["rgb(255, 59, 48)", "rgb(255, 59, 48)", "rgb(255, 59, 48)"],
      saved: ["rgb(10, 132, 255)", "rgb(10, 132, 255)", "rgb(10, 132, 255)"],
      rimmed: ["rgb(255, 255, 255)", "rgb(255, 255, 255)", "rgb(255, 255, 255)"],
    },
    restored: true,
  });
});
