// 国家運営モードの地図データ（地域の区分・陸の隣接・海をはさんだ距離）を本編の世界地図（geo.ts）から作る。
// 使い方：npx tsx scripts/nation/build_geo.mjs  → src/engine/nation/geo_gen.ts
// 国の形を 4倍の大きさで塗り、各国を3つの地域に分け（座標の k-means。決まった初期値）、
// 隣り合う画素から陸の隣接を、境界の画素の距離から海をはさんだ近さを求める。乱数は使わない。
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';
import { WORLD } from '../../src/engine/wx/world/registry.ts';
import { GEO, GEO_W, GEO_H, GEO_LAT0 } from '../../src/engine/wx/world/geo.ts';

const NAT = WORLD.filter((d) => d.kind === 's');
const input = NAT.map((d) => ({ iso: d.iso, path: GEO[d.iso] ?? '', lat: d.lat, lon: d.lon }));
const SC = 4, GW = 500; // 描画の倍率・出力する格子の幅（1マス＝地図の2単位）
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(({ input, W, H, LAT0, SC, GW }) => {
  const cw = Math.ceil(W * SC), ch = Math.ceil(H * SC);
  const lab = new Int32Array(cw * ch).fill(-1);
  const cv = new OffscreenCanvas(cw, ch); const g = cv.getContext('2d', { willReadFrequently: true });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); document.body.appendChild(svg);
  const geoX = (lon) => (lon + 180) * W / 360, geoY = (lat) => (LAT0 - lat) * W / 360;
  input.forEach((c, i) => {
    let x0, y0, x1, y1;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cw, ch);
    if (c.path) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', c.path); svg.appendChild(p);
      const b = p.getBBox(); svg.removeChild(p);
      x0 = Math.max(0, Math.floor(b.x * SC) - 2); y0 = Math.max(0, Math.floor(b.y * SC) - 2); x1 = Math.min(cw, Math.ceil((b.x + b.width) * SC) + 2); y1 = Math.min(ch, Math.ceil((b.y + b.height) * SC) + 2);
      g.setTransform(SC, 0, 0, SC, 0, 0); g.fillStyle = '#000'; g.fill(new Path2D(c.path));
    } else {
      const x = geoX(c.lon) * SC, y = geoY(c.lat) * SC; x0 = Math.floor(x - 3); y0 = Math.floor(y - 3); x1 = x0 + 7; y1 = y0 + 7;
      g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
    }
    const w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) return;
    const d = g.getImageData(x0, y0, w, h).data;
    let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= 128) { lab[(y0 + y) * cw + x0 + x] = i; n++; }
    if (n === 0) { // 小さすぎて塗れない国は中心に小さな点
      const x = Math.round(geoX(c.lon) * SC), y = Math.round(geoY(c.lat) * SC);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) lab[(y + dy) * cw + x + dx] = i;
    }
  });
  // 国ごとの画素
  const NN = input.length, px = Array.from({ length: NN }, () => []);
  for (let k = 0; k < lab.length; k++) if (lab[k] >= 0) px[lab[k]].push(k);
  // 3つの地域に分ける（緯度で横を縮める。初期値：首都に近い点・そこから最も遠い点・両方から遠い点）
  const plab = new Int32Array(cw * ch).fill(-1);
  const prov = [];
  input.forEach((c, i) => {
    const P = px[i]; const cosl = Math.max(0.2, Math.cos(c.lat * Math.PI / 180));
    const X = (k) => (k % cw) * cosl, Y = (k) => Math.floor(k / cw);
    const step = Math.max(1, Math.floor(P.length / 4000)); const S = P.filter((_, j) => j % step === 0);
    const cx0 = geoX(c.lon) * SC * cosl, cy0 = geoY(c.lat) * SC;
    let best = 0, bd = 1e18; for (const k of S) { const dd = (X(k) - cx0) ** 2 + (Y(k) - cy0) ** 2; if (dd < bd) { bd = dd; best = k; } }
    const cen = [[X(best), Y(best)]];
    while (cen.length < 3) { let fk = S[0], fd = -1; for (const k of S) { let m = 1e18; for (const [a, b] of cen) m = Math.min(m, (X(k) - a) ** 2 + (Y(k) - b) ** 2); if (m > fd) { fd = m; fk = k; } } cen.push([X(fk), Y(fk)]); }
    let asg = new Int8Array(S.length);
    for (let it = 0; it < 25; it++) {
      const sum = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      S.forEach((k, j) => { let m = 1e18, a = 0; for (let q = 0; q < 3; q++) { const dd = (X(k) - cen[q][0]) ** 2 + (Y(k) - cen[q][1]) ** 2; if (dd < m) { m = dd; a = q; } } asg[j] = a; sum[a][0] += X(k); sum[a][1] += Y(k); sum[a][2]++; });
      for (let q = 1; q < 3; q++) if (sum[q][2]) cen[q] = [sum[q][0] / sum[q][2], sum[q][1] / sum[q][2]]; // 0番（首都の地域）は首都に固定
      if (sum[0][2]) cen[0] = [(sum[0][0] / sum[0][2] + cx0) / 2, (sum[0][1] / sum[0][2] + cy0) / 2];
    }
    const cnt = [0, 0, 0], sx = [0, 0, 0], sy = [0, 0, 0];
    for (const k of P) { let m = 1e18, a = 0; for (let q = 0; q < 3; q++) { const dd = (X(k) - cen[q][0]) ** 2 + (Y(k) - cen[q][1]) ** 2; if (dd < m) { m = dd; a = q; } } plab[k] = i * 3 + a; cnt[a]++; sx[a] += k % cw; sy[a] += Math.floor(k / cw); }
    for (let q = 0; q < 3; q++) {
      if (cnt[q]) prov.push({ x: sx[q] / cnt[q] / SC, y: sy[q] / cnt[q] / SC, a: cnt[q] });
      else prov.push({ x: geoX(c.lon) + (q - 1) * 0.6, y: geoY(c.lat) + (q === 0 ? 0 : 0.4), a: 0 });
    }
  });
  // 地域の陸の隣接（2画素以内に別の地域。4回以上）
  const pc = new Map();
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const a = plab[y * cw + x]; if (a < 0) continue;
    for (const [dx, dy] of [[1, 0], [2, 0], [0, 1], [0, 2], [1, 1], [1, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx >= cw || ny < 0 || ny >= ch) continue;
      const b = plab[ny * cw + nx]; if (b < 0 || b === a) continue;
      const k = a < b ? a * 10000 + b : b * 10000 + a; pc.set(k, (pc.get(k) ?? 0) + 1);
    }
  }
  const land = [...pc.entries()].filter(([k, v]) => v >= 4 || Math.floor(Math.floor(k / 10000) / 3) === Math.floor((k % 10000) / 3)).map(([k]) => [Math.floor(k / 10000), k % 10000]);
  // 同じ国の3地域はつながっている扱い
  for (let i = 0; i < NN; i++) for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) if (!land.some(([p, q]) => p === i * 3 + a && q === i * 3 + b)) land.push([i * 3 + a, i * 3 + b]);
  // 境界の画素（粗い格子）から国どうしの最短距離（km）。1,200km まで
  const cell = SC * 2, gw = GW, gh = Math.ceil(ch / cell);
  const grid = new Int32Array(gw * gh).fill(-1);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const cntm = new Map();
    for (let y = gy * cell; y < Math.min(ch, gy * cell + cell); y++) for (let x = gx * cell; x < Math.min(cw, gx * cell + cell); x++) { const a = plab[y * cw + x]; if (a >= 0) cntm.set(a, (cntm.get(a) ?? 0) + 1); }
    let b = -1, bv = 0; for (const [a, v] of cntm) if (v > bv) { bv = v; b = a; }
    if (bv >= cell * cell * 0.3) grid[gy * gw + gx] = b;
  }
  const pts = Array.from({ length: NN }, () => []);
  for (const k of [...new Set(px.flatMap((P, i) => { const o = []; const step = Math.max(1, Math.floor(P.length / 3000)); for (let j = 0; j < P.length; j += step) o.push(i * 1e8 + P[j]); return o; }))]) {
    const i = Math.floor(k / 1e8), p = k % 1e8; pts[i].push([(p % cw) / SC, Math.floor(p / cw) / SC]);
  }
  const lonOf = (x) => x * 360 / W - 180, latOf = (y) => LAT0 - y * 360 / W;
  const km = (a, b) => { const R = 6371, la1 = latOf(a[1]) * Math.PI / 180, la2 = latOf(b[1]) * Math.PI / 180, dl = (lonOf(b[0]) - lonOf(a[0])) * Math.PI / 180; const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); };
  const B = 12, buckets = new Map();
  pts.forEach((P, i) => { const seen = new Set(); for (const p of P) { const key = Math.floor(p[0] / B) * 1000 + Math.floor(p[1] / B); if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push([i, p]); seen.add(key); } });
  const sea = new Map();
  for (const [key, arr] of buckets) {
    const bx = Math.floor(key / 1000), by = key % 1000;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const o = buckets.get((bx + dx) * 1000 + by + dy); if (!o) continue;
      // 小さい数の組み合わせだけ（同じ国どうしは飛ばす）
      const A = arr.filter((_, j) => j % 3 === 0), O = o.filter((_, j) => j % 3 === 0);
      for (const [i, p] of A) for (const [j, q] of O) { if (i >= j) continue; const d = km(p, q); const k2 = i * 1000 + j; if (d <= 1200 && d < (sea.get(k2) ?? 1e9)) sea.set(k2, d); }
    }
  }
  // 格子を行ごとの連続でまとめる
  const rle = []; let last = -2, run = 0;
  for (let k = 0; k < grid.length; k++) { const v = grid[k]; if (v === last) run++; else { if (run) rle.push(`${(last + 1).toString(36)}*${run.toString(36)}`); last = v; run = 1; } }
  rle.push(`${(last + 1).toString(36)}*${run.toString(36)}`);
  return { prov, land, sea: [...sea.entries()].map(([k, d]) => [Math.floor(k / 1000), k % 1000, Math.round(d)]), rle: rle.join(','), gh };
}, { input, W: GEO_W, H: GEO_H, LAT0: GEO_LAT0, SC, GW });
await browser.close();

const r1 = (v) => Math.round(v * 10) / 10;
const ts = `// 自動生成：scripts/nation/build_geo.mjs（本編の世界地図 geo.ts から作る。手で直さない）
// 国家運営モードの国（主権国家 ${NAT.length}）の並び・地域（各国3つ）の位置と大きさ・陸の隣接・海をはさんだ距離・地図の格子
/** 国の並び（ISO） */
export const NG_ISO = ${JSON.stringify(NAT.map((d) => d.iso).join(','))};
/** 地域ごと：x,y（地図の座標）,面積（画素） */
export const NG_PROV = ${JSON.stringify(out.prov.map((p) => `${r1(p.x)},${r1(p.y)},${p.a}`).join(';'))};
/** 陸でつながる地域の組（地域番号） */
export const NG_LAND = ${JSON.stringify(out.land.map(([a, b]) => `${a.toString(36)}-${b.toString(36)}`).join(','))};
/** 国どうしの最短距離（km。1,200km まで。陸の隣国も含む） */
export const NG_SEA = ${JSON.stringify(out.sea.map(([a, b, d]) => `${a.toString(36)}-${b.toString(36)}:${d}`).join(','))};
/** 地図の格子（幅 ${GW}・高さ ${out.gh}。1マス＝地図の2単位。値は地域番号＋1、0 は海・対象外。値*連続数 を36進数で） */
export const NG_GRID_W = ${GW}, NG_GRID_H = ${out.gh};
export const NG_GRID = ${JSON.stringify(out.rle)};
`;
writeFileSync(new URL('../../src/engine/nation/geo_gen.ts', import.meta.url), ts);
console.log('prov', out.prov.length, 'land', out.land.length, 'sea', out.sea.length, 'bytes', ts.length);
