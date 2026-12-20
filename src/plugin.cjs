const { Plugin } = require("obsidian");

const SVG_NS = "http://www.w3.org/2000/svg";
const PAINT = [
  "viewBox", "fill", "fill-rule", "stroke", "stroke-width", "stroke-linecap",
  "stroke-linejoin", "stroke-dasharray", "stroke-opacity", "fill-opacity", "opacity",
];
const GEOMETRY = [
  "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "width", "height", "points", "transform",
];
const ICON_MARKER = "data-icon-repack";
const INK_VAR = "--icon-repack-ink";
const LASER_VAR = "--icon-repack-laser";
const DEFAULT_FILL_COLOR = "#74c0fc";
const DEFAULT_LASER_COLOR = "#ff3b30";
const TOKEN_VALUES = {
  "body-facet": "color-mix(in srgb, currentColor 70%, var(--background-primary))",
  ink: "var(--icon-repack-ink, currentColor)",
  hl: "var(--icon-repack-ink, var(--text-highlight-bg, currentColor))",
  "roll-face": "color-mix(in srgb, currentColor 48%, var(--background-primary))",
  "bucket-wall": "color-mix(in srgb, currentColor 35%, var(--background-primary))",
  laser: "var(--icon-repack-laser, var(--text-error, currentColor))",
};

const PEN_RIM_MAX_CONTRAST = 1.13;

function parseRgba(value) {
  const match = value?.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] === undefined ? 1 : Number(match[4])];
}

function relativeLuminance([r, g, b]) {
  const linear = (channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(a, b) {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function backdropColorFor(element, win) {
  const layers = [];
  let current = element.parentElement;
  while (current) {
    const color = parseRgba(win.getComputedStyle(current).backgroundColor);
    if (color && color[3] > 0) {
      layers.push(color);
      if (color[3] >= 0.99) break;
    }
    current = current.parentElement;
  }
  let bg = element.ownerDocument.body.classList.contains("theme-dark") ? [30, 30, 30] : [255, 255, 255];
  for (let i = layers.length - 1; i >= 0; i--) {
    const [r, g, b, a] = layers[i];
    bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
  }
  return bg;
}

function penNeedsContrastRim(svg, ink, win) {
  if (!ink || ink.getAttribute("stroke") !== "currentColor" || ink.getAttribute("stroke-width") !== "1") {
    return false;
  }
  const inkColor = parseRgba(win.getComputedStyle(ink).fill);
  if (!inkColor) return true;
  const bg = backdropColorFor(svg, win);
  const effectiveInk = inkColor[3] < 1
    ? [
        inkColor[0] * inkColor[3] + bg[0] * (1 - inkColor[3]),
        inkColor[1] * inkColor[3] + bg[1] * (1 - inkColor[3]),
        inkColor[2] * inkColor[3] + bg[2] * (1 - inkColor[3]),
      ]
    : inkColor;
  return contrastRatio(effectiveInk, bg) < PEN_RIM_MAX_CONTRAST;
}

const PEN_SHADED_RIM_PATHS = {
  "pen-glyph:fountain": "M12 6.8H15.7Q16.1 6.8 16.35 7.25C18.2 9.8 18.55 12.5 17.2 15.1C16 17.45 14.4 19.6 12.65 21.9V14.45A1.5 1.5 0 0 0 12 11.6",
  "pen-glyph:ball": "M12 13.55H14.34Q14.96 13.55 14.82 14.16L13.19 20.08Q13.14 20.25 13.14 20.45V20.75A1.14 1.14 0 0 1 12 21.89",
  "pen-glyph:brush": "M12 6.8H15.85Q16.3 6.8 16.45 7.25C18.45 12.65 15.5 18.6 9.9 21.9",
  "pen-glyph:calligraphy": "M12 6.8H15.75Q16.2 6.8 16.34 7.22L17.4 11.9Q17.54 12.45 17.39 13L16.48 17.3Q16.41 17.64 16.1 17.77L12 19.72M12 10.04A1.12 1.12 0 0 1 12 12.28",
  "pen-glyph:highlighter": "M12 10.85H15.63Q16.15 10.85 16.15 11.37V18.35Q16.15 18.65 15.86 18.77L12 20.3",
};

const SVG_TAGS = new Set(["svg", "path", "circle", "rect", "line", "g", "ellipse", "polyline", "polygon"]);
const SVG_ATTRS = new Set([...PAINT, ...GEOMETRY, "xmlns"]);

function svgTemplate(doc, source, validate = true) {
  if (typeof source !== "string") return null;
  const parser = new doc.defaultView.DOMParser();
  const xml = parser.parseFromString(
    '<svg xmlns="' + SVG_NS + '">' + source + "</svg>",
    "image/svg+xml",
  );
  const root = xml.documentElement;
  const svg = root.firstElementChild;
  if (root.localName !== "svg" || root.childElementCount !== 1 || svg?.localName !== "svg" ||
      !svg.childElementCount || !svg.hasAttribute("viewBox")) return null;
  if (!validate) return svg;
  const validElements = [svg, ...svg.querySelectorAll("*")].every((el) =>
    el.namespaceURI === SVG_NS && SVG_TAGS.has(el.localName) &&
    Array.from(el.attributes).every((attr) => (
      SVG_ATTRS.has(attr.name) && !/url\(/i.test(attr.value) &&
      validGeometryAttribute(attr.name, attr.value)
    )),
  );
  const geometry = svg.querySelector(
    "path[d], circle[r], rect[width], line[x1], ellipse[rx], polygon[points], polyline[points]",
  );
  if (!validElements || !geometry) return null;
  for (const element of [svg, ...svg.querySelectorAll("[fill], [stroke]")]) {
    for (const name of ["fill", "stroke"]) {
      const value = element.getAttribute(name);
      // Replace the whole paint value. The design studio's var() may contain
      // a literal color or a nested function as its preview fallback.
      const token = value?.match(/^var\(--([a-z-]+)\s*[,)]/)?.[1];
      if (token && Object.hasOwn(TOKEN_VALUES, token)) {
        element.setAttribute(name, TOKEN_VALUES[token]);
      }
    }
  }
  return svg;
}

function validGeometryAttribute(name, value) {
  if (name === "d") return validSvgPath(value);
  if (name === "viewBox") {
    const box = value.trim().split(/[\s,]+/).map(Number);
    return box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  }
  if (GEOMETRY.includes(name) && name !== "transform" && name !== "points") {
    return value.trim() !== "" && Number.isFinite(Number(value));
  }
  return true;
}

const PATH_PARAMETERS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const PATH_NUMBER = /[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:e[+-]?\d+)?/iy;
const PATH_SPACE = /[ \t\r\n]*/y;

// The SVG d attribute works even in WebKit versions without the CSS d
// property. Check the command groups directly so those browsers can still
// replace valid icons and reject truncated or malformed paths.
function validSvgPath(value) {
  const path = value.trim();
  if (!/^[Mm]/.test(path)) return false;

  let offset = 0;
  let command = "";
  while (offset < path.length) {
    const explicit = /[a-z]/i.test(path[offset]);
    if (explicit) {
      command = path[offset++].toUpperCase();
      if (!Object.hasOwn(PATH_PARAMETERS, command)) return false;
    } else if (!command || command === "Z") {
      return false;
    }

    for (let index = 0; index < PATH_PARAMETERS[command]; index++) {
      PATH_SPACE.lastIndex = offset;
      PATH_SPACE.exec(path);
      offset = PATH_SPACE.lastIndex;
      if (path[offset] === "," && (index > 0 || !explicit)) {
        PATH_SPACE.lastIndex = offset + 1;
        PATH_SPACE.exec(path);
        offset = PATH_SPACE.lastIndex;
      }
      if (command === "A" && (index === 3 || index === 4)) {
        // Consecutive arc flags can be packed together with the next number.
        if (path[offset] !== "0" && path[offset] !== "1") return false;
        offset++;
      } else {
        PATH_NUMBER.lastIndex = offset;
        const number = PATH_NUMBER.exec(path);
        if (!number || !Number.isFinite(Number(number[0]))) return false;
        offset = PATH_NUMBER.lastIndex;
      }
    }

    PATH_SPACE.lastIndex = offset;
    PATH_SPACE.exec(path);
    offset = PATH_SPACE.lastIndex;
  }
  return true;
}

function penSnapshot(element, root = true) {
  return {
    tag: element.localName,
    attrs: Object.fromEntries(Array.from(element.attributes)
      .filter(({ name }) => !root || name !== "class")
      .map(({ name, value }) => [name, value])),
    children: Array.from(element.children, (child) => penSnapshot(child, false)),
  };
}

function penSignature(snapshot, ink) {
  return JSON.stringify([
    snapshot.tag,
    Object.entries(snapshot.attrs).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => [name, name === "fill" && value === ink ? "<ink>" : value]),
    snapshot.children.map((child) => penSignature(child, ink)),
  ]);
}

const penSignatures = new Map(Object.entries(penReference).map(([id, [plain, rimmed]]) => [
  id, new Set([penSignature(plain, "#1953b1"), penSignature(rimmed, "#ffffff")]),
]));

function matchedPen(svg, id) {
  const ink = Array.from(svg.children).find((part) => {
    const fill = part.getAttribute("fill");
    return fill && !["none", "currentcolor"].includes(fill.toLowerCase()) &&
      svg.ownerDocument.defaultView.CSS.supports("color", fill);
  });
  if (!ink || !penSignatures.get(id)?.has(penSignature(penSnapshot(svg), ink.getAttribute("fill")))) return null;
  return ink;
}

function isMetadata(element) {
  return element.localName === "title" || element.localName === "desc";
}

function signature(svg) {
  const shape = (element) => [
    element.localName,
    GEOMETRY.flatMap((name) => {
      const value = element.getAttribute(name);
      return value === null ? [] : [[name, value]];
    }),
    Array.from(element.children, shape),
  ];
  return JSON.stringify([
    svg.getAttribute("viewBox"),
    Array.from(svg.children).filter((element) => !isMetadata(element)).map(shape),
  ]);
}

function visitIcons(node, visit) {
  if (node.nodeType !== 1) return;
  if (node.namespaceURI === SVG_NS && node.localName === "svg") visit(node);
  if (node.childElementCount) node.querySelectorAll("svg").forEach(visit);
}

class IconWindow {
  constructor(window, savedFillColor, savedLaserColor, onColorActivity) {
    this.window = window;
    this.doc = window.document;
    this.savedFillColor = savedFillColor;
    this.savedLaserColor = savedLaserColor;
    this.onColorActivity = onColorActivity;
    this.fillPreviews = new Set();
    this.laserPreviews = new Set();
    this.painted = new Map();
    this.templates = new Map();
    this.inlineIds = new Map();
    this.observer = new window.MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes) visitIcons(node, this.releaseDetached);
        for (const node of record.addedNodes) visitIcons(node, this.paint);
      }
      // Choosing a Fill or Laser color saves it and rebuilds FineNotes' options.
      // Refresh any existing Fill/Laser icons across all open windows.
      this.onColorActivity();
    });

    for (const [id, entry] of Object.entries(inlineIcons)) {
      const before = svgTemplate(this.doc, entry.before, false);
      if (!before) continue;
      const key = signature(before);
      this.inlineIds.set(key, this.inlineIds.has(key) ? null : id);
    }
    this.onInteraction = () => {
      if (this.fillPreviews.size || this.laserPreviews.size) {
        this.window.queueMicrotask(() => this.onColorActivity());
      }
    };
    this.doc.addEventListener("click", this.onInteraction, true);
    this.doc.addEventListener("input", this.onInteraction, true);
    this.observer.observe(this.doc.body, { childList: true, subtree: true });
    this.doc.querySelectorAll("svg").forEach(this.paint);
  }

  paint = (svg) => {
    if (!this.doc.body.contains(svg) || this.painted.has(svg)) return;

    let id;
    const markEl = svg.parentElement;
    const markKey = markEl?.getAttribute("data-mark");
    if (svg.classList.contains("goodobsidian-art-svg")) {
      if (svg.classList.contains("goodobsidian-embed-picture")) {
        const embedId = embedKeyOf(svg);
        if (embedId && Object.hasOwn(settingsArt, embedId)) {
          const restore = embedReplacement(svg, embedId);
          if (restore) {
            svg.setAttribute(ICON_MARKER, embedId);
            this.painted.set(svg, restore);
          }
        }
        return;
      }
      if (markKey?.startsWith("art:") && Object.hasOwn(settingsArt, markKey.slice(4))) {
        const restore = settingsReplacement(svg, markKey.slice(4));
        if (restore) {
          svg.setAttribute(ICON_MARKER, markKey);
          this.painted.set(svg, restore);
        }
      }
      return;
    }
    if (markKey?.startsWith("icon:") &&
        markEl.classList.contains("goodobsidian-tile") &&
        markEl.classList.contains("goodobsidian-mark") &&
        !markEl.closest(".goodobsidian-sec-shortcuts") &&
        Object.hasOwn(settingsArt, markKey)) {
      const restore = tileReplacement(svg, markKey);
      if (restore) {
        svg.setAttribute(ICON_MARKER, markKey);
        this.painted.set(svg, restore);
        return;
      }
    }
    const classes = Array.from(svg.classList);
    if (svg.classList.contains("svg-icon")) {
      id = classes.find((name) => Object.hasOwn(namedIcons, name));
      if (id === "lucide-pointer" && svg.closest(".goodobsidian-more-icon") && Object.hasOwn(namedIcons, "repack-finger-pointer")) {
        id = "repack-finger-pointer";
      }
    }
    if (!id && svg.closest('[class*="goodobsidian-"]') &&
        (!svg.classList.contains("svg-icon") || classes.some((name) => name.startsWith("goodobsidian-")))) {
      // Direct FineNotes drawings may also carry Obsidian's sizing class
      // (for example the Whole stroke and By line erasers).
      id = this.inlineIds.get(signature(svg));
    }
    if (!id) return;

    const ink = id.startsWith("pen-glyph:") ? matchedPen(svg, id) : null;
    if (id.startsWith("pen-glyph:") && !ink) return;
    const template = this.getTemplate(id);
    if (!template) return;

    const children = Array.from(svg.childNodes);
    const paint = PAINT.map((name) => [name, svg.getAttribute(name)]);
    const savedStyle = svg.getAttribute("style");
    const inFineNotes = !!svg.closest('[class*="goodobsidian-"]');
    const fillPreview = id === "lucide-paint-bucket" && inFineNotes;
    const laserPreview = id === "lucide-pointer" && inFineNotes;
    const inlineLaserColor = id === "custom:laser-glyph"
      ? Array.from(svg.children)
          .map((part) => part.getAttribute("fill"))
          .find((fill) => fill && !["none", "currentcolor"].includes(fill.toLowerCase()) &&
            this.window.CSS.supports("color", fill))
      : null;
    if (ink) svg.style.setProperty(INK_VAR, ink.getAttribute("fill"));
    if (fillPreview) {
      this.fillPreviews.add(svg);
      svg.style.setProperty(INK_VAR, this.savedFillColor());
    }
    if (laserPreview) {
      this.laserPreviews.add(svg);
      svg.style.setProperty(LASER_VAR, this.laserColorFor(svg));
    }
    if (inlineLaserColor) {
      svg.style.setProperty(LASER_VAR, inlineLaserColor);
    }

    const replacement = Array.from(template.children, (child) => this.doc.importNode(child, true));
    if (penNeedsContrastRim(svg, ink, this.window)) {
      for (const child of replacement) {
        const rimTargets = [];
        for (const part of [child, ...child.querySelectorAll("[fill]")]) {
          if (part.getAttribute("fill") === TOKEN_VALUES.ink || part.getAttribute("fill") === TOKEN_VALUES.hl) {
            rimTargets.push(part);
          }
        }
        for (const part of rimTargets) {
          // Keep both halves of the contrast rim above the material layer.
          const rim = part.cloneNode(false);
          rim.setAttribute("fill", "none");
          for (const name of ["stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]) {
            const paint = ink.getAttribute(name) ?? svg.getAttribute(name);
            if (paint !== null) rim.setAttribute(name, paint);
          }
          if (part.parentNode) part.parentNode.appendChild(rim);
          else replacement.push(rim);

          const shadedD = PEN_SHADED_RIM_PATHS[id];
          if (shadedD) {
            const shadedRim = rim.cloneNode(false);
            shadedRim.setAttribute("d", shadedD);
            shadedRim.setAttribute("stroke", TOKEN_VALUES["body-facet"]);
            if (part.parentNode) part.parentNode.appendChild(shadedRim);
            else replacement.push(shadedRim);
          }
        }
      }
    }
    this.painted.set(svg, () => {
      for (const [name, value] of paint) setAttribute(svg, name, value);
      if (fillPreview) this.fillPreviews.delete(svg);
      if (laserPreview) this.laserPreviews.delete(svg);
      if (ink || fillPreview || laserPreview || inlineLaserColor) setAttribute(svg, "style", savedStyle);
      svg.replaceChildren(...children);
    });
    for (const name of PAINT) setAttribute(svg, name, template.getAttribute(name));
    svg.setAttribute(ICON_MARKER, id);
    svg.replaceChildren(...Array.from(svg.children).filter(isMetadata), ...replacement);
  };

  laserColorFor(svg) {
    // Prefer the live swatch inside the same Laser options pill when present,
    // so the pill's icon always matches its own swatch even across views.
    const pill = svg.closest(".goodobsidian-options");
    const disc = pill?.querySelector(".goodobsidian-laser-color .goodobsidian-text-disc");
    const swatch = disc?.style.backgroundColor || disc?.style.background;
    if (swatch && this.window.CSS.supports("color", swatch)) return swatch;
    return this.savedLaserColor();
  }

  refreshFillColor() {
    if (!this.fillPreviews.size) return;
    const color = this.savedFillColor();
    for (const svg of this.fillPreviews) {
      if (svg.style.getPropertyValue(INK_VAR) !== color) svg.style.setProperty(INK_VAR, color);
    }
  }

  refreshLaserColor() {
    if (!this.laserPreviews.size) return;
    for (const svg of this.laserPreviews) {
      const color = this.laserColorFor(svg);
      if (svg.style.getPropertyValue(LASER_VAR) !== color) svg.style.setProperty(LASER_VAR, color);
    }
  }

  getTemplate(id) {
    if (!this.templates.has(id)) {
      const source = namedIcons[id] ?? inlineIcons[id]?.after;
      const template = svgTemplate(this.doc, source);
      if (template && Object.hasOwn(penMaterials, id)) {
        // Only bundled PNGs may supply an image. Keep image and href out of
        // the SVG parser's allowlist. The group rotates the map with the nib.
        const material = template.ownerDocument.createElementNS(SVG_NS, "image");
        material.setAttribute("width", "24");
        material.setAttribute("height", "24");
        material.setAttribute("opacity", "0.82");
        material.setAttribute("pointer-events", "none");
        material.setAttribute("href", penMaterials[id]);
        template.querySelector("g")?.appendChild(material);
      }
      this.templates.set(id, template);
    }
    return this.templates.get(id);
  }

  releaseDetached = (svg) => {
    if (!this.doc.body.contains(svg)) this.restore(svg);
  };

  restore(svg) {
    const restore = this.painted.get(svg);
    if (!restore) return;
    this.painted.delete(svg);
    svg.removeAttribute(ICON_MARKER);
    restore();
  }

  close() {
    this.doc.removeEventListener("click", this.onInteraction, true);
    this.doc.removeEventListener("input", this.onInteraction, true);
    this.observer.disconnect();
    for (const svg of this.painted.keys()) this.restore(svg);
    this.templates.clear();
  }
}

function setAttribute(svg, name, value) {
  if (value === null) svg.removeAttribute(name);
  else svg.setAttribute(name, value);
}

module.exports = class IconRepack extends Plugin {
  windows = new Map();
  active = false;

  onload() {
    this.active = true;
    const { workspace, setting } = this.app;
    // Obsidian's separate Settings window is not a workspace pop-out.
    // Watch its document after the normal Settings action opens it.
    const watchSettings = () => this.watch(setting?.modalEl?.ownerDocument.defaultView);
    const originalOpen = setting?.open;
    if (typeof originalOpen === "function") {
      const openSettings = function (...args) {
        const result = originalOpen.apply(this, args);
        watchSettings();
        return result;
      };
      setting.open = openSettings;
      this.register(() => {
        if (setting.open === openSettings) setting.open = originalOpen;
      });
    }
    this.registerEvent(workspace.on("window-open", (_, window) => this.watch(window)));
    this.registerEvent(workspace.on("window-close", (_, window) => this.close(window)));
    workspace.onLayoutReady(() => {
      this.watch(workspace.containerEl.ownerDocument.defaultView);
      workspace.iterateAllLeaves((leaf) => this.watch(leaf.view.containerEl.ownerDocument.defaultView));
      watchSettings();
    });
    this.register(() => {
      this.active = false;
      for (const window of this.windows.keys()) this.close(window);
    });
  }

  refreshPreviews() {
    for (const { view } of this.windows.values()) {
      view.refreshFillColor();
      view.refreshLaserColor();
    }
  }

  watch(window) {
    if (!this.active || !window?.document.body || this.windows.has(window)) return;
    const validColor = (value, fallback) =>
      typeof value === "string" && value.trim() && window.CSS.supports("color", value.trim())
        ? value.trim()
        : fallback;
    const fineNotesSettings = () =>
      this.app.plugins?.getPlugin?.("finenotes")?.settings ??
      this.app.plugins?.getPlugin?.("goodobsidian")?.settings;
    const view = new IconWindow(
      window,
      () => validColor(fineNotesSettings()?.fillColor, DEFAULT_FILL_COLOR),
      () => validColor(fineNotesSettings()?.laserDefaultColor ?? fineNotesSettings()?.laserColor, DEFAULT_LASER_COLOR),
      () => this.refreshPreviews(),
    );
    const onPageHide = () => this.close(window);
    window.addEventListener("pagehide", onPageHide);
    this.windows.set(window, { view, onPageHide });
  }

  close(window) {
    const entry = this.windows.get(window);
    if (!entry) return;
    window.removeEventListener("pagehide", entry.onPageHide);
    entry.view.close();
    this.windows.delete(window);
  }
};
