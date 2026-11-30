// 競馬：馬券の組み合わせ展開・的中判定・パリミュチュエル方式の払戻計算（純粋関数）
import { BET_NAME, ORDERED, PICKS, type BetType } from './data';
import type { BetSpec } from './types';

/** 出走馬の情報（馬番・枠番・出走しない馬） */
export interface FieldInfo {
  /** 出馬表の馬番（1〜n） */
  nums: number[];
  /** 馬番 → 枠番 */
  frame: Record<number, number>;
  /** 取消・除外の馬番 */
  out: number[];
}

/** 組み合わせのキー（順不同は昇順） */
export function keyOf(t: BetType, combo: number[]): string {
  const c = ORDERED[t] ? combo : [...combo].sort((a, b) => a - b);
  return c.join('-');
}
export const parseKey = (k: string) => k.split('-').map(Number);

/** 複勝の対象着順（7頭以下は2着まで、5頭以上で発売。4頭以下は発売なし） */
export const placeCount = (starters: number) => (starters <= 4 ? 0 : starters <= 7 ? 2 : 3);
/** その券種が発売されるか（枠連は9頭以上、複勝は5頭以上、三連系・ワイドは3頭以上） */
export function isSold(t: BetType, starters: number): boolean {
  if (t === 'plc') return starters >= 5;
  if (t === 'wak') return starters >= 9;
  if (t === 'wid' || t === 'trio' || t === 'tri') return starters >= 3;
  if (t === 'qui' || t === 'exa') return starters >= 2;
  return starters >= 1;
}

function* product(cols: number[][], i = 0, acc: number[] = []): Generator<number[]> {
  if (i === cols.length) { yield acc.slice(); return; }
  for (const v of cols[i]) { acc.push(v); yield* product(cols, i + 1, acc); acc.pop(); }
}
function* combos(arr: number[], k: number, start = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
}
function* perms(arr: number[], k: number, used: boolean[] = [], acc: number[] = []): Generator<number[]> {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = 0; i < arr.length; i++) {
    if (used[i]) continue;
    used[i] = true; acc.push(arr[i]);
    yield* perms(arr, k, used, acc);
    acc.pop(); used[i] = false;
  }
}

export interface Expanded { keys: string[]; invalid: number; dup: number }

/** 1点が有効か（同じ馬の重複・存在しない馬番・取消馬・ゾロ目不可など） */
export function validCombo(t: BetType, c: number[], f: FieldInfo): boolean {
  if (c.length !== PICKS[t]) return false;
  if (t === 'wak') {
    const runners = (fr: number) => f.nums.filter((n) => f.frame[n] === fr && !f.out.includes(n)).length;
    if (c[0] === c[1]) return runners(c[0]) >= 2;
    return c.every((fr) => runners(fr) >= 1);
  }
  if (new Set(c).size !== c.length) return false;
  return c.every((n) => f.nums.includes(n) && !f.out.includes(n));
}

/** 購入方式から全組み合わせを展開（無効・重複は除外して件数を返す） */
export function expand(spec: BetSpec, f: FieldInfo): Expanded {
  const { t, m } = spec;
  const k = PICKS[t];
  const raw: number[][] = [];
  const sel = m === 'norm' ? spec.sel : spec.sel.map((s) => [...new Set(s)]);
  if (m === 'norm') {
    for (const c of sel) raw.push(c);
  } else if (m === 'box') {
    const a = [...(sel[0] ?? [])].sort((x, y) => x - y);
    if (k === 1) for (const x of a) raw.push([x]);
    else if (ORDERED[t]) for (const c of perms(a, k)) raw.push(c);
    else for (const c of combos(a, k)) raw.push(c);
  } else if (m === 'form') {
    if (sel.length >= k) for (const c of product(sel.slice(0, k))) raw.push(c);
  } else if (m === 'nag') {
    const axis = sel[0] ?? [], part = sel[1] ?? [];
    if (axis.length >= 1 && axis.length < k) {
      const need = k - axis.length;
      const partSets = need === 1 ? part.map((p) => [p]) : ORDERED[t] && !spec.multi ? [...perms(part, need)] : [...combos(part, need)];
      for (const ps of partSets) {
        if (ps.some((p) => axis.includes(p)) && t !== 'wak') { raw.push([...axis, ...ps]); continue; } // 重複→無効として数える
        if (!ORDERED[t]) { raw.push([...axis, ...ps]); continue; }
        if (spec.multi) { for (const c of perms([...axis, ...ps], k)) raw.push(c); continue; }
        // 軸の着順を固定（pos は1始まり）
        const pos = (spec.pos && spec.pos.length === axis.length ? spec.pos : axis.map((_, i) => i + 1)).map((p) => p - 1);
        const c = new Array<number>(k);
        pos.forEach((p, i) => (c[p] = axis[i]));
        let pi = 0;
        for (let i = 0; i < k; i++) if (!pos.includes(i)) c[i] = ps[pi++];
        raw.push(c);
      }
    }
  }
  const keys: string[] = [];
  const seen = new Set<string>();
  let invalid = 0, dup = 0;
  for (const c of raw) {
    if (!validCombo(t, c, f)) { invalid++; continue; }
    const key = keyOf(t, c);
    if (seen.has(key)) { dup++; continue; }
    seen.add(key);
    keys.push(key);
  }
  return { keys, invalid, dup };
}

/** WIN5：レースごとに選んだ馬の全組み合わせ */
export function expandW5(sel: number[][], fields: FieldInfo[]): Expanded {
  if (sel.length !== 5) return { keys: [], invalid: 0, dup: 0 };
  let invalid = 0;
  const cols = sel.map((s, i) => {
    const u = [...new Set(s)];
    const ok = u.filter((n) => fields[i]?.nums.includes(n) && !fields[i].out.includes(n));
    invalid += u.length - ok.length;
    return ok.sort((a, b) => a - b);
  });
  const keys: string[] = [];
  if (cols.every((c) => c.length)) for (const c of product(cols)) keys.push(c.join('-'));
  return { keys, invalid, dup: 0 };
}

// ===== 的中 =====
/** 着順（馬番→着順、0は出走せず）から、ありうる上位の並び（同着は入れ替え）を列挙 */
export function topSequences(rank: Record<number, number>, depth = 3): number[][] {
  const byRank = new Map<number, number[]>();
  for (const [n, r] of Object.entries(rank)) if (r > 0) { const a = byRank.get(r) ?? []; a.push(Number(n)); byRank.set(r, a); }
  const ranks = [...byRank.keys()].sort((a, b) => a - b);
  const out: number[][] = [];
  const rec = (ri: number, acc: number[]) => {
    if (acc.length >= depth || ri >= ranks.length) { out.push(acc.slice(0, depth)); return; }
    const grp = byRank.get(ranks[ri])!;
    for (const p of perms(grp, grp.length)) rec(ri + 1, [...acc, ...p]);
  };
  rec(0, []);
  const seen = new Set<string>();
  return out.filter((s) => { const k = s.join('-'); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** 券種ごとの的中組番 */
export function winningKeys(t: BetType, rank: Record<number, number>, frame: Record<number, number>, seqs0?: number[][]): string[] {
  const starters = Object.values(rank).filter((r) => r > 0).length;
  if (!isSold(t, starters)) return [];
  const seqs = seqs0 ?? topSequences(rank, 3);
  const set = new Set<string>();
  const nums = Object.keys(rank).map(Number).filter((n) => rank[n] > 0);
  if (t === 'win') for (const n of nums) { if (rank[n] === 1) set.add(String(n)); }
  if (t === 'plc') { const pc = placeCount(starters); for (const n of nums) if (rank[n] <= pc) set.add(String(n)); }
  if (t === 'wid') {
    const top = nums.filter((n) => rank[n] <= 3);
    for (const c of combos(top, 2)) set.add(keyOf('wid', c));
  }
  for (const s of seqs) {
    if (s.length < 2) continue;
    if (t === 'qui') set.add(keyOf('qui', s.slice(0, 2)));
    if (t === 'exa') set.add(keyOf('exa', s.slice(0, 2)));
    if (t === 'wak') set.add(keyOf('wak', [frame[s[0]], frame[s[1]]]));
    if (s.length < 3) continue;
    if (t === 'trio') set.add(keyOf('trio', s.slice(0, 3)));
    if (t === 'tri') set.add(keyOf('tri', s.slice(0, 3)));
  }
  return [...set];
}

/** 組み合わせに出走しなかった馬（返還対象）が含まれるか */
export function isRefund(t: BetType, key: string, f: FieldInfo): boolean {
  const c = parseKey(key);
  if (t === 'wak') return !validCombo('wak', c, f);
  return c.some((n) => f.out.includes(n));
}

// ===== 払戻 =====
/** 10円未満切り捨て（浮動小数の誤差を吸収） */
export const floor10 = (v: number) => Math.floor((v + 1e-7) / 10) * 10;

/**
 * パリミュチュエル方式の払戻（100円あたり）。
 * pool：返還分を除いた券種の売上合計、votes(k)：その組番の票数（円）。
 * 的中組番が複数（複勝・ワイド・同着）のときは、控除後の売上から的中票の合計を引いた利益を的中組番の数で等分する。
 * 元返し：100円未満になる場合は100円。
 */
export function payouts(pool: number, takeout: number, winners: string[], votes: (k: string) => number): { k: string; y: number }[] {
  if (!winners.length) return [];
  const net = Math.floor(pool * (1 - takeout));
  const W = winners.reduce((a, k) => a + votes(k), 0);
  const profit = net - W;
  return winners.map((k) => {
    const v = votes(k);
    if (!(v > 0)) return { k, y: 0 }; // 誰も買っていない組番（払戻なし）
    const y = floor10((100 * (v + profit / winners.length)) / v);
    return { k, y: Math.max(100, y) };
  });
}

export function betLabel(spec: BetSpec, n: number): string {
  const name = BET_NAME[spec.t];
  const m = spec.m === 'norm' ? '' : spec.m === 'box' ? 'ボックス' : spec.m === 'form' ? 'フォーメーション' : spec.multi ? '流しマルチ' : '流し';
  return `${name}${m ? ' ' + m : ''}（${n}点）`;
}

/** 組み合わせ数の公式（検証・表示用） */
export const nCr = (n: number, r: number) => { if (r > n || r < 0) return 0; let v = 1; for (let i = 0; i < r; i++) v = (v * (n - i)) / (i + 1); return Math.round(v); };
export const nPr = (n: number, r: number) => { if (r > n || r < 0) return 0; let v = 1; for (let i = 0; i < r; i++) v *= n - i; return v; };
