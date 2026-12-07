// 標準銘柄（v20）：既存の詳細銘柄（207社）に加える約570社の上場企業。
// ・会社の設定（名前・業種・事業・創業年・取引先など）は「通し番号」から毎回同じ内容を作る（セーブには入れない）。
//   生成の順番・表の並びを変えると既存のセーブの銘柄が別の会社になるので、行は末尾に足すだけにする。
// ・企業名はすべて架空。業種ごとの事業構造（利益率・成長・資産・負債・配当）は現実の業界の典型を参考にした推定。
import { SeededRng } from '../rng';
import type { SectorId } from '../types';
import type { IndustryId } from '../wx/types';
import { WORLD_MAP } from '../wx/world/registry';

/** 細分化した業種（72）。wx：世界経済の産業（需要・業界株価要因）、sec：株価モデルの業界 */
export interface SubInd {
  id: string; name: string; wx: IndustryId; sec: SectorId; group: string;
  /** 営業利益率・売上成長率（年）・PER・配当性向・総資産回転率（売上÷総資産）・負債比率（負債÷総資産） */
  m: number; g: number; pe: number; pay: number; at: number; lev: number;
  /** 変動率の倍率・金利感応度・資源（原油）感応度・海外売上比率・研究開発（0〜100） */
  vk: number; rate: number; oil: number; exp: number; rd: number;
  /** 事業内容の候補・社名に使う語 */
  biz: string[]; word: string[];
}
const S = (id: string, name: string, group: string, wx: IndustryId, sec: SectorId, m: number, g: number, pe: number, pay: number, at: number, lev: number, vk: number, rate: number, oil: number, exp: number, rd: number, biz: string[], word: string[]): SubInd =>
  ({ id, name, group, wx, sec, m, g, pe, pay, at, lev, vk, rate, oil, exp, rd, biz, word });

export const SUBINDS: SubInd[] = [
  // テクノロジー
  S('ai_dev', 'AI開発', 'テクノロジー', 'ai', 'ai', 0.12, 0.28, 45, 0, 0.6, 0.25, 1.35, 1.0, 0, 0.5, 95, ['大規模言語モデルの開発と企業向け提供', '画像認識AIの開発', 'AI推論サービスの提供'], ['Neur', 'Cogni', 'Synap', 'Axon', 'Logi']),
  S('chip_design', '半導体設計', 'テクノロジー', 'chipdesign', 'semi', 0.30, 0.15, 32, 0.1, 0.7, 0.2, 1.25, 0.8, 0, 0.8, 90, ['GPU・AI向け半導体の設計', '通信用半導体の設計', '車載マイコンの設計'], ['Sili', 'Volt', 'Quant', 'Arc', 'Gate']),
  S('foundry', '半導体製造', 'テクノロジー', 'foundry', 'semi', 0.32, 0.10, 22, 0.3, 0.4, 0.3, 1.1, 0.7, 0, 0.75, 75, ['半導体の受託製造', '成熟プロセスの受託製造', 'パワー半導体の製造'], ['Wafe', 'Fab', 'Litho', 'Nano']),
  S('semi_equip', '半導体製造装置', 'テクノロジー', 'semiequip', 'semi', 0.25, 0.09, 26, 0.3, 0.7, 0.3, 1.3, 0.8, 0, 0.8, 85, ['露光装置の製造', '成膜・エッチング装置', '検査装置の製造'], ['Optix', 'Etch', 'Beam', 'Prism']),
  S('semi_mat', '半導体材料', 'テクノロジー', 'semiequip', 'semi', 0.18, 0.07, 20, 0.35, 0.7, 0.3, 1.1, 0.6, 0.1, 0.7, 70, ['シリコンウエハーの製造', '高純度ガス・薬液', 'フォトレジスト'], ['Pure', 'Crys', 'Ultra', 'Lumi']),
  S('memory', 'メモリ', 'テクノロジー', 'memory', 'semi', 0.18, 0.08, 14, 0.15, 0.5, 0.35, 1.55, 0.7, 0, 0.85, 70, ['DRAMの製造', 'NAND型フラッシュメモリ', 'AI向け高帯域メモリ'], ['Memo', 'Byte', 'Cell', 'Stor']),
  S('optical', '光通信・光モジュール', 'テクノロジー', 'optical', 'telecom', 0.16, 0.13, 28, 0.15, 0.8, 0.3, 1.35, 0.8, 0, 0.7, 75, ['データセンター向け光モジュール', '光ファイバーと部品', '高速通信用の半導体'], ['Photon', 'Lux', 'Fibr', 'Ray']),
  S('network', 'ネットワーク機器', 'テクノロジー', 'network', 'telecom', 0.20, 0.06, 18, 0.4, 0.8, 0.35, 0.95, 0.6, 0, 0.6, 60, ['企業向けルーター・スイッチ', '無線通信機器', 'ネットワーク管理ソフト'], ['Link', 'Route', 'Mesh', 'Node']),
  S('datacenter', 'データセンター', 'テクノロジー', 'datacenter', 'ai', 0.20, 0.15, 30, 0.4, 0.25, 0.55, 1.05, 1.2, 0.2, 0.3, 40, ['データセンターの賃貸', 'AI向け計算基盤の運営', '冷却・電源設備'], ['Rack', 'Core', 'Hub', 'Vault']),
  S('cloud', 'クラウドコンピューティング', 'テクノロジー', 'cloud', 'ai', 0.26, 0.15, 34, 0.1, 0.6, 0.3, 1.1, 1.0, 0, 0.5, 80, ['企業向けクラウド基盤', 'データ分析基盤', '開発者向けプラットフォーム'], ['Cloud', 'Sky', 'Stra', 'Nimb']),
  S('cyber', 'サイバーセキュリティ', 'テクノロジー', 'cyber', 'cyber', 0.15, 0.16, 40, 0.05, 0.6, 0.25, 1.2, 1.0, 0, 0.5, 80, ['企業向けセキュリティ製品', '不正アクセスの監視サービス', 'ID管理・認証'], ['Shield', 'Guard', 'Aegis', 'Sentr']),
  S('software', 'ソフトウェア', 'テクノロジー', 'software', 'ai', 0.24, 0.09, 28, 0.3, 0.7, 0.25, 0.95, 0.9, 0, 0.4, 70, ['業務用ソフトウェア', '会計・人事システム', '設計用ソフトウェア'], ['Soft', 'Code', 'Logic', 'Ware']),
  S('saas', 'SaaS', 'テクノロジー', 'software', 'ai', 0.06, 0.25, 55, 0, 0.8, 0.2, 1.4, 1.2, 0, 0.3, 75, ['中小企業向けクラウド業務アプリ', '顧客管理クラウド', '電子契約サービス'], ['Flow', 'Desk', 'Task', 'Hive']),
  S('quantum', '量子コンピューター', 'テクノロジー', 'ai', 'startup', -0.25, 0.35, 0, 0, 0.3, 0.15, 1.9, 1.3, 0, 0.5, 100, ['量子コンピューターの開発', '量子暗号通信', '量子計算のクラウド提供'], ['Qubit', 'Quan', 'Entan', 'Spin']),
  S('robot', 'ロボット', 'テクノロジー', 'robotics', 'robotics', 0.14, 0.10, 30, 0.3, 0.7, 0.3, 1.15, 0.8, 0, 0.6, 75, ['産業用ロボット', '物流倉庫の自動化', 'サービスロボット'], ['Robo', 'Mecha', 'Servo', 'Auto']),
  S('physical_ai', 'フィジカルAI', 'テクノロジー', 'robotics', 'startup', -0.05, 0.30, 0, 0, 0.5, 0.2, 1.7, 1.2, 0, 0.5, 95, ['人型ロボットの開発', '自律移動ロボットのAI', '工場向けAI制御'], ['Kine', 'Agil', 'Moti', 'Humo']),
  S('elec_parts', '電子部品', 'テクノロジー', 'chipdesign', 'semi', 0.12, 0.05, 18, 0.35, 0.8, 0.3, 1.1, 0.6, 0, 0.7, 55, ['コンデンサ・センサー', 'コネクタ・基板', '電子部品の受託生産'], ['Cap', 'Circ', 'Sens', 'Ohm']),
  // エネルギー・資源
  S('oil', '石油', 'エネルギー・資源', 'oilgas', 'energy', 0.14, 0.01, 10, 0.45, 0.6, 0.35, 1.0, 0.2, 1.3, 0.5, 20, ['原油の探鉱・生産', '石油精製と販売', '海洋油田の開発'], ['Petro', 'Crude', 'Delta', 'Basin']),
  S('natgas', '天然ガス', 'エネルギー・資源', 'oilgas', 'energy', 0.18, 0.02, 11, 0.45, 0.4, 0.4, 1.05, 0.3, 1.0, 0.5, 20, ['天然ガスの生産', 'LNGの液化と輸送', 'ガスパイプライン'], ['Gas', 'Flame', 'Pipe', 'Meth']),
  S('coal', '石炭', 'エネルギー・資源', 'mining', 'materials', 0.20, -0.02, 6, 0.55, 0.7, 0.35, 1.25, 0.2, 0.6, 0.6, 10, ['一般炭の採掘', '製鉄用原料炭', '石炭の輸出'], ['Coal', 'Seam', 'Pit', 'Carbo']),
  S('nuclear', '原子力発電', 'エネルギー・資源', 'nuclear', 'energy', 0.14, 0.05, 20, 0.5, 0.25, 0.55, 0.85, 0.8, -0.1, 0.2, 60, ['原子力発電所の運営', '小型原子炉の開発', '原子炉の保守'], ['Atom', 'Fiss', 'React', 'Nucle']),
  S('uranium', 'ウラン採掘', 'エネルギー・資源', 'nuclear', 'materials', 0.20, 0.06, 30, 0.2, 0.4, 0.2, 1.5, 0.5, 0, 0.8, 30, ['ウランの採掘と精錬', 'ウラン鉱山の開発', '核燃料の加工'], ['Uran', 'Yellow', 'Ore', 'Pitch']),
  S('solar', '太陽光発電', 'エネルギー・資源', 'renew', 'energy', 0.08, 0.14, 22, 0.15, 0.5, 0.45, 1.45, 1.3, -0.1, 0.5, 50, ['太陽光パネルの製造', '太陽光発電所の運営', '住宅用太陽光'], ['Sol', 'Helio', 'Sunr', 'Photo']),
  S('wind', '風力発電', 'エネルギー・資源', 'renew', 'energy', 0.07, 0.10, 24, 0.3, 0.4, 0.5, 1.3, 1.3, -0.1, 0.6, 50, ['洋上風力発電', '風車の製造', '風力発電所の運営'], ['Wind', 'Gale', 'Aeol', 'Breez']),
  S('utility', '電力会社', 'エネルギー・資源', 'power', 'infra', 0.10, 0.03, 15, 0.65, 0.3, 0.6, 0.6, 1.0, -0.3, 0.05, 20, ['地域の発電・送電・小売', '電力とガスの小売', '水力・火力発電'], ['Power', 'Grid', 'Elec', 'Hydro']),
  S('grid', '送配電設備', 'エネルギー・資源', 'power', 'industrial', 0.12, 0.08, 24, 0.35, 0.8, 0.35, 1.0, 0.7, 0, 0.5, 55, ['変圧器・送電設備', '電線・ケーブル', '電力制御システム'], ['Volt', 'Trans', 'Cable', 'Ampe']),
  S('battery', '蓄電池', 'エネルギー・資源', 'ev', 'auto', 0.12, 0.18, 26, 0.2, 0.6, 0.4, 1.4, 0.9, 0, 0.6, 75, ['電気自動車向け電池', '系統用蓄電池', '電池材料'], ['Cell', 'Ion', 'Lith', 'Charg']),
  S('hydrogen', '水素エネルギー', 'エネルギー・資源', 'renew', 'startup', -0.15, 0.25, 0, 0, 0.4, 0.3, 1.8, 1.2, 0.1, 0.5, 85, ['燃料電池の開発', '水素の製造・供給', '水素ステーション'], ['Hydr', 'Fuel', 'H2', 'Proto']),
  S('gold_mine', '金鉱山', 'エネルギー・資源', 'mining', 'materials', 0.25, 0.02, 18, 0.3, 0.3, 0.25, 1.35, 0.4, 0.2, 0.9, 15, ['金鉱山の運営', '金・銀の採掘', '新規鉱山の探鉱'], ['Aur', 'Gold', 'Nugg', 'Lode']),
  S('copper_mine', '銅鉱山', 'エネルギー・資源', 'mining', 'materials', 0.28, 0.03, 13, 0.4, 0.4, 0.3, 1.4, 0.4, 0.3, 0.9, 15, ['銅鉱山の運営', '銅の精錬', '銅・亜鉛の採掘'], ['Cupr', 'Copp', 'Vein', 'Smelt']),
  S('lithium', 'リチウム', 'エネルギー・資源', 'mining', 'materials', 0.22, 0.12, 16, 0.2, 0.4, 0.3, 1.8, 0.6, 0.1, 0.9, 30, ['リチウムの採掘', '塩湖からのリチウム生産', '電池用化学品'], ['Lith', 'Salar', 'Brine', 'Spod']),
  S('rare_earth', 'レアアース', 'エネルギー・資源', 'mining', 'materials', 0.18, 0.10, 25, 0.15, 0.4, 0.3, 1.8, 0.6, 0.1, 0.8, 40, ['レアアースの採掘と分離', '磁石材料', 'レアメタルの精錬'], ['Rare', 'Neod', 'Terb', 'Magn']),
  // 製造・インフラ
  S('auto', '自動車', '製造・インフラ', 'auto', 'auto', 0.07, 0.02, 9, 0.3, 0.8, 0.55, 1.05, 0.8, -0.3, 0.6, 50, ['乗用車の製造', 'トラック・商用車', '二輪車と小型車'], ['Motor', 'Drive', 'Wheel', 'Mobi']),
  S('ev', '電気自動車', '製造・インフラ', 'ev', 'auto', 0.04, 0.22, 40, 0, 0.8, 0.4, 1.6, 1.1, 0.1, 0.4, 70, ['電気自動車の製造', '電動バス・商用EV', '充電網の運営'], ['Volta', 'Elect', 'Zeno', 'Spark']),
  S('auto_parts', '自動車部品', '製造・インフラ', 'auto', 'auto', 0.06, 0.02, 11, 0.35, 1.0, 0.45, 1.15, 0.8, -0.3, 0.6, 45, ['エンジン・駆動部品', '車載電装品', 'ブレーキ・足回り'], ['Axle', 'Gear', 'Pist', 'Brak']),
  S('machinery', '産業機械', '製造・インフラ', 'construction', 'industrial', 0.12, 0.04, 17, 0.35, 0.8, 0.4, 1.05, 0.6, -0.1, 0.6, 50, ['工作機械', '建設機械', '空調・ポンプ'], ['Mach', 'Tool', 'Lathe', 'Forg']),
  S('construction', '建設', '製造・インフラ', 'construction', 'industrial', 0.05, 0.03, 11, 0.35, 1.0, 0.6, 0.95, 0.9, -0.2, 0.2, 20, ['ゼネコン（総合建設）', '道路・橋の工事', 'プラント建設'], ['Build', 'Struct', 'Const', 'Pillar']),
  S('steel', '鉄鋼', '製造・インフラ', 'mining', 'materials', 0.07, 0.01, 7, 0.35, 0.8, 0.5, 1.2, 0.6, 0.3, 0.4, 25, ['高炉による製鉄', '電炉と特殊鋼', '鋼板の加工'], ['Steel', 'Iron', 'Alloy', 'Ingot']),
  S('chemical', '化学', '製造・インフラ', 'mining', 'materials', 0.09, 0.03, 13, 0.4, 0.7, 0.45, 1.0, 0.6, 0.4, 0.5, 45, ['基礎化学品', '機能性樹脂', '肥料・農薬'], ['Chem', 'Poly', 'Synth', 'Mol']),
  S('aerospace', '航空宇宙', '製造・インフラ', 'aero', 'industrial', 0.10, 0.05, 22, 0.3, 0.6, 0.5, 1.1, 0.7, -0.2, 0.6, 65, ['旅客機の部品', '航空エンジン', '人工衛星の製造'], ['Aero', 'Jet', 'Orbit', 'Wing']),
  S('defense', '防衛産業', '製造・インフラ', 'defense', 'industrial', 0.11, 0.05, 18, 0.4, 0.7, 0.45, 0.75, 0.5, 0, 0.4, 65, ['防衛装備品', 'ミサイル防衛システム', '艦艇・レーダー'], ['Def', 'Bastion', 'Fort', 'Valor']),
  S('space', '宇宙産業', '製造・インフラ', 'space', 'space', -0.05, 0.30, 0, 0, 0.4, 0.3, 1.8, 1.2, 0, 0.6, 95, ['ロケットの打ち上げサービス', '衛星通信網', '宇宙観測データ'], ['Astra', 'Cosm', 'Stell', 'Nova']),
  S('shipbuild', '造船', '製造・インフラ', 'shipping', 'industrial', 0.06, 0.04, 12, 0.3, 0.6, 0.5, 1.25, 0.6, 0.2, 0.7, 35, ['商船の建造', 'LNG船', '艦艇の建造'], ['Hull', 'Dock', 'Keel', 'Mari']),
  S('railway', '鉄道', '製造・インフラ', 'logistics', 'infra', 0.15, 0.02, 16, 0.4, 0.35, 0.55, 0.7, 0.8, -0.1, 0.05, 15, ['旅客鉄道の運営', '貨物鉄道', '鉄道車両の製造'], ['Rail', 'Track', 'Line', 'Expr']),
  S('airline', '航空会社', '製造・インフラ', 'aero', 'logistics', 0.07, 0.04, 10, 0.2, 0.8, 0.65, 1.45, 0.7, -0.9, 0.5, 10, ['国際線の旅客運送', '格安航空', '航空貨物'], ['Air', 'Sky', 'Fly', 'Jet']),
  S('shipping', '海運', '製造・インフラ', 'shipping', 'logistics', 0.15, 0.02, 7, 0.5, 0.5, 0.45, 1.5, 0.5, -0.4, 0.8, 10, ['コンテナ船の運航', 'タンカー', 'ばら積み船'], ['Mari', 'Ocean', 'Tide', 'Fleet']),
  S('logistics', '物流', '製造・インフラ', 'logistics', 'logistics', 0.06, 0.04, 16, 0.35, 1.2, 0.45, 0.95, 0.6, -0.5, 0.3, 25, ['宅配便', '国際物流', 'トラック輸送'], ['Logi', 'Expr', 'Cargo', 'Route']),
  S('warehouse', '倉庫', '製造・インフラ', 'logistics', 'realestate', 0.25, 0.06, 22, 0.6, 0.15, 0.45, 0.9, 1.1, 0, 0.1, 15, ['物流倉庫の賃貸', '冷凍・冷蔵倉庫', '倉庫の自動化運営'], ['Depot', 'Store', 'Bay', 'Ware']),
  S('telecom_infra', '通信インフラ', '製造・インフラ', 'network', 'telecom', 0.18, 0.03, 15, 0.6, 0.35, 0.55, 0.7, 0.9, 0, 0.2, 35, ['携帯電話事業', '通信鉄塔の賃貸', '光回線'], ['Tele', 'Wave', 'Signal', 'Tower']),
  // 消費・サービス
  S('conv', 'コンビニ', '消費・サービス', 'conv', 'consumer', 0.05, 0.02, 20, 0.4, 1.5, 0.45, 0.7, 0.5, -0.1, 0.2, 15, ['コンビニエンスストアのチェーン', 'フランチャイズの運営'], ['Mart', 'Daily', 'Corner', 'Hand']),
  S('supermarket', 'スーパーマーケット', '消費・サービス', 'retail', 'consumer', 0.03, 0.02, 18, 0.35, 2.2, 0.5, 0.6, 0.4, -0.1, 0.1, 10, ['食品スーパー', '会員制の大型倉庫店', 'ディスカウントストア'], ['Fresh', 'Market', 'Value', 'Basket']),
  S('restaurant', '飲食チェーン', '消費・サービス', 'restaurant', 'consumer', 0.08, 0.04, 24, 0.35, 1.2, 0.5, 0.9, 0.6, -0.1, 0.3, 15, ['ファストフード', 'ファミリーレストラン', 'カフェチェーン'], ['Bistro', 'Grill', 'Cafe', 'Diner']),
  S('food_mfg', '食品製造', '消費・サービス', 'foodmfg', 'food', 0.09, 0.03, 19, 0.45, 1.0, 0.45, 0.6, 0.5, -0.2, 0.4, 25, ['加工食品', '調味料', '冷凍食品'], ['Harv', 'Kitch', 'Taste', 'Farm']),
  S('beverage', '飲料', '消費・サービス', 'beverage', 'food', 0.15, 0.03, 22, 0.55, 0.7, 0.45, 0.6, 0.5, -0.1, 0.5, 20, ['清涼飲料', 'ビール・酒類', 'ミネラルウォーター'], ['Brew', 'Spring', 'Fizz', 'Aqua']),
  S('apparel', 'アパレル', '消費・サービス', 'retail', 'consumer', 0.10, 0.04, 20, 0.4, 1.1, 0.35, 1.1, 0.5, -0.1, 0.5, 20, ['衣料品の製造小売', 'スポーツウェア', '靴'], ['Thread', 'Weave', 'Mode', 'Stitch']),
  S('luxury', '高級ブランド', '消費・サービス', 'retail', 'consumer', 0.24, 0.07, 28, 0.5, 0.6, 0.35, 1.05, 0.5, 0, 0.8, 30, ['高級ファッション', '高級時計・宝飾', '高級化粧品'], ['Maison', 'Lux', 'Opul', 'Regal']),
  S('ecommerce', '電子商取引', '消費・サービス', 'retail', 'consumer', 0.06, 0.15, 40, 0, 1.0, 0.4, 1.35, 1.0, 0, 0.3, 60, ['ネット通販のプラットフォーム', '越境EC', 'ネットスーパー'], ['Cart', 'Click', 'Shop', 'Parc']),
  S('hotel', 'ホテル', '消費・サービス', 'hotel', 'consumer', 0.14, 0.05, 22, 0.35, 0.4, 0.6, 1.15, 0.9, -0.2, 0.3, 10, ['ホテルチェーン', 'リゾートの運営', '宿泊予約サイト'], ['Inn', 'Resort', 'Haven', 'Lodge']),
  S('travel', '観光', '消費・サービス', 'hotel', 'consumer', 0.10, 0.06, 20, 0.3, 0.9, 0.4, 1.25, 0.8, -0.3, 0.5, 20, ['旅行代理店', 'テーマパーク', 'クルーズ'], ['Voya', 'Trek', 'Tour', 'Jour']),
  S('game', 'ゲーム', '消費・サービス', 'entertainment', 'consumer', 0.22, 0.08, 24, 0.3, 0.7, 0.2, 1.3, 0.6, 0, 0.6, 70, ['家庭用ゲームソフト', 'スマートフォン向けゲーム', 'ゲーム機'], ['Pixel', 'Play', 'Quest', 'Arcad']),
  S('movie', '映画・エンターテインメント', '消費・サービス', 'entertainment', 'consumer', 0.10, 0.04, 22, 0.3, 0.6, 0.45, 1.1, 0.7, 0, 0.5, 40, ['映画の制作・配給', 'アニメ制作', '音楽・ライブ'], ['Studio', 'Reel', 'Stage', 'Scene']),
  S('ad', '広告', '消費・サービス', 'entertainment', 'consumer', 0.10, 0.04, 16, 0.4, 1.0, 0.4, 1.1, 0.6, 0, 0.4, 35, ['広告代理店', 'ネット広告', '屋外広告'], ['Ad', 'Brand', 'Echo', 'Pitch']),
  S('streaming', '動画配信', '消費・サービス', 'entertainment', 'consumer', 0.12, 0.14, 35, 0, 0.7, 0.4, 1.3, 0.9, 0, 0.6, 50, ['定額制の動画配信', '音楽配信', 'ライブ配信'], ['Stream', 'Cast', 'View', 'Flix']),
  S('education', '教育', '消費・サービス', 'entertainment', 'consumer', 0.12, 0.06, 20, 0.4, 0.8, 0.3, 0.95, 0.5, 0, 0.2, 30, ['学習塾', 'オンライン教育', '資格講座'], ['Learn', 'Scholar', 'Acad', 'Mind']),
  // 金融・不動産
  S('megabank', 'メガバンク', '金融・不動産', 'bank', 'finance', 0.30, 0.03, 10, 0.4, 0.04, 0.92, 0.9, -0.6, 0, 0.3, 10, ['国内外の銀行業務', '投資銀行・資産運用', '法人向け融資'], ['Trust', 'Capital', 'Union', 'Crown']),
  S('regional_bank', '地方銀行', '金融・不動産', 'bank', 'finance', 0.25, 0.01, 8, 0.35, 0.03, 0.94, 0.8, -0.7, 0, 0.02, 5, ['地域の預金・融資', '中小企業向け融資'], ['Bay', 'Valley', 'Coast', 'Ridge']),
  S('net_bank', 'ネット銀行', '金融・不動産', 'bank', 'finance', 0.28, 0.12, 18, 0.2, 0.04, 0.93, 1.15, -0.4, 0, 0.1, 50, ['スマートフォン専業の銀行', '住宅ローン', '決済口座'], ['Neo', 'Mobi', 'Digi', 'Pocket']),
  S('securities', '証券会社', '金融・不動産', 'bank', 'finance', 0.22, 0.04, 12, 0.5, 0.08, 0.85, 1.3, -0.2, 0, 0.3, 30, ['個人向けネット証券', '投資銀行業務', '資産管理'], ['Broker', 'Trade', 'Equi', 'Bull']),
  S('insurance', '保険会社', '金融・不動産', 'insurance', 'finance', 0.10, 0.03, 12, 0.45, 0.2, 0.85, 0.8, -0.4, 0, 0.3, 15, ['生命保険', '損害保険', '再保険'], ['Assur', 'Guard', 'Shield', 'Life']),
  S('asset_mgmt', '資産運用会社', '金融・不動産', 'insurance', 'finance', 0.30, 0.06, 15, 0.6, 0.3, 0.3, 1.15, -0.1, 0, 0.5, 20, ['投資信託の運用', '年金の運用', 'ETFの提供'], ['Asset', 'Fund', 'Ledger', 'Port']),
  S('credit_card', 'クレジットカード', '金融・不動産', 'bank', 'finance', 0.40, 0.09, 26, 0.25, 0.3, 0.5, 0.95, 0.2, 0, 0.5, 45, ['カード決済網', 'カードの発行と信用供与', '加盟店の決済サービス'], ['Pay', 'Card', 'Swipe', 'Credi']),
  S('fintech', 'フィンテック', '金融・不動産', 'bank', 'startup', 0.04, 0.25, 45, 0, 0.4, 0.5, 1.6, 0.9, 0, 0.4, 70, ['スマホ決済', '後払いサービス', '個人間送金'], ['Fin', 'Coin', 'Wallet', 'Flux']),
  S('re_dev', '不動産開発', '金融・不動産', 'realestate', 'realestate', 0.18, 0.04, 13, 0.3, 0.2, 0.65, 1.15, 1.4, 0, 0.1, 10, ['都市再開発', 'マンションの分譲', '商業施設の開発'], ['Estate', 'Tower', 'Plaza', 'Urban']),
  S('re_mgmt', '不動産管理', '金融・不動産', 'realestate', 'realestate', 0.10, 0.04, 16, 0.4, 0.6, 0.45, 0.9, 1.0, 0, 0.1, 10, ['ビル・マンションの管理', '賃貸仲介', '不動産のサービス'], ['Prop', 'Manor', 'Home', 'Keys']),
  S('reit', 'REIT', '金融・不動産', 'realestate', 'realestate', 0.55, 0.02, 20, 0.9, 0.08, 0.45, 0.8, 1.5, 0, 0.05, 5, ['オフィスビルの賃貸', '物流施設・住宅の賃貸', '商業施設の賃貸'], ['Realty', 'Prime', 'Office', 'Resid']),
  S('leasing', 'リース会社', '金融・不動産', 'bank', 'finance', 0.15, 0.04, 9, 0.35, 0.15, 0.85, 0.95, -0.2, 0, 0.3, 10, ['設備リース', '航空機リース', 'オートリース'], ['Lease', 'Rent', 'Fleet', 'Asset']),
  // 医療・ヘルスケア
  S('pharma', '製薬', '医療・ヘルスケア', 'pharma', 'pharma', 0.22, 0.05, 18, 0.45, 0.5, 0.35, 0.75, 0.3, 0, 0.6, 85, ['新薬の研究開発と販売', 'ジェネリック医薬品', 'ワクチン'], ['Pharm', 'Thera', 'Medi', 'Vita']),
  S('biotech', 'バイオテクノロジー', '医療・ヘルスケア', 'biotech', 'biotech', -0.10, 0.20, 0, 0, 0.3, 0.2, 1.6, 1.1, 0, 0.6, 100, ['抗体医薬の開発', 'がん治療薬の開発', '再生医療'], ['Gene', 'Cyto', 'Bio', 'Helix']),
  S('med_device', '医療機器', '医療・ヘルスケア', 'pharma', 'pharma', 0.18, 0.07, 26, 0.35, 0.6, 0.35, 0.85, 0.5, 0, 0.6, 75, ['内視鏡・画像診断装置', '人工関節・カテーテル', '手術支援ロボット'], ['Medic', 'Scope', 'Pulse', 'Cura']),
  S('med_service', '医療サービス', '医療・ヘルスケア', 'pharma', 'pharma', 0.08, 0.05, 20, 0.35, 1.0, 0.45, 0.75, 0.5, 0, 0.1, 20, ['病院の運営', '臨床検査', '医療保険の管理'], ['Care', 'Clinic', 'Heal', 'Well']),
  S('gene_therapy', '遺伝子治療', '医療・ヘルスケア', 'biotech', 'biotech', -0.40, 0.30, 0, 0, 0.2, 0.15, 1.9, 1.2, 0, 0.6, 100, ['遺伝子治療薬の開発', 'ゲノム編集', '細胞治療'], ['Genom', 'Edit', 'Vect', 'Codon']),
  S('drugstore', 'ドラッグストア', '医療・ヘルスケア', 'retail', 'consumer', 0.05, 0.04, 20, 0.3, 1.8, 0.45, 0.65, 0.4, 0, 0.05, 10, ['ドラッグストアのチェーン', '調剤薬局'], ['Drug', 'Pharm', 'Remedy', 'Tonic']),
  S('nursing', '介護サービス', '医療・ヘルスケア', 'pharma', 'pharma', 0.05, 0.05, 18, 0.35, 0.9, 0.55, 0.8, 0.6, 0, 0.02, 10, ['介護施設の運営', '訪問介護', '高齢者住宅'], ['Kind', 'Hearth', 'Grace', 'Nest']),
  // 追加（農業・水産など）
  S('agri', '農業・アグリ', '消費・サービス', 'agri', 'food', 0.08, 0.03, 14, 0.4, 0.7, 0.45, 1.0, 0.5, 0.2, 0.6, 30, ['穀物の生産と取引', '種子・肥料', '畜産'], ['Agro', 'Grain', 'Field', 'Crop']),
];

/** 銘柄の性格（現実の銘柄の分類を参考にした推定の割合） */
export type Arch = 'mature' | 'growth' | 'value' | 'highdiv' | 'divgrow' | 'defensive' | 'cyclical' | 'startup' | 'turnaround' | 'distress' | 'niche' | 'special' | 'asset' | 'cashrich' | 'acquirer' | 'global' | 'regulated' | 'rnd';
export const ARCH_NAME: Record<Arch, string> = {
  mature: '成熟企業', growth: '成長株', value: '割安株', highdiv: '高配当株', divgrow: '連続増配株', defensive: 'ディフェンシブ株', cyclical: '景気敏感株',
  startup: '赤字成長企業', turnaround: '経営再建企業', distress: '倒産リスクの高い企業', niche: 'ニッチ市場の独占企業', special: '特別配当を出す企業',
  asset: '資産株（含み資産の多い企業）', cashrich: '現金の多い無借金企業', acquirer: '買収で成長する企業', global: '海外売上の多い輸出型企業', regulated: '規制で守られた公益型企業', rnd: '研究開発型企業',
};
const ARCH_W: [Arch, number][] = [['mature', 22], ['growth', 14], ['value', 12], ['highdiv', 11], ['divgrow', 6], ['defensive', 8], ['cyclical', 9], ['startup', 7], ['turnaround', 3], ['distress', 2], ['niche', 4], ['special', 2], ['asset', 3], ['cashrich', 4], ['acquirer', 3], ['global', 5], ['regulated', 4], ['rnd', 4]];

/** 国・地域ごとに加える銘柄数（合計約570。既存の207社と合わせて約780。仕様の目安の約1/4） */
export const ADD_BY_ISO: [string, number][] = [
  ['US', 96], ['JP', 41], ['CN', 74], ['HK', 38], ['IN', 56], ['GB', 29], ['DE', 16], ['FR', 19], ['KR', 20], ['TW', 21], ['CA', 20], ['AU', 21],
  ['SG', 8], ['VN', 8], ['ID', 9], ['TH', 8], ['MY', 7], ['PH', 3], ['NL', 5], ['CH', 6], ['NO', 3], ['SE', 5], ['ES', 5], ['IT', 5],
  ['SA', 7], ['AE', 6], ['IL', 5], ['QA', 2], ['TR', 2], ['BR', 8], ['MX', 5], ['CL', 3], ['AR', 2], ['ZA', 6], ['NG', 2], ['EG', 2],
];
/** 国ごとに多い業種（現実の市場の構成を参考にした重み） */
const COUNTRY_TILT: Record<string, Partial<Record<string, number>>> = {
  US: { ai_dev: 3, chip_design: 3, cloud: 3, software: 3, saas: 3, cyber: 2.5, biotech: 2.5, gene_therapy: 2, med_device: 2, credit_card: 2, asset_mgmt: 2, ecommerce: 2, streaming: 2, space: 2, quantum: 2, oil: 1.5, defense: 1.8, reit: 1.5 },
  JP: { auto_parts: 2.5, machinery: 2.5, elec_parts: 2.5, semi_mat: 2.5, semi_equip: 2, game: 2.5, conv: 2, drugstore: 2, regional_bank: 2, railway: 2, robot: 2, chemical: 2, nursing: 1.5 },
  CN: { ev: 3, battery: 3, ecommerce: 2.5, solar: 3, construction: 2, steel: 2, megabank: 2, insurance: 1.5, fintech: 2, rare_earth: 2.5, coal: 2, re_dev: 2, game: 1.5 },
  HK: { re_dev: 3, megabank: 2, insurance: 2, hotel: 1.5, ecommerce: 1.5, securities: 1.5, travel: 1.5 },
  IN: { software: 3, megabank: 2.5, regional_bank: 2, pharma: 2.5, fintech: 2, auto: 1.5, oil: 1.5, construction: 1.5, steel: 1.5, telecom_infra: 1.5 },
  GB: { megabank: 2, insurance: 2.5, oil: 2, copper_mine: 2, gold_mine: 1.5, pharma: 2, defense: 2, beverage: 2, asset_mgmt: 2, supermarket: 1.5 },
  DE: { auto: 2.5, auto_parts: 2.5, chemical: 2.5, machinery: 2.5, software: 1.5, insurance: 1.5, utility: 1.5 },
  FR: { luxury: 3, aerospace: 2.5, utility: 1.5, beverage: 2, megabank: 1.5, construction: 1.5, ad: 1.5 },
  KR: { memory: 3, battery: 3, shipbuild: 3, auto: 2, steel: 1.5, game: 2, elec_parts: 2 },
  TW: { foundry: 3, chip_design: 3, elec_parts: 3, semi_mat: 2, network: 2, optical: 2.5, memory: 1.5 },
  CA: { megabank: 2.5, oil: 2.5, natgas: 2, gold_mine: 2.5, uranium: 3, railway: 2, insurance: 1.5, software: 1.5 },
  AU: { copper_mine: 2.5, gold_mine: 2.5, lithium: 3, coal: 2, megabank: 2, reit: 2, med_device: 1.5 },
  SA: { oil: 4, natgas: 2, chemical: 2.5, megabank: 2, utility: 1.5 },
  AE: { re_dev: 3, megabank: 2, airline: 2, logistics: 2, telecom_infra: 2 },
  IL: { cyber: 4, software: 2, pharma: 2, chip_design: 2, defense: 2 },
  BR: { oil: 2, megabank: 2, steel: 2, agri: 3, food_mfg: 2, copper_mine: 1.5 },
  CH: { pharma: 3, luxury: 2.5, insurance: 2, food_mfg: 2, asset_mgmt: 2 },
  NO: { oil: 3, natgas: 2, shipping: 2.5, food_mfg: 1.5 },
  ZA: { gold_mine: 3, copper_mine: 2, megabank: 2, telecom_infra: 1.5 },
  CL: { copper_mine: 3, lithium: 3 }, AR: { natgas: 2, agri: 2 }, MX: { beverage: 2, megabank: 2, construction: 2 },
  QA: { natgas: 3, megabank: 2 }, TR: { airline: 2, megabank: 2 }, NG: { megabank: 2, oil: 2 }, EG: { megabank: 2, construction: 2 },
  SG: { megabank: 2.5, reit: 3, logistics: 2 }, VN: { re_dev: 2, steel: 2, megabank: 2 }, ID: { megabank: 2.5, coal: 2.5, telecom_infra: 2 },
  TH: { megabank: 2, travel: 2.5, oil: 1.5 }, MY: { megabank: 2, utility: 2, agri: 2 }, PH: { megabank: 2, re_dev: 2 },
  NL: { semi_equip: 3, chemical: 1.5, insurance: 1.5 }, SE: { machinery: 2.5, network: 2, megabank: 1.5 }, ES: { megabank: 2, utility: 2.5, wind: 2.5 },
  IT: { megabank: 2, luxury: 2, utility: 2, auto: 1.5 },
};
/** 地域ごとの社名の語尾 */
const SUFFIX: Record<string, string[]> = {
  US: ['Inc', 'Corp', 'Holdings', 'Group', 'Systems', 'Labs', 'Technologies'],
  JP: ['工業', '製作所', 'ホールディングス', '商事', '電機', '産業'],
  CN: ['集団', '控股', '科技', '股份'], HK: ['控股', '集団', 'Holdings'], TW: ['科技', '電子', '精密'],
  KR: ['Electronics', 'Holdings', 'Industries'], IN: ['Ltd', 'Industries', 'Enterprises'], GB: ['plc', 'Group', 'Holdings'],
  DE: ['AG', 'SE', 'Werke'], FR: ['SA', 'Groupe'], DEF: ['Group', 'Holdings', 'Co', 'Ltd'],
};
/** 国内の社名の語尾（業種のまとまりごと） */
const JP_SUFFIX: Record<string, string[]> = {
  'テクノロジー': ['電機', 'テクノロジーズ', 'システムズ', 'エレクトロニクス'], 'エネルギー・資源': ['エネルギー', '鉱業', '資源', 'パワー'],
  '製造・インフラ': ['工業', '製作所', '重工', '建設', '運輸'], '消費・サービス': ['ホールディングス', '商事', 'フーズ', 'リテイリング'],
  '金融・不動産': ['フィナンシャル', 'ホールディングス', '不動産', '証券'], '医療・ヘルスケア': ['製薬', 'メディカル', 'ヘルスケア'],
};
/** カタカナの社名（国内） */
const KANA = ['アサ', 'ミヤ', 'ハル', 'コウ', 'タカ', 'ヒカ', 'シン', 'ユウ', 'カイ', 'ソウ', 'リン', 'ミズ', 'ツバ', 'サク', 'ホク', 'ナミ', 'セイ', 'トウ', 'アオ', 'キョウ'];
const KANA2 = ['ノ', 'ミ', 'ト', 'ラ', 'セ', 'カ', 'リ', 'マ', 'ネ', 'ワ'];

export interface LcoDef {
  idx: number; id: string; ticker: string; name: string; iso: string; sub: string; arch: Arch;
  /** 創業年（ゲーム開始の年＝0。マイナスは開始前）・従業員数・研究開発（0〜100）・海外売上比率・市場シェア（%） */
  founded: number; emp: number; rd: number; exp: number; share: number;
  /** 初期の財務（円）：売上・営業利益率・成長率・総資産・負債・配当性向 */
  rev: number; m: number; g: number; assets: number; debt: number; pay: number;
  /** 初期の株価と発行済株式数・PERの倍率・変動率の倍率・上場市場 */
  price: number; shares: number; peMul: number; vk: number; market: string;
  /** 主要な取引先・競合の通し番号（同じ業種・供給の上流と下流） */
  clients: number[]; rivals: number[];
  biz: string;
}

/** 国の株式市場の規模（米ドル・十億）の目安：時価総額の分布を決める（GDP×上場の度合い。推定） */
const MKT_DEPTH: Record<string, number> = { US: 1.6, JP: 1.1, CN: 0.7, HK: 6, IN: 1.1, GB: 1.0, DE: 0.5, FR: 0.8, KR: 0.9, TW: 2.2, CA: 1.3, AU: 1.0, SG: 1.2, CH: 2.2, NL: 1.0, SA: 2.5, AE: 1.0, IL: 0.6, SE: 1.3 };
/** 上場市場の名前（ゲーム内の呼び名） */
export const MARKET_NAME = (iso: string, size: number) => iso === 'JP' ? (size > 1e12 ? 'プライム' : size > 1e11 ? 'スタンダード' : 'グロース') : iso === 'US' ? (size > 5e11 ? 'NYSE相当の主要市場' : '新興企業向け市場') : `${WORLD_MAP[iso]?.name ?? iso}の主要市場`;

const GEN_SEED = 20261207;
const pickW = <T,>(r: SeededRng, items: [T, number][]) => { let x = r.next() * items.reduce((a, b) => a + b[1], 0); for (const [v, w] of items) { x -= w; if (x <= 0) return v; } return items[items.length - 1][0]; };
const subW = (iso: string): [SubInd, number][] => SUBINDS.map((s) => [s, (COUNTRY_TILT[iso]?.[s.id] ?? 1) * (s.id === 'quantum' || s.id === 'gene_therapy' || s.id === 'physical_ai' ? 0.5 : 1)]);

/** 初期の銘柄の通し番号ごとの国 */
const ISO_SEQ: string[] = (() => {
  const out: string[] = [];
  const rest = ADD_BY_ISO.map(([i, n]) => [i, n] as [string, number]);
  // 国を交互に並べる（並びを変えると既存のセーブの銘柄が別の会社になるので変えない）
  let left = rest.reduce((a, b) => a + b[1], 0);
  while (left > 0) for (const x of rest) if (x[1] > 0) { out.push(x[0]); x[1]--; left--; }
  return out;
})();
export const INITIAL_COUNT = ISO_SEQ.length;

const cache = new Map<number, LcoDef>();
/** 通し番号から会社の設定を作る（同じ番号なら必ず同じ会社。新規上場の会社も同じ仕組みで INITIAL_COUNT 以降の番号を使う） */
export function lcoDef(idx: number): LcoDef {
  const hit = cache.get(idx);
  if (hit) return hit;
  const r = new SeededRng((GEN_SEED + idx * 7919) >>> 0);
  const iso = idx < INITIAL_COUNT ? ISO_SEQ[idx] : pickW(r, ADD_BY_ISO.map(([i, n]) => [i, n] as [string, number]));
  const sub = pickW(r, subW(iso));
  let arch = pickW(r, ARCH_W);
  if (sub.m < 0 && arch !== 'distress') arch = 'startup'; // 赤字が普通の業種（バイオ・宇宙など）は赤字成長企業
  if (idx >= INITIAL_COUNT && r.next() < 0.6) arch = r.next() < 0.5 ? 'startup' : 'growth'; // 新規上場は若い会社が多い
  const n = (a: number, b: number) => a + (b - a) * r.next();
  // 規模：国の市場の厚み×業種×性格。時価総額（円）を対数正規で決める（中央値 約1,500億円）
  const depth = MKT_DEPTH[iso] ?? 0.6;
  let capLog = 11.15 + Math.log10(depth) * 0.6 + (r.next() + r.next() + r.next() - 1.5) * 1.25;
  if (arch === 'startup' || arch === 'distress' || arch === 'turnaround') capLog -= 0.6;
  if (idx >= INITIAL_COUNT) capLog -= 0.4;
  capLog = Math.max(9.5, Math.min(13.4, capLog));
  // 性格による財務の違い
  let m = sub.m * n(0.7, 1.3), g = sub.g * n(0.6, 1.4) + n(-0.01, 0.01), pay = sub.pay, lev = sub.lev * n(0.85, 1.15), vk = sub.vk * n(0.9, 1.1), peMul = n(0.85, 1.15);
  switch (arch) {
    case 'growth': g = Math.max(g, sub.g) * 1.4 + 0.04; pay *= 0.3; peMul *= 1.3; vk *= 1.15; break;
    case 'value': peMul *= 0.65; g *= 0.6; pay = Math.max(pay, 0.3); break;
    case 'highdiv': pay = Math.min(0.85, Math.max(pay, 0.55) * 1.2); peMul *= 0.8; g = Math.min(g, 0.03); vk *= 0.85; break;
    case 'divgrow': pay = Math.max(pay, 0.4); g = Math.max(g, 0.05); m = Math.max(m, sub.m); vk *= 0.85; break;
    case 'defensive': vk *= 0.75; g = Math.min(g, 0.04); pay = Math.max(pay, 0.4); break;
    case 'cyclical': vk *= 1.25; m *= 1.1; break;
    case 'startup': m = -Math.abs(sub.m || 0.1) * n(0.5, 2.5) - 0.05; g = Math.max(g, 0.2) + n(0, 0.2); pay = 0; peMul = 1; vk *= 1.35; lev *= 0.7; break;
    case 'turnaround': m = Math.min(m, 0.02) - n(0, 0.03); g = n(-0.04, 0.02); pay = 0; peMul *= 0.7; vk *= 1.3; lev = Math.min(0.85, lev * 1.25); break;
    case 'distress': m = -n(0.02, 0.1); g = n(-0.1, -0.02); pay = 0; peMul *= 0.5; vk *= 1.6; lev = Math.min(0.92, lev * 1.4); break;
    case 'niche': m = Math.max(m, sub.m) * 1.6 + 0.05; peMul *= 1.2; vk *= 0.9; break;
    case 'special': pay = Math.max(pay, 0.45); m = Math.max(m, sub.m); break;
    case 'mature': g = Math.min(g, 0.04); break;
    case 'asset': peMul *= 0.75; g = Math.min(g, 0.03); lev *= 0.8; break;
    case 'cashrich': lev = Math.min(lev, 0.12); peMul *= 0.85; vk *= 0.9; break;
    case 'acquirer': g = Math.max(g, sub.g) + 0.04; lev = Math.min(0.85, lev * 1.3); break;
    case 'global': vk *= 1.1; break;
    case 'regulated': vk *= 0.7; g = Math.min(g, 0.025); pay = Math.max(pay, 0.5); lev = Math.min(0.85, lev * 1.2); break;
    case 'rnd': m *= 0.6; g = Math.max(g, sub.g) + 0.03; pay *= 0.5; peMul *= 1.15; break;
  }
  m = Math.max(-0.8, Math.min(0.6, m)); g = Math.max(-0.12, Math.min(0.6, g));
  // 株価・株数・売上：時価総額＝売上×利益の力×PER（赤字企業は売上倍率で評価）
  const cap = 10 ** capLog;
  const pe = (sub.pe || 30) * peMul;
  const earn = Math.max(m, 0.035 + Math.max(0, g) * 0.28) * 0.7;
  const rev = cap / (earn * pe);
  const assets = rev / sub.at * (arch === 'asset' ? 1.8 : 1), debt = assets * Math.max(0.05, Math.min(0.95, lev));
  const price = iso === 'JP' ? Math.round(10 ** n(2.6, 3.9)) : Math.round(10 ** n(2.8, 4.4));
  const shares = Math.max(1e5, Math.round(cap / price / 1000) * 1000);
  // 名前・ティッカー（架空。実在の企業名と同じにならないよう、語を組み合わせる）
  const w = sub.word[Math.floor(r.next() * sub.word.length)];
  const tail = ['a', 'o', 'ex', 'ion', 'ra', 'is', 'en', 'ix', 'us', 'on'][Math.floor(r.next() * 10)];
  let name: string;
  if (iso === 'JP') { const js = JP_SUFFIX[sub.group] ?? SUFFIX.JP; name = `${KANA[Math.floor(r.next() * KANA.length)]}${KANA2[Math.floor(r.next() * KANA2.length)]}${js[Math.floor(r.next() * js.length)]}`; }
  else { const suf = SUFFIX[iso] ?? SUFFIX.DEF; name = `${w}${tail} ${suf[Math.floor(r.next() * suf.length)]}`; }
  // ティッカー：社名の語の頭2文字＋通し番号（36進3桁）。番号で必ず一意になる（既存のティッカーは英字4文字なので重ならない）
  const ticker = (w.replace(/[^A-Za-z]/g, 'X').slice(0, 2) + idx.toString(36).padStart(3, '0')).toUpperCase();
  // 取引先・競合（通し番号。同じ業種＝競合、上流・下流の業種＝取引先）
  const rivals: number[] = [], clients: number[] = [];
  for (let k = 0; k < 2; k++) rivals.push(Math.floor(r.next() * INITIAL_COUNT));
  for (let k = 0; k < 2; k++) clients.push(Math.floor(r.next() * INITIAL_COUNT));
  const d: LcoDef = {
    idx, id: `L${idx}`, ticker, name, iso, sub: sub.id, arch,
    founded: idx < INITIAL_COUNT ? -Math.round(n(arch === 'startup' ? 3 : 10, arch === 'startup' ? 15 : 110)) : -Math.round(n(2, 12)),
    emp: Math.max(30, Math.round(rev / n(2.5e7, 6e7))), rd: Math.max(0, Math.min(100, Math.round(sub.rd * n(0.7, 1.2) * (arch === 'rnd' ? 1.8 : 1)))), exp: Math.max(0, Math.min(0.95, sub.exp * n(0.6, 1.4) * (arch === 'global' ? 2 : 1))),
    share: Math.round(Math.min(60, (arch === 'niche' ? n(25, 60) : n(0.5, 12))) * 10) / 10,
    rev, m, g, assets, debt, pay: Math.max(0, Math.min(0.9, pay)), price, shares, peMul, vk, market: MARKET_NAME(iso, cap),
    clients, rivals, biz: sub.biz[Math.floor(r.next() * sub.biz.length)],
  };
  cache.set(idx, d);
  return d;
}
export const SUB_MAP: Record<string, SubInd> = Object.fromEntries(SUBINDS.map((s) => [s.id, s]));
