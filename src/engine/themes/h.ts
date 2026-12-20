// テーマの定義で使う小さな道具（対象の選び方・条件）。状態を変えない。乱数を使わない。
import { COUNTRY_MAP, HOME } from '../wx/countries';
import { nominalGdp } from '../wx/model';
import type { Company, SectorId } from '../types';
import type { CountryId, IndustryId, CountryState } from '../wx/types';
import type { Ctx, ThTarget } from './types';

/** 業種（国内企業はセクターから近い産業） */
export const SECTOR_INDS: Record<SectorId, IndustryId[]> = {
  infra: ['power', 'construction'], food: ['foodmfg', 'beverage', 'agri'], pharma: ['pharma'], finance: ['bank', 'insurance'],
  realestate: ['realestate'], energy: ['power', 'renew', 'oilgas'], cyber: ['cyber', 'software'], semi: ['foundry', 'chipdesign', 'semiequip', 'memory'],
  ai: ['ai', 'software', 'cloud'], robotics: ['robotics'], biotech: ['biotech'], space: ['space', 'aero'], startup: ['software'],
  auto: ['auto', 'ev'], industrial: ['construction', 'robotics'], consumer: ['retail', 'restaurant', 'hotel', 'entertainment'],
  materials: ['mining'], logistics: ['logistics', 'shipping'], telecom: ['network', 'optical'],
};
export const indsOf = (c: Company): IndustryId[] => (c.ind ? [c.ind] : SECTOR_INDS[c.sector] ?? []);
export const hasInd = (c: Company, xs: IndustryId[]) => indsOf(c).some((i) => xs.includes(i));
export const ctyOf = (c: Company): CountryId => (c.cty ?? HOME) as CountryId;

export const cs = (x: Ctx) => x.w.countries;
export const C = (x: Ctx, id?: CountryId) => (id ? x.w.countries.find((c) => c.id === id) : undefined);
export const big = (x: Ctx, n = 8) => [...cs(x)].sort((a, b) => nominalGdp(b) - nominalGdp(a)).slice(0, n);
export const EM: CountryId[] = ['indra', 'hekinan', 'nusalia', 'verde', 'aztelia', 'kalahari', 'huaron'];
export const isEm = (id: CountryId) => EM.includes(id);
export const res = (id: CountryId, k: string) => (COUNTRY_MAP[id]?.res as Record<string, number> | undefined)?.[k] ?? 0;
export const indW = (id: CountryId, k: IndustryId) => (COUNTRY_MAP[id]?.ind as Record<string, number> | undefined)?.[k] ?? 0;
export const gdp = (c: CountryState) => nominalGdp(c);
export const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const wInfl = (x: Ctx) => avg(cs(x).map((c) => c.infl));
export const wStress = (x: Ctx) => avg(cs(x).map((c) => c.stress));
export const indOf = (x: Ctx, id: IndustryId) => x.w.inds.find((i) => i.id === id);
export const com = (x: Ctx, id: string) => x.w.comms.find((c) => c.id === id);
/** 資源価格の水準（基準価格に対する比） */
export const comLvl = (x: Ctx, id: string) => { const c = com(x, id); return c ? c.price / c.cost : 1; };

/** 国の条件で対象を作る */
export const ctys = (x: Ctx, f: (c: CountryState) => boolean): ThTarget[] => cs(x).filter(f).map((c) => ({ c: c.id }));
/** 国の組（主・第2）。最大 n 組 */
export function pairs(x: Ctx, f: (a: CountryState, b: CountryState) => boolean, n = 12): ThTarget[] {
  const out: ThTarget[] = [];
  const L = cs(x);
  for (const a of L) for (const b of L) { if (a === b || !f(a, b)) continue; out.push({ c: a.id, c2: b.id }); if (out.length >= n) return out; }
  return out;
}

/** 上場企業の条件で対象を作る */
export const cos = (x: Ctx, f: (c: Company) => boolean): ThTarget[] => x.listed().filter(f).map((c) => ({ co: c.id, c: ctyOf(c) }));
/** 企業の組（同じ業種の大きい方を第2に） */
export function coPairs(x: Ctx, f: (a: Company) => boolean, g: (a: Company, b: Company) => boolean = (a, b) => a.sector === b.sector): ThTarget[] {
  const L = x.listed();
  const out: ThTarget[] = [];
  for (const a of L) {
    if (!f(a)) continue;
    const b = L.find((y) => y !== a && g(a, y));
    if (b) out.push({ co: a.id, co2: b.id, c: ctyOf(a) });
    if (out.length >= 40) break;
  }
  return out;
}
export const capOf = (c: Company) => c.price * c.shares;
export const homeCo = (c: Company) => !c.cty || c.cty === HOME;
/** 消費者向け（小売・外食・ホテル・娯楽・食品・飲料） */
export const consumerCo = (c: Company) => hasInd(c, ['retail', 'restaurant', 'hotel', 'entertainment', 'foodmfg', 'beverage', 'conv']);
export const pickN = <T>(xs: T[], n: number) => xs.slice(0, n);
