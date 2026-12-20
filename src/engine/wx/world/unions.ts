// 共通通貨と固定相場（v18）。詳細シミュレーションの国どうしの為替・政策金利をそろえる。乱数は使わない。
// ・ユーロ：ドイツ・フランス・オランダ（内部 id：eisen・lumiere・nederia）は同じユーロ。為替は名目GDPで重みづけた平均にそろえ、
//   政策金利は欧州中央銀行の1つの金利（3か国の金利の重みつき平均）にそろえる。
// ・サウジアラビア（alzahra）のリヤルは米ドルに固定（1ドル＝3.75リヤル）。
import type { CountryId, WxState } from '../types';
import { nominalGdp } from '../model';

export const EURO_DETAILED: CountryId[] = ['eisen', 'lumiere', 'nederia'];
/** 米ドルに固定する詳細国：[国, 1ドルあたりの現地通貨] */
export const USD_PEG_DETAILED: [CountryId, number][] = [['alzahra', 3.75]];

const find = (w: WxState, id: CountryId) => w.countries.find((c) => c.id === id);

/** 為替をそろえる。各国の為替の対数変化（円建て）を返す（企業の株価換算に足す） */
export function linkCurrencies(w: WxState, extra?: CountryId[][]): [CountryId, number][] {
  const out: [CountryId, number][] = [];
  // v40：ゲームの中で通貨統合を終えた連合（企業グループ・国の興亡の nations.ts）。同じ方法でそろえる
  for (const mem of extra ?? []) {
    const cs = mem.map((id) => find(w, id)).filter((c): c is NonNullable<typeof c> => !!c && !EURO_DETAILED.includes(c.id) && !USD_PEG_DETAILED.some(([p]) => p === c.id));
    if (cs.length < 2) continue;
    let lw = 0, wt = 0;
    for (const c of cs) { const g = Math.max(1, nominalGdp(c)); lw += Math.log(c.fx) * g; wt += g; }
    const common = Math.exp(lw / wt);
    for (const c of cs) { out.push([c.id, Math.log(common / c.fx)]); c.fx = common; }
  }
  const eu = EURO_DETAILED.map((id) => find(w, id)).filter((c): c is NonNullable<typeof c> => !!c);
  if (eu.length > 1) {
    let lw = 0, wt = 0;
    for (const c of eu) { const g = Math.max(1, nominalGdp(c)); lw += Math.log(c.fx) * g; wt += g; }
    const common = Math.exp(lw / wt);
    for (const c of eu) { out.push([c.id, Math.log(common / c.fx)]); c.fx = common; }
  }
  const us = find(w, 'armelia');
  if (us) for (const [id, per] of USD_PEG_DETAILED) {
    const c = find(w, id);
    if (!c) continue;
    const pegged = us.fx / per;
    out.push([id, Math.log(pegged / c.fx)]);
    c.fx = pegged;
  }
  return out;
}

/** 政策金利をそろえる（ユーロ圏は1つの金利） */
export function linkRates(w: WxState): void {
  const eu = EURO_DETAILED.map((id) => find(w, id)).filter((c): c is NonNullable<typeof c> => !!c);
  if (eu.length < 2) return;
  let r = 0, wt = 0;
  for (const c of eu) { const g = Math.max(1, nominalGdp(c)); r += c.rate * g; wt += g; }
  const ecb = Math.round((r / wt) * 100) / 100;
  for (const c of eu) c.rate = ecb;
}
