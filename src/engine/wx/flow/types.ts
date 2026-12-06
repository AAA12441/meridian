// 世界経済イベント（v19：データで管理するテンプレート方式）の型。
// 既存の48種（events.ts。関数で条件・効果を書く大型イベント）はそのまま残し、
// ここでは日常ニュース〜歴史的イベントまでの5段階を「テンプレート＝1行のデータ」で定義する。
import type { CommodityId, CountryId, IndustryId, Phase } from '../types';

/** 重要度：1 日常ニュース／2 小規模／3 中規模／4 大規模／5 歴史的 */
export type Sev = 1 | 2 | 3 | 4 | 5;
export const SEV_NAME: Record<Sev, string> = { 1: '日常ニュース', 2: '小規模', 3: '中規模', 4: '大規模', 5: '歴史的' };

export type FlowCat = 'finance' | 'intl' | 'tech' | 'energy' | 'disaster' | 'society' | 'corporate' | 'consumer';
export const FLOW_CAT_NAME: Record<FlowCat, string> = {
  finance: '金融・経済', intl: '国際情勢', tech: 'テクノロジー', energy: 'エネルギー・資源',
  disaster: '自然災害・環境', society: '社会・国内政策', corporate: '企業・株式市場', consumer: '消費・小売',
};

/**
 * 効果（1日あたり。重要度4＝大規模のときの大きさで書く。実際の効きは SEV_SCALE を掛ける）。
 * 既存イベントと同じ「毎日の受け皿」に足すだけで、状態を直接書き換えない。
 */
export interface Fx {
  /** 需給ギャップの変化（景気） */
  gap?: number;
  /** 物価上昇率の押し上げ */
  infl?: number;
  /** 株式市場（対数・日次） */
  stk?: number;
  /** 通貨（対数・日次。プラス＝その国の通貨高） */
  fx?: number;
  /** 消費者・投資家心理 */
  senti?: number;
  /** 金融ストレス */
  stress?: number;
  /** 住宅価格（対数・日次） */
  hpi?: number;
  /** 観光（訪問客） */
  tourism?: number;
  /** 世界全体の心理・国際緊張・金 */
  wSenti?: number; tension?: number; gold?: number;
  /** 産業の需要成長率（年率%の上乗せ） */
  ind?: Partial<Record<IndustryId, number>>;
  /** 資源の供給減（%）・需要増（%） */
  comS?: Partial<Record<CommodityId, number>>;
  comD?: Partial<Record<CommodityId, number>>;
  /** 対象企業の株価への1回限りの力（対数。[最小, 最大]。重要度の係数は掛けない） */
  co?: [number, number];
  /** 対象企業の業績そのものの変化（1回限り）：売上（割合）・営業利益率（ポイント）・成長率（ポイント） */
  biz?: { rev?: number; margin?: number; growth?: number };
  /** コンビニへの直接の影響（国内または世界全体のイベントだけ。%）。景気・物価・原材料・原油を通る影響はここに書かない（二重計上になる） */
  conv?: { traffic?: number; tourist?: number; cost?: number };
}

/** 発生のしやすさを変える条件（すべて「重みへの倍率」） */
export interface When {
  /** 対象国がこの局面のとき起きやすい（国を選ぶときの重みにも使う） */
  ph?: Phase[];
  /** 国際緊張が高いほど起きやすい（係数） */
  ten?: number;
  /** 金融ストレスが高いほど起きやすい */
  stress?: number;
  /** 世界の景気が良い（+）／悪い（−）ほど起きやすい */
  hot?: number; cold?: number;
  /** 世界の物価上昇率が高い（+）／低い（−）ほど起きやすい */
  infl?: number; defl?: number;
  /** 季節（0春 1夏 2秋 3冬）だけ */
  sea?: number[];
}

export interface ChainLink {
  to: string;
  /** 起きる確率 */
  p: number;
  /** 何日後に起きるか [最短, 最長] */
  lag: [number, number];
  /** 発生国を引き継がない（世界全体や別の国で起きる） */
  free?: boolean;
  /** 国内（瑞穂国）で起きる */
  home?: boolean;
}

export type Pick = 'gdp' | 'big' | 'em' | 'home' | 'abroad' | 'safe' | 'risky' | `res:${CommodityId}` | `ind:${IndustryId}`;

export interface Tpl {
  id: string;
  name: string;
  cat: FlowCat;
  sev: Sev;
  /** 経済全体にとっての方向（+1 好材料／−1 悪材料／0 中立・まちまち） */
  dir: 1 | -1 | 0;
  /** 対象：世界全体／国／企業／産業 */
  scope: 'world' | 'country' | 'company' | 'industry';
  /** 見出し。{c} 国名、{co} 企業名、{ind} 産業名 を差し込む */
  title: string;
  /** 発生原因 */
  cause: string;
  /** 予想される影響（短期・中長期）。一般的な見方であり、結果を保証しない */
  short: string;
  long?: string;
  /** 本文（省略時は原因と影響から作る） */
  body?: string;
  /** 国の選び方（scope=country）。企業・産業が対象のときは inds で絞る */
  pick?: Pick;
  inds?: IndustryId[];
  comms?: CommodityId[];
  /** 国内企業だけ／海外企業だけ（scope=company） */
  homeOnly?: boolean;
  /** 発生のしやすさ（同じ重要度の中での相対値）と条件 */
  w: number;
  when?: When;
  fx?: Fx;
  /** 影響期間（日）と、同じテンプレートが再び起きるまでの日数 */
  dur: number;
  cool: number;
  /** 原因のグループ。同じグループ・同じ国のイベントが効いている間は新しく起こさない（同じ原因の重複計上を防ぐ） */
  grp?: string;
  /** 終了条件の説明（省略時は「影響期間の経過」） */
  end?: string;
  /** 連鎖（時間差で起きうる次のイベント） */
  chain?: ChainLink[];
}

/** 発生中・終了直後のイベント（セーブに保存） */
export interface FlowEv {
  id: number;
  t: string;
  day: number;
  sev: Sev;
  c?: CountryId;
  co?: string;
  ind?: IndustryId;
  dur: number;
  /** 連鎖の起点のイベントid・深さ・親・この連鎖ですでに起きたテンプレート */
  root: number; depth: number; from?: number; seen: string[];
  /** 年あたりの発生頻度の目安（発生時の重みから計算） */
  freq?: number;
  /** 企業への1回限りの力（表示用） */
  coEff?: number;
  ended?: number;
}

export interface FlowPending { t: string; day: number; c?: CountryId; root: number; depth: number; from: number; seen: string[] }

/** 過去ニュースの保存用（見出しと分類だけの軽い形） */
export type ArchNews = [id: number, day: number, title: string, cat: FlowCat, sev: Sev, tone: 0 | 1 | 2, country: CountryId | '', conv: 0 | 1];

export interface FlowState {
  v: 1;
  /** 独立した乱数（既存の世界経済の乱数列を変えない） */
  rs: number;
  next: number;
  events: FlowEv[];
  pending: FlowPending[];
  /** テンプレート（＋国）ごとの次に起こせる日 */
  cool: Record<string, number>;
  /** 統計：テンプレートごとの発生回数・重要度ごとの発生回数・連鎖で起きた回数 */
  count: Record<string, number>;
  sev: number[];
  chained: number;
  start: number;
  /** 過去ニュース（見出しだけ。古い順に捨てる） */
  arch: ArchNews[];
}

export const newFlow = (seed: number, day: number): FlowState => ({ v: 1, rs: (seed * 2654435761 + 97) >>> 0 || 1, next: 1, events: [], pending: [], cool: {}, count: {}, sev: [0, 0, 0, 0, 0, 0], chained: 0, start: day, arch: [] });
