// 架空世界のドット地図を国家定義（中心・大きさ・大陸）から決定的に生成する。
// 陸地＝各国中心の周りのノイズつきの塊の和集合（同じ大陸の近い国は「橋」でつなぐ）、
// 国境＝大きさで重みづけした最寄りの国（重みつきボロノイ）。外部の地図データは使わない。
import { COUNTRY_DEFS } from '../../../engine/wx';
import type { CountryId } from '../../../engine/wx/types';

export const MW = 240, MH = 134;            // セル数
export const VW = 1000, VH = 560;           // 国家定義の座標系
export const CW = VW / MW, CH = VH / MH;    // 1セルの大きさ（定義座標）

export interface WorldMapData {
  ids: CountryId[];
  /** セルの所有国（-1＝海） */
  owner: Int8Array;
  /** 国ごとのセル番号 */
  cells: number[][];
  /** 表示用の重心（定義座標） */
  centroid: { x: number; y: number }[];
  /** 隣接する国（国境を接する） */
  adj: Set<number>[];
  /** 政治地図の塗り分け番号（隣国と重ならない） */
  colorIdx: number[];
}

function hash2(x: number, y: number, seed: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number) {
  return vnoise(x / 46, y / 46, 11) * 0.55 + vnoise(x / 19, y / 19, 23) * 0.3 + vnoise(x / 8, y / 8, 37) * 0.15;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function generate(): WorldMapData {
  const defs = COUNTRY_DEFS;
  const n = defs.length;
  const ids = defs.map((d) => d.id);
  const R = defs.map((d) => (d.map.cont === 'insula' ? d.map.r * 1.05 + 7 : d.map.r * 1.2 + 9));
  // 島国は細長く（向きは国ごとに決める）
  const rot = defs.map((d, i) => (d.map.cont === 'insula' ? (hash2(i, 7, 99) - 0.5) * 2.2 + (d.id === 'mizuho' ? -0.9 : 0) : 0));
  const stretch = defs.map((d) => (d.map.cont === 'insula' ? [1.55, 0.62] : [1.12, 0.92]));
  // 同じ大陸の近い国同士をつなぐ橋
  const bridges: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = defs[i].map, b = defs[j].map;
    if (a.cont !== b.cont || a.cont === 'insula') continue;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d < (R[i] + R[j]) * 1.3) bridges.push([i, j, Math.min(R[i], R[j]) * 0.8]);
  }
  const owner = new Int8Array(MW * MH).fill(-1);
  const nd = new Float32Array(n);
  for (let cy = 0; cy < MH; cy++) for (let cx = 0; cx < MW; cx++) {
    const px0 = (cx + 0.5) * CW, py0 = (cy + 0.5) * CH;
    // 座標をノイズでゆがめて海岸線を入り組ませる
    const px = px0 + (vnoise(px0 / 34, py0 / 34, 51) - 0.5) * 34, py = py0 + (vnoise(px0 / 34, py0 / 34, 63) - 0.5) * 30;
    const nz = (fbm(px0, py0) - 0.5) * 0.95;
    let best = -1, bestW = Infinity, land = false;
    for (let i = 0; i < n; i++) {
      const m = defs[i].map;
      let dx = px - m.x, dy = py - m.y;
      if (rot[i]) { const c = Math.cos(rot[i]), s = Math.sin(rot[i]); const x2 = dx * c + dy * s, y2 = -dx * s + dy * c; dx = x2; dy = y2; }
      const dn = Math.hypot(dx / stretch[i][0], dy / stretch[i][1]) / R[i];
      nd[i] = dn;
      if (dn - nz < 1) { land = true; if (dn < bestW) { bestW = dn; best = i; } }
    }
    if (!land) {
      for (const [i, j, w] of bridges) {
        const a = defs[i].map, b = defs[j].map;
        if (segDist(px, py, a.x, a.y, b.x, b.y) / w - nz * 0.8 < 1) {
          land = true;
          const k = nd[i] < nd[j] ? i : j;
          if (nd[k] < bestW) { bestW = nd[k]; best = k; }
        }
      }
    }
    // 島国のまわりは海峡にする（大陸側の陸地を削る）
    if (land && defs[best].map.cont !== 'insula') {
      for (let i = 0; i < n; i++) if (defs[i].map.cont === 'insula' && nd[i] < 1.22) { land = false; break; }
    }
    // 小さな島々
    if (!land && vnoise(px0 / 5, py0 / 5, 77) > 0.915) {
      let k = -1, kd = Infinity;
      for (let i = 0; i < n; i++) if (nd[i] < kd) { kd = nd[i]; k = i; }
      if (kd < 1.7 && kd > 1.15) { land = true; best = k; }
    }
    if (land) owner[cy * MW + cx] = best;
  }
  // 中心のセルは必ずその国にする（小さな都市国家も見えるように）
  defs.forEach((d, i) => {
    const cx = Math.floor(d.map.x / CW), cy = Math.floor(d.map.y / CH);
    const rad = d.map.r < 12 ? 1 : 0;
    for (let y = cy - rad; y <= cy + rad; y++) for (let x = cx - rad; x <= cx + rad; x++) if (x >= 0 && y >= 0 && x < MW && y < MH) owner[y * MW + x] = i;
  });
  // 飛び地（周囲がすべて海か他国の1セル）は除く
  for (let i = 0; i < owner.length; i++) {
    const o = owner[i];
    if (o < 0) continue;
    const x = i % MW, y = (i / MW) | 0;
    let same = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < MW && ny < MH && owner[ny * MW + nx] === o) same++; }
    if (same === 0 && defs[o].map.r >= 12) owner[i] = -1;
  }
  const cells: number[][] = ids.map(() => []);
  const sx = new Float64Array(n), sy = new Float64Array(n);
  const adj: Set<number>[] = ids.map(() => new Set());
  for (let i = 0; i < owner.length; i++) {
    const o = owner[i];
    if (o < 0) continue;
    cells[o].push(i);
    const x = i % MW, y = (i / MW) | 0;
    sx[o] += x; sy[o] += y;
    if (x + 1 < MW) { const r = owner[i + 1]; if (r >= 0 && r !== o) { adj[o].add(r); adj[r].add(o); } }
    if (y + 1 < MH) { const b = owner[i + MW]; if (b >= 0 && b !== o) { adj[o].add(b); adj[b].add(o); } }
  }
  const centroid = ids.map((_, i) => {
    const k = cells[i].length || 1;
    // 重心と定義上の中心の中間（細長い国でもラベルが国内に収まりやすい）
    return { x: ((sx[i] / k + 0.5) * CW + defs[i].map.x) / 2, y: ((sy[i] / k + 0.5) * CH + defs[i].map.y) / 2 };
  });
  // 貪欲法による塗り分け（大きい国から）
  const order = ids.map((_, i) => i).sort((a, b) => cells[b].length - cells[a].length);
  const colorIdx = new Array<number>(n).fill(-1);
  for (const i of order) {
    const used = new Set([...adj[i]].map((j) => colorIdx[j]));
    let c = 0;
    while (used.has(c)) c++;
    colorIdx[i] = c;
  }
  return { ids, owner, cells, centroid, adj, colorIdx };
}

let cache: WorldMapData | null = null;
/** 地図データ（初回のみ生成・以後は同じものを返す） */
export function worldMap(): WorldMapData { return (cache ??= generate()); }
