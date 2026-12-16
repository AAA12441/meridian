// 世界情勢（v32）：社会不安・デモ・外交関係・経済制裁・紛争・政権危機・和平・復興の型。
// ゲーム内の出来事はすべて架空。戦闘の操作・兵器・戦術は扱わず、政治・外交・経済・社会の抽象的な状態だけを持つ。

/** 国内の出来事の段階 1小規模デモ 2大規模デモ 3全国ストライキ 4大規模な社会不安 5国家政治危機 6内戦 */
export type DomLv = 1 | 2 | 3 | 4 | 5 | 6;
/** 国際情勢の段階 1外交問題 2経済制裁 3小規模紛争 4地域紛争 5国家間戦争 6多国間戦争 7世界規模の戦争 */
export type IntlLv = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 国の社会・政治の指標（0〜100。整数か小数1桁で保存）。支持率・不確実性・生活満足度は政治（s.wx.pol）と共有する */
export interface GeoC {
  /** 社会安定度 */ st: number;
  /** 国民不満度（日々少しずつ目標へ近づく） */ dis: number;
  /** 不満の内訳 [生活費, 雇用不安, 実質所得の低下, 政府への不信, 景気の悪化, 政策への不満, 所得格差, 外交・社会不安] */ pt: number[];
  /** 政府への信頼度 */ tr: number;
  /** 社会的分断 */ dv: number;
  /** 汚職への不満 */ co: number;
  /** 外交的孤立度 */ is: number;
  /** 国際的信用度 */ cr: number;
  /** 財政余力 */ fs: number;
  /** 貿易依存度・輸入依存度・資源依存度・エネルギー供給不安（構造的な値。月1回の計算） */ td: number; im: number; rd: number; en: number;
  /** 生活費負担・雇用不安・経済的不満・所得格差への不満（画面用） */ lc: number; jb: number; ec: number; iq: number;
  /** 社会不安の蓄積（デモが続くと増え、平穏だと減る） */ ac: number;
  /** 戦争への疲弊度・和平希望度 */ ft: number; pw: number;
  /** 復興進捗率（復興中でなければ -1） */ rc: number;
  /** 政治へ渡している支持率・生活満足度の押し下げ（毎週作り直す。積み上げない） */ gx: number; gm: number;
  /** 最後に指標を計算した日・次の国内の出来事の発生を判定しない期限 */ ld: number; cd: number;
}

export type DomCause =
  | 'tax' | 'prices' | 'wage' | 'jobs' | 'housing' | 'pension' | 'corrupt' | 'env' | 'agri' | 'edu'
  | 'election' | 'foreign' | 'sanction' | 'antiwar' | 'relief' | 'utility' | 'health' | 'region';

export type RespId =
  | 'dialog' | 'withdraw' | 'taxcut' | 'subsidy' | 'prices' | 'jobs' | 'invest' | 'wage' | 'reshuffle'
  | 'resign' | 'inquiry' | 'snap' | 'early' | 'realign' | 'status';

export type EvPhase =
  | 'tension' | 'crisis' | 'active' | 'spread' | 'shrink' | 'protract' | 'talks' | 'ceasefire' | 'peace' | 'ended'
  | 'easing';

export type Outcome =
  | 'calm' | 'concede' | 'resp' | 'gov' | 'fade'
  | 'early' | 'compromise' | 'winA' | 'winB' | 'frozen' | 'mediated' | 'ceasefire' | 'peace' | 'regime';

/** 国内の出来事（デモ・ストライキ・社会不安・政治危機・内戦） */
export interface DomEv {
  id: number; t: 'd'; iso: string;
  lv: DomLv; mx: DomLv; cause: DomCause;
  d0: number; d1: number | null;
  /** 予定の終わり（内部の値。画面には「見通し」として幅だけ出す） */ nd: number;
  /** 参加人数の推定（千人） */ pp: number;
  /** 社会的・経済的・政治的影響度（0〜100） */ si: number; ei: number; pi: number;
  resp: RespId | null; rx: 'support' | 'mixed' | 'oppose' | null;
  ph: EvPhase; out: Outcome | null;
  /** 拡大・沈静化の見込み（0〜100。公表値の目安として表示する。内部の乱数ではない） */ up: number; dn: number;
  /** 政権危機の判定をした段階（ビット） */ chk: number;
  /** 政権の交代を数える目安（開始時の政権の数＋指導者の交代回数） */ g0: number;
  /** 市場への効果：一時的なショックの支払い済み（段階ごとのビット）・ショックの累計・継続的な効果の累計（対数） */ sh: number; ps: number; paid: number;
  log: [number, string][];
}

/** 国際情勢の出来事（外交問題〜世界規模の戦争。経済制裁を含む） */
export interface IntlEv {
  id: number; t: 'i'; nm: string; cause: string;
  lv: IntlLv; mx: IntlLv;
  a: string[]; b: string[]; rel: string[]; reg: string[];
  d0: number; d1: number | null; nd: number;
  ph: EvPhase; out: Outcome | null;
  /** 制裁の段階（0〜5）と制限を受ける側 */ sc: number; sT: 'a' | 'b';
  /** 外交交渉の進み（0〜100）・国際的な仲介（組織 id） */ tk: number; med: string | null;
  /** 社会的疲弊度・和平への進捗（0〜100） */ ft: number; pg: number;
  /** 各国の経済的負担（GDPに対する推定%） */ bd: Record<string, number>;
  /** 影響を受ける国の度合い（当事国1。主要な関係国だけ） */ ex: Record<string, number>;
  /** 開始時の株価指数（当事国。最大の下落率の計算用）・最大の下落率（%） */ k0: Record<string, number>; dd: Record<string, number>;
  /** 事前の織り込み（0〜1） */ pri: number;
  chk: number; g0: Record<string, number>;
  /** ショックの支払い済みの段階（ビット）・ショックの累計（対数）・継続的な効果の累計 */ sh: number; ps: number; paid: number;
  /** 制裁の緩和の次の判定日 */ ez?: number;
  log: [number, string][];
}

export type GeoEv = DomEv | IntlEv;

/** 復興（停戦→和平→経済活動の再開→復興投資→正常化→長期の成長または停滞） */
export interface GeoRec { iso: string; ev: number; lv: number; ph: 1 | 2 | 3 | 4 | 5 | 6; d0: number; dur: number; pg: number; dn?: number; res?: 'grow' | 'stall' }

/** 外交関係の基準からのずれ（変化した組だけ保存）。キーは ISO を並べた "AA|BB" */
export interface GeoRel { d: number; tr: number; tn: number; h: number[]; pc: number; cool: number; lv: number }

/** 歴史年表（永続の要約） */
export interface GeoHist {
  id: number; t: 'd' | 'i'; lv: number; nm: string; cause: string; isos: string[];
  d0: number; d1: number; out: string; gov: string[]; dd: number; loss: number; rec: number | null;
}

export interface GeoSettings {
  /** 発生頻度の倍率（0.25 平和的 / 0.5 穏やか / 1 標準 / 1.5 不安定 / 2.5 激動 / 4 世界危機） */
  freq: number;
  demo: boolean; strike: boolean; polcrisis: boolean; sanction: boolean; conflict: boolean; war: boolean; worldwar: boolean; recovery: boolean;
  /** 市場・政治への影響度（0〜2） */ mkt: number; pol: number;
  notify: boolean; pause: boolean;
}

export interface GeoState {
  v: 1;
  rs: [number, number, number, number];
  /** 世界情勢の緊張度（0〜1。既存の w.tension と発生中の国際危機から。画面の「世界緊張度」） */
  tn: number;
  start: number; last: number; nid: number;
  c: Record<string, GeoC>;
  ev: GeoEv[];
  rec: GeoRec[];
  rel: Record<string, GeoRel>;
  hist: GeoHist[];
  set?: Partial<GeoSettings>;
  /** 一時的な市場の反応（日々減衰する）：ISO→[株価, 通貨]（対数） */
  pulse: Record<string, [number, number]>;
  /** 世界全体の集計（画面用。月1回） */
  stat: { d: number; wk: [number, number, number, number][] };
  /** 試験・集計用の発生件数（段階ごとの最大の到達数）：'d1'..'d6','i1'..'i7' */
  cnt: Record<string, number>;
  /** 通知済み（重複防止） */
  sent: Record<string, number>;
}

/** 世界経済からの読み取り口 */
export interface GeoView {
  iso: string; name: string; region: string; kind: 's' | 'r';
  gdpUsd: number; gdpPc: number; growth: number; pot: number; infl: number; unemp: number; unemp0: number; rate: number; debt: number; deficit: number;
  expPct: number; res: string[]; inds: string[]; stab: number; rating: number; phase: string; stk: number; detail: boolean;
}
