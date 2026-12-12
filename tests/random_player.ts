// ランダム操作プレイヤー（テスト用の共通部品）。integrity_random.test.ts などから使う
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize } from '../src/engine/save';
import { FUND_DEFS } from '../src/engine/funds/defs';
import { COURSE_DEFS } from '../src/engine/career/courses';
import { AREAS, STORE_TYPES } from '../src/engine/conv/data';
import { CLASSICS, spinClassic } from '../src/casino/classic';
import { startIpo } from '../src/engine/firm/ipo';
import { ensureCPlay, setLimit } from '../src/engine/casinoPlay';
import { SOLO_DEFS } from '../src/engine/solo';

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
/** 新しい操作（標準銘柄・ETF・判断カード・会社の上場/人員/新規事業・クラシック・自己制限）も混ぜる */
export let EXTENDED = false;
export const setExtended = (v: boolean) => { EXTENDED = v; };

export function act(g: Game, r: () => number, log: Op[]) {
  const pick = <T,>(a: T[]): T | undefined => (a.length ? a[Math.floor(r() * a.length)] : undefined);
  const day = g.day;
  const rec = (op: string, res: unknown) => {
    const o = res as { ok?: boolean; error?: string; msg?: string };
    const ok = res && typeof res === 'object' && 'ok' in o ? (o.ok || o.error || o.msg || 'ng') : String(res);
    log.push({ day, op, ok: ok as boolean | string });
  };
  // v24：20〜25 は新しい操作、v31：26 は個人事業（EXT=0 のとき従来の20種類だけ）
  const k = Math.floor(r() * (EXTENDED ? 28 : 20));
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
    case 18: {
      // 会社経営（v14）：設立・コンビニの法人化・増資・配当・役員報酬・株式の売却・借入
      const fs = g.firm.active();
      if (!fs.length || r() < 0.05) { const ind = pick(['laundry', 'restaurant', 'ec', 'conv'] as const)!; rec(`found ${ind}`, g.firm.found({ name: `乱数社${g.s.nextId}`, ind, hq: '蒼都', capital: Math.max(100e4, Math.floor(g.s.cash * 0.3 / 1e4) * 1e4), founderPct: 0.5 + r() * 0.5, emp: 1 + Math.floor(r() * 5), units: Math.floor(r() * 2), policy: 'stable', loan: r() < 0.3 ? 1000e4 : 0, angel: 0 })); break; }
      const f = pick(fs)!;
      const x = Math.floor(r() * 6);
      if (x === 0) rec(`firm raise ${f.id}`, g.firm.raise(f, 'player', Math.max(10e4, Math.floor(g.s.cash * 0.1))));
      else if (x === 1) { f.retained = Math.max(f.retained, 0); rec(`firm div ${f.id}`, g.firm.payDividend(f, Math.floor(g.firm.distributable(f) * 0.3))); }
      else if (x === 2) rec(`firm pay ${f.id}`, g.firm.setExecPay(f, Math.floor(r() * 50) * 1e4));
      else if (x === 3) { const p = g.firm.playerShares(f); rec(`firm sell ${f.id}`, g.firm.sellPrivate(f, Math.max(1, Math.floor(p * 0.1)), 'employee')); }
      else if (x === 4) rec(`firm borrow ${f.id}`, g.firm.borrow(f, 300e4, r() < 0.5));
      else { const s = f.segs[0]; if (s) rec(`firm build ${f.id}`, g.firm.buildUnit(f, s)); }
      break;
    }
    case 20: { const row = pick((g.s.lco?.c ?? []).filter((x) => !x.st)); if (row) { const c = g.promoteLco(row.i); if (c) rec(`lco buy ${c.id}`, g.marketOrder(c.id, 'buy', 100 * (1 + Math.floor(r() * 3)))); } break; }
    case 21: { const ids = Object.keys(g.s.etf?.f ?? {}); const id = pick(ids); if (id) { if (r() < 0.6) rec(`etf+ ${id}`, g.etfBuy(id, Math.floor(10_000 + r() * 300_000))); else { const u = g.s.etf!.f[id].u; if (u > 0) rec(`etf- ${id}`, g.etfSell(id, u * (0.2 + r() * 0.8))); } } break; }
    case 22: { const ds = g.decisions(); const d = pick(ds); if (d && d.choices.length) { const ch = pick(d.choices.filter((c) => !c.disabled)); if (ch) rec(`decide ${d.key} ${ch.id}`, g.decide(d.key, ch.id)); } break; }
    case 23: {
      const f = pick(g.firm.active()); if (!f) break;
      const x = Math.floor(r() * 6);
      if (x === 0) rec(`firm buyback ${f.id}`, g.firm.buyback(f, Math.floor(f.cash * 0.05)));
      else if (x === 1) rec(`firm layoff ${f.id}`, g.firm.layoff(f, 0.1));
      else if (x === 2) rec(`firm newseg ${f.id}`, g.firm.newSegment(f, pick(['ec', 'gym', 'laundry'] as const)!));
      else if (x === 3) rec(`firm ipo ${f.id}`, startIpo(g.firm, f, 'growth'));
      else if (x === 4) { const l = pick(f.loans.filter((y) => !y.ext)); if (l) rec(`firm repay ${f.id}`, g.firm.repay(f, l.id, Math.floor(l.bal * 0.5))); }
      else rec(`firm emp ${f.id}`, g.firm.setEmpTarget(f, Math.floor(r() * 40)));
      break;
    }
    case 24: { const m = pick(CLASSICS)!; const lb = pick([10, 50, 200, 1000])!; if (g.casinoDebit(lb * 5)) { const res = spinClassic(m, lb, g.casinoRng); const id = g.casinoPending(`classic:${m.name}`, lb * 5, res.payout, 'test'); if (r() < 0.9) g.casinoResolve(id); log.push({ day, op: `classic ${lb * 5}->${res.payout}`, ok: true }); } break; }
    case 25: { if (r() < 0.2) { setLimit(ensureCPlay(g.s), g.day, { dayBet: r() < 0.5 ? 0 : 50_000, dayLoss: r() < 0.5 ? 0 : 20_000, sessionMin: 0 }); log.push({ day, op: 'casino limit', ok: true }); } break; }
    case 27: { // v27：銀行（預金・ローン・繰上返済・解約）
      const bk = g.bank; const banks = bk.st.banks.filter((b) => b.status !== 'failed' && b.status !== 'merged');
      const b = pick(banks); if (!b) break; const x = r();
      if (x < 0.25) rec(`bank dep ${b.id}`, bk.depositOrdinary(b.id, Math.floor(10_000 + r() * 400_000)));
      else if (x < 0.4) rec(`bank time ${b.id}`, bk.openTime(b.id, Math.floor(10_000 + r() * 300_000), pick([1, 3, 12])!, r() < 0.5));
      else if (x < 0.47) rec(`bank fx ${b.id}`, bk.openFx(b.id, 'armelia', Math.floor(10_000 + r() * 200_000), pick([0, 1, 3])!, r() < 0.5));
      else if (x < 0.65) { const d = pick(bk.st.dep); if (d) rec(`bank wd ${d.id}`, bk.withdraw(d.id, r() < 0.5 ? undefined : Math.floor(d.bal * r()) + 1)); }
      else if (x < 0.78) rec(`bank loan ${b.id}`, bk.borrow({ bank: b.id, kind: pick(['personal', 'auto', 'card'] as const)!, amount: Math.floor(100_000 + r() * 2_000_000), months: pick([12, 36, 60])!, rtype: r() < 0.5 ? 'fixed' : 'variable', method: r() < 0.5 ? 'annuity' : 'principal' }));
      else { const l = pick(bk.st.loans); if (l) { const y = r(); if (y < 0.4) rec(`bank prepay ${l.id}`, bk.prepay(l.id, Math.floor(10_000 + r() * 300_000), r() < 0.5 ? 'term' : 'payment')); else if (y < 0.6) rec(`bank payoff ${l.id}`, bk.payoff(l.id)); else if (y < 0.75) rec(`bank overdue ${l.id}`, bk.payOverdue(l.id)); else if (y < 0.9) rec(`bank card ${l.id}`, bk.cardDraw(l.id, Math.floor(10_000 + r() * 100_000))); else { const t = pick(banks); if (t) rec(`bank refi ${l.id}`, bk.refinance(l.id, t.id)); } } }
      break;
    }
    case 26: { const d = pick(SOLO_DEFS)!; if (r() < 0.15) rec(`solo- ${d.id}`, g.solo.sell(d.id)); else rec(`solo+ ${d.id}`, g.solo.invest(d.id)); break; }
    case 19: { for (const f of g.firm.active()) { for (const d of [...f.decisions]) g.firm.resolve(f, d.id, Math.floor(r() * d.options.length)); for (const a of [...f.approvals]) g.firm.approve(f, a.id, r() < 0.5); } if (r() < 0.02) { const f = pick(g.firm.active()); if (f) rec(`firm liquidate ${f.id}`, g.firm.liquidate(f)); } break; }
  }
}

