// ランダム操作プレイヤー（テスト用の共通部品）。integrity_random.test.ts などから使う
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { FUND_DEFS } from '../src/engine/funds/defs';
import { COURSE_DEFS } from '../src/engine/career/courses';
import { AREAS, STORE_TYPES } from '../src/engine/conv/data';

export function rngOf(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** 状態の中の NaN・Infinity を探す（最初の数件のパス） */
export function findBadNumbers(o: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (out.length >= 8) return out;
  if (typeof o === 'number') { if (!Number.isFinite(o)) out.push(`${path}=${o}`); return out; }
  if (!o || typeof o !== 'object' || seen.has(o)) return out;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return out;
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) findBadNumbers(o[i], `${path}[${i}]`, out, seen); return out; }
  for (const [k, v] of Object.entries(o)) findBadNumbers(v, `${path}.${k}`, out, seen);
  return out;
}

export function mk(seed: number, cash: number) {
  const g = new Game(newState('normal', seed), new SeededRng(seed + 1));
  g.guardMs = 0;
  g.s.cash = cash;
  return g;
}

export function reload(g: Game, seed: number): Game {
  const s = deserialize(serialize(g.s));
  const g2 = new Game(s, new SeededRng(seed + 99));
  g2.guardMs = 0;
  return g2;
}

export type Op = { day: number; op: string; ok: boolean | string };

export function act(g: Game, r: () => number, log: Op[]) {
  const pick = <T,>(a: T[]): T | undefined => (a.length ? a[Math.floor(r() * a.length)] : undefined);
  const day = g.day;
  const rec = (op: string, res: unknown) => {
    const o = res as { ok?: boolean; error?: string; msg?: string };
    const ok = res && typeof res === 'object' && 'ok' in o ? (o.ok || o.error || o.msg || 'ng') : String(res);
    log.push({ day, op, ok: ok as boolean | string });
  };
  const k = Math.floor(r() * 18);
  const cos = g.s.companies.filter((c) => c.delistDay === undefined);
  switch (k) {
    case 0: case 1: { const c = pick(cos); if (c) rec(`buy ${c.id}`, g.marketOrder(c.id, 'buy', Math.max(1, Math.floor(r() * 5)) * 100)); break; }
    case 2: { const h = pick(Object.keys(g.s.holdings ?? {})); if (h) { const q = g.availableShares(h); if (q > 0) rec(`sell ${h}`, g.marketOrder(h, 'sell', q)); } break; }
    case 3: { const c = pick(cos); if (c) rec(`limit ${c.id}`, g.placeOrder(c.id, r() < 0.5 ? 'buy' : 'sell', 'limit', 100, Math.round(c.price * (0.97 + r() * 0.06)))); break; }
    case 4: { const o = pick(g.s.orders ?? []); if (o) rec(`cancel ${o.id}`, g.cancelOrder(o.id)); break; }
    case 5: { const f = pick(FUND_DEFS); if (f) rec(`fund+ ${f.id}`, g.funds.buy(f.id, Math.floor(10_000 + r() * 500_000))); break; }
    case 6: { const f = pick(FUND_DEFS); const u = f && g.funds.fund(f.id); if (f && u) { const mine = (g.s as any).fundsHold?.[f.id]; void mine; rec(`fund- ${f.id}`, g.funds.sell(f.id, 1 + Math.floor(r() * 50))); } break; }
    case 7: { if (r() < 0.3) { const t = pick(STORE_TYPES.slice(0, 3)); const a = pick(AREAS); if (t && a) rec(`store ${t.id}/${a.id}`, g.conv.openStore(t.id, a.id, { initialStock: true, hireStaff: true })); } break; }
    case 8: { const p = pick(g.s.estate?.market ?? []); if (p && r() < 0.4) rec(`estate+ ${p.id}`, g.estate.buy(p.id, r() < 0.6 ? { bank: 'mirai', kind: r() < 0.5 ? 'fixed' : 'variable', years: 20, down: 0.2 } : undefined)); break; }
    case 9: { const p = pick(g.s.estate?.owned ?? []); if (p && r() < 0.3) rec(`estate- ${p.id}`, g.estate.sellNow(p.id)); break; }
    case 10: { const l = pick(g.s.career?.listings ?? []); if (l) rec(`apply ${l.id}`, g.career.apply(l.id)); const a = pick((g.s.career?.apps ?? []).filter((x: any) => x.st === 'offer')); if (a) rec(`accept ${a.id}`, g.career.accept(a.id)); break; }
    case 11: { const c = pick(COURSE_DEFS); if (c) rec(`course ${c.id}`, g.career.enroll(c.id, { repeat: r() < 0.3 })); break; }
    case 12: { if (r() < 0.05) rec('quit', g.career.quit()); break; }
    case 13: { const amt = Math.floor(1 + r() * 20) * 1000; if (g.casinoDebit(amt)) { const pay = r() < 0.5 ? 0 : amt * 2; const id = g.casinoPending('roulette', amt, pay, 'test'); if (r() < 0.8) g.casinoResolve(id); log.push({ day, op: `casino ${amt}->${pay}`, ok: true }); } break; }
    case 14: {
      const kind = Math.floor(r() * 4);
      if (kind === 0) rec('lottery draw', g.lottery.buyDraw(pick(['mini', 'normal', 'jumbo'] as const)!, 'bara', 1 + Math.floor(r() * 5)));
      else if (kind === 1) { const id = pick(['loto6', 'loto7'] as const)!; rec(`lottery ${id}`, g.lottery.buyLoto(id, g.lottery.quickLoto(id, 1 + Math.floor(r() * 3)), 'quick')); }
      else if (kind === 2) { const res = g.lottery.buyScratch(1 + Math.floor(r() * 3)); rec('scratch', res); if (res.ok) for (const c of res.cards) g.lottery.revealScratch(c.id); }
      else rec('n3', g.lottery.buyNumbers('n3', [{ d: g.lottery.quickDigits(3), t: 'S' as any, q: 1 }]));
      if (r() < 0.3) log.push({ day, op: 'claimAll', ok: String(g.lottery.claimAll()) });
      break;
    }
    case 15: { const races = g.racing.racesOn(g.day).filter((x) => !g.racing.closed(x)); const ra = pick(races); if (ra && ra.e?.length) { const no = 1 + Math.floor(r() * ra.e.length); const t = pick(['win', 'plc', 'qui', 'tri'] as const)!; const sel = t === 'win' || t === 'plc' ? [[no]] : t === 'qui' ? [[no, (no % ra.e.length) + 1]] : [[no, (no % ra.e.length) + 1, ((no + 1) % ra.e.length) + 1]]; rec(`bet ${t} ${ra.id}`, g.racing.buy([{ raceId: ra.id, spec: { t, m: 'norm', sel }, unit: 100 * (1 + Math.floor(r() * 10)) }])); } break; }
    case 16: { rec('gold+', g.buyGold(1 + Math.floor(r() * 30))); if (r() < 0.4) rec('gold-', g.sellGold(1 + Math.floor(r() * 30))); break; }
    case 17: { if (r() < 0.5) rec('bond+', g.buyBond('jgb5', 100_000)); else { const lot = pick((g.s as any).bonds ?? []); if (lot) rec('bond-', g.sellBond((lot as any).id)); } break; }
  }
}

