// 戦争の目的・参加・実効戦力・占領と講和・領土台帳（v42・セーブ v45）の型。
// ゲーム内の出来事はすべて架空。戦闘の操作・作戦・兵器の性能は扱わず、国単位の抽象的な集計だけを持つ。

/** 開戦の動機（直接開戦には少なくとも1つを記録する） */
export type Motive = 'crisis' | 'territory' | 'alliance' | 'interest';
/** 戦争の目的：防衛・原状回復・領土要求・同盟支援・経済的譲歩 */
export type Aim = 'defend' | 'restore' | 'claim' | 'ally' | 'concession';
/** 第三国の役割：仲介・制裁・経済支援・軍事援助・限定参戦・全面参戦（直接戦闘は lim・full だけ） */
export type Role = 'med' | 'sanc' | 'econ' | 'arms' | 'lim' | 'full';

/** 国ごとの参加の記録（主当事国も含む） */
export interface PartRow {
  /** 陣営（a・b。仲介は '-'） */ s: 'a' | 'b' | '-';
  /** 現在の役割（非戦闘の役割は併存できる） */ r: Role[];
  /** 参加日・離脱日（参加中は null）・最後に役割を変えた日（短期の出入りを防ぐ） */ d0: number; d1: number | null; dc: number;
  /** 参加の理由（画面に出す文） */ why: string;
  /** 主当事国なら1 */ m: 0 | 1;
  /** 当該戦争への配分率（0〜1。全戦争の合計は国内留保を除いて1以下） */ al: number;
  /** 到着までの日数（国内防衛は0）・概算距離（km）・直接の参戦を始めた日（到着はこの日から数える） */ arr: number; km: number; dj: number;
  /** 経済支援の累計（十億米ドル）・軍事援助の移転 [指標の番号, 数量][]（一度だけ計上） */ ec: number; ax: [number, number][];
  /** 参加のショックを渡したか（織り込み済みの効果を繰り返さない） */ sk: 0 | 1;
  /** 役割の履歴 [日, 役割の並び, 文] */ h: [number, string, string][];
}

/** 戦争ごとの情報（国際の武力紛争 Lv3〜7、内戦は海外支援だけ） */
export interface WarInfo {
  id: number; t: 'i' | 'd';
  /** 主当事国（a 側・b 側） */ la: string; lb: string;
  /** 開戦の動機と発端の文 */ mot: Motive; why: string;
  /** 双方の戦争目的 */ aa: Aim; ab: Aim;
  /** 対象地域（領土台帳の id） */ tg: string[];
  /** 終結条件の文 */ end: string;
  /** 参加国 */ p: Record<string, PartRow>;
  /** 次の参加の再評価の日 */ nx: number;
  /** 優勢の継続（日。正は a 側、負は b 側） */ adv: number;
  /** 実効戦力の割合（a 側。20日ごと・直近30件）と最新の信頼度・比較に使った項目 */ sh: [number, number][]; cf: number; ks: string[]; ab0: 0 | 1;
  /** 旧セーブから引き継いだ戦争（目的は推定・遡って割譲しない）なら1 */ late: 0 | 1;
  /** 講和条約の id（締結後） */ tr?: string;
}

/** 講和の条件 */
export type Term = 'restore' | 'withdraw' | 'reparation' | 'demil' | 'autonomy' | 'admin' | 'swap' | 'cede' | 'freeze' | 'border';
/** 講和条約（条約 id で再実行を防ぐ） */
export interface Treaty {
  id: string; ev: number; d: number; nm: string;
  terms: Term[];
  /** 割譲・交換 [地域 id, 譲渡元, 譲渡先] */ ced: [string, string, string][];
  /** 返還・撤兵 [地域 id, 占領していた国, 戻る国] */ ret: [string, string, string][];
  /** 期限付き管理 [地域 id, 管理国, 返還予定日] */ adm: [string, string, number][];
  /** 凍結（帰属は未確定のまま支配線で止まる） [地域 id, 支配国] */ frz: [string, string][];
  /** 自治・非武装化の地域 */ aut: string[]; dmz: string[];
  /** 賠償 id */ rep: string | null;
  /** 戦前→戦後：国ごとの [人口（百万人）, 生産能力（十億米ドル）, 税源（十億米ドル）, 地域数, 復興負担（十億米ドル）] */ pre: Record<string, number[]>; post: Record<string, number[]>;
  /** 合意の判断の要素（画面用の文） */ why: string[];
}
/** 賠償（支払側と受取側で同じ額を記録する） */
export interface Rep { id: string; tr: string; pay: string; rcv: string; amt: number; paid: number; d0: number; yrs: number; def: 0 | 1; lp: number }

/** 地域の状態（初期のままの地域は保存しない） */
export interface RegSt {
  /** 現在の帰属（法的）・実効支配 */ o: string; c: string;
  /** 支配が変わった日・占領した戦争の id（占領でなければ 0） */ cd: number; ew: number;
  /** 設備の被害（0〜1。被害を受けた後の生産能力＝基準×(1−dm)）・復旧率（0〜1） */ dm: number; rc: number;
  /** 係争：0 なし 1 係争中 2 凍結（帰属未確定） 3 期限付き管理 */ ds: 0 | 1 | 2 | 3;
  /** 自治・非武装化 */ au?: 1; dz?: 1;
  /** 期限付き管理の返還予定日 */ ad?: number;
  /** 移転・占領の履歴 [日, 種類, 元, 先, 条約または戦争] */ h: [number, string, string, string, string][];
}

export interface WarState {
  v: 1;
  /** 戦争の処理の乱数（世界情勢の g.rs・武力紛争の g.ars とは別） */ rs: [number, number, number, number];
  /** 戦争ごとの情報（出来事の id） */ w: Record<number, WarInfo>;
  /** 地域の台帳（変化した地域だけ） */ r: Record<string, RegSt>;
  /** 締結済みの条約 id（再実行の防止）と条約の記録（直近40件） */ tx: string[]; tr: Treaty[];
  /** 賠償 */ rep: Rep[];
  /** 割譲後の反発（組 "AA|BB" → 0〜100。時間で減衰する） */ rs2: Record<string, number>;
  /** 集計用：参戦・撤退・占領・奪還・割譲・交換・賠償の不履行の件数 */ cnt: Record<string, number>;
  /** 最後に年次の処理をした年 */ y: number;
}

/** 静的な地域の定義（世界マスターから決まる。セーブに入れない） */
export interface RegDef {
  id: string; iso: string; n: number; nm: string;
  /** 首都の地域 */ cap: boolean;
  /** 方角（度。0＝北・時計回り。首都は -1） */ ang: number;
  /** 居住人口・生産能力・面積の割合（国内の合計1） */ pop: number; prod: number; area: number;
  /** 主要産業・資源（国の一覧の一部） */ inds: string[]; res: string[];
  /** 割譲できない（首都・極小国の単一区画） */ lock: boolean;
}
