import type { AreaId, CategoryId, EquipId, LayoutId, PolicyId, RoleId, StoreTypeId, SupplierId, Weather } from './data';

export interface Lot { q: number; exp: number; cost: number } // 数量・期限日・単価

export interface ProdState {
  carry: boolean;        // 取り扱い中
  price: number;         // 販売価格
  lots: Lot[];           // 在庫（古い順）
  min: number;           // 自動発注の最低在庫
  target: number;        // 自動発注の目標在庫
  soldToday: number;
  sold: number;          // 累計販売数
  revenue: number;       // 累計売上
  profit: number;        // 累計粗利
  wasted: number;        // 累計廃棄数
  recent: number[];      // 直近7日の販売数
  short?: number;        // 欠品の頻度（0〜1、需要の過小評価を補正）
}

export interface Delivery { id: number; storeId: number; arrive: number; items: { p: number; q: number; cost: number }[]; total: number; supplier: SupplierId }

export interface Staff {
  id: number; name: string; role: RoleId; wage: number; level: number; exp: number;
  speed: number; service: number; fatigue: number; morale: number;
  shifts: boolean[]; // [朝昼, 夕方, 深夜]
  absentToday?: boolean;
  hiredDay: number;
}

export interface Candidate { id: number; name: string; role: RoleId; wage: number; speed: number; service: number; level: number }

export interface DayRecord {
  d: number; rev: number; cogs: number; waste: number; wages: number; rent: number; util: number; logi: number; maint: number;
  other: number; income: number; cust: number; lost: number; units: number; sat: number; slots: number[];
  /** 開業支援金（income の内数） */
  sup?: number;
}

export interface Store {
  id: number; name: string; type: StoreTypeId; area: AreaId; openedDay: number; invest: number;
  /** 自社所有の不動産（物件id）に出店している場合。家賃は発生しない（内部取引） */
  estateId?: number;
  /** 販促キャンペーン：最後に実施した日・実施中の企画・店長に任せるか */
  camp?: Record<string, number>; campRun?: { id: string; until: number; cost: number; start: number }; autoCampaign?: boolean;
  open: boolean;
  equip: Partial<Record<EquipId, number>>;
  broken: Partial<Record<EquipId, number>>; // 故障中の設備 → 復旧予定日
  equipInvest: number;
  prods: ProdState[];    // PRODUCTS と同じ並び
  staff: Staff[];
  candidates: Candidate[];
  layout: LayoutId;
  policy: PolicyId;
  autoOrder: boolean; autoDiscount: boolean; autoShift: boolean; autoPrice: boolean; delegated: boolean;
  supplier: SupplierId;
  orderBudget: number;   // 自動発注の1日あたり予算上限
  discountRate: number;  // 期限間近の値引き率
  reputation: number; satisfaction: number; cleanliness: number; competition: number;
  effects: { kind: string; until: number; mult: number; cat?: CategoryId; prod?: number }[];
  today: DayRecord;
  history: DayRecord[];  // 直近120日
  cum: { rev: number; profit: number; cust: number };
  lastQueue: number;     // 直近の処理能力比
  lastRestock: number;   // 直近の品出し充足率
}

export interface OrderLog { id: number; tick: number; storeId: number; items: number; total: number; supplier: SupplierId; auto: boolean; status: 'transit' | 'done' | 'delayed' }

export interface Decision {
  id: number; storeId: number; day: number; expires: number; title: string; body: string; kind: string;
  options: { label: string; desc: string }[]; defaultIndex: number; data?: any;
}

export interface Franchise { id: number; name: string; area: AreaId; openedDay: number; dailySales: number }

export interface ConvAlert { id: number; tick: number; storeId: number; text: string; tone: 'pos' | 'neg' | 'neu' }

export interface ConvState {
  v: number;
  chainName: string;
  stores: Store[];
  deliveries: Delivery[];
  orders: OrderLog[];
  decisions: Decision[];
  alerts: ConvAlert[];
  franchises: Franchise[];
  areaManagers: Staff[];
  pb: CategoryId[];
  logistics: boolean;
  priceLevel: number;    // 物価指数（インフレで上昇）
  wageLevel: number;
  weather: Weather;
  weatherDay: number;
  tourismBoomUntil: number;
  cumOpProfit: number;   // 累計営業利益（本部レベル用）
  chainHistory: DayRecord[]; // 全社合計の日次（最大720日）
  nextId: number;
  globalPrice: Record<string, number>; // 一括価格設定（商品id→価格）
  arrears: number;       // 現金不足で払えなかった経費（未払金）
  /** その日の現金の出入りの合計（取引履歴に日次でまとめて記録する。損益ではない） */
  cashFlow?: number;
  stats: { opened: number; sold: number; closedLoss: number; support?: number; saleGain?: number };
}
