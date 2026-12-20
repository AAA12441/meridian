// 連結決算（v40）。乱数なし・状態を変えない純関数。
// ・グループ内の売上と仕入、債権と債務、配当、貸付の利息、親の子会社株式と子会社の純資産、
//   期末在庫に含まれる未実現の内部利益を重複なく消す。
// ・非支配株主持分（外部株主の取り分）・のれん（取得価額−取得時の純資産×持分−減損）を分ける。
// ・外部株主への配当は外部への支払いなので消さない（内部配当だけ消す）。
// 例：原価60の品を親が子へ100で売り、全量が期末在庫 → 連結の外部売上0・在庫60・利益0。
//     翌期に子が外部へ130で全量販売 → 連結の売上130・利益70。

export interface CMember {
  id: string;
  /** 親（グループの頂点は無し）と、親の直接の持株比率・グループの頂点から見た経済的持分 */
  parent?: string; own?: number; econ: number;
  rev: number; cogs: number; opex: number; intExp: number; intInc: number; divIn: number; tax: number;
  cash: number; recv: number; inv: number; other: number; invest: number;
  payable: number; debt: number;
  /** 取得時の記録（子会社だけ）：取得価額・取得時の純資産・減損の累計 */
  acq?: { cost: number; na: number; imp: number };
  /** 外部株主への配当（子会社が払った配当のうち外部の分。消さない。表示用） */
  divOut?: number;
}
export interface CTx {
  /** sale：内部の売上（amt＝売価、cost＝売り手の原価、left＝期末に買い手の在庫に残る割合）
   *  loan：内部の貸付の残高（amt）と当期の利息（int）・rec：内部の売掛金・買掛金・div：内部の配当
   *  prev：前期末の在庫に残っていた内部利益のうち、当期に外部へ売れて実現した額（amt） */
  k: 'sale' | 'loan' | 'rec' | 'div' | 'prev';
  from: string; to: string;
  amt: number; cost?: number; left?: number; int?: number;
}
export interface CResult {
  rev: number; cogs: number; gp: number; op: number; net: number;
  /** 親会社の株主に帰属する利益・非支配株主に帰属する利益 */
  ownersNet: number; nciNet: number;
  inv: number; assets: number; liab: number; equity: number; nci: number; gw: number;
  /** 消去した額の内訳 */
  elim: { sales: number; unreal: number; realized: number; recv: number; loans: number; interest: number; div: number; invest: number };
}

export function consolidate(ms: CMember[], txs: CTx[]): CResult {
  const ids = new Set(ms.map((m) => m.id));
  const inG = (t: CTx) => ids.has(t.from) && ids.has(t.to);
  const sum = (f: (m: CMember) => number) => ms.reduce((a, m) => a + f(m), 0);
  let sales = 0, unreal = 0, realized = 0, recv = 0, loans = 0, interest = 0, div = 0;
  for (const t of txs) {
    if (!inG(t)) continue;
    if (t.k === 'sale') { sales += t.amt; unreal += (t.amt - (t.cost ?? t.amt)) * (t.left ?? 0); }
    else if (t.k === 'prev') realized += t.amt;
    else if (t.k === 'rec') recv += t.amt;
    else if (t.k === 'loan') { loans += t.amt; interest += t.int ?? 0; }
    else if (t.k === 'div') div += t.amt;
  }
  const rev = sum((m) => m.rev) - sales;
  // 内部の売上は売り手の売上と買い手の仕入（売上原価）の両方から消す。期末在庫の未実現利益は原価に戻し（利益を減らす）、
  // 前期の未実現利益で当期に実現した分は原価から引く（利益を増やす）
  const cogs = sum((m) => m.cogs) - sales + unreal - realized;
  const gp = rev - cogs;
  const op = gp - sum((m) => m.opex);
  const intExp = sum((m) => m.intExp) - interest;
  const intInc = sum((m) => m.intInc) - interest;
  const divIn = sum((m) => m.divIn) - div;
  const net = op - intExp + intInc + divIn - sum((m) => m.tax);
  // 非支配株主の取り分：子会社それぞれの単体の利益（内部の配当を除く）×外部の割合
  let nciNet = 0, nci = 0, gw = 0, investElim = 0;
  for (const m of ms) {
    if (!m.parent) continue;
    const ext = 1 - m.econ;
    const standalone = m.rev - m.cogs - m.opex - m.intExp + m.intInc + m.divIn - m.tax;
    const intDivIn = txs.filter((t) => t.k === 'div' && t.to === m.id && ids.has(t.from)).reduce((a, t) => a + t.amt, 0);
    nciNet += (standalone - intDivIn) * ext;
    const eq = m.cash + m.recv + m.inv + m.other + m.invest - m.payable - m.debt;
    nci += eq * ext;
    if (m.acq) { gw += Math.max(0, m.acq.cost - m.acq.na * (m.own ?? 0) - m.acq.imp); investElim += m.acq.cost; }
  }
  const inv = sum((m) => m.inv) - unreal;
  const assets = sum((m) => m.cash + m.recv + m.inv + m.other + m.invest) - recv - loans - investElim - unreal + gw;
  const liab = sum((m) => m.payable + m.debt) - recv - loans;
  const equity = assets - liab;
  return { rev, cogs, gp, op, net, ownersNet: net - nciNet, nciNet, inv, assets, liab, equity, nci, gw, elim: { sales, unreal, realized, recv, loans, interest, div, invest: investElim } };
}
