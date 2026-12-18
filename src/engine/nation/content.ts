// 国家運営モード：調整値と、政策・研究・建設・出来事・実績の定義（進行状態は types.ts の NationState）
// 数値はすべてゲーム独自の仮定。変えたら docs/NATION_MODE_BALANCE.md も直す

/** 緊張度の変化量（二国間・関係地域・世界）。仕様書の調整開始値 */
export const TENSION_EV: Record<string, [number, number, number]> = {
  sanction: [8, 2, 1], mobilize: [12, 5, 2], ultimatum: [15, 5, 2], declare: [40, 20, 10], join: [25, 8, 5],
  summit: [-8, -2, 0], truce: [-15, -7, -3], peace: [-25, -12, -6],
  napBreak: [10, 3, 1], friction: [6, 0.25, 0.04], truceBreak: [20, 8, 3], conference: [0, -3, -4], envoy: [-3, 0, 0], treaty: [-5, -1, 0], aid: [-4, -1, 0], liftSanction: [-6, -1, 0],
};
export const TENSION_STAGE = [
  { min: 0, name: '平穏', mark: '○' }, { min: 20, name: '警戒', mark: '△' }, { min: 40, name: '緊迫', mark: '▲' }, { min: 60, name: '危機', mark: '◆' }, { min: 80, name: '重大危機', mark: '✕' },
];
export const stageOf = (v: number) => [...TENSION_STAGE].reverse().find((s) => v >= s.min)!;

export const TUNE = {
  /** 平穏な月の低下（二国間・地域・世界） */
  decay: [0.6, 0.5, 0.3],
  /** 継続中の危機による下限 */
  floorWar: 60, floorTruce: 40, floorSanction: 25, floorDispute: 15,
  /** 戦争が続く月ごとの加算（別計算・上限つき） */
  warMonthly: [1, 0.5, 0.2], warCapRg: 75, warCapWd: 60,
  /** 外交の再実施までの月数 */
  cd: { summit: 6, envoy: 3, conference: 12, aid: 6, propose: 6, vote: 6, ultimatum: 6, mediate: 4, peace: 2, sanction: 3 } as Record<string, number>,
  /** 開戦決議の有効期間・不可侵条約の破棄から宣戦までの待ち・休戦条約の月数 */
  authMonths: 6, napWait: 3, truceTreaty: 36, ceasefire: 6,
  /** 戦費（年額のGDP比）：基本・動員1段階ごと */
  warCost: 0.04, warCostMob: 0.05,
  /** 動員の準備月数・一時費用（GDP比） */
  mobPrep: [0, 2, 4], mobFee: [0, 0.004, 0.012],
  /** 動員による成長率の低下（年率） */
  mobDrag: [0, 0.015, 0.05],
  /** AIの宣戦：必要な緊張度・戦力比・前の戦争からの月数・10年あたりの上限 */
  aiWarTension: 60, aiWarRatio: 1.25, aiWarGap: 96, aiWarPer10y: 2, aiWarP: 0.08, aiWarAggr: 0.5,
  /** 隣国どうしの摩擦（ゲーム内の架空の出来事）：毎月調べる組の数・起きやすさ（好戦性の和に掛ける）。領有権の主張：緊張度の下限・毎月の確率 */
  frictionTries: 30, frictionP: 0.042, claimAt: 50, claimP: 0.015,
  /** 講和に応じる値・一時停戦に応じる値 */
  peaceAt: 30, truceAt: 18,
  /** 戦争が自然に終わる上限（月）。永続戦争の防止 */
  warMax: 120,
};

export const TAXES: { k: string; name: string; base: number; max: number; note: string }[] = [
  { k: 'income', name: '所得税（平均の実効税率）', base: 0.5, max: 0.5, note: '累進課税。上げると働く世代の消費が減る' },
  { k: 'corp', name: '法人税', base: 0.12, max: 0.5, note: '上げると投資と成長が鈍る' },
  { k: 'cons', name: '消費税', base: 0.55, max: 0.3, note: '安定した財源だが、低所得層の負担が重い' },
  { k: 'tariff', name: '関税', base: 0.18, max: 0.3, note: '輸入品が高くなり、貿易相手との関係にも響く' },
  { k: 'asset', name: '資産・相続・金融所得への税', base: 0.06, max: 0.4, note: '格差を縮めるが、資金の国外流出が増える' },
  { k: 'sin', name: '燃料・環境・酒・たばこ税', base: 0.03, max: 0.6, note: '税収は小さいが、健康と環境に効く' },
];
export const BUDGETS: { k: string; name: string; ref: number; note: string }[] = [
  { k: 'edu', name: '教育', ref: 0.035, note: '効果が出るまで数年かかるが、長く成長を支える' },
  { k: 'health', name: '医療', ref: 0.04, note: '健康と幸福度。戦時は負傷者の回復に効く' },
  { k: 'welfare', name: '年金・福祉・子育て', ref: 0.05, note: '幸福度と支持率。出生にも少し効く' },
  { k: 'infra', name: '公共事業・防災', ref: 0.02, note: 'インフラの水準。復興の速さ' },
  { k: 'defense', name: '防衛', ref: 0.02, note: '装備・訓練・抑止力' },
  { k: 'research', name: '研究', ref: 0.008, note: '技術の水準と研究の速さ' },
  { k: 'admin', name: '行政・外交', ref: 0.015, note: '行政の質と外交の成功率' },
  { k: 'security', name: '警察・消防・司法', ref: 0.01, note: '治安と安定度' },
];

export interface Mods { growth?: number; happy?: number; appr?: number; stab?: number; infl?: number; unemp?: number; edu?: number; health?: number; infra?: number; tech?: number; pop?: number; def?: number; exh?: number; rev?: number; dip?: number; recon?: number; res?: number }
export interface PolicyDef { id: string; name: string; cat: string; desc: string; init: number; cost: number; lag: number; fx: Mods; side: string; pro: string; con: string; excl?: string; need?: string }
const P = (id: string, name: string, cat: string, desc: string, init: number, cost: number, lag: number, fx: Mods, side: string, pro: string, con: string, excl?: string, need?: string): PolicyDef => ({ id, name, cat, desc, init, cost, lag, fx, side, pro, con, excl, need });
/** 政策（init＝導入の一時費用・cost＝維持費。どちらも年額のGDP比。lag＝効果が出るまでの月数） */
export const POLICIES: PolicyDef[] = [
  P('minwage', '最低賃金の引き上げ', '労働', '最低賃金を平均賃金の半分まで上げる', 0, 0, 6, { happy: 2, appr: 2, unemp: 0.006, infl: 0.003 }, '中小企業の雇用が少し減る', '働く人・若者', '中小企業'),
  P('week4', '週休3日制の推進', '労働', '導入した企業を税で優遇する', 0.0005, 0.001, 12, { happy: 3, growth: -0.002, pop: 0.0005 }, '生産が少し減る', '会社員', '製造業'),
  P('freeuni', '大学の無償化', '教育', '国公立大学の授業料をなくす', 0.001, 0.006, 36, { edu: 6, happy: 1.5, growth: 0.002 }, '効果が出るまで3年かかる', '学生・子育て世帯', '財政規律派'),
  P('lunch', '学校給食の無償化', '教育', '小中学校の給食を無料にする', 0, 0.0015, 3, { happy: 1.5, appr: 1.5, health: 1 }, '', '子育て世帯', ''),
  P('voc', '職業訓練の拡充', '教育', '失業者と転職者に無料の訓練を行う', 0.0005, 0.002, 12, { unemp: -0.008, edu: 2 }, '', '失業者・若者', ''),
  P('freemed', '医療費の自己負担ゼロ', '医療', '窓口での支払いをなくす', 0, 0.012, 3, { health: 5, happy: 3, appr: 2 }, '受診が増え、医療費がふくらむ', '高齢者・低所得層', '財政規律派'),
  P('prevent', '予防医療と検診', '医療', '検診を無料にして病気を早く見つける', 0.0005, 0.002, 24, { health: 4 }, '', '中高年', ''),
  P('pensionup', '年金の増額', '福祉', '基礎年金を2割増やす', 0, 0.01, 1, { happy: 2, appr: 3 }, '若い世代の不公平感', '年金生活者', '若者'),
  P('ubi', '最低所得保障', '福祉', 'すべての成人に毎月の給付を行う', 0.002, 0.03, 6, { happy: 6, appr: 3, unemp: 0.004, stab: 3 }, '費用がとても大きい。働く意欲が少し下がる', '低所得層', '納税者・経営者'),
  P('birth', '出産給付と児童手当', '福祉', '子ども1人ごとに給付を行う', 0, 0.007, 12, { pop: 0.0025, happy: 1.5, appr: 1 }, '', '子育て世帯', ''),
  P('housing', '公営住宅の建設', '住宅', '低い家賃の住宅を増やす', 0.003, 0.003, 18, { happy: 2.5, stab: 1 }, '', '若者・低所得層', '不動産業'),
  P('immig', '移民の受け入れ拡大', '人口', '働く世代の移民を受け入れる', 0.0005, 0.001, 6, { pop: 0.003, growth: 0.003, stab: -2, appr: -1.5 }, '社会の摩擦が増える', '経営者', '国家主義の支持層', 'closed'),
  P('closed', '移民の制限', '人口', '移民の受け入れを絞る', 0, 0.0005, 3, { stab: 1.5, growth: -0.002, pop: -0.001 }, '人手不足が進む', '国家主義の支持層', '経営者', 'immig'),
  P('startup', '起業と中小企業の支援', '産業', '創業の融資と税の軽減', 0.001, 0.003, 18, { growth: 0.003, unemp: -0.003 }, '', '若者・自営業', ''),
  P('chips', '半導体産業の育成', '産業', '工場の誘致に補助金を出す', 0.006, 0.004, 36, { growth: 0.004, tech: 4 }, '成果が出るまで3年。失敗の例も多い', '工業地帯', '財政規律派'),
  P('agri', '農業の近代化', '産業', '機械化と灌漑に補助を出す', 0.002, 0.002, 24, { growth: 0.002, exh: -3 }, '', '農家', ''),
  P('tourism', '観光の振興', '産業', '空港・宿泊・宣伝への投資', 0.001, 0.0015, 12, { growth: 0.002, dip: 2 }, '緊張が高いと客が来ない', '観光地', ''),
  P('renew', '再生可能エネルギーの導入', 'エネルギー', '太陽光・風力の買い取り制度', 0.004, 0.004, 36, { growth: 0.001, health: 1.5, exh: -4 }, '電気料金が少し上がる', '環境重視の層', '重工業', 'coal'),
  P('nuclear', '原子力発電の推進', 'エネルギー', '原子炉の新設と再稼働', 0.008, 0.002, 60, { growth: 0.003, exh: -5, appr: -1.5 }, '立地の反対と事故の不安', '産業界', '立地の住民'),
  P('coal', '火力発電の維持', 'エネルギー', '石炭・ガス火力に補助を続ける', 0, 0.001, 1, { growth: 0.001, health: -2 }, '大気汚染', '重工業', '環境重視の層', 'renew'),
  P('transit', '公共交通の整備', '交通', '都市の鉄道とバスの増強', 0.004, 0.002, 24, { infra: 4, happy: 1.5 }, '', '都市の住民', ''),
  P('hsr', '高速鉄道の建設', '交通', '主要都市を高速鉄道で結ぶ', 0.012, 0.002, 60, { infra: 6, growth: 0.003 }, '建設費が大きい', '地方都市', '財政規律派'),
  P('local', '地方創生の交付金', '地方', '人口の減る地域に交付金を出す', 0, 0.004, 12, { happy: 1.5, stab: 2 }, '', '地方', '都市の納税者'),
  P('digital', '行政のデジタル化', '行政', '手続きをオンラインにする', 0.003, 0.0005, 18, { growth: 0.0015, rev: 0.002, stab: 1 }, '', '', ''),
  P('anticor', '汚職防止法', '行政', '独立した監視機関を置く', 0.0005, 0.0008, 12, { stab: 4, appr: 2, rev: 0.003 }, '与党内の反発', '市民', '既得権を持つ層'),
  P('open', '情報公開と報道の自由', '行政', '政府の文書を公開する', 0, 0.0003, 6, { stab: 2, appr: 1, dip: 2 }, '不祥事が表に出やすい', '市民', ''),
  P('carbon', '炭素税', '環境', '排出量に応じて課税する', 0, -0.004, 6, { health: 2, growth: -0.002, infl: 0.003 }, '燃料と電気が値上がりする', '環境重視の層', '運輸・重工業'),
  P('disaster', '防災の強化', '防災', '堤防・耐震・警報の整備', 0.003, 0.002, 12, { infra: 2, stab: 2, recon: 0.15 }, '', '', ''),
  P('civildef', '国民保護計画', '安全保障', '避難施設・備蓄・訓練を整える', 0.003, 0.002, 6, { exh: -8, stab: 1 }, '', '国境の住民', ''),
  P('reserve', '予備役の拡充', '安全保障', '予備役の人数と訓練を増やす', 0.001, 0.003, 12, { def: 6, growth: -0.001 }, '若者の負担', '', '若者'),
  P('arms', '防衛産業の育成', '安全保障', '装備を国内で作れるようにする', 0.005, 0.003, 36, { def: 8, tech: 2 }, '周辺国の警戒が強まる', '工業地帯', '平和団体'),
  P('peacekeep', '平和維持活動への参加', '外交', '国際的な停戦監視に人を出す', 0, 0.001, 6, { dip: 6, def: 1 }, '', '', ''),
  P('oda', '途上国への開発援助', '外交', '毎年の援助予算を持つ', 0, 0.002, 12, { dip: 8 }, '', '', '納税者'),
  P('veteran', '復員兵と負傷者の支援', '戦後', '雇用・医療・年金で支える', 0.001, 0.003, 3, { happy: 1.5, stab: 2, recon: 0.2 }, '', '復員兵と家族', ''),
  P('rebuild', '復興庁の設置', '戦後', '被害を受けた地域の再建をまとめて進める', 0.002, 0.004, 3, { recon: 0.5, infra: 2 }, '', '被災地', ''),
  P('austerity', '緊縮財政', '財政', '行政の経費を一律に減らす', 0, -0.012, 3, { happy: -3, appr: -4, growth: -0.004 }, '支持率と成長が下がる', '財政規律派', '公務員・福祉の利用者', 'stimulus'),
  P('stimulus', '積極財政', '財政', '公共投資と給付で景気を支える', 0, 0.015, 3, { growth: 0.006, unemp: -0.006, infl: 0.004, appr: 1.5 }, '債務と物価が上がる', '建設業・失業者', '財政規律派', 'austerity'),
  P('ai', 'AI・ロボットの導入支援', '産業', '企業の自動化に補助を出す', 0.003, 0.002, 36, { growth: 0.004, tech: 4, unemp: 0.004 }, '一部の仕事がなくなる', '経営者', '事務職'),
  P('space', '宇宙開発計画', '科学', '人工衛星とロケットを持つ', 0.006, 0.003, 60, { tech: 5, dip: 3, appr: 1 }, '', '研究者', '財政規律派'),
  P('electoral', '選挙制度の改革', '政治', '一票の格差をなくす', 0.0003, 0, 12, { stab: 2, appr: 1 }, '', '市民', '与党の一部'),
];
export const POL: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((p) => [p.id, p]));

export interface ResearchDef { id: string; name: string; field: string; months: number; need?: string; fx: Mods; note: string; /** 軍事研究：生産できる世代の上限を上げる領域（inf・land・air・sea）と、そのほかの効果 */ mil?: { d?: 'inf' | 'land' | 'air' | 'sea'; fac?: number; rdy?: number; intel?: number } }
const R = (id: string, name: string, field: string, months: number, fx: Mods, note: string, need?: string): ResearchDef => ({ id, name, field, months, need, fx, note });
const M = (id: string, name: string, months: number, mil: NonNullable<ResearchDef['mil']>, note: string, need?: string): ResearchDef => ({ id, name, field: '軍事', months, need, fx: {}, note, mil });
export const RESEARCH: ResearchDef[] = [
  R('med1', '感染症の監視網', '医療', 24, { health: 3 }, '流行を早く見つける'),
  R('med2', '再生医療', '医療', 48, { health: 5, pop: 0.0005 }, '寿命が延びる', 'med1'),
  R('agr1', '乾燥に強い作物', '農業', 24, { growth: 0.001, exh: -2 }, '干ばつの被害が減る'),
  R('agr2', '精密農業', '農業', 36, { growth: 0.002 }, '少ない人手で収穫が増える', 'agr1'),
  R('ind1', '工場の自動化', '工業', 30, { growth: 0.003, unemp: 0.002 }, '生産性が上がる'),
  R('ind2', '新素材', '工業', 42, { growth: 0.002, def: 3 }, '装備の質も上がる', 'ind1'),
  R('com1', '高速通信網', '通信', 24, { growth: 0.002, infra: 2 }, ''),
  R('ai1', '産業用AI', 'AI', 36, { growth: 0.004, tech: 3 }, '', 'com1'),
  R('ai2', '行政AI', 'AI', 36, { rev: 0.003, stab: 1 }, '徴税と手続きが効率化する', 'ai1'),
  R('semi', '先端半導体', '半導体', 48, { growth: 0.004, tech: 4, def: 3 }, '', 'ind1'),
  R('ene1', '次世代蓄電池', 'エネルギー', 30, { growth: 0.002, exh: -2 }, '燃料の輸入が減る'),
  R('ene2', '次世代発電', 'エネルギー', 72, { growth: 0.005, exh: -5 }, '燃料の輸入がほぼ要らなくなる', 'ene1'),
  R('env1', '防災予測', '防災', 24, { stab: 1, recon: 0.1 }, '災害の被害が減る'),
  R('tra1', '自動運転', '交通', 42, { growth: 0.002, infra: 2 }, '', 'ai1'),
  R('spa1', '人工衛星', '宇宙', 48, { tech: 3, def: 2, dip: 2 }, '', 'com1'),
  R('edu1', '遠隔教育', '教育', 18, { edu: 3 }, '地方の教育の差が縮まる', 'com1'),
  // 軍事研究（v37）：その領域で国内生産できる世代の上限を1つ上げる。研究しただけでは戦力は増えない（生産して配備した分だけ）
  M('mi1', '歩兵装備の近代化', 18, { d: 'inf' }, '歩兵装備：生産できる世代 +1'),
  M('mi2', '次世代の個人装備', 30, { d: 'inf' }, '歩兵装備：生産できる世代 +1', 'mi1'),
  M('ml1', '装甲と火砲の改良', 24, { d: 'land' }, '車両・火砲：生産できる世代 +1'),
  M('ml2', '次世代の戦闘車両', 42, { d: 'land' }, '車両・火砲：生産できる世代 +1', 'ml1'),
  M('ma1', '航空機の電子機器', 30, { d: 'air' }, '航空：生産できる世代 +1'),
  M('ma2', '次世代の航空機', 54, { d: 'air' }, '航空：生産できる世代 +1', 'ma1'),
  M('ms1', '艦艇の戦闘システム', 30, { d: 'sea' }, '海上：生産できる世代 +1'),
  M('ms2', '次世代の艦艇', 54, { d: 'sea' }, '海上：生産できる世代 +1', 'ms1'),
  M('mu1', '無人機と偵察', 24, { intel: 0.5 }, '偵察・哨戒の効果 +50%（情報の精度と戦力の補正）'),
  M('mu2', '衛星と電子戦', 42, { intel: 0.5 }, '偵察・哨戒の効果 さらに +50%。相手の戦力の推定幅が狭まる', 'mu1'),
  M('mg1', '整備と補給の標準化', 24, { rdy: 0.05 }, '整備の水準 +5%'),
  M('mg2', '生産技術の改良', 30, { fac: 0.25 }, '兵器の生産能力 +25%', 'mg1'),
];
export const RES: Record<string, ResearchDef> = Object.fromEntries(RESEARCH.map((p) => [p.id, p]));

export interface BuildDef { id: string; name: string; cost: number; months: number; upkeep: number; fx: Mods; max: number; note: string }
/** 建設（cost＝建設費・upkeep＝維持費。年額のGDP比） */
export const BUILDS: BuildDef[] = [
  { id: 'road', name: '高速道路', cost: 0.004, months: 24, upkeep: 0.0003, fx: { infra: 3, growth: 0.001 }, max: 3, note: '物流が速くなる' },
  { id: 'port', name: '港と空港', cost: 0.005, months: 30, upkeep: 0.0004, fx: { infra: 2, growth: 0.0015 }, max: 2, note: '貿易が増える' },
  { id: 'school', name: '学校と大学', cost: 0.003, months: 18, upkeep: 0.0006, fx: { edu: 4 }, max: 3, note: '' },
  { id: 'hospital', name: '病院', cost: 0.003, months: 18, upkeep: 0.0008, fx: { health: 4 }, max: 3, note: '戦時は負傷者の回復が早まる' },
  { id: 'lab', name: '研究所', cost: 0.003, months: 24, upkeep: 0.0006, fx: { tech: 3, res: 0.15 }, max: 2, note: '研究が15%速くなる' },
  { id: 'power', name: '発電所', cost: 0.005, months: 30, upkeep: 0.0003, fx: { growth: 0.002, infra: 2 }, max: 3, note: '' },
  { id: 'dam', name: 'ダムと上下水道', cost: 0.004, months: 36, upkeep: 0.0003, fx: { health: 2, infra: 2, stab: 1 }, max: 2, note: '' },
  { id: 'shelter', name: '避難施設', cost: 0.002, months: 12, upkeep: 0.0002, fx: { exh: -5 }, max: 2, note: '戦時の住民の被害と疲弊を抑える' },
  { id: 'depot', name: '備蓄基地', cost: 0.002, months: 12, upkeep: 0.0003, fx: { def: 2 }, max: 2, note: '備蓄の上限が3か月分ふえる' },
  { id: 'house', name: '住宅団地', cost: 0.003, months: 18, upkeep: 0.0002, fx: { happy: 2 }, max: 3, note: '避難民の帰還が進む' },
  // 軍需の施設（v37）：その領域の生産能力を1つにつき +60%。整備・補給施設は整備の水準 +5%
  { id: 'arsenal', name: '軍需工場', cost: 0.0015, months: 12, upkeep: 0.0002, fx: {}, max: 3, note: '歩兵装備の生産能力 +60%' },
  { id: 'vehfac', name: '車両工場', cost: 0.0025, months: 18, upkeep: 0.0003, fx: {}, max: 3, note: '車両・火砲の生産能力 +60%' },
  { id: 'airfac', name: '航空機工場', cost: 0.004, months: 24, upkeep: 0.0004, fx: {}, max: 3, note: '航空の生産能力 +60%' },
  { id: 'shipyard', name: '造船所', cost: 0.005, months: 30, upkeep: 0.0004, fx: {}, max: 3, note: '海上の生産能力 +60%' },
  { id: 'maint', name: '整備・補給施設', cost: 0.002, months: 12, upkeep: 0.0003, fx: {}, max: 2, note: '整備の水準 +5%（稼働率が上がる）' },
];
/** 軍需の施設（軍備の画面にまとめて出す） */
export const MIL_BUILDS = ['arsenal', 'vehfac', 'airfac', 'shipyard', 'maint', 'depot'];
export const FAC_OF: Record<string, string> = { inf: 'arsenal', land: 'vehfac', air: 'airfac', sea: 'shipyard' };
export const BLD: Record<string, BuildDef> = Object.fromEntries(BUILDS.map((p) => [p.id, p]));

export interface EventDef { id: string; name: string; p: number; cool: number; cond?: string; body: string; opts: { k: string; label: string; note: string; cost?: number; fx: Mods & { dmg?: number; tre?: number } }[] }
/** 国内の出来事（p＝1か月あたりの確率。cost＝GDP比の一時費用。選択肢のある重要な出来事だけ） */
export const EVENTS: EventDef[] = [
  { id: 'quake', name: '大地震', p: 0.004, cool: 60, body: '大きな地震で都市が被害を受けました。', opts: [
    { k: 'full', label: '全力で救助と復旧を行う', note: '費用は大きいが、支持と復旧が早い', cost: 0.012, fx: { appr: 4, dmg: 6 } },
    { k: 'basic', label: '通常の予算の範囲で対応する', note: '費用は小さいが、復旧が遅れ不満が出る', cost: 0.003, fx: { appr: -5, happy: -3, dmg: 12 } }] },
  { id: 'flood', name: '大洪水', p: 0.006, cool: 36, body: '長雨で川があふれ、広い範囲が水につかりました。', opts: [
    { k: 'full', label: '避難所を開き、被災者に給付する', note: '', cost: 0.005, fx: { appr: 3, dmg: 3 } },
    { k: 'basic', label: '自治体に任せる', note: '', cost: 0.001, fx: { appr: -4, dmg: 6 } }] },
  { id: 'drought', name: '干ばつ', p: 0.005, cool: 48, body: '雨が降らず、収穫が大きく減りそうです。', opts: [
    { k: 'import', label: '食料を緊急輸入する', note: '物価の上昇を抑える', cost: 0.004, fx: { appr: 1 } },
    { k: 'ration', label: '備蓄を放出して乗り切る', note: '食料の備蓄が減る', fx: { infl: 0.01, happy: -2 } }] },
  { id: 'typhoon', name: '台風の上陸', p: 0.006, cool: 24, body: '大型の台風が上陸しました。', opts: [
    { k: 'full', label: '早めに広く避難させる', note: '', cost: 0.002, fx: { appr: 2, dmg: 2 } },
    { k: 'basic', label: '被害が出てから対応する', note: '', fx: { appr: -3, dmg: 5 } }] },
  { id: 'epidemic', name: '感染症の流行', p: 0.003, cool: 96, body: '新しい感染症が広がっています。', opts: [
    { k: 'strict', label: '行動を強く制限する', note: '経済は落ち込むが、死者を抑える', cost: 0.006, fx: { growth: -0.02, health: -1, appr: -1 } },
    { k: 'mild', label: '呼びかけにとどめる', note: '経済は守れるが、医療が逼迫する', fx: { health: -5, happy: -4, appr: -3 } }] },
  { id: 'bank', name: '金融危機', p: 0.003, cool: 96, body: '大きな銀行が行き詰まり、取り付け騒ぎが起きています。', opts: [
    { k: 'bail', label: '公的資金で救う', note: '費用は大きいが、連鎖を止める', cost: 0.02, fx: { appr: -2 } },
    { k: 'let', label: '破綻させる', note: '費用はないが、景気が大きく落ちる', fx: { growth: -0.035, unemp: 0.02, appr: -4 } }] },
  { id: 'strike', name: '全国的なストライキ', p: 0.005, cool: 36, cond: 'unhappy', body: '賃上げを求めるストライキが全国に広がりました。', opts: [
    { k: 'talk', label: '労使の交渉を仲介する', note: '', cost: 0.001, fx: { appr: 2, infl: 0.004 } },
    { k: 'ban', label: '強制的に止める', note: '安定度が下がる', fx: { stab: -6, appr: -3 } }] },
  { id: 'scandal', name: '閣僚の不祥事', p: 0.006, cool: 30, body: '閣僚の一人に資金の疑惑が報じられました。', opts: [
    { k: 'fire', label: '更迭する', note: '', fx: { appr: -1, stab: 1 } },
    { k: 'keep', label: '続投させる', note: '', fx: { appr: -5, stab: -2 } }] },
  { id: 'resource', name: '新しい資源の発見', p: 0.003, cool: 120, body: '沖合で大きなガス田が見つかりました。', opts: [
    { k: 'state', label: '国営で開発する', note: '国庫に利益が入るが、初期費用がかかる', cost: 0.004, fx: { rev: 0.006 } },
    { k: 'private', label: '民間に任せる', note: '成長と雇用が増える', fx: { growth: 0.008, unemp: -0.003 } }] },
  { id: 'expo', name: '国際博覧会の招致', p: 0.004, cool: 120, cond: 'calm', body: '国際博覧会を開く機会が回ってきました。', opts: [
    { k: 'host', label: '開催する', note: '', cost: 0.004, fx: { growth: 0.005, appr: 2, dip: 3 } },
    { k: 'skip', label: '見送る', note: '', fx: {} }] },
  { id: 'refugee', name: '周辺国からの難民', p: 0, cool: 24, cond: 'nearwar', body: '近くの戦争から逃れた人びとが国境に来ています。', opts: [
    { k: 'accept', label: '受け入れる', note: '費用はかかるが、国際的な信頼が上がる', cost: 0.002, fx: { dip: 5, stab: -1, pop: 0.001 } },
    { k: 'close', label: '国境を閉じる', note: '', fx: { dip: -5 } }] },
  { id: 'boom', name: '企業の進出', p: 0.006, cool: 30, cond: 'calm', body: '海外の大きな企業が工場の建設を打診しています。', opts: [
    { k: 'tax', label: '税の優遇で誘致する', note: '', cost: 0.001, fx: { growth: 0.006, unemp: -0.004 } },
    { k: 'no', label: '優遇はしない', note: '', fx: { growth: 0.001 } }] },
];
export const EVT: Record<string, EventDef> = Object.fromEntries(EVENTS.map((p) => [p.id, p]));

export const ACHIEVEMENTS: { id: string; name: string; desc: string }[] = [
  { id: 'first', name: '就任', desc: '国家運営を始める' },
  { id: 'year1', name: '最初の1年', desc: '1年間、政権を保つ' },
  { id: 'year10', name: '10年政権', desc: '10年間、国を運営する' },
  { id: 'year50', name: '半世紀', desc: '50年間、国を運営する' },
  { id: 'year100', name: '百年の計', desc: '100年間、国を運営する' },
  { id: 'peace50', name: '50年の平和', desc: '50年続けて戦争をしない' },
  { id: 'surplus', name: '黒字国家', desc: '年間の収支を黒字にする' },
  { id: 'debt60', name: '財政再建', desc: '債務をGDPの60%以下にする（開始時に100%超）' },
  { id: 'unemp3', name: '完全雇用', desc: '失業率を3%以下にする' },
  { id: 'gdp2', name: 'GDP倍増', desc: '実質の経済規模を開始時の2倍にする' },
  { id: 'happy80', name: '幸福な国', desc: '幸福度80を超える' },
  { id: 'appr75', name: '国民の信頼', desc: '支持率75%を超える' },
  { id: 'reelect', name: '再選', desc: '選挙に勝つ' },
  { id: 'summit', name: '首脳外交', desc: '首脳会談を成功させる' },
  { id: 'ally', name: '同盟国', desc: '防衛条約か同盟を結ぶ' },
  { id: 'detente', name: '緊張緩和', desc: '60以上だった二国間緊張度を20未満に下げる' },
  { id: 'mediator', name: '仲裁者', desc: '他国の戦争の仲裁を成功させる' },
  { id: 'avert', name: '危機の回避', desc: '最後通告を受けても戦争にしない' },
  { id: 'defend', name: '国を守る', desc: '宣戦された戦争を、領土を失わずに終える' },
  { id: 'peace', name: '講和', desc: '戦争を講和で終える' },
  { id: 'rebuilt', name: '復興', desc: '戦争の被害から国土をすべて再建する' },
  { id: 'research5', name: '技術立国', desc: '研究を5つ完了する' },
  { id: 'top3', name: '大国', desc: '総合国力で世界3位以内に入る' },
  { id: 'calm', name: '静かな世界', desc: '世界緊張度を10未満にする' },
];

/** 難易度（国庫の初期値・支持率の動き・AIの好戦性・災害の頻度） */
export const NDIFF: Record<string, { name: string; funds: number; appr: number; aggr: number; dis: number; note: string }> = {
  beginner: { name: '初心者', funds: 2, appr: 8, aggr: 0.4, dis: 0.5, note: '国庫に余裕があり、周辺国は戦争を仕掛けにくい' },
  easy: { name: '簡単', funds: 1.5, appr: 4, aggr: 0.7, dis: 0.8, note: '' },
  normal: { name: '普通', funds: 1, appr: 0, aggr: 1, dis: 1, note: '標準の設定' },
  hard: { name: '難しい', funds: 0.7, appr: -3, aggr: 1.3, dis: 1.3, note: '' },
  extreme: { name: '最高難易度', funds: 0.4, appr: -6, aggr: 1.7, dis: 1.6, note: '国庫が乏しく、周辺国が好戦的' },
  sandbox: { name: 'サンドボックス', funds: 1, appr: 0, aggr: 1, dis: 1, note: '資金・AIの好戦性・宣戦の条件・災害の頻度を自分で決める' },
};
