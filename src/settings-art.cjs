const ART_ATTRS = new Set([
  ...GEOMETRY, "fill", "fill-opacity", "fill-rule", "font-family", "font-size",
  "font-weight", "opacity", "stroke", "stroke-opacity", "stroke-width",
  "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "text-anchor",
  "vector-effect",
]);
const ART_TAGS = new Set(["path", "rect", "circle", "ellipse", "g", "line", "polygon", "polyline", "text"]);

// FineNotes paints the state on the original nodes. Keep those nodes attached
// so they continue to receive every state change, even when hidden.
function settingsReplacement(svg, id) {
  const shapes = settingsArt[id];
  if (!Array.isArray(shapes) || !shapes.length) return null;

  const doc = svg.ownerDocument;
  const after = doc.createElementNS(SVG_NS, "g");
  after.setAttribute("data-repack-art", "");
  function append(parent, shape) {
    if (!shape || !ART_TAGS.has(shape.tag)) throw new Error("Unknown drawing shape");
    const { tag, cls, attrs = {}, when, text, kids = [] } = shape;
    const node = doc.createElementNS(SVG_NS, tag);
    if (cls) node.setAttribute("class", cls);
    for (const [name, value] of Object.entries(attrs)) {
      const attribute = String(value);
      if (!ART_ATTRS.has(name) || /url\(/i.test(attribute) || !validGeometryAttribute(name, attribute)) {
        throw new Error("Invalid drawing attribute");
      }
      node.setAttribute(name, attribute);
    }
    if (when) {
      node.setAttribute("data-when", when);
      node.classList.add("ga-when");
    }
    if (tag === "text") node.textContent = text ?? "";
    for (const child of kids) append(node, child);
    parent.append(node);
  }
  try {
    for (const shape of shapes) append(after, shape);
  } catch {
    return null;
  }

  const original = Array.from(svg.childNodes);
  const stock = doc.createElementNS(SVG_NS, "g");
  const stockStates = Array.from(svg.querySelectorAll("[data-when]"));
  const replacementStates = Array.from(after.querySelectorAll("[data-when]"));
  const stateOf = (element) => element.getAttribute("data-when");
  if (replacementStates.some((element) => !stockStates.some((old) => stateOf(old) === stateOf(element)))) {
    return null;
  }

  function sync() {
    const active = new Set(stockStates.filter((el) => el.classList.contains("is-on")).map(stateOf));
    // The original previews show these options; the redesigned artwork has
    // no equivalent, so show the whole original illustration in those states.
    const uncovered = active.has("style=compact") ||
      ["sleft=on", "sright=on", "sribbon=on", "sstatus=on"].some((state) => active.has(state));
    stock.style.display = uncovered ? "" : "none";
    after.style.display = uncovered ? "none" : "";
    for (const element of replacementStates) {
      element.classList.toggle("is-on", active.has(stateOf(element)));
    }
  }
  const observer = new doc.defaultView.MutationObserver(sync);
  for (const element of stockStates) observer.observe(element, { attributes: true, attributeFilter: ["class"] });
  sync();
  // Hold the original drawing outside the scanner's treatment of nested icons.
  stock.append(...original);
  svg.append(stock, after);
  return () => {
    observer.disconnect();
    svg.replaceChildren(...original);
  };
}

function tileReplacement(svg, id) {
  const shapes = settingsArt[id];
  const tile = svg.parentElement;
  if (!tile || !Array.isArray(shapes) || !shapes.length) return null;

  const doc = svg.ownerDocument;
  const after = doc.createElementNS(SVG_NS, "g");
  after.setAttribute("data-repack-art", "");
  function append(parent, shape) {
    if (!shape || !ART_TAGS.has(shape.tag)) throw new Error("Unknown drawing shape");
    const { tag, cls, attrs = {}, text, kids = [] } = shape;
    const node = doc.createElementNS(SVG_NS, tag);
    if (cls) node.setAttribute("class", cls);
    for (const [name, value] of Object.entries(attrs)) {
      const attribute = String(value);
      if (!ART_ATTRS.has(name) || /url\(/i.test(attribute) || !validGeometryAttribute(name, attribute)) {
        throw new Error("Invalid drawing attribute");
      }
      node.setAttribute(name, attribute);
    }
    if (tag === "text") node.textContent = text ?? "";
    for (const child of kids) append(node, child);
    parent.append(node);
  }
  try {
    for (const shape of shapes) append(after, shape);
  } catch {
    return null;
  }

  const original = Array.from(svg.childNodes);
  const oldViewBox = svg.getAttribute("viewBox");
  const hadArtCls = svg.classList.contains("goodobsidian-art-svg");
  const stock = doc.createElementNS(SVG_NS, "g");
  stock.style.display = "none";
  stock.append(...original);
  svg.setAttribute("viewBox", "0 0 72 48");
  svg.classList.add("goodobsidian-art-svg");
  tile.setAttribute("data-repack-tile", "");
  svg.append(stock, after);
  return () => {
    tile.removeAttribute("data-repack-tile");
    if (!hadArtCls) svg.classList.remove("goodobsidian-art-svg");
    if (oldViewBox === null) svg.removeAttribute("viewBox");
    else svg.setAttribute("viewBox", oldViewBox);
    svg.replaceChildren(...original);
  };
}

function embedKeyOf(svg) {
  const label = svg.getAttribute("aria-label") || svg.parentElement?.querySelector("code")?.textContent || "";
  if (label.startsWith("![[Notebook]]")) return "embed:whole";
  if (label.startsWith("![[Notebook#page=")) return "embed:page";
  if (label.startsWith("![[Notebook#Region")) return "embed:region";
  if (label.startsWith("![[Notebook#id=hw-")) return "embed:sketch";
  if (label.startsWith("![](Notebook.notebook.md")) return "embed:markdown";
  return null;
}

function embedReplacement(svg, id) {
  const shapes = settingsArt[id];
  if (!Array.isArray(shapes) || !shapes.length) return null;
  const doc = svg.ownerDocument;
  const after = doc.createElementNS(SVG_NS, "g");
  after.setAttribute("data-repack-art", "");
  function append(parent, shape) {
    if (!shape || !ART_TAGS.has(shape.tag)) throw new Error("Unknown drawing shape");
    const { tag, cls, attrs = {}, text, kids = [] } = shape;
    const node = doc.createElementNS(SVG_NS, tag);
    if (cls) node.setAttribute("class", cls);
    for (const [name, value] of Object.entries(attrs)) {
      const attribute = String(value);
      if (!ART_ATTRS.has(name) || /url\(/i.test(attribute) || !validGeometryAttribute(name, attribute)) {
        throw new Error("Invalid drawing attribute");
      }
      node.setAttribute(name, attribute);
    }
    if (tag === "text") node.textContent = text ?? "";
    for (const child of kids) append(node, child);
    parent.append(node);
  }
  try {
    for (const shape of shapes) append(after, shape);
  } catch {
    return null;
  }
  const original = Array.from(svg.childNodes);
  const stock = doc.createElementNS(SVG_NS, "g");
  stock.style.display = "none";
  stock.append(...original);
  svg.append(stock, after);
  return () => {
    svg.replaceChildren(...original);
  };
}
