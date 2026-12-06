// ニュースの分類（画面の絞り込み用）。新しいイベント方式のニュースは項目を持っているので、
// それ以外（既存の国内ニュース・世界経済ニュース）は種類から推定する。
import type { NewsItem } from './types';
import type { NewsCat } from './wx/types';
import type { ArchNews, FlowCat, Sev } from './wx/flow/types';

const CAT_TO_FLOW: Record<NewsCat, FlowCat> = {
  world: 'finance', policy: 'finance', stocks: 'finance', fx: 'finance', crisis: 'finance', commodity: 'energy', earnings: 'corporate',
  tech: 'tech', realestate: 'society', retail: 'consumer', trade: 'intl', govt: 'society',
};
const KIND_TO_FLOW: Record<NewsItem['kind'], FlowCat> = { macro: 'finance', sector: 'corporate', company: 'corporate', earnings: 'corporate', forecast: 'corporate', indicator: 'finance', world: 'finance' };
const DISASTER_RE = /台風|猛暑|大雪|地震|洪水|干ばつ|寒波|噴火|感染症|異常気象/;
const CONV_RE = /コンビニ|小売|最低賃金|食料|食品|物流|人手不足|個人消費|消費税|賃金|訪日|観光|キャッシュレス|仕入れ|原油|小麦|米の|電気料金|猛暑|台風|大雪/;

export const flowCatOf = (n: NewsItem): FlowCat => n.fcat ?? (DISASTER_RE.test(n.title) ? 'disaster' : n.cat ? CAT_TO_FLOW[n.cat] : KIND_TO_FLOW[n.kind]);
/** 重要度（5段階）。既存ニュースは3段階の重要度から換算（1→小規模、2→中規模、3→大規模。定例の金融政策の決定は中規模まで） */
export const sevOf = (n: NewsItem): Sev => n.sev ?? ((n.cat === 'policy' ? Math.min(3, n.importance + 1) : n.importance + 1) as Sev);
/** コンビニ経営に関係するか */
export const convRelated = (n: NewsItem): boolean => n.cv ?? ((!n.countries?.length || n.countries.includes('mizuho')) && CONV_RE.test(n.title));
export const toArch = (n: NewsItem): ArchNews => [n.id, n.day, n.title, flowCatOf(n), sevOf(n), n.tone === 'pos' ? 1 : n.tone === 'neg' ? 2 : 0, n.countries?.[0] ?? '', convRelated(n) ? 1 : 0];

/** 手元に置くニュースの件数（これを超えた分は見出しだけの過去ニュースへ移す） */
export const LIVE_NEWS = 260;

/** 景気サイクルの6段階（表示用。内部の9局面をまとめる） */
export type Cycle6 = 'recovery' | 'boom' | 'overheat' | 'slowdown' | 'slump' | 'crisis';
export const CYCLE6_NAME: Record<Cycle6, string> = { recovery: '景気回復期', boom: '好景気', overheat: '過熱期', slowdown: '景気後退期', slump: '不景気', crisis: '経済危機' };
export const CYCLE6_ORDER: Cycle6[] = ['recovery', 'boom', 'overheat', 'slowdown', 'slump', 'crisis'];
export const cycle6 = (p: import('./wx/types').Phase): Cycle6 =>
  p === 'recovery' ? 'recovery' : p === 'expansion' || p === 'boom' ? 'boom' : p === 'overheat' || p === 'bubble' ? 'overheat' : p === 'slowdown' ? 'slowdown' : p === 'crisis' ? 'crisis' : 'slump';

/** 保有資産に関係するニュースか（保有銘柄そのもの・同じ産業・保有銘柄の国の市場全体に効く中規模以上） */
export function holdingRelated(n: NewsItem, held: { ids: Set<string>; inds: Set<string>; sectors: Set<string>; countries: Set<string> }): boolean {
  if (n.companies.some((id) => held.ids.has(id))) return true;
  if (n.inds?.some((i) => held.inds.has(i))) return true;
  const sev = sevOf(n);
  if (sev >= 2 && n.sectors.some((s) => held.sectors.has(s))) return true;
  if (sev >= 3 && !n.companies.length && (n.countries?.length ? n.countries.some((c) => held.countries.has(c)) : held.ids.size > 0)) return true;
  return false;
}
