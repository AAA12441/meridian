// ライバルの事業・会社（軽量なモデル）。
// ・売上は業種の株価の勢い（直近の騰落率）・国内の景気の局面・本人の経営能力・偶然で月ごとに伸び縮みする（既存の経済シミュレーションの結果を使う）
// ・利益から税・利息を払い、残りは会社の現金に。配当は持分に応じて、ライバル・プレイヤー・ほかのライバルに払う（プレイヤーの分は取引履歴に記録）
// ・会社の現金が尽きると借入、借りられなければ持ち主が資金を入れるか、続けば廃業（持分は0）
import { BIZ_WORDS } from './data';
import { SECTOR_MAP } from '../data';
import type { SectorId } from '../types';
import type { RCore } from './core';
import { clamp, man, sur } from './core';
import { bizEquity, rEarn, rPay } from './accounting';
import type { RBiz, Rival } from './types';

/** 業種ごとの標準的な営業利益率 */
const MG: Partial<Record<SectorId, number>> = { ai: 0.16, cyber: 0.15, semi: 0.14, telecom: 0.13, pharma: 0.16, biotech: 0.08, finance: 0.18, realestate: 0.14, food: 0.06, consumer: 0.07, logistics: 0.06, industrial: 0.08, materials: 0.08, energy: 0.1, infra: 0.1, auto: 0.06, robotics: 0.11, space: 0.06, startup: 0.05 };
export const stdMargin = (s: SectorId) => MG[s] ?? 0.08;

export function bizName(core: RCore, r: Rival, sec: SectorId, kind: RBiz['kind']): string {
  const ws = BIZ_WORDS[sec] ?? BIZ_WORDS._;
  const w = ws[Math.floor(core.rnd() * ws.length)];
  const base = r.nm.includes(' ') ? r.nm.split(' ')[0] : r.nm.split('・').pop()!;
  const pre = core.rnd() < 0.5 ? base : ['ネクスト', 'ブライト', 'アーク', 'ノヴァ', 'ミライ', 'ヴェルデ', 'ルミナ', 'ソラ'][Math.floor(core.rnd() * 8)];
  return kind === 'solo' ? `${pre}${w}（個人事業）` : `${pre}${w}`;
}

/** 新しい事業を始める（資本金は本人の現金から） */
export function foundBiz(core: RCore, r: Rival, sec: SectorId, capital: number, kind?: RBiz['kind']): RBiz | null {
  if (!rPay(r, capital)) return null;
  const k = kind ?? (capital < 3e7 ? 'solo' : 'firm');
  const b: RBiz = {
    id: `${r.id}B${core.st.nid++}`, nm: bizName(core, r, sec, k), sec, kind: k,
    rev: capital * (k === 'solo' ? 2.2 : 0.9), mg: -0.04 + core.rnd() * 0.06, g: (SECTOR_MAP[sec]?.growth ?? 0.04) + 0.15 + r.ab.amb / 600,
    own: 1, pOwn: 0, xo: [], cash: capital * 0.6, debt: 0, emp: Math.max(1, Math.round(capital / 8e6)), d: core.day, st: 'run', val: capital, rh: [], fd: r.id,
  };
  r.biz.push(b);
  core.logTrade(r, `${b.nm}を設立（資本金 ${man(capital)}）`);
  return b;
}

/** 毎月の事業の計算。払った配当のうち、このライバルの分を返す */
export function monthBiz(core: RCore, r: Rival, b: RBiz): number {
  if (b.st === 'closed') return 0;
  const v = core.view();
  const sd = SECTOR_MAP[b.sec];
  const sig = b.kind === 'solo' ? 0.08 : b.kind === 'group' ? 0.025 : 0.05;
  const mood = (v.sec20[b.sec] ?? 0) * 0.2 + v.cyc * (sd?.cycleBeta ?? 1) * 0.012;
  const skill = (r.ab.mgmt - 55) / 4000 * core.diffK().skill;
  const scale = -Math.max(0, Math.log10(Math.max(1, b.rev)) - (b.kind === 'group' ? 10 : 9)) * 0.004; // 大きくなるほど伸びにくい（財閥の中核企業も）
  const gm = b.g / 12 + mood + skill + scale + core.gauss() * sig + (b.ally ? 0.002 : 0);
  b.rev = Math.max(0, b.rev * Math.exp(clamp(gm, -0.35, 0.3)));
  // 成長の傾向はゆっくり業種の標準に戻る
  b.g += ((sd?.growth ?? 0.04) + 0.02 - b.g) * 0.03;
  const target = stdMargin(b.sec) + (r.ab.mgmt - 55) / 800 + v.cyc * 0.02 - (b.kind === 'group' ? (68 - r.age > 0 ? 0 : 0.01) : 0);
  b.mg = clamp(b.mg + (target - b.mg) * 0.08 + core.gauss() * 0.008, -0.6, 0.45);
  const op = b.rev * b.mg / 12;
  const intr = b.debt * (v.rate + 2) / 100 / 12;
  const pre = op - intr;
  const tax = pre > 0 ? pre * 0.3 : 0;
  const np = pre - tax;
  b.cash += np;
  b.rh.push(Math.round(b.rev));
  if (b.rh.length > 12) b.rh.shift();
  // 資金繰り：足りなければ借りる（売上の1.5倍まで）→ 持ち主が入れる → 続けば廃業
  if (b.cash < 0) {
    const room = Math.max(0, b.rev * 1.5 - b.debt);
    const x = Math.min(room, -b.cash + b.rev * 0.05);
    b.debt += x; b.cash += x;
    if (b.cash < 0) {
      const need = -b.cash + b.rev * 0.03;
      if (r.cash > need * 1.5 && r.ab.pat > 35 && b.own >= 0.5) { rPay(r, need); b.cash += need; core.logTrade(r, `${b.nm}に${man(need)}を追加で出資（資金繰り）`); }
    }
  }
  // 借入の返済（現金に余裕があれば）
  if (b.debt > 0 && b.cash > b.rev * 0.2) { const x = Math.min(b.debt, b.cash - b.rev * 0.15); b.debt -= x; b.cash -= x; }
  // 配当（黒字で、運転資金を超えた現金があるとき）
  let mine = 0;
  if (np > 0 && b.cash > b.rev * 0.12) {
    const div = Math.min(np * (b.kind === 'solo' ? 0.8 : 0.35), b.cash - b.rev * 0.1);
    if (div > 0) {
      b.cash -= div;
      mine = div * b.own;
      rEarn(r, mine); r.bizI += mine;
      for (const e of b.xo) { const o = core.rival(e.rid); if (o && o.st !== 'retired') { const a = div * e.sh; rEarn(o, a); o.bizI += a; } }
      if (b.pOwn > 0) { const a = Math.floor(div * b.pOwn); if (a > 0) core.g.earnCash(a, 'rivalInc', `${b.nm}からの配当（持分${(b.pOwn * 100).toFixed(1)}%）`); }
    }
  }
  b.emp = Math.max(1, Math.round(b.rev / (b.kind === 'solo' ? 6e6 : 2.5e7)));
  b.val = Math.round(bizEquity(v, b));
  // 廃業：借入が売上の1.5倍を超えても現金がマイナス
  if (b.cash < 0 && b.debt >= b.rev * 1.5) closeBiz(core, r, b, '資金繰りに行き詰まり廃業');
  return mine;
}

/** 廃業・破綻（持分は0。会社の借入は会社の責任で、持ち主の個人の借入にはならない） */
export function closeBiz(core: RCore, r: Rival, b: RBiz, why: string) {
  if (b.st === 'closed') return;
  b.st = 'closed'; b.rev = 0; b.cash = 0; b.debt = 0; b.val = 0;
  core.logTrade(r, `${b.nm}：${why}`, -1);
  core.remember(r, 'bizfail', `${b.nm}を失った（${why}）`, -3, b.id);
  core.news({ t: `${sur(r)}の${b.nm.replace('（個人事業）', '')}、${why}`, b: `${r.title}の${r.nm}が経営していた事業が行き詰まりました。`, lv: b.kind === 'solo' ? 1 : 2, rid: r.id, tone: 'neg', go: `/rivals/p/${r.id}` });
  if (b.pOwn > 0) core.g.notify(`出資していた${b.nm}が${why}（持分は無価値に）`, 'neg');
  r.biz = r.biz.filter((x) => x.st !== 'closed' || x === b);
  // 古い廃業記録は残しすぎない
  const closed = r.biz.filter((x) => x.st === 'closed');
  if (closed.length > 2) r.biz = r.biz.filter((x) => x.st !== 'closed' || closed.slice(-2).includes(x));
}

/** 事業を広げる（本人の現金を会社に入れて、成長の傾向を上げる。採算が悪いと費用倒れになる） */
export function expandBiz(core: RCore, r: Rival, b: RBiz, amt: number): boolean {
  if (b.st === 'closed' || !rPay(r, amt)) return false;
  // 投資した額がそのまま価値になるわけではない（設備・人の立ち上げに時間がかかる）
  b.cash += amt * 0.3;
  b.rev += amt * 0.25;
  b.g = clamp(b.g + amt / Math.max(1, b.rev) * 0.08, -0.2, 0.7);
  b.mg -= 0.01; // 拡大の初期費用
  core.logTrade(r, `${b.nm}に${man(amt)}を投資して事業を拡大`);
  return true;
}

/** 上場（ゲームの株式市場の外の評価。株を一般の投資家に売り、会社に資金が入る。既存の持分は薄まる） */
export function ipoBiz(core: RCore, r: Rival, b: RBiz): boolean {
  if (b.st !== 'run' || b.kind === 'solo') return false;
  const eq = bizEquity(core.view(), b);
  const raise = eq * 0.25;
  const k = 1 / 1.25;
  b.cash += raise;
  b.own *= k; b.pOwn *= k;
  for (const e of b.xo) e.sh *= k;
  b.st = 'listed';
  core.logTrade(r, `${b.nm}が上場（調達額 ${man(raise)}）`);
  core.remember(r, 'ipo', `${b.nm}を上場させた`, 3, b.id);
  r.fame += 10;
  return true;
}
