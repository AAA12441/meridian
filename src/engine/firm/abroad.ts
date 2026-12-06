// 海外進出（v18）：進出先の国の条件と進出方法。
// ・国の条件（人件費・賃料・法人税・電力・物流・購買力・市場規模・成長・競合・為替・政治・規制・インフラ・現地の需要）は
//   世界の国・地域の現在の状態（詳細・追加の両方）から計算する。数値はゲーム独自の推定。
// ・低コストの国が必ず有利になるわけではない：物流・品質管理・規制・市場の需要・政治のリスクで売上と原価が変わる。
import type { CountryView } from '../wx/world/lite';
import { WORLD_MAP } from '../wx/world/registry';

export type EntryMode = 'export' | 'branch' | 'sub' | 'factory' | 'jv' | 'acq' | 'fc' | 'list';
export interface EntryDef {
  id: EntryMode;
  name: string;
  desc: string;
  /** 準備費用の倍率（基準：5,000万円＋業種の拠点費用の1割） */
  setup: number;
  /** 売上の倍率・利益率の調整・固定費の倍率・現地の費用の影響の大きさ・政治リスクの影響の大きさ */
  rev: number; gm: number; fixed: number; local: number; risk: number;
  /** 準備中（まだ選べない） */
  soon?: boolean;
}
export const ENTRY_MODES: EntryDef[] = [
  { id: 'export', name: '商品輸出', desc: '国内で作って輸出する。費用は小さいが、物流費・関税の分だけ利益率が下がる', setup: 0.4, rev: 0.6, gm: -0.04, fixed: 0.4, local: 0.1, risk: 0.4 },
  { id: 'branch', name: '海外支店の設立', desc: '営業の拠点を置く。現地の需要に合わせやすいが、現地の人件費・賃料がかかる', setup: 0.7, rev: 0.85, gm: 0, fixed: 0.8, local: 0.6, risk: 0.7 },
  { id: 'sub', name: '現地法人の設立', desc: '現地に会社を作って本格的に事業をする。標準的な進出方法', setup: 1, rev: 1, gm: 0, fixed: 1, local: 1, risk: 1 },
  { id: 'factory', name: '海外工場の建設', desc: '生産拠点を作る。人件費の安い国では原価が下がるが、品質管理・物流・インフラの影響が大きい', setup: 1.6, rev: 1.05, gm: 0.02, fixed: 1.2, local: 1.2, risk: 1.2 },
  { id: 'jv', name: '現地企業との合弁', desc: '現地の企業と組む。規制の厳しい国でも参入しやすいが、利益の一部を分け合う', setup: 0.6, rev: 1, gm: -0.05, fixed: 0.8, local: 0.8, risk: 0.6 },
  { id: 'acq', name: '現地企業の買収', desc: '現地の企業を買う。最初から売上が立つが、準備費用が大きい', setup: 3, rev: 1.15, gm: 0, fixed: 1, local: 1, risk: 0.9 },
  { id: 'fc', name: 'フランチャイズ展開', desc: '現地の加盟店に看板と仕組みを貸す。費用は小さく利益率は高いが、売上（加盟料）は小さい', setup: 0.3, rev: 0.4, gm: 0.25, fixed: 0.25, local: 0.3, risk: 0.5 },
  { id: 'list', name: '海外株式市場への上場', desc: '海外の市場に株式を上場して資金を集める', setup: 0, rev: 0, gm: 0, fixed: 0, local: 0, risk: 0, soon: true },
];
export const ENTRY_MAP = Object.fromEntries(ENTRY_MODES.map((m) => [m.id, m])) as Record<EntryMode, EntryDef>;

export interface CountryCond {
  iso: string;
  name: string;
  /** 日本＝1 とした比率（人件費・賃料・電力・物流費・購買力・市場規模） */
  wage: number; rent: number; power: number; logistics: number; buying: number; market: number;
  tax: number;           // 法人税率（%）
  growth: number;        // 経済成長率（%）
  competition: number;   // 競合の強さ 0..100
  fxRisk: number;        // 為替リスク 0..100
  politics: number;      // 政治リスク 0..100
  regulation: number;    // 外国企業への規制 0..100（参入難易度）
  infra: number;         // インフラ整備 0..100
  demand: number;        // 現地の需要 0..100
  /** 進出できない理由 */
  blocked?: string;
}

/** 国の条件（日本との比較） */
export function countryCond(v: CountryView, jp: CountryView, sanctioned: boolean): CountryCond {
  const d = v.def;
  const energyImporter = !d.res.some((r) => r === 'crude' || r === 'natgas' || r === 'coal');
  const cond: CountryCond = {
    iso: v.iso, name: d.name,
    wage: v.wage / Math.max(1, jp.wage),
    rent: Math.pow(v.gdpPc / Math.max(1, jp.gdpPc), 0.6) * (d.pop < 6 && v.gdpPc > 30000 ? 1.6 : 1),
    power: (energyImporter ? 1.1 : 0.7) * (0.8 + (100 - v.infra) / 250),
    logistics: 0.7 + (100 - v.infra) / 80 + (d.region === 'ea' || d.region === 'sea' ? 0 : 0.25),
    buying: v.gdpPc / Math.max(1, jp.gdpPc),
    market: v.gdpUsd / Math.max(1, jp.gdpUsd),
    tax: d.tax,
    growth: v.growth,
    competition: Math.round(Math.min(100, 25 + Math.log10(Math.max(1, v.gdpUsd)) * 15 + (d.mkt === 3 ? 10 : 0))),
    fxRisk: Math.round(Math.min(100, (d.regime === 'E' || v.iso === 'JP' ? 5 : d.regime === 'P' || d.regime === 'D' || d.regime === 'C' ? 15 : 25) + (100 - v.stab) * 0.5 + Math.max(0, v.infl - 5))),
    politics: Math.round(100 - v.stab),
    regulation: v.entry,
    infra: Math.round(v.infra),
    demand: Math.round(Math.min(100, 30 + v.growth * 5 + Math.log10(Math.max(1, v.gdpPc)) * 10 - (v.phase === 'recession' || v.phase === 'depression' || v.phase === 'crisis' ? 15 : 0))),
  };
  if (v.iso === 'JP') cond.blocked = '本拠地（国内）です';
  else if (sanctioned) cond.blocked = '経済制裁の対象のため進出できません';
  else if (v.entry >= 92) cond.blocked = '外国企業の参入が認められていません';
  else if (d.pop < 0.05) cond.blocked = '市場が小さすぎます';
  return cond;
}

/** 進出方法と国の条件から、事業の計算に使う係数を作る（売上・利益率・固定費・品質の不具合の起きやすさ） */
export function abroadFactors(mode: EntryMode, c: CountryCond, d: { gm: number; staff: number; market: number }) {
  const m = ENTRY_MAP[mode];
  // 規制：参入難易度が高いと売上が伸びにくい（合弁は緩和される）
  const reg = 1 - (c.regulation / 100) * (mode === 'jv' ? 0.25 : mode === 'export' ? 0.35 : 0.5);
  // 需要：購買力・現地の需要・競合
  const demand = Math.pow(Math.max(0.03, c.buying), 0.35) * (0.6 + c.demand / 125) * (1.15 - c.competition / 250);
  // 原価：人件費・電力・物流（輸出は国内で作るので現地の人件費の影響が小さい）
  const labor = 1 + (c.wage - 1) * m.local * 0.35;
  const logi = 1 + (c.logistics - 1) * (mode === 'export' ? 0.25 : 0.1);
  const power = 1 + (c.power - 1) * 0.05;
  // 品質管理：インフラが弱く、生産を現地で行うほど不良・遅延が起きやすい
  const quality = (100 - c.infra) / 100 * (mode === 'factory' ? 0.06 : 0.025);
  const gmAdj = m.gm - (labor - 1) * (1 - d.gm) * 0.5 - (logi - 1) * 0.3 - (power - 1) * 0.2 - quality + (30 - c.tax) / 100 * 0.15;
  return {
    rev: m.rev * reg * demand,
    gmAdj: Math.max(-0.25, Math.min(0.2, gmAdj)),
    fixed: m.fixed * (1 + (c.rent - 1) * m.local * 0.5),
    /** 1日あたりの事業の混乱（政治・為替・品質）の起きやすさ */
    riskDay: (c.politics / 100 * 0.0012 + c.fxRisk / 100 * 0.0004 + quality * 0.01) * m.risk,
  };
}

export const isoName = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
