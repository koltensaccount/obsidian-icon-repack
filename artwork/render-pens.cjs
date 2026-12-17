// Regenerate the five transparent lighting maps after editing the SVG silhouettes.
// Only the PNGs are bundled. The paths under them still use live theme and ink colors.
const { chromium } = require("@playwright/test");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const inline = require("../inline-icons.json");

function illuminate({ svg, tool }) {
  const N = 480,
    Z = N / 24,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.scale(Z, Z);
  const out = ctx.createImageData(N, N),
    rgba = out.data;
  const shapes = Array.from(svg.matchAll(/<path d="([^"]+)"/g), (m) => m[1]);
  const clamp = (x) => Math.max(0, Math.min(1, x)),
    glow = (x, c, w) => Math.exp(-(((x - c) / w) ** 2)),
    ease = (a, b, x) => {
      const t = clamp((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    },
    mix = (a, b, v) => a + (b - a) * v;
  function random(a, b = 0) {
    let x = Math.imul(a, 1597334677) ^ Math.imul(b, 3812015801);
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296 - 0.5;
  }
  function noise(x) {
    const i = Math.floor(x);
    return mix(random(i), random(i + 1), ease(0, 1, x - i));
  }
  // Cross section of a satin-finish cylindrical grip under a large softbox.
  function grip(u) {
    return (
      0.26 * glow(u, -0.43, 0.34) +
      0.075 * glow(u, -0.54, 0.13) -
      0.26 * glow(u, 0.62, 0.42) -
      0.145 * glow(u, -1, 0.11) +
      0.132 * glow(u, 0.967, 0.064) -
      0.025
    );
  }
  // Light panels reflected in polished metal. Inflection near the grazing edge.
  function steel(u) {
    return (
      -0.14 +
      0.19 * glow(u, -0.75, 0.24) +
      0.65 * glow(u, -0.43, 0.147) +
      0.19 * glow(u, -0.28, 0.22) +
      0.18 * glow(u, 0.04, 0.16) -
      0.46 * glow(u, 0.51, 0.23) +
      0.44 * glow(u, 0.87, 0.117) -
      0.2 * glow(u, -1, 0.1)
    );
  }
  function paint(i, L, mask, matte = false) {
    const n = i * 4,
      s = L > 0;
    rgba[n] = s ? 255 : matte ? 104 : 5;
    rgba[n + 1] = s ? 255 : matte ? 46 : 12;
    rgba[n + 2] = s ? (matte ? 214 : 255) : matte ? 0 : 30;
    rgba[n + 3] = Math.round(255 * Math.min(0.94, Math.abs(L)) * mask);
  }
  for (const [idx, path] of shapes.entries()) {
    const nib = idx === shapes.length - 1;
    ctx.clearRect(0, 0, 24, 24);
    ctx.fill(new Path2D(path));
    const mask = ctx.getImageData(0, 0, N, N).data;
    for (let iy = 0; iy < N; iy++)
      for (let ix = 0; ix < N; ix++) {
        const i = iy * N + ix;
        if (!mask[4 * i + 3]) continue;
        const y = (iy + 0.5) / Z,
          x = (ix + 0.5) / Z - 12;
        let v = 0;
        if (idx === 0) {
          const u = x / (tool === 4 ? 5.6 : 4.8);
          v = grip(u) + 0.175 * glow(y, 1.88, 0.28) - 0.25 * ease(4.77, 5.44, y);
          // Brushed ferrule for the brush, rounded polymer for the marker.
          if (tool === 2) v = mix(v, steel(u), 0.52) + 0.115 * glow(y, 4.6, 0.1);
          if (tool === 4) v *= 0.65;
        } else if (!nib) {
          if (tool === 1) {
            const u = x / (4.8 - 0.25 * (y - 6.8));
            v =
              0.85 * steel(u) +
              0.12 * glow(y, 7.03, 0.21) -
              0.24 * glow(y, 11.77, 0.27) +
              0.1 * glow(y, 11.28, 0.14);
          } else {
            v =
              grip(x / (4.82 - 0.32 * (y - 6.8))) * 0.65 -
              0.19 * ease(8.8, 9.48, y) +
              0.11 * glow(y, 7.05, 0.26);
          }
        } else if (tool === 0) {
          // A shallow arch across the sheet. Reflections remain continuous past the punched opening.
          const z = (y - 6.8) / 15.1;
          const u = (x + 0.07 * (y - 12)) / (5.86 - 0.3 * z - 0.42 * ease(0.55, 1, z));
          v =
            0.54 * glow(u, -0.49, 0.155) +
            0.108 * glow(u, -0.54, 0.33) -
            0.19 * glow(u, -0.86, 0.135) -
            0.44 * glow(u, 0.45, 0.225) +
            0.18 * glow(u, 0.833, 0.132) -
            0.14 * glow(u, 0.99, 0.085);
          v += 0.05 - 0.19 * ease(13.8, 22, y) - 0.22 * glow(y, 6.76, 0.82) + 0.018 * noise(x * 25);
          const r = Math.hypot(x, y - 13.098);
          if (y < 14.5 || Math.abs(x) > 1.1)
            v += (glow(r, 1.61, 0.136) * 0.41 * (x + 0.35 * (y - 13.1))) / Math.max(1, r);
          v += ease(14.25, 14.6, y) * (0.45 * glow(x, 0.76, 0.115) - 0.24 * glow(x, -0.77, 0.125));
          v += ease(20, 21.9, y) * 0.24 * glow(Math.abs(x), 1, 0.21);
        } else if (tool === 1) {
          // Truncated cone ending at a separate polished ball in its socket.
          const u = x / (2.98 - 0.274 * (y - 13.55));
          v = 0.92 * steel(u) + 0.055 * noise(y * 16) - 0.16 * glow(y, 13.55, 0.48);
          v += 0.148 * glow(y, 14.04, 0.12);
          if (y > 19.99) {
            const dx = x / 1.14,
              dy = (y - 20.75) / 1.14;
            const ball =
              0.77 * glow(dx, -0.35, 0.29) * glow(dy, -0.24, 0.27) +
              0.2 * glow(dx, -0.27, 0.55) * glow(dy, -0.17, 0.6) -
              0.48 * glow(dx, 0.34, 0.78) * glow(dy, 0.44, 0.6) +
              0.19 * glow(Math.hypot(dx, dy), 0.9, 0.15);
            v = mix(v, ball, ease(20.07, 20.43, y)) - 0.54 * glow(y, 20.24 - 0.15 * x * x, 0.14);
          }
        } else if (tool === 2) {
          // Fibres follow the curving bundle, gathering at its point.
          const t = clamp((y - 6.8) / 15.1);
          const center = 12.06 + 2.65 * t - 4.81 * t * t;
          const w = Math.max(0.12, 4.32 * (1 - t) * (1 + 2.22 * t - 0.6 * t * t));
          const u = (x + 12 - center) / w;
          const strand = u + 0.12 * Math.sin(t * 4 + 0.2) + 0.05 * t * Math.sin(u * 4.3);
          const grain = 0.26 * noise(strand * 19) + 0.18 * noise(strand * 39) + 0.07 * noise(strand * 10);
          const band = glow(t, 0.38 + 0.13 * u, 0.19) * glow(u, -0.19, 0.65);
          v =
            0.2 * glow(u, -0.43, 0.44) -
            0.32 * glow(u, 0.68, 0.56) -
            0.09 * glow(u, -1, 0.24) +
            (0.28 + grain * 0.9) * band +
            grain * (0.55 + 0.3 * (1 - t)) -
            0.44 * ease(0.54, 1, t) -
            0.21 * glow(t, 0, 0.1);
          v += 0.068 * glow(u, 0.92, 0.088);
        } else if (tool === 3) {
          // Flatter steel, one broad window reflection. Ground end runs parallel to the writing edge.
          const u = x / 5.5,
            edge = 19.716 - 0.47468 * x - y;
          const win = u + 0.058 * (y - 12.1);
          v =
            0.33 * glow(win, -0.46, 0.335) +
            0.106 * glow(win, -0.63, 0.105) -
            0.276 * glow(win, 0.64, 0.373) +
            0.164 * glow(win, 1.02, 0.139) -
            0.13 * glow(y, 6.85, 0.72);
          v += 0.025 * noise(x * 24);
          const r = Math.hypot(x, y - 11.16);
          v += (glow(r, 1.26, 0.139) * 0.38 * (x + 0.26 * (y - 11.16))) / Math.max(1, r);
          v = mix(v, -0.4 + 0.25 * glow(x, -2.55, 2.15), 1 - ease(0.12, 0.99, edge));
          v += 0.36 * glow(edge, 0.98, 0.129) - 0.2 * glow(edge, 0.1, 0.14);
        } else {
          // Porous felt with a broad, flat, ink-saturated chisel face.
          const u = x / 4.15,
            edge = 20.31 - 0.3946 * x - y;
          const tooth =
            0.115 * random(ix, iy) +
            0.075 * random(Math.floor(ix * 0.48), Math.floor(iy * 0.48)) +
            0.045 * noise(x * 12 + 0.05 * y);
          v = 0.123 * glow(u, -0.55, 0.65) - 0.19 * ease(0.38, 1, u) - 0.15 * glow(y, 10.85, 1.25);
          v = mix(v, -0.34 - 0.055 * u + 0.073 * glow(edge, 0.9, 0.55), 1 - ease(1.45, 1.99, edge));
          v += 0.09 * glow(edge, 1.92, 0.22) + tooth;
        }
        paint(i, v, mask[i * 4 + 3] / 255, nib && tool === 4);
      }
  }

  ctx.putImageData(out, 0, 0);
  // Supersample the bristles and felt. Four pixels per CSS pixel at picker size.
  const map = document.createElement("canvas");
  map.width = map.height = 120;
  const brush = map.getContext("2d");
  brush.imageSmoothingQuality = "high";
  brush.drawImage(canvas, 0, 0, 120, 120);
  return map.toDataURL().split(",")[1];
}

async function render() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const names = ["fountain", "ball", "brush", "calligraphy", "highlighter"];
    for (const [tool, name] of names.entries()) {
      const svg = inline["pen-glyph:" + name].after;
      const encoded = await page.evaluate(illuminate, { svg, tool });
      writeFileSync(join(__dirname, "pen-materials", name + ".png"), Buffer.from(encoded, "base64"));
    }
  } finally {
    await browser.close();
  }
}
render().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
