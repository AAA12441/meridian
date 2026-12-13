// ベンチャー投資・未上場株式（v29・セーブ v34）の型
// ・企業の内部の能力（a）と成長の潜在値（L）は画面に出さない。調査（res）で推定値が分かる
// ・金額はすべて円。日はゲーム内の日（1か月20日・1年240日）

export type VSec = 'ai' | 'semi' | 'robot' | 'space' | 'bio' | 'med' | 'fin' | 'cyber' | 'renew' | 'nuke' | 'game' | 'mob' | 'agri' | 'quantum' | 'ec';
/** 0 プレシード / 1 シード / 2 シリーズA / 3 シリーズB / 4 シリーズC / 5 プレIPO */
export type Stage = 0 | 1 | 2 | 3 | 4 | 5;
export type VStatus = 'active' | 'ipo' | 'acq' | 'dead';
/** 出口の種類：上場・買収・破綻（全損）・清算（残余財産の分配） */
export type ExitKind = 'ipo' | 'acq' | 'dead' | 'liq';

/** 内部の能力（0〜100）。fame（知名度）だけは公開 */
export interface Attr {
  tech: number; ceo: number; mkt: number; moat: number; fin: number;
  raise: number; rnd: number; monet: number; fame: number; fraud: number;
}
export type AttrKey = keyof Attr;

export interface VEvent { d: number; k: string; t: string; tone: 'pos' | 'neg' | 'neu' }

/** 募集中の資金調達ラウンド */
export interface Round {
  st: Stage;
  /** 延長（同じ段階の追加の調達）・ダウンラウンド（前回より低い評価額） */
  kind: 'up' | 'ext' | 'down';
  open: number; close: number;
  pre: number; amt: number; pps: number;
  /** 人気（0〜1）。人気が高いほど個人の割当は小さい */
  hot: number;
  lead: string;
  /** プレイヤーの申込額（個人・ファンド） */
  mine: number; fund: number;
}

export interface Venture {
  id: string;
  n: string;
  iso: string;
  sec: VSec;
  desc: string;
  fd: string;
  /** 設立日（ゲーム開始前の会社は負の値） */
  born: number;
  cap0: number;
  emp: number;
  st: Stage;
  status: VStatus;
  a: Attr;
  /** 成長の潜在値（非公開）。企業価値の本当の水準は VBASE×exp(L) */
  L: number;
  /** 直近ラウンドのときの L（推定評価額の計算用） */
  Lr: number;
  cash: number;
  /** 毎月の資金の流出（円） */
  burn: number;
  /** 年間売上高（公表値。不正のある会社は水増しされている） */
  rev: number;
  /** 発行済株式数 */
  shares: number;
  /** 直近ラウンドの1株の価格・投資後評価額 */
  pps: number;
  post: number;
  /** 公表されている推定評価額 */
  mark: number;
  /** 次の資金調達の予定日 */
  next: number;
  /** 調達に失敗した回数（続くと資金枯渇・破綻） */
  fail: number;
  raised: number;
  inv: number;
  lead?: string;
  r?: Round;
  ev: VEvent[];
  /** 評価額の推移 [日, 推定評価額] */
  vh: [number, number][];
  /** 売上の推移（月1回） */
  rh: number[];
  /** 毎月の処理の日（日 % 20 がこの値の日） */
  md: number;
  /** 調達ラウンドの記録 */
  rounds: { d: number; st: Stage; kind: Round['kind']; pre: number; amt: number; pps: number; lead: string }[];
  /** 上場の予定日（告知済み） */
  ipoDay?: number;
  /** 不正が発覚した */
  scandal?: boolean;
  /** 自社株の買い戻しの提案（プレイヤーへ） */
  bb?: { pps: number; until: number };
  /** 経営支援を最後に受けた日 */
  sup?: number;
  /** 出口。pps は普通株（創業者など）の1株あたり、pp はラウンドごとの優先株の1株あたりの受取額 */
  exit?: { d: number; k: ExitKind; val: number; pps: number; by?: string; cid?: string; pp?: number[] };
}

/** プレイヤーの保有（個人＝me、自分のVCファンド＝fund） */
export interface Pos {
  vid: string;
  own: 'me' | 'fund';
  sh: number;
  cost: number;
  first: number;
  /** 取得の記録（ri はラウンドの番号。売却・清算のときの優先分配に使う） */
  buys: { d: number; st: Stage; amt: number; sh: number; pps: number; ri?: number }[];
}

/** 調査の結果（推定値。誤差がある） */
export interface Research {
  lv: 0 | 1 | 2 | 3;
  d: number;
  est: Partial<Record<AttrKey, number>>;
  /** 推定値の誤差の目安（±） */
  err: number;
  flags: string[];
  /** 資金が尽きるまでの推定月数（調査時点） */
  runway?: number;
  pend?: { lv: 1 | 2 | 3; done: number; err: number };
}

/** プレイヤーの投資の結果（出口ごと） */
export interface PlayerExit {
  d: number; vid: string; n: string; sec: VSec; iso: string; own: 'me' | 'fund';
  k: ExitKind | 'sale' | 'buyback'; cost: number; got: number; mult: number; st0: Stage; note: string;
}

/** 世界のベンチャーの出口の記録（画面の履歴用） */
export interface DoneRec { d: number; id: string; n: string; sec: VSec; iso: string; k: ExitKind; val: number; mult: number; st: Stage; by?: string }

/** 自分のVCファンド */
export interface VcFund {
  no: number;
  name: string;
  /** 募集中 → 運用中 → 清算済み */
  phase: 'raise' | 'run' | 'closed';
  start: number;
  closeDay: number;
  target: number;
  gp: number;
  lp: number;
  cash: number;
  /** 管理報酬（年率）・成功報酬（利益に対して） */
  fee: number; carry: number;
  /** 投資担当者の人数 */
  staff: number;
  /** 上場後に持っている株（ロックアップの後に市場で売る） */
  listed: { cid: string; sh: number; cost: number; until: number }[];
  paidFee: number;
  invested: number;
  realized: number;
  /** 清算の結果 */
  result?: { d: number; nav: number; lpGot: number; gpGot: number; carryGot: number; tvpi: number };
}

export interface VcStats { born: number; ipo: number; acq: number; dead: number; liq: number; unicorn: number; jobs: Record<string, number>; valCreated: number }

export interface VcState {
  v: 1;
  rs: [number, number, number, number];
  lastDay: number;
  nid: number;
  cos: Venture[];
  pos: Pos[];
  res: Record<string, Research>;
  /** 上場後のロックアップ（銘柄id → 解除日・売れない株数） */
  lock: Record<string, { until: number; sh: number }>;
  log: PlayerExit[];
  done: DoneRec[];
  stats: VcStats;
  watch: string[];
  /** 投資業界での評価（0〜100） */
  rep: number;
  fund?: VcFund;
  funds: VcFund[];
  newsSeq: number;
  /** 直近に告知した注目の出来事（同じ知らせを繰り返さない） */
  seen: Record<string, number>;
}
