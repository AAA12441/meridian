// ニュースの「株価への影響（見込み）」を短い言葉にする（画面用。状態は変えない）。
// 1) エンジンが実際に株価にかけた力（news.eff）があれば、その向きと大きさから書く（金融政策・物価・GDP など）
// 2) 無ければ、ニュースの種類・方向（tone）・関係する企業や業種から目安を書く
// どちらも値動きを保証するものではない（ほかのニュースや需給でも動く）
import type { NewsItem, SectorId } from './types';
import { SECTOR_MAP } from './data';
import { COUNTRY_MAP, HOME } from './wx/countries';

export type ImpactDir = 'up' | 'down' | 'flat' | 'mixed';
export interface NewsImpact {
  dir: ImpactDir;
  /** 一言（「株価：上昇の見込み」など） */
  text: string;
  /** 補足（業種への影響など） */
  note?: string;
}

const TH = 0.003; // これより小さい力は「大きな動きはない」

/** 力の大きさを言葉に。small はその種類のニュースの「ふつうの大きさ」（市場全体 1.2%、個別企業 6%） */
function word(v: number, small = 0.012): string {
  const a = Math.abs(v);
  if (a <= TH) return '大きな動きはない見込み';
  const d = v > 0 ? '上昇' : '下落';
  return a >= small * 2 ? `大きく${d}の見込み` : a < small / 2 ? `小幅に${d}の見込み` : `${d}の見込み`;
}
const dirOf = (v: number): ImpactDir => (v > TH ? 'up' : v < -TH ? 'down' : 'flat');

function secNote(sec: Partial<Record<SectorId, number>> | undefined, mkt: number): string | undefined {
  if (!sec) return undefined;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(sec) as [SectorId, number][]) {
    const tot = mkt + v;
    if (Math.abs(v) < TH) continue;
    parts.push(`${SECTOR_MAP[k].name}株は${tot > TH ? '上がりやすい' : tot < -TH ? '下がりやすい' : 'ほぼ横ばい'}`);
  }
  return parts.length ? parts.join('・') : undefined;
}

export function newsImpact(n: NewsItem, tickerOf?: (id: string) => string | undefined): NewsImpact | null {
  const tk0 = n.companies[0] ? tickerOf?.(n.companies[0]) : undefined;
  if (n.eff?.drift) return { dir: n.eff.drift > 0 ? 'up' : 'down', text: `株価：${n.eff.drift > 0 ? '上昇しやすい流れ' : '下落しやすい流れ'}`, note: '景気の流れが株価の傾向を変える' };
  // 1a) 個別企業への力
  if (n.eff?.co !== undefined && tk0) {
    const co = n.eff.co;
    return { dir: dirOf(co), text: `${tk0}：${word(co, 0.06)}`, note: secNote(n.eff.sec, n.eff.mkt ?? 0) };
  }
  // 1b) 業種への力だけ
  if (n.eff?.sec && n.eff.mkt === undefined && n.eff.home === undefined) {
    const es = (Object.entries(n.eff.sec) as [SectorId, number][]).filter(([, v]) => Math.abs(v) > TH).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    if (!es.length) return null;
    const [k, v] = es[0];
    const rest = es.slice(1).map(([k2, v2]) => `${SECTOR_MAP[k2].name}株は${v2 > 0 ? '上がりやすい' : '下がりやすい'}`).join('・');
    return { dir: es.some(([, x]) => Math.sign(x) !== Math.sign(v)) ? 'mixed' : dirOf(v), text: `${SECTOR_MAP[k].name}株：${word(v)}`, note: rest || undefined };
  }
  // 1c) 市場全体への力
  if (n.eff && (n.eff.mkt !== undefined || n.eff.home !== undefined)) {
    const mkt = n.eff.mkt ?? 0;
    const scope = n.eff.scope && n.eff.scope !== HOME ? `${COUNTRY_MAP[n.eff.scope].short}株` : '株価';
    const surpriseFree = Math.abs(mkt) <= TH && (n.data ? Math.abs(n.data.act - n.data.fc) < 1e-9 : Math.abs(mkt) < 1e-9);
    let note = secNote(n.eff.sec, mkt);
    if (n.eff.home !== undefined && n.eff.scope && n.eff.scope !== HOME && Math.abs(n.eff.home) > TH) {
      note = [`国内株も${n.eff.home > 0 ? '上がりやすい' : '下がりやすい'}`, note].filter(Boolean).join('・');
    }
    // 金融政策：決定の向きと株価の向きが逆に見える場合（予想より小さい利上げで株高など）に理由を添える
    if (n.cat === 'policy' && n.data) {
      const why = Math.abs(n.data.act - n.data.fc) > 1e-9 ? (n.data.act - n.data.fc < 0 ? '市場予想より緩和的な決定' : '市場予想より引き締め的な決定')
        : Math.abs(mkt) > TH ? (mkt > 0 ? '市場が織り込んでいたより緩和的' : '市場が織り込んでいたより引き締め的') : '';
      note = [why, note].filter(Boolean).join('・') || undefined;
    }
    return { dir: dirOf(mkt), text: `${scope}：${word(mkt)}${surpriseFree ? '（市場予想どおり）' : ''}`, note };
  }
  // 2) 種類と方向からの目安
  if (n.kind === 'forecast') return { dir: 'flat', text: '株価：発表までは大きな動きはない見込み', note: '結果が予想と違うと動きやすい' };
  const t = n.title;
  const tk = tk0;
  if (/TOB|MBO/.test(t) && tk) return { dir: 'up', text: `${tk}：買付価格の近くまで上昇の見込み`, note: '上場廃止の日に買付価格で現金化' };
  if (t.includes('経営統合') && tk) return { dir: 'mixed', text: `${tk}：統合比率に沿って動く見込み`, note: '上場廃止の日に統合先の株に交換' };
  if (t.includes('整理銘柄') && tk) return { dir: 'down', text: `${tk}：下落の見込み`, note: '上場廃止の日の株価で現金化' };
  if (n.cat === 'fx') {
    // 外国通貨の上昇＝円安：外国株の円換算の評価額が増える
    const up = t.includes('円安') || (!t.includes('円高') && t.includes('上昇'));
    return { dir: up ? 'up' : 'down', text: `外国株（${n.countries?.find((c) => c !== HOME) ? COUNTRY_MAP[n.countries.find((c) => c !== HOME)!].short : '関係国'}）：円での評価額が${up ? '増える' : '減る'}見込み`, note: up ? '円安は輸出の多い企業に追い風' : '円高は輸出の多い企業に逆風' };
  }
  if (n.cat === 'commodity') {
    const up = /上昇|急騰|高騰/.test(t);
    return { dir: 'mixed', text: `生産する企業の株：${up ? '上昇' : '下落'}の見込み`, note: `原材料として使う企業には${up ? '逆風' : '追い風'}` };
  }
  if (t.includes('上場廃止')) return null;
  if (n.cat === 'stocks' && t.includes('新規上場')) return null;
  // 国内のニュース（世界経済以外）で、株価にかける力が記録されていないもの：企業・決算ニュースだけ方向で書く
  if (!n.cat && n.kind !== 'company' && n.kind !== 'earnings') return null;
  const who = tk ? tk : n.cat === 'tech' || n.kind === 'sector' ? (n.sectors[0] ? `${SECTOR_MAP[n.sectors[0]].name}株` : '関連業種') : n.inds?.length && n.cat !== 'world' && n.cat !== 'crisis' ? (n.sectors[0] ? `${SECTOR_MAP[n.sectors[0]].name}株` : '関連業種') : n.countries?.length && !n.countries.includes(HOME) ? `${COUNTRY_MAP[n.countries[0]].short}株` : '株価';
  if (n.tone === 'pos') return { dir: 'up', text: `${who}：上昇しやすい` };
  if (n.tone === 'neg') return { dir: 'down', text: `${who}：下落しやすい` };
  return n.importance >= 2 ? { dir: 'flat', text: `${who}：大きな影響はない見込み` } : null;
}

export const IMPACT_ARROW: Record<ImpactDir, string> = { up: '↑', down: '↓', flat: '→', mixed: '↕' };
