// v22：クラシックスロット（3リール×3段・5ライン）。プログレッシブなし（そのぶん基本の還元率が高い）
// 抽選は各リールの停止位置を casinoRng で1回ずつ決めるだけ。演出は結果に合わせて止める（結果を変えない）。
// RTP は全停止位置の組み合わせを数え上げて厳密に計算する（computeClassic）。
import { randInt, SeededRng, type Rng } from '../engine/rng';

export type CSym = 'X' | 'CH' | 'LE' | 'OR' | 'PL' | 'GR' | 'ML' | 'BE' | 'B1' | 'B2' | 'B3' | 'S7' | 'GB' | 'CR' | 'DI' | 'W';
/** 配当の条件：シンボル、またはグループ（ANYBAR・ANYFRUIT・ANY＝空白以外・*＝何でも） */
export type CPat = CSym | 'ANYBAR' | 'ANYFRUIT' | 'ANY' | '*';
export interface CRule { p: [CPat, CPat, CPat]; pay: number; name: string }
export interface ClassicDef {
  id: string; name: string; kind: string; tagline: string;
  volatility: '低' | '中' | '高';
  /** 各リールのシンボルの数（停止位置の数＝合計） */
  reels: Partial<Record<CSym, number>>[];
  /** 配当表（ライン賭け金に対する倍率。1ラインで最も高い1つだけ） */
  rules: CRule[];
  /** ワイルド（W）が代わりになったときの倍率（1枚につき） */
  wildMult: number;
  palette: { bg: string; panel: string; frame: string; accent: string; glow: string };
  sound: 'bell' | 'synth' | 'pad' | 'gong' | 'ticker';
}

export const CLINES: number[][] = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
export const CLINE_BETS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
export const BARS: CSym[] = ['B1', 'B2', 'B3'];
export const FRUITS: CSym[] = ['CH', 'LE', 'OR', 'PL', 'GR', 'ML'];

export const CSYM_NAME: Record<CSym, string> = {
  X: '空白', CH: 'チェリー', LE: 'レモン', OR: 'オレンジ', PL: 'プラム', GR: 'ぶどう', ML: 'スイカ', BE: 'ベル',
  B1: 'BAR', B2: 'ダブルBAR', B3: 'トリプルBAR', S7: 'セブン', GB: '金の延べ棒', CR: '王冠', DI: 'ダイヤ', W: 'ワイルド',
};

export const CLASSICS: ClassicDef[] = [
  {
    id: 'classic7', name: 'CLASSIC 7', kind: 'クラシック', tagline: 'セブンとBARの昔ながらの3リール', volatility: '中',
    reels: [
      { X: 20, CH: 3, B1: 5, B2: 3, B3: 2, S7: 2 },
      { X: 20, CH: 3, B1: 5, B2: 3, B3: 2, S7: 2 },
      { X: 20, CH: 3, B1: 5, B2: 3, B3: 2, S7: 2 },
    ],
    rules: [
      { p: ['S7', 'S7', 'S7'], pay: 500, name: 'セブン3つ' },
      { p: ['B3', 'B3', 'B3'], pay: 140, name: 'トリプルBAR3つ' },
      { p: ['B2', 'B2', 'B2'], pay: 100, name: 'ダブルBAR3つ' },
      { p: ['B1', 'B1', 'B1'], pay: 25, name: 'BAR3つ' },
      { p: ['ANYBAR', 'ANYBAR', 'ANYBAR'], pay: 15, name: 'BARの組み合わせ3つ' },
      { p: ['CH', 'CH', 'CH'], pay: 60, name: 'チェリー3つ' },
      { p: ['CH', 'CH', '*'], pay: 10, name: '左からチェリー2つ' },
      { p: ['CH', '*', '*'], pay: 4, name: '左端にチェリー' },
    ],
    wildMult: 1,
    palette: { bg: '#130708', panel: '#1f0d0e', frame: '#c9a24f', accent: '#d9343f', glow: '#f3d48a' },
    sound: 'bell',
  },
  {
    id: 'fruit', name: 'FRUIT PARTY', kind: 'フルーツ', tagline: '小さな当たりがよく出るフルーツ機', volatility: '低',
    reels: [
      { X: 16, CH: 4, LE: 4, OR: 4, PL: 3, GR: 3, ML: 2, BE: 2, S7: 1 },
      { X: 16, CH: 4, LE: 4, OR: 4, PL: 3, GR: 3, ML: 2, BE: 2, S7: 1 },
      { X: 16, CH: 4, LE: 4, OR: 4, PL: 3, GR: 3, ML: 2, BE: 2, S7: 1 },
    ],
    rules: [
      { p: ['S7', 'S7', 'S7'], pay: 500, name: 'セブン3つ' },
      { p: ['BE', 'BE', 'BE'], pay: 200, name: 'ベル3つ' },
      { p: ['ML', 'ML', 'ML'], pay: 100, name: 'スイカ3つ' },
      { p: ['GR', 'GR', 'GR'], pay: 50, name: 'ぶどう3つ' },
      { p: ['PL', 'PL', 'PL'], pay: 30, name: 'プラム3つ' },
      { p: ['OR', 'OR', 'OR'], pay: 25, name: 'オレンジ3つ' },
      { p: ['LE', 'LE', 'LE'], pay: 20, name: 'レモン3つ' },
      { p: ['CH', 'CH', 'CH'], pay: 15, name: 'チェリー3つ' },
      { p: ['ANYFRUIT', 'ANYFRUIT', 'ANYFRUIT'], pay: 5, name: 'フルーツの組み合わせ3つ' },
      { p: ['CH', 'CH', '*'], pay: 4, name: '左からチェリー2つ' },
      { p: ['CH', '*', '*'], pay: 2, name: '左端にチェリー' },
    ],
    wildMult: 1,
    palette: { bg: '#071209', panel: '#0d1f12', frame: '#c9a24f', accent: '#5fcf6a', glow: '#ffe28a' },
    sound: 'pad',
  },
  {
    id: 'goldrush', name: 'GOLD RUSH', kind: 'ゴールド', tagline: '金のワイルドが配当を2倍・4倍にする高額配当機', volatility: '高',
    reels: [
      { X: 24, B1: 5, S7: 3, GB: 2, CR: 2, DI: 1, W: 1 },
      { X: 24, B1: 5, S7: 3, GB: 2, CR: 2, DI: 1, W: 1 },
      { X: 24, B1: 5, S7: 3, GB: 2, CR: 2, DI: 1, W: 1 },
    ],
    rules: [
      { p: ['W', 'W', 'W'], pay: 3000, name: 'ワイルド3つ' },
      { p: ['DI', 'DI', 'DI'], pay: 750, name: 'ダイヤ3つ' },
      { p: ['CR', 'CR', 'CR'], pay: 220, name: '王冠3つ' },
      { p: ['GB', 'GB', 'GB'], pay: 130, name: '金の延べ棒3つ' },
      { p: ['S7', 'S7', 'S7'], pay: 50, name: 'セブン3つ' },
      { p: ['B1', 'B1', 'B1'], pay: 15, name: 'BAR3つ' },
      { p: ['ANY', 'ANY', 'ANY'], pay: 2, name: '空白以外3つ' },
    ],
    wildMult: 2,
    palette: { bg: '#100c03', panel: '#1b1406', frame: '#e3bf5a', accent: '#e3bf5a', glow: '#fff0b8' },
    sound: 'gong',
  },
];
export const CLASSIC_MAP = Object.fromEntries(CLASSICS.map((c) => [c.id, c])) as Record<string, ClassicDef>;

const ORDER: CSym[] = ['X', 'CH', 'LE', 'OR', 'PL', 'GR', 'ML', 'BE', 'B1', 'B2', 'B3', 'S7', 'GB', 'CR', 'DI', 'W'];
/** シンボル数からリール帯を作る。同じシンボルが固まらないよう、空白と交互に散らばらせる */
export function buildCStrip(counts: Partial<Record<CSym, number>>, reel: number): CSym[] {
  const items: { k: number; s: CSym }[] = [];
  ORDER.forEach((s, si) => {
    const n = counts[s] ?? 0;
    for (let j = 0; j < n; j++) items.push({ k: (j + 0.5 + ((si * 0.173 + reel * 0.29) % 0.5)) / n, s });
  });
  items.sort((a, b) => a.k - b.k || ORDER.indexOf(a.s) - ORDER.indexOf(b.s));
  return items.map((i) => i.s);
}
const cache = new Map<string, CSym[][]>();
export function cstrips(m: ClassicDef): CSym[][] {
  let s = cache.get(m.id);
  if (!s) { s = m.reels.map((c, i) => buildCStrip(c, i)); cache.set(m.id, s); }
  return s;
}
export const cwindow = (strip: CSym[], stop: number): CSym[] => [strip[stop % strip.length], strip[(stop + 1) % strip.length], strip[(stop + 2) % strip.length]];

function matchOne(p: CPat, s: CSym): 'yes' | 'wild' | 'no' {
  if (p === '*') return 'yes';
  if (s === 'X') return 'no';
  if (p === s) return 'yes';
  const grp = p === 'ANY' || (p === 'ANYBAR' && BARS.includes(s)) || (p === 'ANYFRUIT' && FRUITS.includes(s));
  if (grp) return 'yes';
  if (s === 'W') return 'wild';
  return 'no';
}

/** 1ラインの配当（ライン賭け金に対する倍率）。ワイルドが代わりになった枚数だけ wildMult を掛ける */
export function evalCLine(m: ClassicDef, syms: CSym[]): { mult: number; rule: number } {
  // ワイルドだけが3つ揃ったときは「ワイルド3つ」の役だけ（ほかの役の代わりにして倍率を重ねない）
  if (syms[0] === 'W' && syms[1] === 'W' && syms[2] === 'W') {
    const wi = m.rules.findIndex((r) => r.p.every((x) => x === 'W'));
    if (wi >= 0) return { mult: m.rules[wi].pay, rule: wi };
  }
  let best = { mult: 0, rule: -1 };
  m.rules.forEach((r, ri) => {
    let w = 0;
    for (let i = 0; i < 3; i++) {
      const x = matchOne(r.p[i], syms[i]);
      if (x === 'no') return;
      if (x === 'wild') w++;
    }
    const mult = r.pay * Math.pow(m.wildMult, w);
    if (mult > best.mult) best = { mult, rule: ri };
  });
  return best;
}

export interface CLineWin { line: number; rule: number; amount: number }
export interface ClassicResult { stops: number[]; grid: CSym[][]; wins: CLineWin[]; totalBet: number; payout: number }

export function spinClassic(m: ClassicDef, lineBet: number, r: Rng): ClassicResult {
  const st = cstrips(m);
  const stops = st.map((s) => randInt(r, s.length));
  const grid = st.map((s, i) => cwindow(s, stops[i]));
  const wins: CLineWin[] = [];
  CLINES.forEach((ln, li) => {
    const e = evalCLine(m, ln.map((row, reel) => grid[reel][row]));
    if (e.mult > 0) wins.push({ line: li, rule: e.rule, amount: e.mult * lineBet });
  });
  const totalBet = lineBet * CLINES.length;
  return { stops, grid, wins, totalBet, payout: wins.reduce((a, w) => a + w.amount, 0) };
}

export interface ClassicStats { rtp: number; hit: number; sd: number; top: number; ruleP: number[] }
const statCache = new Map<string, ClassicStats>();
/** 全停止位置の組み合わせを数え上げる（RTP・当選頻度・標準偏差・各役の出る確率）。厳密値 */
export function computeClassic(m: ClassicDef): ClassicStats {
  const c = statCache.get(m.id);
  if (c) return c;
  const st = cstrips(m);
  const [A, B, C] = st;
  let n = 0, sum = 0, sq = 0, hits = 0;
  const ruleP = m.rules.map(() => 0);
  for (let a = 0; a < A.length; a++) for (let b = 0; b < B.length; b++) for (let d = 0; d < C.length; d++) {
    const g = [cwindow(A, a), cwindow(B, b), cwindow(C, d)];
    let pay = 0;
    for (const ln of CLINES) {
      const e = evalCLine(m, ln.map((row, reel) => g[reel][row]));
      pay += e.mult;
      if (e.rule >= 0) ruleP[e.rule]++;
    }
    const x = pay / CLINES.length; // 総ベットに対する倍率
    n++; sum += x; sq += x * x; if (pay > 0) hits++;
  }
  const mean = sum / n;
  const res: ClassicStats = {
    rtp: mean, hit: hits / n, sd: Math.sqrt(sq / n - mean * mean),
    top: Math.max(...m.rules.map((r) => r.pay)) * (m.wildMult > 1 ? 1 : 1),
    ruleP: ruleP.map((x) => x / (n * CLINES.length)),
  };
  statCache.set(m.id, res);
  return res;
}

/** シミュレーション（検証用） */
export function simulateClassic(m: ClassicDef, spins: number, seed = 1) {
  const r = new SeededRng(seed);
  let bet = 0, pay = 0;
  for (let i = 0; i < spins; i++) { const x = spinClassic(m, 1, r); bet += x.totalBet; pay += x.payout; }
  return pay / bet;
}
