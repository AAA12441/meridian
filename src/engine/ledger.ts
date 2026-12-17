// 共通ウォレットの取引履歴（すべての事業の入出金）
export type LedgerCat =
  | 'stock' | 'dividend' | 'tax' | 'bond' | 'gold' | 'conv' | 'casino'
  | 'convInvest' | 'estate' | 'estateOp' | 'rent' | 'loan' | 'interest' | 'lottery' | 'racing' | 'fund' | 'salary' | 'bonus' | 'side' | 'edu' | 'living' | 'advisor' | 'firm' | 'exec' | 'solo' | 'deposit' | 'borrow' | 'bankfee' | 'venture' | 'vcfee' | 'rival' | 'rivalInc' | 'life' | 'lifeInv' | 'other';

export const LEDGER_CAT_NAME: Record<LedgerCat, string> = {
  stock: '株式', dividend: '配当', tax: '税金', bond: '国債', gold: '金', conv: 'コンビニ', convInvest: 'コンビニ（在庫・投資）', casino: 'カジノ',
  estate: '不動産売買', estateOp: '不動産経費', rent: '家賃', interest: '利子', loan: 'ローン', lottery: '宝くじ', racing: '競馬', fund: '投資信託', salary: '給与', bonus: '賞与', side: '副業', edu: '教育費', living: '生活費', advisor: 'アドバイザー料', firm: '自分の会社（出資・株式）', exec: '役員報酬', solo: '個人事業', deposit: '預金（預け入れ・引き出し）', borrow: '借入・元金の返済', bankfee: '銀行の手数料', venture: 'ベンチャー投資（出資・売却）', vcfee: 'VCファンドの報酬・費用', rival: 'ライバルとの取引（出資・貸し借り・交際費）', rivalInc: 'ライバル関連の収入（配当・利息）', life: '人生（交流・約束・趣味）', lifeInv: '人生（友人の事業への出資・返還）', other: 'その他',
};

export interface LedgerEntry { id: number; tick: number; day: number; cat: LedgerCat; label: string; amount: number; balance: number }
export const MAX_LEDGER = 600;

/** 損益（営業的な収支）に数える区分。資産の売買（株・国債・金・不動産の購入/売却）は含めない */
export const INCOME_CATS: LedgerCat[] = ['dividend', 'interest', 'rent', 'estateOp', 'loan', 'conv', 'casino', 'lottery', 'racing', 'tax', 'salary', 'bonus', 'side', 'edu', 'living', 'advisor', 'exec', 'solo', 'bankfee', 'vcfee', 'rivalInc', 'life'];
