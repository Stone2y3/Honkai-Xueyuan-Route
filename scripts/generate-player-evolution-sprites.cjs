'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  Canvas,
  C,
  CELL,
  DIRECTIONS,
  YAW,
  encodePng,
  project,
  render,
  line3,
  ellipse3,
} = require('./generate-enemy-2.5d.cjs');

const OUT = path.resolve(__dirname, '..', 'assets', 'player-evolution');
const FORMATION_W = 384;
const FORMATION_H = 256;

const P = {
  silverShadow: '#728894',
  silverDark: '#9cacb1',
  silver: '#d7dedb',
  silverLight: '#f3f4ea',
  red: '#c53f38',
  redDark: '#7e2928',
  graphite: '#26313b',
  graphiteMid: '#43515a',
  graphiteLight: '#71818a',
  glass: '#31598a',
  glassLight: '#9edce3',
  amber: '#efaa50',
};

function star(cx, cy, outer, inner, z) {
  const points = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 ? inner : outer;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, z]);
  }
  return points;
}

function wingMirror(points) {
  return points.map(([x, y, z]) => [x, -y, z]);
}

function beijingOneModel() {
  const body = [
    [64, 0, 6.4], [57, -6, 6.4], [42, -10, 6.4], [18, -11.5, 6.4],
    [-42, -10, 6.4], [-58, -6.5, 6.4], [-65, 0, 6.4], [-58, 6.5, 6.4],
    [-42, 10, 6.4], [18, 11.5, 6.4], [42, 10, 6.4], [57, 6, 6.4],
  ];
  const wingTop = [[24, 7, 2.5], [12, 70, 2.5], [-17, 70, 2.5], [-31, 8, 2.5]];
  const wingBottom = wingMirror(wingTop);
  const stabTop = [[-43, 5, 3.1], [-56, 32, 3.1], [-69, 29, 3.1], [-60, 4, 3.1]];
  const stabBottom = wingMirror(stabTop);
  const engineTop = [[34, 25, 4.2], [34, 43, 4.2], [17, 43, 4.2], [12, 34, 4.2], [17, 25, 4.2]];
  const engineBottom = wingMirror(engineTop);

  const parts = [
    { points: wingBottom, z: [2.5, 3.4], color: P.silverDark, side: P.silverShadow },
    { points: wingTop, z: [2.5, 3.4], color: P.silver, side: P.silverShadow },
    { points: stabBottom, z: [3.1, 2.2], color: P.silverDark, side: P.silverShadow },
    { points: stabTop, z: [3.1, 2.2], color: P.silver, side: P.silverShadow },
    { points: body, z: [6.4, 6.2], color: P.silver, side: P.silverShadow },
    { points: engineBottom, z: [4.2, 5.2], color: P.silverDark, side: P.silverShadow },
    { points: engineTop, z: [4.2, 5.2], color: P.silverLight, side: P.silverShadow },
    { points: [[-65, 0, 7], [-76, 0, 7], [-69, 0, 21], [-54, 0, 18]], z: [7, 5], color: P.silver, side: P.silverShadow },
    { points: [[32, -10, 6.5], [16, -11, 6.5], [-39, -9.5, 6.5], [-41, -5.5, 6.5], [17, -5.8, 6.5], [32, -5.5, 6.5]], z: [6.5, 0.1], color: C.steelDark, outline: false },
    { points: [[32, 10, 6.5], [16, 11, 6.5], [-39, 9.5, 6.5], [-41, 5.5, 6.5], [17, 5.8, 6.5], [32, 5.5, 6.5]], z: [6.5, 0.1], color: C.steelMid, outline: false },
    { points: star(-4, 45, 6, 2.5, 2.6), z: [2.6, 0.1], color: P.red, outline: false },
    { points: star(-4, -45, 6, 2.5, 2.6), z: [2.6, 0.1], color: P.red, outline: false },
    { points: star(-3, 0, 5.2, 2.2, 6.55), z: [6.55, 0.1], color: P.red, outline: false },
    { points: [[51, -6, 6.55], [58, -3, 6.55], [60, 0, 6.55], [58, 3, 6.55], [51, 6, 6.55]], z: [6.55, 0.1], color: P.red, outline: false },
  ];

  const lines = [
    { from: [47, 0, 6.55], to: [-47, 0, 6.55], color: P.silverLight },
    { from: [36, -7, 6.55], to: [-47, -6, 6.55], color: P.silverShadow },
    { from: [36, 7, 6.55], to: [-47, 6, 6.55], color: P.silverLight },
    { from: [20, 9, 2.6], to: [-18, 66, 2.6], color: P.silverLight },
    { from: [20, -9, 2.6], to: [-18, -66, 2.6], color: P.silverLight },
    { from: [31, 28, 4.3], to: [31, 40, 4.3], color: C.inkSoft },
    { from: [31, -28, 4.3], to: [31, -40, 4.3], color: C.inkSoft },
  ];

  const dots = [];
  for (const x of [-37, -28, -19, -10, -1, 8, 17]) {
    dots.push({ at: [x, 9.2, 6.6] }, { at: [x, -9.2, 6.6] });
  }

  return {
    body: body.map(([x, y]) => [x, y]),
    shadows: [body.map(([x, y]) => [x, y]), wingTop.map(([x, y]) => [x, y]), wingBottom.map(([x, y]) => [x, y])],
    parts,
    canopies: [{ x: 43, y: 0, z: 9.2, rx: 11, ry: 5.2 }],
    lines,
    dots,
    ellipses: [
      { at: [39, 34, 4.7], rx: 8.5, ry: 7.2, color: C.ink, outline: C.inkSoft },
      { at: [40, 34, 4.8], rx: 4.8, ry: 4, color: P.silverDark },
      { at: [39, -34, 4.7], rx: 8.5, ry: 7.2, color: C.ink, outline: C.inkSoft },
      { at: [40, -34, 4.8], rx: 4.8, ry: 4, color: P.silverDark },
      { at: [42, 34, 6.4], rx: 1.4, ry: 10, color: P.silverLight, alpha: 120 },
      { at: [42, -34, 6.4], rx: 1.4, ry: 10, color: P.silverLight, alpha: 120 },
    ],
  };
}

function beijingFiveModel() {
  const body = [
    [58, 0, 5.2], [50, -6, 5.2], [35, -8, 5.2], [8, -9, 5.2],
    [-42, -8.5, 5.2], [-60, -5, 5.2], [-67, 0, 5.2], [-60, 5, 5.2],
    [-42, 8.5, 5.2], [8, 9, 5.2], [35, 8, 5.2], [50, 6, 5.2],
  ];
  const lowerWing = [[26, 5, 2.7], [18, 68, 2.7], [-22, 68, 2.7], [-35, 6, 2.7]];
  const upperWing = [[31, 5, 12.4], [24, 62, 12.4], [-17, 62, 12.4], [-29, 6, 12.4]];
  const stab = [[-46, 5, 3.3], [-60, 30, 3.3], [-72, 27, 3.3], [-61, 4, 3.3]];
  const parts = [
    { points: wingMirror(lowerWing), z: [2.7, 3], color: P.graphiteMid, side: C.ink },
    { points: lowerWing, z: [2.7, 3], color: P.graphite, side: C.ink },
    { points: wingMirror(stab), z: [3.3, 2.1], color: P.graphiteMid, side: C.ink },
    { points: stab, z: [3.3, 2.1], color: P.graphite, side: C.ink },
    { points: body, z: [5.2, 5.8], color: P.graphite, side: C.ink },
    { points: wingMirror(upperWing), z: [12.4, 2.2], color: P.graphiteLight, side: C.inkSoft },
    { points: upperWing, z: [12.4, 2.2], color: P.graphiteMid, side: C.inkSoft },
    { points: [[-67, 0, 6], [-76, 0, 6], [-70, 0, 19], [-57, 0, 17]], z: [6, 4], color: P.graphiteMid, side: C.ink },
    { points: star(-2, 44, 5.4, 2.2, 12.5), z: [12.5, 0.1], color: P.red, outline: false },
    { points: star(-2, -44, 5.4, 2.2, 12.5), z: [12.5, 0.1], color: P.red, outline: false },
    { points: [[52, -5, 5.3], [58, -2.5, 5.3], [59, 0, 5.3], [58, 2.5, 5.3], [52, 5, 5.3]], z: [5.3, 0.1], color: P.red, outline: false },
  ];
  const lines = [
    { from: [45, 0, 5.35], to: [-48, 0, 5.35], color: P.graphiteLight },
    { from: [34, 6, 5.35], to: [-45, 6, 5.35], color: P.graphiteLight },
    { from: [34, -6, 5.35], to: [-45, -6, 5.35], color: C.inkSoft },
    { from: [25, 9, 2.8], to: [-23, 64, 2.8], color: P.graphiteLight },
    { from: [25, -9, 2.8], to: [-23, -64, 2.8], color: P.graphiteLight },
    { from: [29, 9, 12.5], to: [-17, 58, 12.5], color: P.graphiteLight },
    { from: [29, -9, 12.5], to: [-17, -58, 12.5], color: P.graphiteLight },
  ];
  for (const y of [-57, -39, 39, 57]) {
    lines.push(
      { from: [10, y, 4], to: [18, y, 12], color: C.inkSoft, width: 1 },
      { from: [-12, y, 4], to: [-4, y, 12], color: C.inkSoft, width: 1 },
    );
  }
  lines.push(
    { from: [2, 0, 10], to: [7, 0, 17], color: P.graphiteLight },
  );
  return {
    body: body.map(([x, y]) => [x, y]),
    shadows: [body.map(([x, y]) => [x, y]), lowerWing.map(([x, y]) => [x, y]), upperWing.map(([x, y]) => [x, y])],
    parts,
    canopies: [{ x: 37, y: 0, z: 7.8, rx: 9, ry: 4.6 }],
    lines,
    dots: [],
    ellipses: [
      { at: [42, 0, 5.7], rx: 7, ry: 6.2, color: C.ink, outline: C.inkSoft },
      { at: [43, 0, 5.8], rx: 4, ry: 3.6, color: P.graphiteMid },
      { at: [45, 0, 7.3], rx: 1.7, ry: 10, color: P.graphiteLight, alpha: 130 },
      { at: [-63, 0, 6.2], rx: 2.8, ry: 2.2, color: P.amber },
    ],
  };
}

function sheetFor(model) {
  const canvas = new Canvas(CELL * YAW.length, CELL);
  for (const [index, yaw] of YAW.entries()) canvas.blit(render(model, yaw), index * CELL, 0);
  return canvas;
}

function formationSheet(main, wingman, count) {
  const canvas = new Canvas(FORMATION_W * YAW.length, FORMATION_H);
  const offsets = count === 1 ? [[-58, -52]] : [[-58, -55], [-58, 55]];
  for (const [frame, yaw] of YAW.entries()) {
    const ox = frame * FORMATION_W;
    for (const [dx, dy] of offsets) {
      const at = project([dx, dy, 0], yaw);
      const left = ox + FORMATION_W / 2 + (at.x - CELL / 2) - CELL / 2;
      const top = FORMATION_H / 2 + (at.y - CELL / 2) - CELL / 2;
      canvas.blit(render(wingman, yaw), left, top);
    }
    canvas.blit(render(main, yaw), ox + FORMATION_W / 2 - CELL / 2, 0);
  }
  return canvas;
}

function preview(rows) {
  const width = FORMATION_W * YAW.length;
  const height = FORMATION_H * rows.length;
  const canvas = new Canvas(width, height);
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const top = [186, 232, 242];
    const bottom = [247, 251, 255];
    const color = `#${top.map((v, i) => Math.round(v * (1 - t) + bottom[i] * t).toString(16).padStart(2, '0')).join('')}`;
    canvas.rect(0, y, width, 1, color);
  }
  for (let x = 0; x < width; x += FORMATION_W) canvas.line(x, 0, x, height, '#ffffff', 1, 80);
  for (let y = 0; y < height; y += FORMATION_H) canvas.line(0, y, width, y, '#ffffff', 1, 80);
  for (const [row, image] of rows.entries()) canvas.blit(image, 0, row * FORMATION_H);
  return canvas;
}

function convertSingleToFormation(sheet) {
  const canvas = new Canvas(FORMATION_W * YAW.length, FORMATION_H);
  for (let i = 0; i < YAW.length; i++) {
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const at = (y * sheet.width + i * CELL + x) * 4;
        const alpha = sheet.data[at + 3];
        if (!alpha) continue;
        const color = `#${[sheet.data[at], sheet.data[at + 1], sheet.data[at + 2]]
          .map(v => v.toString(16).padStart(2, '0'))
          .join('')}`;
        canvas.pixel(i * FORMATION_W + FORMATION_W / 2 - CELL / 2 + x, y, color, alpha);
      }
    }
  }
  return canvas;
}

fs.mkdirSync(OUT, { recursive: true });
const main = beijingOneModel();
const wingman = beijingFiveModel();
const mainSheet = sheetFor(main);
const wingmanSheet = sheetFor(wingman);
const lv2 = convertSingleToFormation(mainSheet);
const lv3 = formationSheet(main, wingman, 1);
const lv4 = formationSheet(main, wingman, 2);

fs.writeFileSync(path.join(OUT, 'lv2-beijing1-8dir.png'), encodePng(mainSheet.width, mainSheet.height, mainSheet.data));
fs.writeFileSync(path.join(OUT, 'beijing5-wingman-8dir.png'), encodePng(wingmanSheet.width, wingmanSheet.height, wingmanSheet.data));
fs.writeFileSync(path.join(OUT, 'lv2-beijing1-formation-8dir.png'), encodePng(lv2.width, lv2.height, lv2.data));
fs.writeFileSync(path.join(OUT, 'lv3-beijing1-one-wingman-8dir.png'), encodePng(lv3.width, lv3.height, lv3.data));
fs.writeFileSync(path.join(OUT, 'lv4-beijing1-two-wingmen-8dir.png'), encodePng(lv4.width, lv4.height, lv4.data));
const comparison = preview([lv2, lv3, lv4]);
fs.writeFileSync(path.join(OUT, 'player-evolution-2.5d-preview.png'), encodePng(comparison.width, comparison.height, comparison.data));
console.log(`Generated player evolution sheets in ${OUT}`);
