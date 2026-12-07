// 開発者専用：自動バグ検査（デバッグパネルから実行）。公開ビルドには含めない（DevPanel からだけ読み込む）
// いまの状態は変えない：検査はセーブを複製した別のゲームで行う
import { Game } from '../../engine/game';
import { SeededRng } from '../../engine/rng';
import { deserialize, serialize } from '../../engine/save';
import type { GameState } from '../../engine/types';

export interface CheckResult { name: string; ok: boolean; detail: string; ms: number }

/** 状態の中の NaN・Infinity（最初の数件のパス） */
export function badNumbers(o: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (out.length >= 10) return out;
  if (typeof o === 'number') { if (!Number.isFinite(o)) out.push(`${path}=${o}`); return out; }
  if (!o || typeof o !== 'object' || seen.has(o)) return out;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return out;
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) badNumbers(o[i], `${path}[${i}]`, out, seen); return out; }
  for (const [k, v] of Object.entries(o)) badNumbers(v, `${path}.${k}`, out, seen);
  return out;
}

const timed = (name: string, fn: () => string | null): CheckResult => {
  const t0 = performance.now();
  let detail: string | null;
  try { detail = fn(); } catch (e) { detail = `例外: ${(e as Error).message}`; }
  return { name, ok: detail === null, detail: detail ?? '問題なし', ms: Math.round(performance.now() - t0) };
};

export function runChecks(g: Game, days = 30): CheckResult[] {
  const out: CheckResult[] = [];
  const s = g.s;
  out.push(timed('NaN・Infinity がない', () => { const b = badNumbers(s); return b.length ? b.join(', ') : null; }));
  out.push(timed('現金が0以上で数値', () => (Number.isFinite(s.cash) && s.cash >= -1 ? null : `現金 ${s.cash}`)));
  out.push(timed('保有株の数・拘束が正しい', () => {
    const bad = Object.entries(s.holdings).filter(([, h]) => h.shares < 0 || h.reserved < 0 || h.reserved > h.shares + 1e-9).map(([id]) => id);
    return bad.length ? bad.join(', ') : null;
  }));
  out.push(timed('保有株の会社が存在する', () => {
    const miss = Object.keys(s.holdings).filter((id) => !g.company(id));
    return miss.length ? miss.join(', ') : null;
  }));
  out.push(timed('注文の拘束金と保有の拘束が一致', () => {
    const buy = s.orders.reduce((a, o) => a + (o.reservedCash ?? 0), 0) + (s.ipos ?? []).reduce((a, x) => a + (x.app?.reserved ?? 0), 0);
    return Math.abs(buy - (s.reservedCash ?? 0)) > 1 ? `注文・IPO申込の合計 ${Math.round(buy)} ≠ 拘束金 ${Math.round(s.reservedCash ?? 0)}` : null;
  }));
  out.push(timed('会社の数値が有限', () => {
    const bad = g.firm.active().filter((f) => !Number.isFinite(f.cash) || !Number.isFinite(f.value) || f.emp < 0).map((f) => f.name);
    return bad.length ? bad.join(', ') : null;
  }));
  out.push(timed('株価が正の数', () => {
    const bad = s.companies.filter((c) => c.status !== 'delisted' && !(c.price > 0)).map((c) => c.ticker);
    return bad.length ? bad.slice(0, 8).join(', ') : null;
  }));
  out.push(timed('保存→読み込みで同じ', () => {
    const g2 = new Game(deserialize(serialize(s)), new SeededRng(1));
    const d = Math.abs(g2.totalAssets() - g.totalAssets());
    return d > Math.max(10, Math.abs(g.totalAssets()) * 1e-7) ? `総資産が ${Math.round(d)} 変化` : null;
  }));
  out.push(timed(`複製で${days}日進めて資金の整合（現金の変化＝取引履歴）`, () => {
    const st: GameState = deserialize(serialize(s));
    const c = new Game(st, new SeededRng(7));
    c.guardMs = 0; c.decisionsOn = false;
    const problems: string[] = [];
    let lastId = c.s.nextId;
    const money = () => c.s.cash + (c.s.reservedCash ?? 0) - (c.s.conv.cashFlow ?? 0);
    let m0 = money();
    for (let d = 0; d < days; d++) {
      for (let t = 0; t < 8; t++) c.step();
      if (c.s.pendingCasino.length) continue;
      const fresh = (c.s.ledger ?? []).filter((e) => e.id >= lastId);
      const sum = fresh.reduce((a, e) => a + e.amount, 0);
      if (Math.abs(money() - m0 - sum) > fresh.length * 0.5 + 1 && problems.length < 5) problems.push(`${d}日目：変化 ${Math.round(money() - m0)} ≠ 履歴 ${Math.round(sum)}`);
      lastId = c.s.nextId; m0 = money();
    }
    const b = badNumbers(c.s);
    if (b.length) problems.push(`NaN: ${b.slice(0, 3).join(', ')}`);
    return problems.length ? problems.join(' / ') : null;
  }));
  return out;
}

/** 最上位の項目ごとの保存サイズ（KB） */
export function stateSizes(s: GameState): { k: string; kb: number }[] {
  return Object.entries(s).map(([k, v]) => ({ k, kb: Math.round((JSON.stringify(v) ?? '').length / 102.4) / 10 })).sort((a, b) => b.kb - a.kb);
}
