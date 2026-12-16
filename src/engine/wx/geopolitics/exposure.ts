// 世界情勢（v32）：プレイヤーの保有資産のうち、ある国々に関係する分（株式・投資信託の組入・自社の海外事業）。状態を変えない
import type { Company } from '../../types';
import { isoOf } from '../world/registry';

export interface ExpoHost {
  s: { holdings: Record<string, { shares: number }>; cash: number };
  companies(): Company[];
  fxOf(c: Company): number;
  /** 投資信託：保有する（ファンドid, 評価額, 組入 [銘柄id, 株数]） */
  funds(): { v: number; pos: { id: string; sh: number }[] }[];
  /** 自社：会社の評価額と、国ごとの事業（直近30日の売上） */
  firms(): { value: number; segs: { iso: string; rev: number }[] }[];
  total(): number;
}

export const isoOfCompany = (c: Pick<Company, 'cty'> & { iso?: string }) => c.iso ?? (c.cty ? isoOf(c.cty) : 'JP');

export interface Expo { amount: number; share: number; stocks: number; funds: number; biz: number; byIso: Record<string, number> }

export function playerExposure(h: ExpoHost, isos: string[], weights?: Record<string, number>): Expo {
  const set = new Set(isos);
  const w = (iso: string) => (set.has(iso) ? weights?.[iso] ?? 1 : 0);
  const byId = new Map(h.companies().map((c) => [c.id, c]));
  const byIso: Record<string, number> = {};
  let amount = 0, stocks = 0, funds = 0, biz = 0;
  for (const [id, x] of Object.entries(h.s.holdings)) {
    const c = byId.get(id);
    if (!c || !x.shares) continue;
    const iso = isoOfCompany(c as Company & { iso?: string });
    const k = w(iso);
    if (!k) continue;
    const v = x.shares * c.price * h.fxOf(c) * k;
    amount += v; stocks++; byIso[iso] = (byIso[iso] ?? 0) + v;
  }
  for (const f of h.funds()) {
    let tot = 0, hit = 0;
    for (const p of f.pos) { const c = byId.get(p.id); if (!c) continue; const v = p.sh * c.price * h.fxOf(c); tot += v; hit += v * w(isoOfCompany(c as Company & { iso?: string })); }
    if (tot > 0 && hit > 0) { amount += f.v * hit / tot; funds++; }
  }
  for (const f of h.firms()) {
    const tot = f.segs.reduce((a, s) => a + Math.max(0, s.rev), 0);
    const hit = f.segs.reduce((a, s) => a + Math.max(0, s.rev) * w(s.iso), 0);
    if (hit > 0 && tot > 0) { amount += f.value * hit / tot; biz++; }
  }
  const total = Math.max(1, h.total());
  return { amount: Math.round(amount), share: amount / total, stocks, funds, biz, byIso };
}
