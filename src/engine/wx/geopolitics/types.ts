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
  | 'easing' | 'frozen';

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
  /** v35：武力紛争の終戦報告（武力紛争だった出来事だけ。旧セーブの年表には無い＝旧指標のまま） */ sum?: ArmSum;
}

/** v35：終戦報告の要約（イベント本体が整理された後も年表から開ける。本体と二重に合算しない） */
export interface ArmSum {
  /** 武力紛争の開始日・終結日・実際の武力紛争の日数・停戦の日数・再燃の回数・交渉決裂の回数 */ a0: number; a1: number; days: number; cfd: number; re: number; fl: number;
  /** 国別の被害：[ISO, 直接死者計, 戦死者, 民間人の死者, 区分不明, 負傷（延べ）, 行方不明（未解決）, 国内避難中, 国外避難中, 帰還者, 累計生産損失（十億米ドル）, 物的損害, 復興済み] */
  rows: [string, ...number[]][];
  /** 集計開始が途中（旧セーブ・途中参加）なら1 */ late: 0 | 1;
  /** 停戦・再燃・泥沼化などの節目 [日, 文] */ ms: [number, string][];
}

/** v35：武力紛争の状態と被害・損失の台帳（出来事の id ごと。終結後も復興が終わるまで残し、年表の要約にまとめてから消す） */
export interface ArmSt {
  id: number; t: 'd' | 'i';
  /** 武力紛争の開始日・現在の規模になった日・最後に台帳を更新した日・最後に進行を判定した日・終結日（未終結は null）・集計の開始が途中なら1 */
  a0: number; l0: number; lu: number; ls: number; a1: number | null; late: 0 | 1;
  /** 想定の期間（日。開始時の見通し。延長で上書きしない） */ nom: number;
  /** 交渉の進みの履歴（20日ごと [日, 交渉値]。直近4件） */ th: [number, number][];
  /** 両陣営の和平意欲の個別の要素（−20〜20）・相互信頼・国内の反対（0〜100） */ ra: number; rb: number; trs: number; opp: number;
  /** 交渉決裂の回数・停戦の段階（0なし 1暫定合意 2履行確認 3安定停戦）・停戦の継続日数・停戦の日数の合計・再燃の回数・停戦違反の回数・最後に進展した日 */
  fl: number; cs: number; cd: number; cft: number; re: number; vio: number; lp: number;
  /** 違反で直接被害が再開している残りの日数・凍結になった日（凍結でなければ 0）・内戦の交渉値（0〜100） */ vd: number; fz: number; dk: number;
  /** 判定：長期化・膠着・泥沼化（0/1）と理由 */ lg: 0 | 1; sm: 0 | 1; mr: 0 | 1; why: string[];
  /** 停戦で戻った市場のショック（再燃で戻せる上限）・停戦で上げた支持率（再燃で取り消す） */ rv: number; ap: number;
  /** 国ごとの人的被害の台帳 */ cas: Record<string, CasRow>;
  /** 国ごとの経済損失の台帳 */ lo: Record<string, LossRow>;
  /** 20日ごとの要約 [日, 直接死者計, 避難中（国内＋国外）, 累計生産損失, 交渉値, 停戦の段階] 直近40件 */ mo: number[][];
  /** 節目（長期化認定・交渉決裂・停戦・再燃・和平・復興） */ ms: [number, string][];
}
/** 人的被害（ゲーム内の推計）。v：[戦死者, 民間人の直接死亡, 軍人の負傷, 民間人の負傷（延べ件数）, 行方不明（未解決）, 国内避難中, 国外避難中, 帰還者（累計）, 死者・区分不明]
 *  死亡・負傷・帰還は累計、行方不明・避難中は現時点の人数。小数は内部で持ち越す */
export interface CasRow {
  v: number[];
  /** 前回の更新の値（増減の表示用） */ pv: number[];
  /** 直近20日の増分（5日ごとの4区間） */ w: number[][];
  /** 集計開始日・最終更新日・離脱した日（参加中は null） */ d0: number; du: number; d1: number | null;
}
/** 経済損失（ゲーム内の推計。金額は十億米ドル・ゲーム開始時の価格）。
 *  gdp：参入時の平時想定の年間実質GDP、pot：平時の成長見通し（%）、ow/op：生産損失（戦中・戦後）、dm：物的損害、fi：追加財政支出、tr：貿易の減少、rn/rd：復興の必要額・復興済み額 */
export interface LossRow { d0: number; gdp: number; pot: number; ow: number; op: number; dm: number; fi: number; tr: number; rn: number; rd: number; sh: number }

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
  /** v35：年次の軍事力の台帳（military/mil.ts） */
  mil?: import('./military/mil').MilState;
  /** v35：武力紛争の状態と被害・損失（出来事の id ごと）と、その乱数 */
  arm?: Record<number, ArmSt>;
  ars?: [number, number, number, number];
  /** v42：戦争の目的・参加・占領と講和・領土台帳（war/） */
  war?: import('./war/types').WarState;
}

/** 世界経済からの読み取り口 */
export interface GeoView {
  iso: string; name: string; region: string; kind: 's' | 'r';
  gdpUsd: number; gdpPc: number; growth: number; pot: number; infl: number; unemp: number; unemp0: number; rate: number; debt: number; deficit: number;
  expPct: number; res: string[]; inds: string[]; stab: number; rating: number; phase: string; stk: number; detail: boolean;
  /** 人口（百万人。既存の人口系列） */ pop?: number;
  /** v42：領土の変更を反映する前の人口・GDP（領土台帳の集計用） */ pop0?: number; gdp0?: number;
}
