// 会社を清算（自主的に解散）する前の見積もり（v26.2）
// ・FirmSim.liquidate → windUp と同じ順番・同じ率で計算する（回収 → 未払金 → 借入 → 個人保証 → 株主への分配）
// ・乱数を使わず、会社の状態を変えない。株主総会の採決（議決権が3分の2未満のとき）の結果だけは事前に分からない
import { debtOf } from './model';
import { LIQ_RATE } from './sim';
import type { Firm } from './types';
import type { FirmSim } from './sim';

export interface LiqQuote {
  /** 資産ごとの回収の見込み（帳簿の額 × 回収率） */
  assets: { name: string; book: number; rate: number; value: number }[];
  recovery: number;
  /** 回収額から返す順：取引先への未払金 → 借入 */
  ap: number; payAp: number;
  debt: number; payDebt: number; repayRatio: number;
  /** 個人保証の借入の返せなかった分（あなたが払う）。払える額は現金の範囲 */
  guarantee: number; guaranteePay: number;
  /** 残った額（残余財産）と、あなたが受け取る額 */
  residual: number; perShare: number;
  myShares: number; myPct: number; myGets: number;
  /** 親会社（あなたのグループの会社）に入る額 */
  parents: { name: string; amount: number }[];
  /** あなたの手取りの差し引き（受け取り − 個人保証の支払い） */
  myNet: number;
  /** 比べる値：いまの企業価値のあなたの持分・これまでの出資額 */
  myValueNow: number; myCost: number;
  /** 清算と同時に起きること */
  effects: string[];
  vote: { pct: number; sure: boolean; note: string };
  block?: string;
}

const floor = Math.floor;

export function liquidationQuote(sim: FirmSim, f: Firm): LiqQuote {
  const subs = sim.subsOf(f);
  const subBook = subs.reduce((a, x) => a + x.stake * Math.max(0, x.f.value), 0);
  const assets = [
    { name: '現金・預金', book: Math.max(0, f.cash), rate: 1 },
    { name: '売掛金（取引先から受け取る代金）', book: f.ar, rate: LIQ_RATE.ar },
    { name: '在庫', book: f.inv, rate: LIQ_RATE.inv },
    { name: '店舗・設備などの固定資産', book: f.ppe, rate: LIQ_RATE.ppe },
    ...(subs.length ? [{ name: `子会社の株式（${subs.length}社）`, book: subBook, rate: LIQ_RATE.sub }] : []),
  ].map((a) => ({ ...a, value: a.book * a.rate })).filter((a) => a.book > 0 || a.rate === 1);
  const recovery = sim.liquidationValue(f);
  // windUp と同じ順番
  let left = recovery;
  const payAp = Math.min(left, f.ap); left -= payAp;
  const debt = debtOf(f);
  const payDebt = Math.min(left, debt); left -= payDebt;
  const repayRatio = debt > 0 ? payDebt / debt : 1;
  const guarantee = f.loans.filter((l) => !l.ext && l.guarantee).reduce((a, l) => a + l.bal * (1 - repayRatio), 0);
  const guaranteePay = guarantee > 0 ? floor(Math.min(guarantee, sim.h.s.cash)) : 0;
  const residual = Math.max(0, left);
  const perShare = residual / Math.max(1, f.shares);
  const myShares = sim.playerShares(f);
  const listed = f.listing.status === 'listed';
  const myGets = residual > 0 && !listed ? Math.max(0, floor(perShare * myShares)) : 0;
  const parents = f.holders.filter((h) => h.kind === 'parent' && h.firm).map((h) => ({ name: sim.firm(h.firm!)?.name ?? '親会社', amount: residual > 0 ? perShare * h.shares : 0 }));
  const myPct = myShares / Math.max(1, f.shares);
  const myCost = f.holders.find((h) => h.kind === 'player')?.cost ?? 0;

  const effects: string[] = [];
  effects.push(f.emp > 0 ? `従業員${f.emp.toLocaleString('ja-JP')}人との雇用はなくなります` : '従業員はいません');
  if (f.segs.length) effects.push(`事業（${f.segs.length}件）・拠点はすべて売却され、売上はなくなります`);
  if (subs.length) effects.push(`子会社${subs.length}社（${subs.map((x) => x.f.name).join('・')}）の株は清算人が売却し、グループから外れます`);
  if (f.playerCeo || myShares > 0) effects.push('役員報酬・配当は入らなくなります');
  if (guarantee > 0) effects.push(`借入を返しきれず、個人保証の分をあなたが払います${guaranteePay < guarantee ? '（現金で払えない分は債権者の損失になります）' : ''}`);
  effects.push('元に戻せません。会社は「清算」として記録に残ります');

  const pct = sim.votePct(f);
  const sure = pct >= 2 / 3;
  const vote = { pct, sure, note: sure ? `あなたの議決権は${(pct * 100).toFixed(1)}%（3分の2以上）なので、解散の決議は確実に通ります` : `あなたの議決権は${(pct * 100).toFixed(1)}%で3分の2に届かないため、株主総会の採決になります（否決されることがあります。否決されたら何も起きません）` };

  let block: string | undefined;
  if (f.state !== 'active') block = 'この会社はすでに経営していません';
  else if (listed) block = '上場している会社は清算できません。先に非上場化（上場・M&Aの画面の「非上場化」）してください';
  else if (!sim.controls(f) && pct <= 0) block = 'あなたはこの会社の株主ではないため、解散を提案できません';

  return {
    assets, recovery, ap: f.ap, payAp, debt, payDebt, repayRatio, guarantee, guaranteePay,
    residual, perShare, myShares, myPct, myGets, parents, myNet: myGets - guaranteePay,
    myValueNow: Math.max(0, f.value) * myPct, myCost, effects, vote, block,
  };
}
