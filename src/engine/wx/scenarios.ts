// 経済シナリオ（新規ゲーム開始時のみ）。初期の金利・物価・景気・産業・評価額を変える。既存のセーブには影響しない。
import { pick, type Rng } from '../rng';
import type { CycleState, GameState } from '../types';
import { COMMODITY_MAP } from './industries';
import type { CountryId, IndustryId, WxState } from './types';

export interface ScenarioDef { id: string; name: string; desc: string }
export const SCENARIOS: ScenarioDef[] = [
  { id: 'standard', name: '標準世界経済', desc: '各国がそれぞれの景気循環の途中にある、平均的な世界から始まります。' },
  { id: 'golden', name: '黄金の経済成長期', desc: '世界中が好景気。低インフレと高成長、強気の市場。いつまで続くかが問題です。' },
  { id: 'crisis', name: '世界金融危機', desc: '大国の金融システムが揺らぎ、信用収縮のさなかから始まります。安く買える資産も多い一方、さらに下がる危険も。' },
  { id: 'ai', name: 'AI産業革命', desc: 'AIが急速に普及し、半導体・データセンター・電力の需要が連鎖的に膨らんでいます。' },
  { id: 'chipbubble', name: '半導体バブル', desc: '半導体株が大きく買われ、各社が工場を建て続けています。供給過剰に転じるのはいつか。' },
  { id: 'housing', name: '不動産バブル', desc: '低金利と融資の拡大で、世界の多くの都市で住宅価格が高騰しています。' },
  { id: 'hyper', name: 'ハイパーインフレ', desc: '資源高と通貨安が重なり、いくつかの国で物価が制御不能になりかけています。国内の物価も高めです。' },
  { id: 'stagnation', name: '長期経済停滞', desc: '低成長・低金利・低インフレが続く世界。どこに成長を見つけるかが鍵になります。' },
  { id: 'emerging', name: '新興国の台頭', desc: '若い人口を持つ新興国が急成長し、世界の資金が流れ込んでいます。' },
  { id: 'energy', name: 'エネルギー危機', desc: '原油と天然ガスが高騰し、地政学リスクが高まった状態から始まります。' },
  { id: 'scarcity', name: '世界的な資源不足', desc: '鉱山への投資不足で多くの資源の在庫が細り、価格が高止まりしています。' },
  { id: 'random', name: 'ランダム世界経済', desc: '各国の景気・物価・金利・産業の状態を大きくばらつかせた、予測しにくい世界です。' },
];

const each = (w: WxState, ids: CountryId[] | 'all', f: (c: WxState['countries'][number]) => void) => { for (const c of w.countries) if (ids === 'all' || ids.includes(c.id)) f(c); };
const ind = (w: WxState, id: IndustryId, f: (s: WxState['inds'][number]) => void) => f(w.inds.find((x) => x.id === id)!);

/** シナリオを適用する（新規ゲームのみ） */
export function applyScenario(s: GameState, w: WxState, id: string, r: Rng) {
  w.scenario = id;
  const e = s.economy;
  const home = (st: CycleState) => { e.state = st; e.stateDays = 0; };
  switch (id) {
    case 'golden':
      each(w, 'all', (c) => { c.gap += 1.6; c.gapV = 0.004; c.senti = 0.4; c.conf = 66; c.stkVal = 1.15; c.credit = 0.3; });
      home('boom'); e.sentiment = 0.5; e.gdp = 3.4;
      for (const x of w.inds) x.trend += 1.5;
      break;
    case 'crisis':
      each(w, ['armelia', 'albion', 'lumiere', 'eisen'], (c) => { c.stress = 0.66; c.gap -= 2.5; c.gapV = -0.01; c.stkVal = 0.78; c.senti = -0.6; c.credit = -0.5; c.hpiMom = -6; });
      each(w, 'all', (c) => { c.gap -= 1; c.senti -= 0.3; c.stkVal *= 0.9; });
      home('crisis'); e.sentiment = -0.7; e.gdp = -2;
      w.tension = 0.4;
      break;
    case 'ai':
      ind(w, 'ai', (x) => { x.trend = 38; x.g = 40; x.stage = 'surge'; x.val = 1.6; });
      ind(w, 'datacenter', (x) => { x.trend = 22; x.g = 25; x.stage = 'surge'; x.val = 1.4; });
      ind(w, 'chipdesign', (x) => { x.trend = 20; x.g = 24; x.val = 1.5; });
      ind(w, 'memory', (x) => { x.g = 15; x.val = 1.3; });
      ind(w, 'optical', (x) => { x.trend = 18; x.val = 1.3; });
      ind(w, 'power', (x) => { x.trend = 5; });
      each(w, ['armelia', 'suikai', 'hanseong'], (c) => { c.stkVal = 1.2; c.gap += 0.8; });
      break;
    case 'chipbubble':
      for (const k of ['memory', 'foundry', 'semiequip', 'chipdesign'] as IndustryId[]) ind(w, k, (x) => { x.val = 2.1; x.g = 22; x.stage = 'surge'; x.pipe = x.pipe.map(() => 0.06); });
      each(w, ['suikai', 'hanseong'], (c) => { c.stkVal = 1.35; c.gap += 1.2; });
      break;
    case 'housing':
      each(w, ['armelia', 'albion', 'huaron', 'ocia', 'maplia', 'hanseong', 'meridia'], (c) => { c.hpi = 140; c.hpiMom = 9; c.credit = 0.6; c.rate = Math.max(0.5, c.rate - 1.5); c.rateEff = c.rate; });
      ind(w, 'realestate', (x) => { x.val = 1.4; x.g = 9; });
      ind(w, 'construction', (x) => { x.g = 8; });
      break;
    case 'hyper':
      each(w, ['verde', 'kalahari', 'aztelia', 'volga', 'nusalia'], (c) => { c.infl = 18 + r.next() * 20; c.inflExp = c.infl * 0.8; c.fx *= 0.75; c.rating = 6; });
      each(w, 'all', (c) => { c.infl += 3; c.inflExp += 2; });
      for (const k of ['crude', 'natgas', 'wheat', 'rice'] as const) { const c = w.comms.find((x) => x.id === k)!; c.price *= 1.45; c.inv = 30; }
      e.inflation = 5.5;
      break;
    case 'stagnation':
      each(w, 'all', (c) => { c.gap -= 1.4; c.pot = Math.max(0.2, c.pot - 0.9); c.inflExp *= 0.4; c.infl *= 0.4; c.rate = Math.max(0, c.rate - 2); c.rateEff = c.rate; c.senti = -0.2; c.conf = 42; });
      for (const x of w.inds) x.trend = Math.min(x.trend, x.trend * 0.6 + 1);
      home('slowdown'); e.inflation = 0.3; e.rate = 0.25; e.gdp = 0.2;
      break;
    case 'emerging':
      each(w, ['indra', 'hekinan', 'nusalia', 'verde', 'aztelia', 'kalahari'], (c) => { c.pot += 2; c.gap += 1.5; c.gapV = 0.006; c.foreign = 0.6; c.stkVal = 1.2; });
      break;
    case 'energy':
      for (const k of ['crude', 'natgas', 'coal'] as const) { const c = w.comms.find((x) => x.id === k)!; c.price = COMMODITY_MAP[k].p0 * (k === 'natgas' ? 2.4 : 1.7); c.inv = 22; c.supply = 0.9; }
      w.tension = 0.75;
      each(w, ['eisen', 'lumiere', 'albion', 'nederia', 'mizuho', 'hanseong'], (c) => { c.gap -= 1; c.infl += 2.5; });
      e.oil = 170; e.inflation = 4.2;
      break;
    case 'scarcity':
      for (const c of w.comms) { if (c.id === 'gold') continue; c.price *= 1.5; c.inv = 25; c.supply = 0.85; }
      break;
    case 'random':
      each(w, 'all', (c) => { c.gap = (r.next() - 0.5) * 8; c.gapV = (r.next() - 0.5) * 0.02; c.infl = Math.max(-1, c.infl + (r.next() - 0.4) * 8); c.inflExp = (c.infl + c.inflExp) / 2; c.stkVal = 0.7 + r.next() * 0.8; c.hpi = 80 + r.next() * 60; c.stress = r.next() < 0.15 ? 0.5 : c.stress; });
      for (const x of w.inds) { x.trend += (r.next() - 0.5) * 16; x.val = 0.6 + r.next() * 1.2; }
      for (const c of w.comms) { if (c.id !== 'gold') c.price *= 0.6 + r.next() * 1.0; }
      home(pick(r, ['boom', 'expansion', 'slowdown', 'recession', 'recovery', 'bubble'] as CycleState[]));
      w.tension = r.next();
      break;
  }
  for (const c of w.countries) { c.stkPrev = c.stk; }
}
