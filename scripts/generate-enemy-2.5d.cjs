'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const CELL = 256;
const DIRECTIONS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
const YAW = [0, Math.PI / 4, Math.PI / 2, Math.PI * 3 / 4, Math.PI, Math.PI * 5 / 4, Math.PI * 3 / 2, Math.PI * 7 / 4];
const PITCH_COS = 0.58;
const PITCH_SIN = 0.815;
const SCALE = 1.65;
const Z_SCALE = 1.8;
const OUT = path.resolve(__dirname, '..', 'assets', 'enemies-2.5d');

const C = {
  ink: '#17253b',
  inkSoft: '#2c4358',
  steelDark: '#435d6d',
  steelMid: '#78939f',
  steel: '#a2b5ba',
  steelLight: '#f1f5ef',
  glassDark: '#173247',
  glass: '#3d829f',
  glassLight: '#aee6e8',
  white: '#f8faf3',
  black: '#18212a',
  red: '#d65346',
  redDark: '#91352f',
  amber: '#f1ac4d',
  shadow: '#082940',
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

function pngChunk(type, data) {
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
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

class Canvas {
  constructor(width, height) {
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
    const lo = -Math.floor((width - 1) / 2);
    const hi = Math.ceil((width - 1) / 2);
    while (true) {
      for (let oy = lo; oy <= hi; oy++) {
        for (let ox = lo; ox <= hi; ox++) this.pixel(x0 + ox, y0 + oy, color, alpha);
      }
      if (x0 === x1 && y0 === y1) break;
      const e2 = err * 2;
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

  polygon(points, color, alpha = 255) {
    if (points.length < 3) return;
    const minY = Math.max(0, Math.floor(Math.min(...points.map(p => p[1]))));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(...points.map(p => p[1]))));
    for (let y = minY; y <= maxY; y++) {
      const sy = y + 0.5;
      const nodes = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) {
          nodes.push(a[0] + ((sy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      }
      nodes.sort((a, b) => a - b);
      for (let i = 0; i < nodes.length - 1; i += 2) {
        for (let x = Math.ceil(nodes[i] - 0.5); x <= Math.floor(nodes[i + 1] - 0.5); x++) {
          this.pixel(x, y, color, alpha);
        }
      }
    }
  }

  blit(source, dx, dy) {
    for (let y = 0; y < source.height; y++) {
      for (let x = 0; x < source.width; x++) {
        const at = (y * source.width + x) * 4;
        if (!source.data[at + 3]) continue;
        const hex = `#${[source.data[at], source.data[at + 1], source.data[at + 2]]
          .map(v => v.toString(16).padStart(2, '0'))
          .join('')}`;
        this.pixel(dx + x, dy + y, hex, source.data[at + 3]);
      }
    }
  }
}

function project(point, yaw) {
  const [x, y, z] = point;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const rx = x * c - y * s;
  const ry = x * s + y * c;
  return {
    x: CELL / 2 + rx * SCALE,
    y: CELL / 2 + (ry * PITCH_COS - z * PITCH_SIN * Z_SCALE) * SCALE,
    depth: ry * PITCH_SIN + z * PITCH_COS * Z_SCALE,
  };
}

function shade(hex, amount) {
  const [r, g, b] = rgb(hex);
  const apply = value => Math.max(0, Math.min(255, Math.round(value + amount)));
  return `#${[apply(r), apply(g), apply(b)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

function drawPoly(canvas, points, yaw, color, alpha = 255) {
  canvas.polygon(points.map(p => {
    const projected = project(p, yaw);
    return [projected.x, projected.y];
  }), color, alpha);
}

function outlinePoly(canvas, points, yaw, color = C.ink, width = 1, alpha = 255) {
  const projected = points.map(p => project(p, yaw));
  for (let i = 0; i < projected.length; i++) {
    const a = projected[i];
    const b = projected[(i + 1) % projected.length];
    canvas.line(a.x, a.y, b.x, b.y, color, width, alpha);
  }
}

function line3(canvas, from, to, yaw, color, width = 1, alpha = 255) {
  const a = project(from, yaw);
  const b = project(to, yaw);
  canvas.line(a.x, a.y, b.x, b.y, color, width, alpha);
}

function ellipse3(canvas, center, rx, ry, yaw, color, alpha = 255, segments = 24) {
  const points = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push([center[0] + Math.cos(a) * rx, center[1] + Math.sin(a) * ry, center[2]]);
  }
  drawPoly(canvas, points, yaw, color, alpha);
  return points;
}

function drawPart(canvas, part, yaw) {
  const [baseZ, thickness] = part.z;
  const sideColor = part.side || part.color;
  const faces = [];
  for (let i = 0; i < part.points.length; i++) {
    const a = part.points[i];
    const b = part.points[(i + 1) % part.points.length];
    const topA = [a[0], a[1], baseZ];
    const topB = [b[0], b[1], baseZ];
    const lowA = [a[0], a[1], baseZ - thickness];
    const lowB = [b[0], b[1], baseZ - thickness];
    const face = [topA, topB, lowB, lowA];
    const depth = face.reduce((sum, point) => sum + project(point, yaw).depth, 0) / 4;
    faces.push({ face, depth, color: i % 2 ? sideColor : shade(sideColor, -18) });
  }
  faces.sort((a, b) => a.depth - b.depth);
  for (const face of faces) drawPoly(canvas, face.face, yaw, face.color);
  drawPoly(canvas, part.points.map(([x, y]) => [x, y, baseZ]), yaw, part.color);
  if (part.outline !== false) outlinePoly(canvas, part.points.map(([x, y]) => [x, y, baseZ]), yaw, C.ink, 1);
}

function drawShadow(canvas, model, yaw) {
  const shapes = model.shadows || [model.body];
  for (const points of shapes) {
    drawPoly(canvas, points.map(([x, y]) => [x - 4, y + 8, -4]), yaw, C.shadow, 106);
  }
}

function render(model, yaw) {
  const canvas = new Canvas(CELL, CELL);
  drawShadow(canvas, model, yaw);
  for (const part of model.parts) drawPart(canvas, part, yaw);
  for (const canopy of model.canopies) {
    const points = ellipse3(canvas, [canopy.x, canopy.y, canopy.z], canopy.rx, canopy.ry, yaw, C.glassDark);
    outlinePoly(canvas, points, yaw, C.ink, 1);
    ellipse3(canvas, [canopy.x + canopy.rx * 0.15, canopy.y - canopy.ry * 0.12, canopy.z + 0.1],
      canopy.rx * 0.66, canopy.ry * 0.48, yaw, C.glass, 220);
    ellipse3(canvas, [canopy.x + canopy.rx * 0.34, canopy.y - canopy.ry * 0.25, canopy.z + 0.2],
      canopy.rx * 0.28, canopy.ry * 0.2, yaw, C.glassLight, 220);
  }
  for (const line of model.lines) {
    line3(canvas, line.from, line.to, yaw, line.color, line.width || 1, line.alpha ?? 255);
  }
  for (const dot of model.dots || []) {
    ellipse3(canvas, dot.at, dot.rx || 0.75, dot.ry || 0.75, yaw, dot.color || C.inkSoft, dot.alpha ?? 190, 8);
  }
  for (const ellipse of model.ellipses) {
    const points = ellipse3(canvas, ellipse.at, ellipse.rx, ellipse.ry, yaw, ellipse.color, ellipse.alpha ?? 255);
    if (ellipse.outline) outlinePoly(canvas, points, yaw, ellipse.outline, 1);
  }
  return canvas;
}

function f86Model() {
  const body = [[49, 0, 4.4], [41, -6, 4.4], [17, -8, 4.4], [-31, -7, 4.4],
    [-48, -3, 4.4], [-53, 0, 4.4], [-48, 3, 4.4], [-31, 7, 4.4],
    [17, 8, 4.4], [41, 6, 4.4]];
  const wingTop = [[14, 3, 2.2], [-3, 46, 2.2], [-22, 44, 2.2], [-29, 6, 2.2]];
  const wingBottom = wingTop.map(([x, y, z]) => [x, -y, z]);
  const stabTop = [[-34, 4, 2.6], [-48, 25, 2.6], [-57, 22, 2.6], [-47, 3, 2.6]];
  const stabBottom = stabTop.map(([x, y, z]) => [x, -y, z]);
  const parts = [
    { points: wingBottom, z: [2.2, 2.8], color: C.steelDark, side: C.inkSoft },
    { points: wingTop, z: [2.2, 2.8], color: C.steelMid, side: C.steelDark },
    { points: stabBottom, z: [2.6, 2.2], color: C.steelDark, side: C.inkSoft },
    { points: stabTop, z: [2.6, 2.2], color: C.steelMid, side: C.steelDark },
    { points: body, z: [4.4, 5.2], color: C.steelLight, side: C.steelDark },
    { points: [[22, -6, 4.45], [7, -7, 4.45], [-25, -6, 4.45], [-26, -2, 4.45], [8, -3, 4.45], [22, -3, 4.45]], z: [4.45, 0.1], color: C.white, outline: false },
    { points: [[23, 6, 4.45], [8, 7, 4.45], [-26, 6, 4.45], [-26, 3, 4.45], [9, 4, 4.45], [23, 3, 4.45]], z: [4.45, 0.1], color: C.steelMid, outline: false },
    { points: [[13, 4, 2.25], [-4, 45, 2.25], [-10, 43, 2.25], [7, 4, 2.25]], z: [2.25, 0.1], color: C.steelLight, outline: false },
    { points: [[13, -4, 2.25], [-4, -45, 2.25], [-10, -43, 2.25], [7, -4, 2.25]], z: [2.25, 0.1], color: C.steel, outline: false },
    { points: [[-53, 0, 8], [-40, -1.2, 10], [-34, 0, 9], [-38, 1, 4.5]], z: [8, 3.5], color: C.steelDark, side: C.inkSoft },
    { points: [[-8, 27, 2.4], [-17, 41, 2.4], [-22, 39, 2.4], [-13, 25, 2.4]], z: [2.4, 0.1], color: C.black, outline: false },
    { points: [[-1, 18, 2.4], [-10, 32, 2.4], [-14, 30, 2.4], [-5, 16, 2.4]], z: [2.4, 0.1], color: C.white, outline: false },
    { points: [[-8, -27, 2.4], [-17, -41, 2.4], [-22, -39, 2.4], [-13, -25, 2.4]], z: [2.4, 0.1], color: C.black, outline: false },
    { points: [[-1, -18, 2.4], [-10, -32, 2.4], [-14, -30, 2.4], [-5, -16, 2.4]], z: [2.4, 0.1], color: C.white, outline: false },
    { points: [[41, -4, 4.55], [48, -2, 4.55], [49, 0, 4.55], [41, 3, 4.55]], z: [4.55, 0.1], color: C.red, outline: false },
  ];
  const lines = [
    { from: [31, 0, 4.5], to: [-38, 0, 4.5], color: C.steelLight },
    { from: [15, -6, 4.5], to: [-35, -5, 4.5], color: C.steelDark },
    { from: [15, 6, 4.5], to: [-35, 5, 4.5], color: C.steelLight },
    { from: [-31, 0, 4.5], to: [-49, 0, 4.5], color: C.inkSoft },
    { from: [8, 9, 2.35], to: [-22, 40, 2.35], color: C.steelLight },
    { from: [8, -9, 2.35], to: [-22, -40, 2.35], color: C.steelLight },
    { from: [1, 18, 2.35], to: [-12, 34, 2.35], color: C.inkSoft },
    { from: [1, -18, 2.35], to: [-12, -34, 2.35], color: C.inkSoft },
  ];
  const dots = [];
  for (const y of [18, 24, 30, 36]) {
    dots.push({ at: [4 - y * 0.2, y, 2.4] }, { at: [4 - y * 0.2, -y, 2.4] });
  }
  return {
    body: body.map(([x, y]) => [x, y]),
    shadows: [body.map(([x, y]) => [x, y]), wingTop.map(([x, y]) => [x, y]), wingBottom.map(([x, y]) => [x, y])],
    parts,
    canopies: [{ x: 19, y: 0, z: 7.5, rx: 12, ry: 5.2 }],
    lines,
    dots,
    ellipses: [
      { at: [47, 0, 4.7], rx: 5, ry: 4.3, color: C.ink, outline: C.inkSoft },
      { at: [46.7, 0, 4.8], rx: 2.5, ry: 2.2, color: C.black },
      { at: [-50, 0, 4.6], rx: 3.4, ry: 2.8, color: C.amber },
    ],
  };
}

function f84Model() {
  const body = [[48, 0, 4.6], [40, -8, 4.6], [14, -9, 4.6], [-33, -8, 4.6],
    [-50, -4, 4.6], [-56, 0, 4.6], [-50, 4, 4.6], [-33, 8, 4.6],
    [14, 9, 4.6], [40, 8, 4.6]];
  const wingTop = [[17, 3, 2.3], [15, 47, 2.3], [-19, 47, 2.3], [-27, 5, 2.3]];
  const wingBottom = wingTop.map(([x, y, z]) => [x, -y, z]);
  const stabTop = [[-35, 4, 2.6], [-49, 26, 2.6], [-58, 23, 2.6], [-48, 3, 2.6]];
  const stabBottom = stabTop.map(([x, y, z]) => [x, -y, z]);
  const parts = [
    { points: wingBottom, z: [2.3, 3], color: C.steelDark, side: C.inkSoft },
    { points: wingTop, z: [2.3, 3], color: C.steelMid, side: C.steelDark },
    { points: stabBottom, z: [2.6, 2.2], color: C.steelDark, side: C.inkSoft },
    { points: stabTop, z: [2.6, 2.2], color: C.steelMid, side: C.steelDark },
    { points: body, z: [4.6, 5.6], color: C.steelLight, side: C.steelDark },
    { points: [[24, -7, 4.65], [8, -8, 4.65], [-28, -7, 4.65], [-28, -3, 4.65], [9, -4, 4.65], [24, -3, 4.65]], z: [4.65, 0.1], color: C.white, outline: false },
    { points: [[24, 7, 4.65], [8, 8, 4.65], [-28, 7, 4.65], [-28, 4, 4.65], [9, 5, 4.65], [24, 4, 4.65]], z: [4.65, 0.1], color: C.steelMid, outline: false },
    { points: [[16, 4, 2.35], [14, 45, 2.35], [7, 45, 2.35], [8, 4, 2.35]], z: [2.35, 0.1], color: C.steelLight, outline: false },
    { points: [[16, -4, 2.35], [14, -45, 2.35], [7, -45, 2.35], [8, -4, 2.35]], z: [2.35, 0.1], color: C.steel, outline: false },
    { points: [[-56, 0, 7.8], [-42, -1, 9.5], [-34, 0, 8.6], [-39, 1, 4.7]], z: [7.8, 3.2], color: C.steelDark, side: C.inkSoft },
    { points: [[40, -5, 4.75], [47, -2, 4.75], [48, 0, 4.75], [40, 4, 4.75]], z: [4.75, 0.1], color: C.red, outline: false },
  ];
  const tankTop = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    tankTop.push([12 + Math.cos(a) * 13, 49 + Math.sin(a) * 4.5, 3.2]);
  }
  const tankBottom = tankTop.map(([x, y, z]) => [x, -y, z]);
  parts.push(
    { points: tankBottom, z: [3.2, 3.4], color: C.steelDark, side: C.inkSoft },
    { points: tankTop, z: [3.2, 3.4], color: C.steelLight, side: C.steelDark },
  );
  const lines = [
    { from: [30, 0, 4.7], to: [-40, 0, 4.7], color: C.steelLight },
    { from: [12, -7, 4.7], to: [-35, -6, 4.7], color: C.steelDark },
    { from: [12, 7, 4.7], to: [-35, 6, 4.7], color: C.steelLight },
    { from: [13, 10, 2.4], to: [-18, 43, 2.4], color: C.steelLight },
    { from: [13, -10, 2.4], to: [-18, -43, 2.4], color: C.steelLight },
    { from: [-24, 44, 2.4], to: [-24, -44, 2.4], color: C.inkSoft, alpha: 150 },
  ];
  const dots = [];
  for (const y of [18, 25, 32, 39]) {
    dots.push({ at: [8, y, 2.45] }, { at: [8, -y, 2.45] });
  }
  return {
    body: body.map(([x, y]) => [x, y]),
    shadows: [body.map(([x, y]) => [x, y]), wingTop.map(([x, y]) => [x, y]), wingBottom.map(([x, y]) => [x, y])],
    parts,
    canopies: [{ x: 20, y: 0, z: 8.2, rx: 14, ry: 5.8 }],
    lines,
    dots,
    ellipses: [
      { at: [47, 0, 4.9], rx: 5.3, ry: 4.7, color: C.ink, outline: C.inkSoft },
      { at: [47, 0, 5], rx: 2.8, ry: 2.5, color: C.redDark },
      { at: [-53, 0, 4.8], rx: 3.8, ry: 3.1, color: C.amber },
    ],
  };
}

function b29Model() {
  const body = [[51, 0, 6], [40, -7, 6], [12, -9, 6], [-36, -8, 6],
    [-54, -4, 6], [-60, 0, 6], [-54, 4, 6], [-36, 8, 6],
    [12, 9, 6], [40, 7, 6]];
  const wingTop = [[21, 3, 2.5], [27, 60, 2.5], [-17, 60, 2.5], [-32, 5, 2.5]];
  const wingBottom = wingTop.map(([x, y, z]) => [x, -y, z]);
  const stabTop = [[-39, 4, 2.8], [-57, 31, 2.8], [-71, 27, 2.8], [-55, 3, 2.8]];
  const stabBottom = stabTop.map(([x, y, z]) => [x, -y, z]);
  const parts = [
    { points: wingBottom, z: [2.5, 3.2], color: C.steelDark, side: C.inkSoft },
    { points: wingTop, z: [2.5, 3.2], color: C.steelMid, side: C.steelDark },
    { points: stabBottom, z: [2.8, 2.4], color: C.steelDark, side: C.inkSoft },
    { points: stabTop, z: [2.8, 2.4], color: C.steelMid, side: C.steelDark },
    { points: body, z: [6, 6.8], color: C.steelLight, side: C.steelDark },
    { points: [[28, -7, 6.05], [12, -8, 6.05], [-35, -7, 6.05], [-36, -3, 6.05], [13, -4, 6.05], [28, -3, 6.05]], z: [6.05, 0.1], color: C.white, outline: false },
    { points: [[28, 7, 6.05], [12, 8, 6.05], [-35, 7, 6.05], [-36, 4, 6.05], [13, 5, 6.05], [28, 4, 6.05]], z: [6.05, 0.1], color: C.steelMid, outline: false },
    { points: [[19, 4, 2.55], [25, 57, 2.55], [14, 57, 2.55], [10, 4, 2.55]], z: [2.55, 0.1], color: C.steelLight, outline: false },
    { points: [[19, -4, 2.55], [25, -57, 2.55], [14, -57, 2.55], [10, -4, 2.55]], z: [2.55, 0.1], color: C.steel, outline: false },
  ];
  const nacelles = [
    [[30, 27, 3.5], [12, 27, 3.5], [-14, 27, 3.5], [-20, 27, 3.5], [-20, 32, 3.5], [-14, 32, 3.5], [12, 32, 3.5], [30, 32, 3.5]],
    [[33, 43, 3.5], [15, 43, 3.5], [-10, 43, 3.5], [-16, 43, 3.5], [-16, 48, 3.5], [-10, 48, 3.5], [15, 48, 3.5], [33, 48, 3.5]],
  ];
  for (const nacelle of nacelles) {
    parts.push({ points: nacelle, z: [3.5, 4.8], color: C.steelLight, side: C.steelDark });
    parts.push({ points: nacelle.map(([x, y, z]) => [x, -y, z]), z: [3.5, 4.8], color: C.steelMid, side: C.steelDark });
  }
  parts.push(
    { points: [[-55, 0, 5.8], [-68, 0, 5.8], [-58, 0, 15], [-48, 0, 13]], z: [5.8, 4], color: C.steelDark, side: C.steelDark },
    { points: [[-59, 0, 13.5], [-48, 0, 12.2], [-54, 0, 8], [-61, 0, 9]], z: [13.5, 1.5], color: C.red, side: C.redDark, outline: false },
  );
  const lines = [
    { from: [34, 0, 6.1], to: [-46, 0, 6.1], color: C.steelLight },
    { from: [20, -7, 6.1], to: [-42, -6, 6.1], color: C.steelDark },
    { from: [20, 7, 6.1], to: [-42, 6, 6.1], color: C.steelLight },
    { from: [14, 7, 2.6], to: [-17, 57, 2.6], color: C.steelLight },
    { from: [14, -7, 2.6], to: [-17, -57, 2.6], color: C.steelLight },
    { from: [9, 26, 4], to: [-18, 26, 4], color: C.inkSoft },
    { from: [9, 31, 4], to: [-18, 31, 4], color: C.inkSoft },
    { from: [9, 43, 4], to: [-14, 43, 4], color: C.inkSoft },
    { from: [9, 48, 4], to: [-14, 48, 4], color: C.inkSoft },
  ];
  const dots = [];
  for (const y of [15, 22, 50, 56]) {
    dots.push({ at: [-2 + Math.abs(y) * 0.12, y, 2.65] }, { at: [-2 + Math.abs(y) * 0.12, -y, 2.65] });
  }
  return {
    body: body.map(([x, y]) => [x, y]),
    shadows: [body.map(([x, y]) => [x, y]), wingTop.map(([x, y]) => [x, y]), wingBottom.map(([x, y]) => [x, y])],
    parts,
    canopies: [{ x: 27, y: 0, z: 10.5, rx: 15, ry: 6.5 }],
    lines,
    dots,
    ellipses: [
      { at: [53, 0, 6.5], rx: 7.2, ry: 5.8, color: C.glassDark, outline: C.ink },
      { at: [54, -0.6, 6.7], rx: 4.7, ry: 3.4, color: C.glass },
      { at: [55, -1, 6.9], rx: 2.2, ry: 1.5, color: C.glassLight },
      { at: [28, 29.5, 4], rx: 3.7, ry: 3.2, color: C.black },
      { at: [28, -29.5, 4], rx: 3.7, ry: 3.2, color: C.black },
      { at: [31, 45.5, 4], rx: 3.3, ry: 2.9, color: C.black },
      { at: [31, -45.5, 4], rx: 3.3, ry: 2.9, color: C.black },
      { at: [-58, 0, 6.3], rx: 3, ry: 2.5, color: C.amber },
    ],
  };
}

function makeSheet(model) {
  const canvas = new Canvas(CELL * DIRECTIONS.length, CELL);
  for (const [index, yaw] of YAW.entries()) canvas.blit(render(model, yaw), index * CELL, 0);
  return canvas;
}

function makePreview(models) {
  const width = CELL * DIRECTIONS.length;
  const height = CELL * models.length;
  const canvas = new Canvas(width, height);
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const top = rgb('#bce8f2');
    const bottom = rgb('#f6fbff');
    const color = `#${top.map((v, i) => Math.round(v * (1 - t) + bottom[i] * t).toString(16).padStart(2, '0')).join('')}`;
    canvas.rect(0, y, width, 1, color);
  }
  for (let x = 0; x < width; x += CELL) canvas.line(x, 0, x, height, C.white, 1, 72);
  for (let y = 0; y < height; y += CELL) canvas.line(0, y, width, y, C.white, 1, 72);
  for (const [row, model] of models.entries()) {
    for (const [column, yaw] of YAW.entries()) {
      canvas.blit(render(model, yaw), column * CELL, row * CELL);
    }
  }
  return canvas;
}

if (require.main === module) {
  fs.mkdirSync(OUT, { recursive: true });
  const models = [
    ['f-86-sabre-8dir.png', f86Model()],
    ['f-84-thunderjet-8dir.png', f84Model()],
    ['b-29-superfortress-8dir.png', b29Model()],
  ];
  for (const [name, model] of models) {
    const sheet = makeSheet(model);
    fs.writeFileSync(path.join(OUT, name), encodePng(sheet.width, sheet.height, sheet.data));
  }
  const preview = makePreview(models.map(([, model]) => model));
  fs.writeFileSync(path.join(OUT, 'enemy-aircraft-2.5d-preview.png'), encodePng(preview.width, preview.height, preview.data));
  console.log(`Generated ${models.length} eight-direction 2.5D sprite sheets in ${OUT}`);
}

module.exports = {
  Canvas,
  C,
  CELL,
  DIRECTIONS,
  YAW,
  encodePng,
  project,
  render,
  drawPart,
  drawPoly,
  outlinePoly,
  line3,
  ellipse3,
};
