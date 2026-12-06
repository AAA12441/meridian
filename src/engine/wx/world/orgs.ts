// 経済圏・国際組織（v18）。加盟国は基準時点 2024年末 の公開情報にもとづく（ゲーム内で新規加盟・脱退が起きると変化する）。
// ゲーム内の組織の決定・出来事はすべて架空の未来であり、現実の組織の方針を示すものではない。
export interface OrgDef {
  id: string;
  name: string;
  full: string;
  kind: 'forum' | 'union' | 'fta' | 'cartel' | 'global';
  desc: string;
  members: string[];
}
const ASEAN = ['BN', 'KH', 'ID', 'LA', 'MY', 'MM', 'PH', 'SG', 'TH', 'VN'];
const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
const OPEC = ['DZ', 'CG', 'GQ', 'GA', 'IR', 'IQ', 'KW', 'LY', 'NG', 'SA', 'AE', 'VE'];
/** WTO・IMF の非加盟（基準時点）。オブザーバーを含む */
export const WTO_NON = ['KP', 'IR', 'IQ', 'SY', 'LB', 'DZ', 'ET', 'SD', 'SS', 'SO', 'ER', 'TM', 'UZ', 'BY', 'AZ', 'BT', 'BA', 'RS', 'AD', 'VA', 'MC', 'SM', 'PS', 'XK', 'LY'];
export const IMF_NON = ['KP', 'CU', 'MC', 'VA', 'TW', 'HK', 'MO', 'PS'];
export const ORG_BASE_YEAR = 2024;

export const ORGS: OrgDef[] = [
  { id: 'g7', name: 'G7', full: '主要7か国', kind: 'forum', desc: '先進7か国の首脳会議。世界経済・金融の協調を話し合う', members: ['US', 'JP', 'DE', 'GB', 'FR', 'IT', 'CA'] },
  { id: 'g20', name: 'G20', full: '20か国・地域', kind: 'forum', desc: '主要な先進国と新興国の会議。世界のGDPの大半を占める', members: ['AR', 'AU', 'BR', 'CA', 'CN', 'FR', 'DE', 'IN', 'ID', 'IT', 'JP', 'KR', 'MX', 'RU', 'SA', 'ZA', 'TR', 'GB', 'US'] },
  { id: 'eu', name: 'EU', full: '欧州連合', kind: 'union', desc: '単一市場と共通の通商政策を持つ。加盟国の多くはユーロを使う', members: EU },
  { id: 'asean', name: 'ASEAN', full: '東南アジア諸国連合', kind: 'fta', desc: '東南アジアの地域協力。域内の関税をほぼ撤廃している', members: ASEAN },
  { id: 'brics', name: 'BRICS', full: 'BRICS', kind: 'forum', desc: '新興国の協力の枠組み', members: ['BR', 'RU', 'IN', 'CN', 'ZA', 'EG', 'ET', 'IR', 'AE'] },
  { id: 'opec', name: 'OPEC', full: '石油輸出国機構', kind: 'cartel', desc: '産油国の機構。生産量の目標を調整する', members: OPEC },
  { id: 'opecplus', name: 'OPEC+', full: 'OPECプラス', kind: 'cartel', desc: 'OPECと主要な非加盟産油国の協調の枠組み', members: [...OPEC, 'AZ', 'BH', 'BN', 'KZ', 'MY', 'MX', 'OM', 'RU', 'SD', 'SS'] },
  { id: 'usmca', name: 'USMCA', full: '米国・メキシコ・カナダ協定', kind: 'fta', desc: '北米3か国の自由貿易協定', members: ['US', 'MX', 'CA'] },
  { id: 'rcep', name: 'RCEP', full: '地域的な包括的経済連携', kind: 'fta', desc: 'ASEANと日中韓・豪州・ニュージーランドの経済連携協定', members: [...ASEAN, 'CN', 'JP', 'KR', 'AU', 'NZ'] },
  { id: 'cptpp', name: 'CPTPP', full: '環太平洋パートナーシップ（包括的・先進的）', kind: 'fta', desc: '環太平洋の高水準の自由貿易協定', members: ['AU', 'BN', 'CA', 'CL', 'JP', 'MY', 'MX', 'NZ', 'PE', 'SG', 'VN', 'GB'] },
  { id: 'wto', name: 'WTO', full: '世界貿易機関', kind: 'global', desc: '貿易のルールと紛争の解決を担う', members: [] },
  { id: 'imf', name: 'IMF', full: '国際通貨基金', kind: 'global', desc: '加盟国の通貨の安定を支え、危機の国に融資する', members: [] },
];
