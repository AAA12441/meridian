import { randInt, SeededRng, type Rng } from '../engine/rng';

export type Sym = 'T' | 'J' | 'Q' | 'K' | 'A' | 'H3' | 'H2' | 'H1' | 'W' | 'S' | 'B';
export const SYMS: Sym[] = ['T', 'J', 'Q', 'K', 'A', 'H3', 'H2', 'H1', 'W', 'S', 'B'];
const LINE_SYMS: Sym[] = ['T', 'J', 'Q', 'K', 'A', 'H3', 'H2', 'H1', 'W'];

/** 20本のペイライン（各リールの行インデックス 0=上,1=中,2=下） */
export const PAYLINES: number[][] = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2], [1, 0, 1, 2, 1], [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
];

export interface ThemeDef {
  id: string;
  name: string;
  tagline: string;
  volatility: '低' | '中' | '高' | '超高';
  /** 3/4/5個揃いの配当（ライン賭け金に対する倍率） */
  pays: Record<Exclude<Sym, 'S' | 'B'>, [number, number, number]>;
  /** スキャッター3/4/5個の配当（総ベットに対する倍率）とフリースピン数 */
  scatterPay: [number, number, number];
  freeSpins: [number, number, number];
  freeMult: number;
  /** ボーナスホイールの賞（総ベット倍率。0はジャックポット） */
  wheel: number[];
  /** 各リールのシンボル数 */
  reels: Partial<Record<Sym, number>>[];
  symbolNames: Record<Sym, string>;
  palette: { bg: string; panel: string; accent: string; glow: string; low: string; high: [string, string, string] };
  sound: 'bell' | 'synth' | 'pad' | 'gong' | 'ticker';
}


const reelSet = (lowN: number[], high: [number, number, number], w: number[], s: number[], b: number[]) =>
  [0, 1, 2, 3, 4].map((r) => ({
    T: lowN[0], J: lowN[1], Q: lowN[2], K: lowN[3], A: lowN[4], H3: high[0], H2: high[1], H1: high[2],
    W: w[r], S: s[r], B: b[r],
  }));

export const THEMES: ThemeDef[] = [
  {
    id: 'golden', name: 'GOLDEN EMPIRE', tagline: '黄金と宝石の帝国', volatility: '中',
    pays: {T: [8, 20, 80], J: [10, 25, 100], Q: [10, 30, 125], K: [16, 40, 175], A: [20, 50, 200], H3: [30, 80, 300], H2: [40, 125, 500], H1: [60, 200, 1000], W: [80, 300, 2000]},
    scatterPay: [2, 10, 50], freeSpins: [8, 12, 20], freeMult: 2,
    wheel: [5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100, 0],
    reels: reelSet([6, 6, 5, 5, 4], [3, 3, 2], [1, 2, 2, 2, 2], [1, 1, 1, 1, 1], [1, 0, 1, 0, 1]),
    symbolNames: { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A', H3: 'エメラルド', H2: 'ルビー', H1: '王冠', W: 'ワイルド', S: '金貨', B: '宝箱' },
    palette: { bg: '#120d05', panel: '#1d160a', accent: '#d9b25f', glow: '#f3d48a', low: '#b9a37a', high: ['#3fbf8f', '#d9485f', '#f0c75e'] },
    sound: 'bell',
  },
  {
    id: 'cyber', name: 'CYBER JACKPOT', tagline: '近未来テクノロジー', volatility: '中',
    pays: {T: [9, 25, 90], J: [12, 30, 125], Q: [12, 35, 150], K: [18, 45, 175], A: [25, 60, 225], H3: [35, 125, 450], H2: [60, 175, 800], H1: [90, 350, 1750], W: [125, 575, 3500]},
    scatterPay: [2, 12, 60], freeSpins: [10, 15, 25], freeMult: 3,
    wheel: [4, 6, 8, 10, 15, 20, 30, 50, 80, 150, 300, 0],
    reels: reelSet([7, 7, 6, 6, 5], [3, 2, 2], [1, 1, 2, 1, 2], [1, 1, 1, 1, 1], [1, 0, 1, 0, 1]),
    symbolNames: { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A', H3: 'チップ', H2: '回路', H1: '電脳', W: 'ワイルド', S: '稲妻', B: 'コア' },
    palette: { bg: '#060b14', panel: '#0b1424', accent: '#38d6e8', glow: '#9af2ff', low: '#7a93b5', high: ['#5ad48a', '#c070ff', '#38d6e8'] },
    sound: 'synth',
  },
  {
    id: 'galaxy', name: 'GALAXY FORTUNE', tagline: '宇宙の果ての財宝', volatility: '超高',
    pays: {T: [10, 25, 95], J: [12, 30, 125], Q: [12, 35, 150], K: [19, 50, 200], A: [25, 60, 250], H3: [50, 150, 600], H2: [75, 250, 1250], H1: [125, 475, 3000], W: [200, 975, 6000]},
    scatterPay: [3, 15, 100], freeSpins: [10, 15, 30], freeMult: 3,
    wheel: [3, 5, 8, 10, 15, 25, 40, 60, 100, 200, 500, 0],
    reels: reelSet([7, 7, 7, 6, 6], [3, 2, 1], [1, 1, 1, 1, 2], [1, 1, 1, 1, 1], [1, 0, 1, 0, 1]),
    symbolNames: { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A', H3: '月', H2: '惑星', H1: 'ロケット', W: 'ワイルド', S: '流れ星', B: 'ブラックホール' },
    palette: { bg: '#07061a', panel: '#100e2a', accent: '#a99bff', glow: '#d6ceff', low: '#8a86b8', high: ['#7fd0ff', '#ff8fb1', '#ffd36e'] },
    sound: 'pad',
  },
  {
    id: 'dragon', name: 'DRAGON TREASURE', tagline: '東方の龍が守る秘宝', volatility: '低',
    pays: {T: [7, 17, 70], J: [9, 20, 85], Q: [9, 25, 100], K: [14, 35, 150], A: [17, 45, 175], H3: [20, 50, 175], H2: [25, 80, 250], H1: [45, 125, 525], W: [50, 175, 875]},
    scatterPay: [2, 8, 30], freeSpins: [8, 10, 15], freeMult: 2,
    wheel: [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 60, 0],
    reels: reelSet([5, 5, 5, 4, 4], [3, 3, 3], [2, 2, 2, 2, 2], [1, 1, 1, 1, 1], [1, 0, 1, 0, 1]),
    symbolNames: { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A', H3: '翡翠', H2: '扇', H1: '龍', W: 'ワイルド', S: '鈴', B: '宝珠' },
    palette: { bg: '#140707', panel: '#200c0c', accent: '#e0614a', glow: '#ffb38a', low: '#b38a7a', high: ['#4fbf8f', '#e0b04a', '#e0614a'] },
    sound: 'gong',
  },
  {
    id: 'wallst', name: 'WALL STREET', tagline: '相場で一攫千金', volatility: '高',
    pays: {T: [9, 25, 95], J: [12, 30, 125], Q: [12, 35, 150], K: [19, 45, 175], A: [25, 60, 225], H3: [35, 95, 375], H2: [45, 150, 550], H1: [70, 225, 1500], W: [95, 375, 2250]},
    scatterPay: [2, 10, 50], freeSpins: [8, 12, 20], freeMult: 2,
    wheel: [5, 8, 10, 12, 15, 20, 25, 30, 50, 75, 120, 0],
    reels: reelSet([6, 6, 6, 5, 5], [3, 2, 2], [1, 2, 1, 2, 2], [1, 1, 1, 1, 1], [1, 0, 1, 0, 1]),
    symbolNames: { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A', H3: '雄牛', H2: '金塊', H1: '株券', W: 'ワイルド', S: '鐘', B: '金庫' },
    palette: { bg: '#07100c', panel: '#0d1a14', accent: '#3fd39a', glow: '#a5f5d3', low: '#86a898', high: ['#3fd39a', '#e8c66a', '#ffffff'] },
    sound: 'ticker',
  },
];

export const THEME_MAP = Object.fromEntries(THEMES.map((t) => [t.id, t])) as Record<string, ThemeDef>;

export const LINE_BETS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
export const JACKPOT_CONTRIBUTION = 0.01;
export const JACKPOT_SEED = 1_000_000;
/** ジャックポット満額を得るために必要な総ベット */
export const JACKPOT_FULL_BET = 20_000;

/** シンボル数からリールストリップを作成。同じシンボルが等間隔に散らばるよう配置する。 */
export function buildStrip(counts: Partial<Record<Sym, number>>, reelIndex: number): Sym[] {
  const items: { k: number; s: Sym }[] = [];
  SYMS.forEach((s, si) => {
    const n = counts[s] ?? 0;
    for (let j = 0; j < n; j++) items.push({ k: (j + 0.5 + ((si * 0.137 + reelIndex * 0.071) % 0.5)) / n, s });
  });
  items.sort((a, b) => a.k - b.k);
  return items.map((i) => i.s);
}

const stripCache = new Map<string, Sym[][]>();
export function strips(t: ThemeDef): Sym[][] {
  let s = stripCache.get(t.id);
  if (!s) { s = t.reels.map((c, i) => buildStrip(c, i)); stripCache.set(t.id, s); }
  return s;
}

/** 1ラインの配当を評価（ライン賭け金に対する倍率と揃ったシンボル・個数） */
export function evalLine(t: ThemeDef, syms: Sym[]): { mult: number; sym: Sym; count: number } {
  // 先頭からワイルドが続く数
  let w = 0;
  while (w < 5 && syms[w] === 'W') w++;
  let best = { mult: 0, sym: 'W' as Sym, count: 0 };
  if (w >= 3) best = { mult: t.pays.W[w - 3], sym: 'W', count: w };
  if (w === 5) return best;
  const target = syms[w];
  if (target === 'S' || target === 'B') return best;
  let n = w;
  while (n < 5 && (syms[n] === target || syms[n] === 'W')) n++;
  if (n >= 3) {
    const m = t.pays[target as keyof ThemeDef['pays']][n - 3];
    if (m > best.mult) best = { mult: m, sym: target, count: n };
  }
  return best;
}

export interface LineWin { line: number; sym: Sym; count: number; amount: number }

export interface SpinResult {
  stops: number[];
  grid: Sym[][];   // [reel][row]
  lineWins: LineWin[];
  scatters: number;
  scatterWin: number;
  freeSpinsAwarded: number;
  bonus: boolean;
  wheelIndex: number;
  wheelPrize: number;   // 総ベット倍率適用後の金額（ジャックポット以外）
  jackpot: boolean;
  totalBet: number;
  mult: number;
  payout: number;       // ジャックポットを除く払い戻し
}

export function windowAt(strip: Sym[], stop: number): Sym[] {
  const L = strip.length;
  return [strip[stop % L], strip[(stop + 1) % L], strip[(stop + 2) % L]];
}

/**
 * 1回転。freeSpin=true の場合は賭け金を取らず、配当に倍率をかける。
 * ボーナスホイールは倍率の対象外。
 */
export function spinSlot(t: ThemeDef, lineBet: number, r: Rng, freeSpin = false): SpinResult {
  const st = strips(t);
  const stops = st.map((s) => randInt(r, s.length));
  const grid = st.map((s, i) => windowAt(s, stops[i]));
  const totalBet = lineBet * PAYLINES.length;
  const mult = freeSpin ? t.freeMult : 1;
  const lineWins: LineWin[] = [];
  PAYLINES.forEach((pl, li) => {
    const syms = pl.map((row, reel) => grid[reel][row]);
    const e = evalLine(t, syms);
    if (e.mult > 0) lineWins.push({ line: li, sym: e.sym, count: e.count, amount: e.mult * lineBet * mult });
  });
  let scatters = 0;
  for (const col of grid) for (const s of col) if (s === 'S') scatters++;
  const sIdx = Math.min(scatters, 5) - 3;
  const scatterWin = sIdx >= 0 ? t.scatterPay[sIdx] * totalBet * mult : 0;
  const freeSpinsAwarded = sIdx >= 0 ? t.freeSpins[sIdx] : 0;
  const bonus = [0, 2, 4].every((ri) => grid[ri].includes('B'));
  let wheelIndex = -1, wheelPrize = 0, jackpot = false;
  if (bonus) {
    wheelIndex = randInt(r, t.wheel.length);
    const m = t.wheel[wheelIndex];
    if (m === 0) jackpot = true; else wheelPrize = m * totalBet;
  }
  const payout = lineWins.reduce((a, w) => a + w.amount, 0) + scatterWin + wheelPrize;
  return { stops, grid, lineWins, scatters, scatterWin, freeSpinsAwarded, bonus, wheelIndex, wheelPrize, jackpot, totalBet, mult, payout };
}

export function jackpotPayout(pool: number, totalBet: number) {
  return Math.floor(pool * Math.min(1, totalBet / JACKPOT_FULL_BET));
}

// ===== 厳密なRTP計算 =====
export interface RtpBreakdown {
  line: number; scatter: number; bonus: number; free: number; jackpot: number; total: number;
  freeTriggerRate: number; bonusRate: number;
}

const rtpCache = new Map<string, RtpBreakdown>();

export function computeRtp(t: ThemeDef): RtpBreakdown {
  const cached = rtpCache.get(t.id);
  if (cached) return cached;
  const res = computeRtpFresh(t);
  rtpCache.set(t.id, res);
  return res;
}

export function computeRtpFresh(t: ThemeDef): RtpBreakdown {
  const st = strips(t);
  // 各リール位置のシンボル周辺確率
  const marg = st.map((s) => {
    const m = new Map<Sym, number>();
    for (const x of s) m.set(x, (m.get(x) ?? 0) + 1 / s.length);
    return m;
  });
  // ライン配当の期待値（ライン賭け金単位）。全ラインは同じ周辺分布を持つ。
  const all: Sym[] = SYMS;
  let eLine = 0;
  const cur: Sym[] = [];
  const rec = (reel: number, p: number) => {
    if (p === 0) return;
    if (reel === 5) { eLine += p * evalLine(t, cur).mult; return; }
    for (const s of all) {
      const q = marg[reel].get(s) ?? 0;
      if (!q) continue;
      cur[reel] = s;
      rec(reel + 1, p * q);
    }
  };
  rec(0, 1);
  // スキャッター個数の分布（各リールの表示窓内の個数を厳密に数える）
  const winDist = (sym: Sym) => st.map((s) => {
    const d = [0, 0, 0, 0];
    for (let i = 0; i < s.length; i++) d[windowAt(s, i).filter((x) => x === sym).length] += 1 / s.length;
    return d;
  });
  const sd = winDist('S');
  let dist = [1];
  for (const d of sd) {
    const nd = new Array(dist.length + 3).fill(0);
    dist.forEach((p, i) => d.forEach((q, j) => { nd[i + j] += p * q; }));
    dist = nd;
  }
  let eScatter = 0, lambda = 0, pFree = 0;
  dist.forEach((p, k) => {
    if (k >= 3) {
      const idx = Math.min(k, 5) - 3;
      eScatter += p * t.scatterPay[idx];
      lambda += p * t.freeSpins[idx];
      pFree += p;
    }
  });
  const bd = winDist('B');
  const pBonus = [0, 2, 4].reduce((a, ri) => a * (1 - bd[ri][0]), 1);
  const wheelEv = t.wheel.reduce((a, m) => a + m, 0) / t.wheel.length;
  const eBonus = pBonus * wheelEv;
  const eLineTotal = eLine; // 総ベット単位 = ライン単位×ライン数/ライン数
  if (lambda >= 1) throw new Error('フリースピンが発散します');
  const free = (lambda / (1 - lambda)) * (t.freeMult * (eLineTotal + eScatter) + eBonus);
  const res: RtpBreakdown = {
    line: eLineTotal, scatter: eScatter, bonus: eBonus, free, jackpot: JACKPOT_CONTRIBUTION,
    total: eLineTotal + eScatter + eBonus + free + JACKPOT_CONTRIBUTION,
    freeTriggerRate: pFree, bonusRate: pBonus,
  };
  return res;
}

/** 当選頻度と分散をシード固定のシミュレーションで推定（表示用） */
export function estimateStats(t: ThemeDef, n = 20000) {
  const r = new SeededRng(12345);
  let hits = 0, sum = 0, sq = 0;
  for (let i = 0; i < n; i++) {
    const res = spinSlot(t, 1, r);
    const x = res.payout / res.totalBet;
    if (res.payout > 0) hits++;
    sum += x; sq += x * x;
  }
  const mean = sum / n;
  return { hitRate: hits / n, sd: Math.sqrt(sq / n - mean * mean) };
}

export { LINE_SYMS };
