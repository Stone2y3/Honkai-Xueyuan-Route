'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const W = 128;
const H = 128;
const OUT = path.resolve(__dirname, '..', 'assets', 'enemies');

const C = {
  ink: '#15243b',
  inkSoft: '#2a4059',
  steelDark: '#64798a',
  steel: '#b7c8cd',
  steelLight: '#edf4f1',
  white: '#f8fbf4',
  glass: '#213d58',
  glassLight: '#70d7e6',
  red: '#d65143',
  amber: '#f2ad4f',
  black: '#17202a',
  shadow: '#08243d',
};

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (width * 4 + 1);
    rows[at] = 0;
    rgba.copy(rows, at + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

class Canvas {
  constructor(width = W, height = H) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
  }

  pixel(x, y, color, alpha = 255) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || alpha <= 0) return;
    const at = (y * this.width + x) * 4;
    const [r, g, b] = rgb(color);
    const srcA = alpha / 255;
    const dstA = this.data[at + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (!outA) return;
    this.data[at] = Math.round((r * srcA + this.data[at] * dstA * (1 - srcA)) / outA);
    this.data[at + 1] = Math.round((g * srcA + this.data[at + 1] * dstA * (1 - srcA)) / outA);
    this.data[at + 2] = Math.round((b * srcA + this.data[at + 2] * dstA * (1 - srcA)) / outA);
    this.data[at + 3] = Math.round(outA * 255);
  }

  rect(x, y, w, h, color, alpha = 255) {
    for (let yy = Math.round(y); yy < Math.round(y + h); yy++) {
      for (let xx = Math.round(x); xx < Math.round(x + w); xx++) this.pixel(xx, yy, color, alpha);
    }
  }

  line(x0, y0, x1, y1, color, width = 1, alpha = 255) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const brush = Math.max(1, Math.round(width));
    const lo = -Math.floor((brush - 1) / 2);
    const hi = Math.ceil((brush - 1) / 2);
    while (true) {
      for (let oy = lo; oy <= hi; oy++) {
        for (let ox = lo; ox <= hi; ox++) this.pixel(x0 + ox, y0 + oy, color, alpha);
      }
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  ellipse(cx, cy, rx, ry, color, alpha = 255) {
    const rx2 = rx * rx;
    const ry2 = ry * ry;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if ((dx * dx) / rx2 + (dy * dy) / ry2 <= 1) this.pixel(x, y, color, alpha);
      }
    }
  }

  polygon(points, color, alpha = 255) {
    const minY = Math.max(0, Math.floor(Math.min(...points.map(p => p[1]))));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(...points.map(p => p[1]))));
    for (let y = minY; y <= maxY; y++) {
      const scanY = y + 0.5;
      const hits = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        if ((a[1] <= scanY && b[1] > scanY) || (b[1] <= scanY && a[1] > scanY)) {
          hits.push(a[0] + ((scanY - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      }
      hits.sort((a, b) => a - b);
      for (let i = 0; i < hits.length; i += 2) {
        const from = Math.ceil(hits[i] - 0.5);
        const to = Math.floor(hits[i + 1] - 0.5);
        for (let x = from; x <= to; x++) this.pixel(x, y, color, alpha);
      }
    }
  }

  blit(source, dx, dy) {
    for (let y = 0; y < source.height; y++) {
      for (let x = 0; x < source.width; x++) {
        const at = (y * source.width + x) * 4;
        const alpha = source.data[at + 3];
        if (!alpha) continue;
        const hex = `#${[source.data[at], source.data[at + 1], source.data[at + 2]]
          .map(v => v.toString(16).padStart(2, '0'))
          .join('')}`;
        this.pixel(dx + x, dy + y, hex, alpha);
      }
    }
  }
}

function mirrorY(points) {
  return points.map(([x, y]) => [x, H - y]);
}

function silhouette(canvas, shapes, color, shiftX = 0, shiftY = 0, alpha = 255) {
  for (const points of shapes) {
    canvas.polygon(points.map(([x, y]) => [x + shiftX, y + shiftY]), color, alpha);
  }
}

function outlineAndFill(canvas, outer, inner, shadow = true) {
  if (shadow) silhouette(canvas, outer, C.shadow, 2, 3, 82);
  silhouette(canvas, outer, C.ink);
  silhouette(canvas, inner, C.steel);
}

function aircraftCanvas(draw) {
  const canvas = new Canvas();
  draw(canvas);
  return canvas;
}

function f86() {
  return aircraftCanvas(c => {
    const body = [[31, 54], [42, 46], [91, 48], [111, 56], [117, 64], [110, 72], [91, 80], [42, 82], [31, 74]];
    const bodyIn = [[34, 57], [44, 50], [91, 52], [106, 58], [111, 64], [106, 70], [90, 76], [44, 78], [34, 71]];
    const wingTop = [[53, 53], [64, 15], [79, 16], [77, 57]];
    const wingTopIn = [[56, 52], [67, 20], [75, 21], [73, 54]];
    const wingBottom = mirrorY(wingTop);
    const wingBottomIn = mirrorY(wingTopIn);
    const stabTop = [[34, 53], [19, 48], [24, 41], [45, 49]];
    const stabBottom = mirrorY(stabTop);
    const fin = [[27, 61], [21, 56], [34, 56], [42, 63]];
    const outer = [body, wingTop, wingBottom, stabTop, stabBottom, fin];
    const inner = [bodyIn, wingTopIn, wingBottomIn, [[36, 53], [25, 49], [29, 45], [45, 51]],
      [[36, 75], [25, 79], [29, 83], [45, 77]], [[30, 61], [25, 58], [35, 58], [40, 64]]];
    outlineAndFill(c, outer, inner);

    c.ellipse(112, 64, 7, 6, C.steelDark);
    c.ellipse(113, 64, 5, 4, C.black);
    c.ellipse(113, 63, 3, 2, C.inkSoft);
    c.polygon([[100, 58], [109, 59], [108, 64], [99, 64]], C.steelLight);
    c.polygon([[99, 64], [108, 64], [109, 69], [100, 70]], C.steelDark);
    c.ellipse(70, 64, 14, 9, C.ink);
    c.polygon([[62, 62], [70, 57], [80, 59], [84, 64], [77, 68], [63, 66]], C.glass);
    c.polygon([[66, 62], [71, 59], [77, 60], [77, 63], [68, 64]], C.glassLight);
    c.line(76, 55, 91, 54, C.steelLight, 1);
    c.line(76, 73, 91, 75, C.inkSoft, 1);
    c.line(88, 62, 104, 63, C.steelLight, 1);
    c.line(88, 67, 103, 67, C.steelDark, 1);

    for (const y of [-1, 1]) {
      const wingBandA = [[64, 23], [69, 24], [63, 48], [58, 48]];
      const wingBandB = [[66, 18], [71, 19], [65, 42], [60, 42]];
      const bandA = y < 0 ? wingBandA : mirrorY(wingBandA);
      const bandB = y < 0 ? wingBandB : mirrorY(wingBandB);
      c.polygon(bandA, C.black);
      c.polygon(bandB, C.white);
    }
    c.rect(25, 61, 8, 4, C.red);
    c.line(35, 64, 61, 64, C.steelLight, 1);
    c.line(40, 66, 58, 66, C.steelDark, 1);
    c.line(30, 74, 22, 84, C.inkSoft, 1);
    c.line(31, 73, 17, 73, C.steelDark, 1);
    c.rect(32, 66, 2, 2, C.amber);
  });
}

function f84() {
  return aircraftCanvas(c => {
    const body = [[30, 55], [43, 49], [93, 49], [110, 57], [118, 64], [110, 71], [93, 79], [43, 79], [30, 73]];
    const bodyIn = [[34, 58], [45, 53], [92, 53], [106, 59], [112, 64], [106, 69], [92, 75], [45, 75], [34, 70]];
    const wingTop = [[54, 53], [58, 20], [75, 20], [77, 56]];
    const wingTopIn = [[58, 52], [62, 25], [71, 25], [72, 54]];
    const wingBottom = mirrorY(wingTop);
    const wingBottomIn = mirrorY(wingTopIn);
    const stabTop = [[34, 53], [20, 49], [22, 42], [44, 49]];
    const stabBottom = mirrorY(stabTop);
    const tailfin = [[27, 61], [20, 55], [35, 55], [43, 64]];
    const outer = [body, wingTop, wingBottom, stabTop, stabBottom, tailfin];
    const inner = [bodyIn, wingTopIn, wingBottomIn, [[35, 53], [25, 50], [27, 46], [44, 52]],
      [[35, 75], [25, 78], [27, 82], [44, 76]], [[30, 61], [24, 57], [35, 58], [41, 64]]];
    outlineAndFill(c, outer, inner);

    c.ellipse(61, 22, 8, 4, C.ink);
    c.ellipse(61, 22, 6, 3, C.steelLight);
    c.ellipse(61, 106, 8, 4, C.ink);
    c.ellipse(61, 106, 6, 3, C.steelLight);
    c.ellipse(112, 64, 7, 7, C.steelDark);
    c.ellipse(113, 64, 5, 5, C.ink);
    c.rect(111, 62, 3, 4, C.red);
    c.ellipse(73, 64, 16, 10, C.ink);
    c.ellipse(75, 63, 12, 7, C.glass);
    c.ellipse(77, 61, 7, 3, C.glassLight);
    c.polygon([[93, 59], [108, 61], [108, 66], [94, 68]], C.steelLight);
    c.line(93, 68, 109, 68, C.steelDark, 1);
    c.line(85, 55, 102, 55, C.steelLight, 1);
    c.line(86, 73, 101, 74, C.inkSoft, 1);
    c.rect(24, 62, 9, 4, C.amber);
    c.rect(42, 61, 3, 6, C.inkSoft);
    c.rect(46, 61, 3, 6, C.inkSoft);
    for (const y of [34, 42, 85, 94]) c.line(60, y, 69, y, C.steelLight, 1);
  });
}

function b29() {
  return aircraftCanvas(c => {
    const body = [[17, 56], [45, 50], [103, 50], [122, 57], [126, 64], [121, 71], [103, 78], [45, 78], [17, 72]];
    const bodyIn = [[21, 59], [47, 53], [103, 53], [118, 59], [121, 64], [117, 69], [102, 75], [47, 75], [21, 70]];
    const wingTop = [[50, 53], [58, 12], [72, 12], [75, 57]];
    const wingTopIn = [[54, 52], [61, 17], [68, 17], [71, 54]];
    const wingBottom = mirrorY(wingTop);
    const wingBottomIn = mirrorY(wingTopIn);
    const stabTop = [[19, 54], [5, 50], [8, 45], [27, 50]];
    const stabBottom = mirrorY(stabTop);
    const tailfin = [[19, 61], [12, 56], [24, 56], [32, 64]];
    const outer = [body, wingTop, wingBottom, stabTop, stabBottom, tailfin];
    const inner = [bodyIn, wingTopIn, wingBottomIn, [[21, 54], [9, 51], [11, 48], [27, 52]],
      [[21, 74], [9, 77], [11, 80], [27, 76]], [[21, 61], [15, 58], [25, 58], [30, 64]]];
    outlineAndFill(c, outer, inner);

    const nacelles = [
      [[57, 29], [68, 28], [69, 45], [58, 47]],
      [[76, 27], [87, 27], [87, 46], [76, 44]],
      [[57, 81], [68, 83], [69, 100], [58, 99]],
      [[76, 84], [87, 86], [87, 101], [76, 101]],
    ];
    for (const [index, nacelle] of nacelles.entries()) {
      c.polygon(nacelle, C.ink);
      const inset = nacelle.map(([x, y]) => [x + (index % 2 ? -1 : 1), y + (y > 64 ? -2 : 2)]);
      c.polygon(inset, C.steelDark);
      const [x, y] = nacelle[0];
      c.ellipse(x + (index % 2 ? 1 : 3), y + 2, 3, 2, C.black);
    }

    c.polygon([[103, 52], [122, 57], [126, 64], [121, 70], [104, 71]], C.ink);
    c.polygon([[107, 56], [120, 60], [122, 64], [119, 68], [108, 68], [103, 64]], C.glass);
    c.polygon([[111, 58], [119, 61], [119, 63], [111, 62]], C.glassLight);
    c.rect(89, 57, 11, 14, C.ink);
    c.ellipse(94, 64, 7, 7, C.red);
    c.ellipse(94, 64, 4, 4, C.white);
    c.ellipse(39, 64, 7, 7, C.inkSoft);
    c.ellipse(39, 64, 4, 4, C.black);
    c.ellipse(58, 64, 3, 3, C.inkSoft);
    c.ellipse(79, 64, 3, 3, C.inkSoft);
    c.ellipse(101, 64, 3, 3, C.inkSoft);
    c.ellipse(115, 64, 2, 2, C.amber);
    c.line(32, 58, 88, 58, C.steelLight, 1);
    c.line(31, 70, 88, 70, C.steelDark, 1);
    c.rect(15, 61, 9, 6, C.red);
    for (const y of [35, 92]) c.line(55, y, 90, y, C.white, 1);
  });
}

function preview(items) {
  const canvas = new Canvas(1152, 384);
  for (let y = 0; y < canvas.height; y++) {
    const a = y / canvas.height;
    const top = rgb('#bfe8f2');
    const bottom = rgb('#f5fbff');
    const color = `#${top.map((v, i) => Math.round(v * (1 - a) + bottom[i] * a).toString(16).padStart(2, '0')).join('')}`;
    canvas.rect(0, y, canvas.width, 1, color);
  }
  for (let x = 0; x < canvas.width; x += 64) canvas.line(x, 0, x, canvas.height, '#ffffff', 1, 72);
  for (let y = 0; y < canvas.height; y += 64) canvas.line(0, y, canvas.width, y, '#ffffff', 1, 72);
  for (const [index, image] of items.entries()) {
    const cx = 192 + index * 384;
    canvas.blit(image, cx - 64, 128);
    canvas.ellipse(cx, 284, 88 - index * 5, 16 + index * 2, '#1f5fd0', 20);
  }
  return canvas;
}

fs.mkdirSync(OUT, { recursive: true });
const assets = [
  ['f-86-sabre.png', f86()],
  ['f-84-thunderjet.png', f84()],
  ['b-29-superfortress.png', b29()],
];
for (const [name, canvas] of assets) {
  fs.writeFileSync(path.join(OUT, name), encodePng(canvas.width, canvas.height, canvas.data));
}
const sheet = preview(assets.map(([, canvas]) => canvas));
fs.writeFileSync(path.join(OUT, 'enemy-aircraft-preview.png'), encodePng(sheet.width, sheet.height, sheet.data));
console.log(`Generated ${assets.length} transparent enemy sprites and a preview in ${OUT}`);
