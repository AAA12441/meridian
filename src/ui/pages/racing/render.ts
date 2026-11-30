// 競馬観戦：横スクロールの2Dドット絵描画（保存済みの通過データを補間して再生するだけ）
import { COATS, FRAME_BG, FRAME_FG, cornerAt, geoOf, type Course, type Surf, type Weather } from '../../../engine/racing/data';
import { laneAt, posAt, type Replay } from '../../../engine/racing/replay';

export const W = 480, H = 240;
const PPM = 5;                       // 1m あたりのピクセル
const VIEW = W / PPM;                // 画面に映る距離（m）
const LANE_Y0 = 200, LANE_DY = 8, MAX_LANE = 12;    // 内ラチ側（手前）が下

export interface Runner { i: number; no: number; f: number; silk: [number, number, number]; coat: number }

const DIG: Record<string, number[]> = {
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 7, 1, 7], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 1, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7],
};
function digits(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  for (let k = 0; k < s.length; k++) {
    const g = DIG[s[k]];
    if (!g) continue;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r] & (4 >> c)) ctx.fillRect(x + k * 4 + c, y + r, 1, 1);
  }
}

/** 決まった疑似乱数（背景の観客・木などを毎フレーム同じ形に描くため） */
const hash = (n: number) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

export class RaceRenderer {
  private ctx: CanvasRenderingContext2D;
  private mctx: CanvasRenderingContext2D | null;
  cam = 0;
  private geo: ReturnType<typeof geoOf>;
  private finish: number[];
  constructor(private cv: HTMLCanvasElement, private mini: HTMLCanvasElement | null, private rp: Replay, private runners: Runner[], private rk: number[], private course: Course, private surf: Surf, private wx: Weather) {
    this.ctx = cv.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.mctx = mini?.getContext('2d') ?? null;
    this.geo = geoOf(course, surf);
    this.finish = rp.cp.map((c) => (c.length ? c[c.length - 1] : Infinity));
  }
  get dist() { return this.rp.dist; }
  leaderPos(t: number) { let m = 0; for (const r of this.runners) m = Math.max(m, posAt(this.rp.cp[r.i], t, this.dist)); return m; }

  /** カメラ：先頭を画面の右寄りに。先頭がゴールしたらゴール板を固定 */
  camTarget(t: number) {
    const lead = this.leaderPos(t);
    const firstFin = Math.min(...this.finish);
    if (t >= firstFin - 0.4) return this.dist - VIEW * 0.78;
    return Math.max(-VIEW * 0.25, lead - VIEW * 0.7);
  }
  update(t: number, dtReal: number, reduce: boolean) {
    const target = this.camTarget(t);
    if (reduce || dtReal <= 0) this.cam = target;
    else this.cam += (target - this.cam) * Math.min(1, dtReal * 4);
  }

  draw(t: number, opts: { photo: number }) {
    const ctx = this.ctx;
    const D = this.dist;
    const cam = this.cam;
    const wx = this.wx;
    // 空
    const sky = wx === 0 ? ['#6fb3e8', '#bfe3f7'] : wx === 1 ? ['#8b9bab', '#c9d2da'] : wx === 4 ? ['#9aa7b4', '#dfe6ec'] : ['#5f6f7e', '#9aa8b3'];
    const g = ctx.createLinearGradient(0, 0, 0, 92);
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 92);
    // 遠景の山（パララックス）
    ctx.fillStyle = wx >= 2 ? '#5d6e66' : '#4f7a5c';
    for (let x = 0; x < W; x += 2) {
      const wxp = (x + cam * PPM * 0.15) * 0.02;
      const h = 22 + Math.sin(wxp) * 8 + Math.sin(wxp * 2.3) * 5;
      ctx.fillRect(x, 70 - h, 2, h + 22);
    }
    // 中景：スタンド（ホームストレッチ）か木立
    const camMid = cam + VIEW / 2;
    for (let m = Math.floor(cam / 4) * 4 - 8; m < cam + VIEW + 8; m += 4) {
      const x = Math.round((m - cam) * PPM);
      const rem = D - m;
      const lapPos = ((rem % this.geo.lap) + this.geo.lap) % this.geo.lap;
      const home = lapPos < this.geo.S + 60 || lapPos > this.geo.lap - (this.geo.B - this.geo.S) - 20;
      if (home) {
        // スタンド
        ctx.fillStyle = '#d9d2c0'; ctx.fillRect(x, 44, 20, 46);
        ctx.fillStyle = '#7d2f2f'; ctx.fillRect(x, 40, 20, 4);
        ctx.fillStyle = '#5a564c'; ctx.fillRect(x, 48, 20, 2);
        for (let r = 0; r < 6; r++) for (let c = 0; c < 10; c++) {
          const hh = hash(Math.floor(m / 4) * 97 + r * 13 + c);
          if (hh < 0.15) continue;
          const bob = opts.photo ? 0 : (Math.sin(t * 6 + hh * 20) > 0.6 && rem < 400 ? 1 : 0);
          ctx.fillStyle = ['#e8c07a', '#c94b4b', '#3d5a99', '#f2f2f2', '#2e2e2e', '#6a9b5a'][Math.floor(hh * 6)];
          ctx.fillRect(x + c * 2, 53 + r * 6 - bob, 1, 2);
          ctx.fillStyle = '#e9c9a3'; ctx.fillRect(x + c * 2, 52 + r * 6 - bob, 1, 1);
        }
        ctx.fillStyle = '#b8b09c'; ctx.fillRect(x, 86, 20, 4);
      } else {
        const hh = hash(Math.floor(m / 4) * 31 + 7);
        ctx.fillStyle = '#2f5e3b'; ctx.fillRect(x, 62 + hh * 8, 20, 30);
        ctx.fillStyle = '#3c7449'; ctx.fillRect(x + 2, 58 + hh * 8, 14, 8);
        ctx.fillStyle = '#4b2e1d'; ctx.fillRect(x + 8, 84, 3, 6);
      }
    }
    // 外ラチ
    ctx.fillStyle = '#f4f4ef'; ctx.fillRect(0, 92, W, 3);
    ctx.fillStyle = '#c9c9c0';
    for (let m = Math.floor(cam / 2) * 2; m < cam + VIEW + 2; m += 2) ctx.fillRect(Math.round((m - cam) * PPM), 95, 1, 4);
    // 馬場
    const turf = this.surf === 'T';
    for (let y = 99; y < 208; y++) {
      const band = Math.floor((y - 99) / 9) % 2;
      ctx.fillStyle = turf ? (band ? '#3f8f3f' : '#45994a') : (band ? '#a77c52' : '#b0855a');
      ctx.fillRect(0, y, W, 1);
    }
    // 芝の刈り目・ダートの粒（スクロールで動く）
    ctx.fillStyle = turf ? 'rgba(255,255,255,.07)' : 'rgba(60,35,15,.18)';
    for (let m = Math.floor(cam / 6) * 6; m < cam + VIEW + 6; m += 6) {
      const x = Math.round((m - cam) * PPM);
      for (let k = 0; k < 6; k++) ctx.fillRect(x + Math.floor(hash(m * 7 + k) * 28), 100 + Math.floor(hash(m * 3 + k) * 106), turf ? 3 : 1, 1);
    }
    // 内ラチ・内馬場
    ctx.fillStyle = '#f4f4ef'; ctx.fillRect(0, 207, W, 3);
    for (let m = Math.floor(cam / 2) * 2; m < cam + VIEW + 2; m += 2) { ctx.fillStyle = '#c9c9c0'; ctx.fillRect(Math.round((m - cam) * PPM), 210, 1, 4); }
    ctx.fillStyle = '#2f6b37'; ctx.fillRect(0, 214, W, 26);
    for (let m = Math.floor(cam / 3) * 3; m < cam + VIEW + 3; m += 3) {
      const hh = hash(m * 11);
      if (hh < 0.6) continue;
      ctx.fillStyle = hh > 0.85 ? '#e9e36a' : '#d97b9b';
      ctx.fillRect(Math.round((m - cam) * PPM + hh * 10), 220 + Math.floor(hh * 14), 1, 1);
    }
    // コーナー表示
    for (let m = Math.floor(cam / 10) * 10; m < cam + VIEW + 10; m += 10) {
      const c0 = cornerAt(this.geo, D - m), c1 = cornerAt(this.geo, D - m - 10);
      if (c1 && c1 !== c0) this.sign(Math.round((m + 10 - cam) * PPM), `${c1}コーナー`, '#1d5e36');
    }
    // ハロン棒（残り距離）
    for (let k = 1; k * 200 <= D; k++) {
      const m = D - k * 200;
      const x = Math.round((m - cam) * PPM);
      if (x < -20 || x > W + 20) continue;
      ctx.fillStyle = '#d33'; ctx.fillRect(x, 78, 2, 16);
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 6, 72, 14, 8);
      digits(ctx, String(k * 200), x - 5, 73, '#222');
    }
    // ゴール板・ゴールライン
    const gx = Math.round((D - cam) * PPM);
    if (gx > -30 && gx < W + 30) {
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(gx, 99, 2, 108);
      ctx.fillStyle = '#ddd'; ctx.fillRect(gx - 1, 40, 3, 54);
      ctx.fillStyle = '#c9a24a'; ctx.beginPath(); ctx.arc(gx + 1, 38, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(gx + 1, 38, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c33'; ctx.fillRect(gx - 4, 37, 10, 2);
      this.sign(gx + 14, 'ゴール', '#7a1f1f');
    }
    // スターティングゲート
    const sx = Math.round((0 - cam) * PPM);
    if (sx > -60 && sx < W + 30) {
      const n = this.runners.length;
      for (let k = 0; k <= n; k++) {
        const y = LANE_Y0 - (k / Math.max(1, n)) * Math.min(MAX_LANE, n) * LANE_DY * 0.95 + 2;
        ctx.fillStyle = '#9aa3ab'; ctx.fillRect(sx - 2, y - 18, 3, 18);
      }
      ctx.fillStyle = '#6e7780'; ctx.fillRect(sx - 3, LANE_Y0 - Math.min(MAX_LANE, n) * LANE_DY - 22, 5, 6);
      ctx.fillRect(sx - 3, LANE_Y0 - Math.min(MAX_LANE, n) * LANE_DY - 22, 5, Math.min(MAX_LANE, n) * LANE_DY + 26);
      ctx.fillStyle = t < 0 ? '#3a7bd5' : '#b7c0c8';
      ctx.fillRect(sx + 2, LANE_Y0 - Math.min(MAX_LANE, n) * LANE_DY - 18, 2, Math.min(MAX_LANE, n) * LANE_DY + 18);
    }
    // 馬（奥のコース取りから描く）
    const list = this.runners.map((r) => ({ r, pos: posAt(this.rp.cp[r.i], Math.max(0, t), D), lane: laneAt(this.rp.cp[r.i], this.rp.ln[r.i], Math.max(0, t)) }));
    list.sort((a, b) => b.lane - a.lane);
    for (const o of list) {
      const x = Math.round((o.pos - cam) * PPM);
      if (x < -30 || x > W + 30) continue;
      const y = Math.round(LANE_Y0 - Math.min(MAX_LANE, o.lane) * LANE_DY);
      const moving = t > 0 && t < this.finish[o.r.i] + 3;
      const frame = moving ? Math.floor(o.pos / 1.8) % 4 : 0;
      this.horse(x, y, o.r, frame, t >= this.finish[o.r.i]);
    }
    // 写真判定風
    if (opts.photo > 0) {
      const img = ctx.getImageData(0, 0, W, H);
      const d = img.data;
      for (let k = 0; k < d.length; k += 4) {
        const v = d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11;
        d[k] = v * 1.07 + 18; d[k + 1] = v * 0.98 + 8; d[k + 2] = v * 0.82;
      }
      ctx.putImageData(img, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(gx - 1, 0, 3, H);
    }
    this.drawMini(t);
  }

  private sign(x: number, text: string, bg: string) {
    const ctx = this.ctx;
    ctx.font = '8px "DotGothic16", monospace';
    const w = Math.ceil(ctx.measureText(text).width) + 6;
    ctx.fillStyle = '#eee'; ctx.fillRect(x - 1, 70, 2, 24);
    ctx.fillStyle = bg; ctx.fillRect(x - w / 2, 60, w, 11);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'top'; ctx.fillText(text, x - w / 2 + 3, 61);
  }

  /** 馬と騎手（右向き・4コマの走行アニメーション） */
  private horse(x: number, y: number, r: Runner, frame: number, done: boolean) {
    const ctx = this.ctx;
    const coat = COATS[r.coat];
    const px = (dx: number, dy: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x + dx, y + dy, w, h); };
    // 影
    px(-10, -1, 22, 2, 'rgba(0,0,0,.22)');
    // 脚（ギャロップの4コマ）
    const legs = [
      [[-8, -3], [-6, -2], [4, -2], [6, -4]],
      [[-9, -2], [-5, -3], [3, -4], [7, -2]],
      [[-7, -4], [-8, -2], [6, -3], [4, -2]],
      [[-6, -2], [-9, -4], [5, -2], [3, -3]],
    ][done ? 0 : frame];
    for (const [lx, ly] of legs) { px(lx, -6, 2, 6 + ly + 2, coat.dark); px(lx, ly + 2 - 0, 2, 1, '#222'); }
    // 胴
    px(-9, -11, 15, 6, coat.body);
    px(-9, -6, 15, 1, coat.dark);
    // 尾
    px(-12, -11 + (frame % 2), 3, 2, coat.mane); px(-13, -9 + (frame % 2), 2, 3, coat.mane);
    // 首・頭
    px(4, -14, 3, 5, coat.body); px(6, -16, 3, 4, coat.body); px(8, -16, 4, 3, coat.body); px(11, -15, 1, 2, coat.dark);
    px(5, -16, 2, 4, coat.mane);
    px(9, -16, 1, 1, '#111');
    // ゼッケン
    px(-6, -11, 9, 5, '#f4f4f0');
    digits(ctx, String(r.no), x - 6 + (r.no < 10 ? 3 : 1), y - 11, '#111');
    // 騎手（勝負服・帽子は枠の色）
    const [h, pat, h2] = r.silk;
    const sa = `hsl(${h} 70% 45%)`, sb = `hsl(${h2} 75% 82%)`;
    px(-3, -16, 6, 4, sa);
    if (pat === 1) px(-1, -16, 1, 4, sb);
    if (pat === 2) px(-3, -14, 6, 1, sb);
    if (pat === 3) px(-3, -15, 6, 1, sb);
    if (pat === 4) px(2, -16, 1, 4, sb);
    px(2, -15, 4, 1, sa); px(5, -14, 1, 1, '#e8c6a0');
    px(2, -19, 3, 3, FRAME_BG[r.f - 1]); px(1, -17, 1, 1, FRAME_BG[r.f - 1]);
    if (r.f === 1) { px(2, -19, 3, 1, '#999'); }
    px(-2, -12, 2, 2, '#f2efe6');
    // 番号チップ（頭上）
    const tw = r.no < 10 ? 5 : 9;
    px(-tw / 2 - 1, -27, tw + 2, 7, FRAME_BG[r.f - 1]);
    if (r.f === 1) { ctx.strokeStyle = '#888'; ctx.strokeRect(x - tw / 2 - 0.5, y - 26.5, tw + 1, 6); }
    digits(ctx, String(r.no), x - tw / 2, y - 26, FRAME_FG[r.f - 1]);
  }

  /** 上から見たコース図（全馬の位置） */
  private drawMini(t: number) {
    const m = this.mctx;
    if (!m || !this.mini) return;
    const w = this.mini.width, h = this.mini.height;
    const geo = this.geo;
    const total = geo.B + 2 * geo.R;
    const sc = Math.min((w - 16) / total, (h - 16) / (2 * geo.R));
    const cx = w / 2, cy = h / 2;
    const flip = this.course.dir === 'R' ? -1 : 1;
    const pt = (rem: number, off: number): [number, number] => {
      const s = ((rem % geo.lap) + geo.lap) % geo.lap;
      const B = geo.B, R = geo.R + off, S = geo.S;
      let x: number, y: number;
      if (s <= S) { x = -B / 2 + S - s; y = R; }
      else if (s <= S + geo.arc) { const a = Math.PI / 2 + (s - S) / geo.R; x = -B / 2 + R * Math.cos(a); y = R * Math.sin(a); }
      else if (s <= S + geo.arc + B) { x = -B / 2 + (s - S - geo.arc); y = -R; }
      else if (s <= S + 2 * geo.arc + B) { const a = -Math.PI / 2 + (s - S - geo.arc - B) / geo.R; x = B / 2 + R * Math.cos(a); y = R * Math.sin(a); }
      else { x = B / 2 - (s - S - 2 * geo.arc - B); y = R; }
      return [cx + flip * x * sc, cy + y * sc];
    };
    m.clearRect(0, 0, w, h);
    m.lineWidth = 7;
    m.strokeStyle = this.surf === 'T' ? '#3f8f3f' : '#a77c52';
    m.beginPath();
    for (let s = 0; s <= geo.lap; s += 20) { const [x, y] = pt(s, 4); if (s === 0) m.moveTo(x, y); else m.lineTo(x, y); }
    m.closePath(); m.stroke();
    m.lineWidth = 1; m.strokeStyle = 'rgba(255,255,255,.6)'; m.stroke();
    // ゴール
    const [gx, gy] = pt(0, 4);
    m.fillStyle = '#c9a24a'; m.fillRect(gx - 1, gy - 6, 2, 12);
    // 馬
    const D = this.dist;
    const list = this.runners.map((r) => ({ r, pos: posAt(this.rp.cp[r.i], Math.max(0, t), D), lane: laneAt(this.rp.cp[r.i], this.rp.ln[r.i], Math.max(0, t)) })).sort((a, b) => a.pos - b.pos);
    for (const o of list) {
      const rem = Math.max(-30, D - o.pos);
      const [x, y] = pt(rem, 1 + o.lane * 0.9);
      m.fillStyle = FRAME_BG[o.r.f - 1];
      m.strokeStyle = 'rgba(0,0,0,.7)';
      m.beginPath(); m.arc(x, y, 2.6, 0, Math.PI * 2); m.fill(); m.stroke();
    }
  }
}
