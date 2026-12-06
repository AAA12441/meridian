// エネルギー・資源のイベントテンプレート
import type { CommodityId, IndustryId } from '../types';
import type { Tpl } from './types';

/** 資源ごとの小さな値動き（上昇・下落）は表から作る。1行足せば資源を増やせる */
const COMMODITY_MOVES: { id: CommodityId; name: string; upCause: string; dnCause: string; win: IndustryId[]; lose: IndustryId[] }[] = [
  { id: 'crude', name: '原油', upCause: '産油国の減産と在庫の減少', dnCause: '増産と需要見通しの下方修正', win: ['oilgas'], lose: ['aero', 'logistics'] },
  { id: 'natgas', name: '天然ガス', upCause: '寒波の予報と在庫の減少', dnCause: '暖冬と生産の増加', win: ['oilgas'], lose: ['power'] },
  { id: 'coal', name: '石炭', upCause: '発電向けの需要増と輸出国の出荷の遅れ', dnCause: '再生可能エネルギーの拡大', win: ['mining'], lose: ['power'] },
  { id: 'uranium', name: 'ウラン', upCause: '原子力発電所の新設計画', dnCause: '鉱山の増産', win: ['mining', 'nuclear'], lose: [] },
  { id: 'gold', name: '金', upCause: '安全資産への資金移動と中央銀行の買い', dnCause: '金利の上昇とリスク選好', win: ['mining'], lose: [] },
  { id: 'silver', name: '銀', upCause: '太陽光パネル向けの需要増', dnCause: '工業需要の鈍化', win: ['mining'], lose: ['renew'] },
  { id: 'copper', name: '銅', upCause: '送電網とデータセンター向けの需要増', dnCause: '建設需要の減速', win: ['mining'], lose: ['construction'] },
  { id: 'ironore', name: '鉄鉱石', upCause: '建設とインフラ投資の拡大', dnCause: '鉄鋼の減産', win: ['mining'], lose: ['construction', 'auto'] },
  { id: 'lithium', name: 'リチウム', upCause: '電気自動車の販売増', dnCause: '鉱山の増産と電池の在庫増', win: ['mining'], lose: ['ev'] },
  { id: 'rareearth', name: 'レアアース', upCause: '産出国の出荷制限', dnCause: '代替材料の実用化', win: ['mining'], lose: ['ev', 'robotics'] },
  { id: 'wheat', name: '小麦', upCause: '産地の天候不順', dnCause: '豊作の見通し', win: ['agri'], lose: ['foodmfg', 'restaurant'] },
  { id: 'rice', name: '米', upCause: '作柄の悪化と輸出の制限', dnCause: '豊作と在庫の増加', win: ['agri'], lose: ['foodmfg', 'conv'] },
  { id: 'coffee', name: 'コーヒー豆', upCause: '産地の霜害', dnCause: '生産の回復', win: ['agri'], lose: ['beverage', 'restaurant'] },
];
const moves: Tpl[] = COMMODITY_MOVES.flatMap((m): Tpl[] => {
  const ind = (k: number) => Object.fromEntries([...m.win.map((i) => [i, 2 * k]), ...m.lose.map((i) => [i, -2 * k])]);
  return [
    { id: `ene_s_${m.id}_up`, name: `${m.name}価格の上昇`, cat: 'energy', sev: 2, dir: m.id === 'gold' ? 0 : -1, scope: 'world', title: `${m.name}価格が上昇、${m.upCause.split('と')[0]}`, cause: m.upCause, short: `${m.name}を使う産業のコスト増、産出企業に追い風`, w: m.id === 'crude' ? 1.2 : 0.7, dur: 12, cool: 35, grp: `com_${m.id}`, comms: [m.id], fx: { comS: { [m.id]: 5 }, ind: ind(1) } },
    { id: `ene_s_${m.id}_dn`, name: `${m.name}価格の下落`, cat: 'energy', sev: 2, dir: m.id === 'gold' ? 0 : 1, scope: 'world', title: `${m.name}価格が下落、${m.dnCause.split('と')[0]}`, cause: m.dnCause, short: `${m.name}を使う産業のコスト減、産出企業の採算悪化`, w: m.id === 'crude' ? 1.2 : 0.7, dur: 12, cool: 35, grp: `com_${m.id}`, comms: [m.id], fx: { comS: { [m.id]: -5 }, ind: ind(-1) } },
  ];
});

export const ENERGY: Tpl[] = [
  ...moves,
  // ---- 日常 ----
  { id: 'ene_d_inventory', name: '原油在庫の統計', cat: 'energy', sev: 1, dir: 0, scope: 'world', title: '原油在庫の週間統計、増減は市場予想の範囲内', cause: '製油所の稼働と輸入量の変動', short: 'エネルギー株への影響は小さい', w: 1.1, dur: 1, cool: 3, comms: ['crude'] },
  { id: 'ene_d_opec', name: '産油国の会合', cat: 'energy', sev: 1, dir: 0, scope: 'world', title: '産油国が生産方針を据え置き、次回会合で再検討', cause: '需給の見通しに大きな変化がないため', short: '原油価格は小動き', w: 0.9, dur: 2, cool: 15, comms: ['crude'] },
  { id: 'ene_d_rig', name: '掘削装置の稼働数', cat: 'energy', sev: 1, dir: 0, scope: 'country', pick: 'res:crude', title: '{c}の掘削装置の稼働数は前週から小幅な変化', cause: '原油価格に応じた生産計画の調整', short: '将来の供給量の目安', w: 0.8, dur: 1, cool: 4 },
  { id: 'ene_d_power_price', name: '電力の卸売価格', cat: 'energy', sev: 1, dir: 0, scope: 'country', pick: 'gdp', title: '{c}の電力卸売価格、気温の変化で小幅に変動', cause: '冷暖房需要と発電量の変化', short: '電力株への影響は小さい', w: 0.9, dur: 1, cool: 3, inds: ['power'] },
  { id: 'ene_d_solar', name: '太陽光の導入量', cat: 'energy', sev: 1, dir: 1, scope: 'country', pick: 'gdp', title: '{c}の太陽光発電の導入量が月間で過去最高', cause: 'パネル価格の低下と補助制度', short: '再生可能エネルギー関連に小幅な買い', w: 0.8, dur: 2, cool: 5, fx: { ind: { renew: 2 } } },

  // ---- 中規模 ----
  { id: 'ene_m_crude_up', name: '原油価格の急騰', cat: 'energy', sev: 3, dir: -1, scope: 'world', title: '原油価格が急騰、産油地域の供給不安が広がる', cause: '産油国の減産と輸送路の緊張', short: 'エネルギー株の上昇、航空・物流・化学のコスト増', long: 'ガソリン・電気代を通じた物価の上昇', w: 1.3, dur: 45, cool: 220, when: { ten: 1 }, grp: 'com_crude', comms: ['crude'], end: '増産と需要の減少', fx: { comS: { crude: 9 }, ind: { oilgas: 5, aero: -5, logistics: -3 }, wSenti: -0.05 }, chain: [{ to: 'con_m_logi_cost', p: 0.7, lag: [5, 15], home: true }, { to: 'ene_m_gas_bill', p: 0.4, lag: [10, 25] }] },
  { id: 'ene_m_crude_dn', name: '原油価格の急落', cat: 'energy', sev: 3, dir: 1, scope: 'world', title: '原油価格が急落、産油国が増産を競う', cause: '減産合意の崩壊と需要の鈍化', short: '航空・物流・化学に追い風、エネルギー株は下落', long: '物価上昇の鈍化', w: 1.1, dur: 45, cool: 220, grp: 'com_crude', comms: ['crude'], end: '減産と価格の底入れ', fx: { comS: { crude: -9 }, ind: { oilgas: -5, aero: 5, logistics: 3 }, wSenti: 0.04 } },
  { id: 'ene_m_gas_short', name: '天然ガス不足', cat: 'energy', sev: 3, dir: -1, scope: 'world', title: '天然ガスの在庫が低水準、冬場の供給に不安', cause: 'パイプラインの停止と寒波', short: '電力・化学のコスト増', long: 'エネルギー調達先の見直し', w: 0.9, dur: 45, cool: 260, when: { sea: [2, 3], ten: 0.6 }, grp: 'com_natgas', comms: ['natgas'], end: '気温の上昇と在庫の回復', fx: { comS: { natgas: 12 }, ind: { power: -3, oilgas: 3 }, infl: 0.0008 }, chain: [{ to: 'ene_m_power_short', p: 0.35, lag: [10, 25] }, { to: 'ene_m_gas_bill', p: 0.5, lag: [10, 25] }] },
  { id: 'ene_m_gas_bill', name: '電気・ガス料金の値上げ', cat: 'energy', sev: 3, dir: -1, scope: 'country', pick: 'gdp', title: '{c}で電気・ガス料金が大幅値上げ、家計と企業を圧迫', cause: '燃料の輸入価格の上昇', short: '消費の減速、電力多消費産業のコスト増', long: '省エネ投資の増加', w: 0.8, dur: 50, cool: 300, grp: 'utility_bill', end: '燃料価格の低下', fx: { infl: 0.002, gap: -0.006, senti: -0.08 }, chain: [{ to: 'fin_m_infl_accel', p: 0.35, lag: [10, 30] }] },
  { id: 'ene_m_power_short', name: '電力不足', cat: 'energy', sev: 3, dir: -1, scope: 'country', pick: 'gdp', title: '{c}で電力需給がひっ迫、政府が節電を要請', cause: '猛暑・寒波と発電所の停止', short: '工場の操業時間の短縮', long: '発電設備と送電網への投資', w: 0.8, dur: 25, cool: 300, when: { sea: [1, 3] }, grp: 'power', end: '気温の安定と発電所の再稼働', fx: { gap: -0.01, ind: { power: 3, foundry: -2, datacenter: -2 } } },
  { id: 'ene_m_power_demand', name: '電力需要の増加', cat: 'energy', sev: 3, dir: 1, scope: 'world', title: 'データセンター向けの電力需要が急増、発電所の新設計画が相次ぐ', cause: 'AI・データセンター投資の拡大', short: '電力・原子力・送電設備の株高', long: '電気料金の上昇と送電網の増強', w: 0.6, dur: 60, cool: 300, grp: 'power_demand', end: '発電能力の増強', fx: { ind: { power: 6, nuclear: 4, renew: 3 }, comD: { natgas: 3, uranium: 4, copper: 2 } }, chain: [{ to: 'ene_m_utility_earn', p: 0.65, lag: [10, 25] }] },
  { id: 'ene_m_utility_earn', name: '電力関連企業の業績改善', cat: 'energy', sev: 3, dir: 1, scope: 'company', inds: ['power', 'nuclear', 'renew'], title: '{co}が業績見通しを引き上げ、大口の電力契約が増加', cause: '電力需要の増加', short: '{co}の株高', long: '設備投資の拡大', w: 0.5, dur: 30, cool: 30, fx: { co: [0.03, 0.08], biz: { rev: 0.025, margin: 0.004 } }, chain: [{ to: 'tec_m_it_jobs', p: 0.55, lag: [15, 30], free: true }] },
  { id: 'ene_m_nuclear_restart', name: '原子力発電の再稼働', cat: 'energy', sev: 3, dir: 1, scope: 'country', pick: 'gdp', title: '{c}が原子力発電所の再稼働を承認、電力の安定供給へ', cause: '燃料価格の高騰と電力不足', short: '電力・原子力の株高、ガス需要の減少', long: '電気料金の安定', w: 0.8, dur: 60, cool: 600, grp: 'nuclear', end: '運転の定着', fx: { ind: { nuclear: 8, power: 3 }, comD: { uranium: 6, natgas: -3 }, infl: -0.0005 } },
  { id: 'ene_m_renew_invest', name: '再生可能エネルギーへの投資拡大', cat: 'energy', sev: 3, dir: 1, scope: 'country', pick: 'gdp', title: '{c}が再生可能エネルギーの導入目標を引き上げ、補助金を拡充', cause: '脱炭素政策と発電コストの低下', short: '再生可能エネルギー関連の株高', long: '送電網と蓄電池への投資', w: 0.9, dur: 60, cool: 500, grp: 'renew', end: '補助制度の見直し', fx: { ind: { renew: 8, power: 1 }, comD: { copper: 2, silver: 3, lithium: 2 } } },
  { id: 'ene_m_gold_up', name: '金価格の上昇', cat: 'energy', sev: 3, dir: 0, scope: 'world', title: '金価格が最高値圏、中央銀行と個人の買いが続く', cause: '通貨への不安と地政学リスク', short: '金鉱株の上昇、安全資産への資金移動', long: 'リスク回避の長期化', w: 0.9, dur: 40, cool: 260, when: { ten: 1, stress: 1 }, grp: 'com_gold', comms: ['gold'], end: 'リスク回避の一巡', fx: { gold: 0.0012, ind: { mining: 3 } } },
  { id: 'ene_m_copper_up', name: '銅価格の上昇', cat: 'energy', sev: 3, dir: 0, scope: 'world', title: '銅価格が急騰、送電網と電気自動車向けの需要が拡大', cause: '鉱山の開発の遅れと需要の増加', short: '鉱業株の上昇、電線・建設のコスト増', long: '新しい鉱山への投資', w: 0.9, dur: 45, cool: 300, when: { hot: 0.6 }, grp: 'com_copper', comms: ['copper'], end: '鉱山の増産', fx: { comD: { copper: 8 }, ind: { mining: 5, construction: -2 } } },
  { id: 'ene_m_rare_ctrl', name: 'レアアース輸出規制', cat: 'energy', sev: 3, dir: -1, scope: 'country', pick: 'res:rareearth', title: '{c}がレアアースの輸出枠を削減、価格が急騰', cause: '国内産業の優先と外交上の駆け引き', short: 'モーター・電子部品のコスト増', long: '代替調達先と再利用技術の開発', w: 0.8, dur: 60, cool: 500, when: { ten: 1 }, grp: 'resource_ctrl', comms: ['rareearth'], end: '輸出枠の回復', fx: { comS: { rareearth: 18 }, ind: { ev: -3, robotics: -2, mining: 3 }, tension: 0.001 } },
  { id: 'ene_m_discovery', name: '大規模資源の発見', cat: 'energy', sev: 3, dir: 1, scope: 'country', pick: 'em', title: '{c}の沖合で大規模な資源埋蔵を確認、開発に海外資本', cause: '新しい探査技術による調査', short: '{c}の通貨高と鉱業株の上昇', long: '将来の供給増による価格の低下', w: 0.7, dur: 60, cool: 700, grp: 'discovery', end: '開発の進展', fx: { gap: 0.012, fx: 0.001, ind: { mining: 4, oilgas: 2 }, comS: { crude: -2, copper: -2 } } },
  { id: 'ene_m_demand_drop', name: '資源需要の減少', cat: 'energy', sev: 3, dir: -1, scope: 'world', title: '資源需要が減少、主要な輸入国で在庫が積み上がる', cause: '製造業の減産と建設の低迷', short: '資源価格と資源国通貨の下落', long: '鉱山の減産と投資の先送り', w: 0.9, dur: 45, cool: 300, when: { cold: 1 }, grp: 'com_demand', end: '製造業の回復', fx: { comD: { copper: -6, ironore: -7, crude: -3, coal: -4 }, ind: { mining: -5 } } },
  { id: 'ene_m_carbon_tax', name: '炭素税の導入', cat: 'energy', sev: 3, dir: 0, scope: 'country', pick: 'big', title: '{c}が炭素税を導入、排出量の多い産業に負担', cause: '温室効果ガスの削減目標', short: '石油・石炭・鉄鋼の株安、再生可能エネルギーの株高', long: '省エネ投資と産業構造の転換', w: 0.7, dur: 60, cool: 900, grp: 'env_rule', end: '制度の定着', fx: { infl: 0.0008, ind: { oilgas: -4, renew: 5, nuclear: 2, mining: -2 }, comD: { coal: -5 } } },

  // ---- 大規模 ----
  { id: 'ene_l_oil_shock', name: '石油危機', cat: 'energy', sev: 4, dir: -1, scope: 'world', title: '主要な産油地域からの輸出が停止、原油価格が倍近くに', cause: '産油地域の紛争と海峡の封鎖', short: '世界的な物価上昇と株安', long: '景気後退と省エネ・代替エネルギーへの転換', w: 0.9, dur: 90, cool: 900, when: { ten: 2 }, grp: 'com_crude', comms: ['crude'], end: '輸出の再開と備蓄の放出', fx: { comS: { crude: 12, natgas: 5 }, tension: 0.002, wSenti: -0.2, stk: -0.002, ind: { oilgas: 8, aero: -8, logistics: -5, auto: -3 }, conv: { cost: 2 } }, chain: [{ to: 'con_m_logi_cost', p: 0.85, lag: [5, 15], home: true }, { to: 'ene_m_gas_bill', p: 0.7, lag: [10, 25], free: true }, { to: 'fin_l_recession', p: 0.35, lag: [40, 90], free: true }, { to: 'ene_m_renew_invest', p: 0.4, lag: [40, 90], free: true }] },
  { id: 'ene_l_oil_glut', name: '原油の供給過剰', cat: 'energy', sev: 4, dir: 1, scope: 'world', title: '原油が供給過剰に、貯蔵施設が満杯に近づく', cause: '産油国の増産競争と需要の急減', short: 'エネルギー株の急落、輸入国の物価低下', long: '産油国の財政悪化と投資の削減', w: 0.7, dur: 80, cool: 900, grp: 'com_crude', comms: ['crude'], end: '協調減産', fx: { comS: { crude: -12 }, ind: { oilgas: -8, aero: 5, logistics: 3 }, infl: -0.001 } },
  { id: 'ene_l_blackout', name: '大規模停電', cat: 'energy', sev: 4, dir: -1, scope: 'country', pick: 'big', title: '{c}で広域の停電、復旧まで数日の見通し', cause: '送電網の事故と異常気象', short: '工場・店舗・交通の停止', long: '送電網の更新と分散型電源への投資', w: 0.6, dur: 20, cool: 900, grp: 'power', end: '送電網の復旧', fx: { gap: -0.03, senti: -0.15, ind: { power: -4, retail: -3, datacenter: -4 } } },

  // ---- 歴史的 ----
  { id: 'ene_h_fusion', name: '核融合発電の実証', cat: 'energy', sev: 5, dir: 1, scope: 'country', pick: 'safe', title: '{c}の実証炉が核融合発電に成功、商用化へ道筋', cause: '長年の研究開発の成果', short: '電力・原子力の急騰、化石燃料関連の下落', long: 'エネルギー価格の長期的な低下', w: 1.0, dur: 200, cool: 6000, grp: 'fusion', end: '商用炉の建設', fx: { ind: { nuclear: 10, power: 5, oilgas: -5 }, comD: { crude: -3, natgas: -3, coal: -5 }, wSenti: 0.1 } },
];
