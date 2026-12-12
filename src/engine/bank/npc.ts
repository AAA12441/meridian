// NPC 銀行の経営（v27）。各銀行は独立した企業として、預金を集めて貸し出し、利ざや・手数料で稼ぐ。
// ・国の銀行全体の状態（世界経済の c.mx：不良債権比率・貸出の伸び・新規貸出金利・利回り曲線）と政策金利から、銀行ごとの損益と財務を月1回計算する
// ・経営の積極性（risk）が高い銀行は貸出を伸ばして稼ぐが、景気が悪くなると不良債権が増えやすい
// ・金利の上昇は保有国債の評価損（一部）として自己資本を減らす。預金の流出（取り付け騒ぎ）は毎日
// ・乱数は銀行の独自の乱数（s.bank.rs）。世界経済・メインの乱数を使わない
import type { CountryState } from '../wx/types';
import { B_RATINGS, BANK_DEF, STATUS_NAME, type BRating } from './data';
import { clamp } from './calc';
import type { BankPL, NpcBank } from './types';

const YEAR = 240;
const MONTH = 20;
export const emptyPL = (): BankPL => ({ ii: 0, ie: 0, fee: 0, opex: 0, credit: 0, mtm: 0, net: 0 });

/** 種類ごとの資産の構成（貸出・国債の割合）と預金の割合 */
const MIX: Record<string, { loan: number; bond: number; dep: number; npl: number }> = {
  major: { loan: 0.58, bond: 0.24, dep: 0.9, npl: 0.9 },
  regional: { loan: 0.66, bond: 0.2, dep: 0.95, npl: 1.25 },
  net: { loan: 0.42, bond: 0.4, dep: 0.95, npl: 1.0 },
  invest: { loan: 0.36, bond: 0.3, dep: 0.4, npl: 1.0 },
  foreign: { loan: 0.55, bond: 0.25, dep: 0.85, npl: 1.0 },
};

export function newNpcBank(id: string, day: number, c: CountryState | null): NpcBank {
  const d = BANK_DEF[id];
  const mx = MIX[d.kind];
  const assets = d.size;
  const loans = assets * mx.loan, bonds = assets * mx.bond;
  const rwa = loans * 0.75 + bonds * 0.1;
  const equity = rwa * d.car0 / 100;
  const deposits = (assets - equity) * mx.dep;
  const nplR = clamp((c?.mx?.npl ?? 1.5) * mx.npl * (0.5 + 0.5 * d.risk), 0.3, 30);
  const npl = loans * nplR / 100;
  const b: NpcBank = {
    id, name: d.name, kind: d.kind, cty: d.cty, status: 'ok',
    assets, deposits, loans, bonds, liquid: assets - loans - bonds, equity, npl, allow: npl * 0.6,
    cur: emptyPL(), ttm: emptyPL(), hist: [], car: d.car0, nplR, rating: 'A', health: 70, risk: d.risk, outflow: 0, bail: 0, since: day,
    y5: c?.mx?.yc?.[3] ?? (c?.rate ?? 0.5) + 0.5,
  };
  rate(b);
  return b;
}

/** 自己資本比率・不良債権比率・格付け・健全度を計算し直す */
export function rate(b: NpcBank) {
  const rwa = Math.max(1, b.loans * 0.75 + b.bonds * 0.1 + Math.max(0, b.liquid) * 0.02);
  b.car = (b.equity / rwa) * 100;
  b.nplR = b.loans > 0 ? (b.npl / b.loans) * 100 : 0;
  const roa = b.assets > 0 ? (b.ttm.net / b.assets) * 100 : 0;
  const liq = b.deposits > 0 ? b.liquid / b.deposits : 1;
  // 健全度：自己資本・不良債権・収益・流動性
  const h = 52 + (b.car - 10) * 4.5 - (b.nplR - 2) * 5 + roa * 15 + clamp((liq - 0.08) * 60, -25, 10) - b.outflow * 0.3;
  b.health = Math.round(clamp(h, 0, 100));
  const idx = b.health >= 92 ? 0 : b.health >= 80 ? 1 : b.health >= 66 ? 2 : b.health >= 50 ? 3 : b.health >= 36 ? 4 : b.health >= 22 ? 5 : 6;
  b.rating = B_RATINGS[idx] as BRating;
}

export interface NpcCtx {
  day: number;
  country(b: NpcBank): CountryState | null;
  /** その国の中央銀行の名前 */
  cbName(b: NpcBank): string;
  rnd(): number;
  /** 銀行のニュース（重要度1〜3） */
  news(title: string, body: string, tone: 'pos' | 'neg' | 'neu', importance: 1 | 2 | 3): void;
  /** 上場している銀行の株価への衝撃（対数） */
  shock(b: NpcBank, x: number): void;
  record(b: NpcBank, kind: 'fail' | 'merge' | 'bail' | 'run' | 'lolr' | 'new', t: string): void;
  /** 状態の変化（画面の通知・判断カード用） */
  status(b: NpcBank, prev: NpcBank['status']): void;
}

/** 平均の貸出利回り（%） */
export function loanYield(b: NpcBank, c: CountryState | null): number {
  const d = BANK_DEF[b.id];
  const base = c?.mx?.rL ?? (c?.rate ?? 0.5) + 1;
  return Math.max(0.3, base + 0.45 + d.lendAdd * 0.35 + (b.risk - 1) * 1.1);
}
/** 平均の調達コスト（%） */
export function fundingCost(b: NpcBank, c: CountryState | null): number {
  const d = BANK_DEF[b.id];
  const r = c?.rate ?? 0.5;
  return Math.max(0.001, r * 0.42 + d.depAdd * 0.8 + (b.status === 'stress' || b.status === 'run' ? 0.25 : b.status === 'watch' ? 0.08 : 0));
}

/** 毎日：預金の流出（取り付け騒ぎ）と流動性の不足 */
export function npcDay(b: NpcBank, x: NpcCtx) {
  if (b.status === 'failed' || b.status === 'merged') return;
  if (b.outflow > 0.01) {
    const out = b.deposits * b.outflow / 100 / YEAR;
    b.deposits -= out; b.liquid -= out;
    b.outflow *= b.status === 'run' ? 0.985 : 0.97;
    if (b.status === 'run' && b.outflow < 15) b.status = 'stress';
  }
  // 手元の資金が預金の3%を下回ったら、中央銀行が担保をとって資金を貸す（最後の貸し手）
  if (b.liquid < b.deposits * 0.03) {
    const need = b.deposits * 0.06 - b.liquid;
    b.liquid += need; b.assets += need;
    if (x.day - (b.lolrDay ?? -999) > 60) {
      const cbName = x.cbName(b);
      x.record(b, 'lolr', `${b.name}に中央銀行が緊急の資金供給`);
      x.news(`${cbName}、${b.name}に緊急の資金供給`, `預金の流出で手元の資金が不足した${b.name}に対し、${cbName}が担保をとって資金を貸し出しました（最後の貸し手）。預金の払い戻しは続けられています。`, 'neu', 2);
      b.lolrDay = x.day;
    }
  }
}

/** 月1回：損益・財務・格付け・経営判断・状態の変化 */
export function npcMonth(b: NpcBank, x: NpcCtx, m: number) {
  if (b.status === 'failed' || b.status === 'merged') return;
  const c = x.country(b);
  const d = BANK_DEF[b.id];
  const mx = MIX[b.kind];
  const pol = c?.rate ?? 0.5;
  const gap = c?.gap ?? 0;
  const stressC = c?.stress ?? 0;
  // --- 収益
  const y5 = c?.mx?.yc?.[3] ?? pol + 0.5;
  const ii = b.loans * loanYield(b, c) / 1200 + b.bonds * Math.max(0, (b.y5 + y5) / 2) / 1200 + Math.max(0, b.liquid) * Math.max(0, pol - 0.1) / 1200;
  const other = Math.max(0, b.assets - b.deposits - b.equity);
  const ie = b.deposits * fundingCost(b, c) / 1200 + other * Math.max(0.05, pol + 0.3) / 1200;
  const fee = b.assets * d.feeRate / 1200 * clamp(1 + gap * 0.04 + (b.kind === 'invest' ? gap * 0.08 : 0), 0.5, 1.6);
  const opex = b.assets * d.cost / 1200;
  // --- 不良債権：国全体の比率×銀行の積極性。景気が悪いほど、積極的な銀行ほど増える
  const cNpl = c?.mx?.npl ?? 1.5;
  const target = clamp(cNpl * mx.npl * (0.45 + 0.55 * b.risk) + (x.rnd() - 0.5) * 0.15, 0.2, 35);
  const nplR = b.nplR + (target - b.nplR) * 0.15;
  const npl = b.loans * nplR / 100;
  const writeOff = b.npl * 0.03;
  const allowT = npl * 0.6;
  // 引当金の積み増し（費用）と償却（引当金を取り崩す）
  const credit = Math.max(0, allowT - (b.allow - writeOff)) * 1 + Math.min(0, allowT - (b.allow - writeOff)) * 0.3;
  b.allow = Math.max(0, b.allow - writeOff + credit);
  b.npl = npl;
  // --- 金利の上昇による保有国債の評価損（3割を損益に反映。満期まで持つ分は反映しない）
  const mtm = -b.bonds * 4 * (y5 - b.y5) / 100 * 0.3;
  b.y5 = y5;
  // --- 経営判断：月に約2%で方針を変える。不祥事・システム障害の損失は景気が悪いほど起きやすい
  let extra = 0;
  const rr = x.rnd();
  if (rr < 0.012) {
    b.risk = clamp(b.risk + 0.15, 0.6, 1.7);
    if (b.kind !== 'foreign') x.news(`${b.name}、貸出を拡大する新しい経営計画`, `${b.name}は中小企業・個人向けの融資を増やす方針です。収益は伸びる見込みですが、景気が悪くなると不良債権が増えるおそれがあります。`, 'neu', 1);
  } else if (rr < 0.022) {
    b.risk = clamp(b.risk - 0.15, 0.6, 1.7);
  } else if (rr < 0.022 + 0.002 + stressC * 0.01) {
    extra = -b.assets * (0.0005 + x.rnd() * 0.002);
    x.news(`${b.name}で${x.rnd() < 0.5 ? 'システム障害' : '不正な取引'}、約${Math.round(-extra / 1e8).toLocaleString('ja-JP')}億円の損失`, `${b.name}は損失を計上しました。預金の払い戻しには影響ないとしています。`, 'neg', 1);
  }
  // 積極性は長い目で見ると元の方針に戻る
  b.risk += (d.risk - b.risk) * 0.01;
  // --- 損益と自己資本
  const pre = ii - ie + fee - opex - credit + mtm + extra;
  const net = pre > 0 ? pre * 0.7 : pre;
  const pl: BankPL = { ii, ie, fee, opex, credit, mtm, net };
  for (const k of Object.keys(pl) as (keyof BankPL)[]) { b.cur[k] += pl[k]; b.ttm[k] = b.ttm[k] * (11 / 12) + pl[k]; }
  b.equity += net;
  // 自己資本に余裕があれば配当で株主に還元（自己資本比率が目標を超えた分の一部）
  if (net > 0 && b.car > d.car0) b.equity -= net * 0.4;
  // 目標を大きく超える自己資本は、自社株買い・増配で少しずつ還元する（自己資本比率は目標の近くに保たれる）
  const rwa0 = Math.max(1, b.loans * 0.75 + b.bonds * 0.1 + Math.max(0, b.liquid) * 0.02);
  const tgt = rwa0 * (d.car0 + 1.5) / 100;
  if (b.equity > tgt) b.equity -= (b.equity - tgt) * 0.08;
  // --- 残高の伸び：貸出は国の貸出の伸び×積極性、預金は名目成長。経営不安なら預金が流出
  const nominal = ((c?.growth ?? 1) + (c?.infl ?? 1)) / 100 / 12;
  const std = c?.mx?.std ?? 0;
  const lg = nominal * (0.6 + 0.6 * b.risk) - std * 0.004 - (b.car < 8 ? 0.004 : 0) + (b.risk - 1) * 0.002;
  b.loans *= 1 + clamp(lg, -0.02, 0.02);
  b.npl = b.loans * nplR / 100;
  b.deposits *= 1 + clamp(nominal * 0.9 + (b.kind === 'net' ? 0.002 : 0) + (d.depAdd - 0.02) * 0.01, -0.02, 0.02);
  b.bonds *= 1 + clamp(nominal * 0.5 + (pol < 0.3 ? 0.001 : 0), -0.01, 0.01);
  const fundingOther = Math.max(0, other * (1 + nominal * 0.5));
  b.liquid = b.deposits + b.equity + fundingOther - b.loans - b.bonds;
  if (b.liquid < 0) { b.bonds += b.liquid; b.liquid = 0; if (b.bonds < 0) { b.loans += b.bonds; b.bonds = 0; } }
  b.assets = b.loans + b.bonds + b.liquid;
  rate(b);
  b.hist.push({ m, car: round1(b.car), nplR: round1(b.nplR), net: Math.round(net), dep: Math.round(b.deposits), loan: Math.round(b.loans), r: b.rating });
  if (b.hist.length > 60) b.hist.shift();
  b.cur = emptyPL();
  // --- 状態の変化
  const prev = b.status;
  if (b.status === 'run') { /* 取り付け騒ぎは毎日の処理で収まる */ }
  else if (b.car < 6 || b.nplR > 12) b.status = 'stress';
  else if (b.car < 8 || b.nplR > 7 || b.health < 35) b.status = 'watch';
  else b.status = 'ok';
  // 経営不安の銀行では預金が流出し、国の金融不安が強いと取り付け騒ぎに
  if (b.status === 'stress') {
    b.outflow = Math.max(b.outflow, 8 + (6 - Math.min(6, b.car)) * 3);
    if (x.rnd() < 0.08 + stressC * 0.5 + (b.kind === 'net' ? 0.04 : 0)) {
      b.status = 'run'; b.outflow = Math.max(b.outflow, 120 + x.rnd() * 120);
      x.record(b, 'run', `${b.name}で取り付け騒ぎ`);
      x.news(`${b.name}で預金の引き出しが急増（取り付け騒ぎ）`, `経営不安の報道をきっかけに、${b.name}の窓口とアプリで預金の引き出しが急増しています。預金保険で1人1,000万円までの円の預金は保護されます。`, 'neg', 3);
      x.shock(b, -0.15);
    }
  }
  if (prev !== b.status) {
    b.since = x.day;
    if (b.status === 'stress' && prev !== 'run') { x.news(`${b.name}の経営に不安、自己資本比率が${b.car.toFixed(1)}%に低下`, `不良債権比率は${b.nplR.toFixed(1)}%。格付け会社は${b.name}を${b.rating}に格下げしました。`, 'neg', 2); x.shock(b, -0.08); }
    x.status(b, prev);
  }
}
const round1 = (v: number) => Math.round(v * 10) / 10;

/** 必要な自己資本の注入額（自己資本比率を target% に戻す） */
export function capitalNeed(b: NpcBank, target = 10): number {
  const rwa = Math.max(1, b.loans * 0.75 + b.bonds * 0.1 + Math.max(0, b.liquid) * 0.02);
  return Math.max(0, rwa * target / 100 - b.equity);
}

/** 破綻の判定：自己資本がほとんどない */
export function insolvent(b: NpcBank): boolean { return b.status !== 'failed' && b.status !== 'merged' && b.car < 2.5; }

export const statusText = (b: NpcBank) => STATUS_NAME[b.status];
export { MONTH };
