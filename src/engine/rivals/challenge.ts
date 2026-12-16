// 対決モード：期間を決めて、ライバルと成績を比べる（任意参加）。
// 期間は1か月（20日）・3か月（60日）・6か月（120日）・1年（240日）・3年（720日）・5年（1200日）。
// 開始時の状態を保存し、期間中の外部の資金（給与など）と借入による見かけの増加は除いて比べる。
// 賞品はお金ではなく、称号・名声・人脈（関係の変化）
import { metrics } from '../firm/model';
import type { RCore } from './core';
import { clamp, man } from './core';
import { bump } from './relationship';
import type { ChKind, ChSide, Challenge, Rival } from './types';

export const CH_KINDS: { k: ChKind; name: string; desc: string }[] = [
  { k: 'ret', name: '投資収益率', desc: '給与などの入金を除いた運用の収益率' },
  { k: 'grow', name: '資産増加率', desc: '純資産の増加率（借入で増やした分は純資産に入らない）' },
  { k: 'div', name: '配当収入', desc: '期間中に受け取った株式の配当の合計' },
  { k: 'firm', name: '企業利益', desc: '経営する会社の営業利益（持分の割合）の期間の合計' },
  { k: 'rent', name: '不動産収益', desc: '期間中の家賃収入から経費を引いた額' },
  { k: 'biz', name: '事業成長率', desc: '経営する事業の売上の伸び' },
  { k: 'nw', name: '純資産の増加額', desc: '期間中に増えた純資産の額（入金を除く）' },
];
export const CH_DAYS: { d: number; name: string }[] = [
  { d: 20, name: '1か月' }, { d: 60, name: '3か月' }, { d: 120, name: '6か月' }, { d: 240, name: '1年' }, { d: 720, name: '3年' }, { d: 1200, name: '5年' },
];
export const chKindName = (k: ChKind) => CH_KINDS.find((x) => x.k === k)?.name ?? k;
export const chDaysName = (d: number) => CH_DAYS.find((x) => x.d === d)?.name ?? `${d}日`;

/** プレイヤーの会社の営業利益（年率・持分の割合）と売上 */
function myFirm(core: RCore): { op: number; rev: number } {
  const g = core.g;
  let op = 0, rev = 0;
  for (const f of g.firm?.active() ?? []) {
    if (!g.firm.controls(f)) continue;
    const m = metrics(f);
    const pct = g.firm.votePct ? g.firm.votePct(f) : 1;
    op += m.op * pct; rev += m.rev * pct;
  }
  // 買い取った・出資したライバルの会社
  for (const b of core.st.pbiz) if (b.st !== 'closed') { op += b.rev * b.mg * b.pOwn; rev += b.rev * b.pOwn; }
  return { op, rev };
}
function rivalFirm(r: Rival): { op: number; rev: number } {
  let op = 0, rev = 0;
  for (const b of r.biz) if (b.st !== 'closed') { op += b.rev * b.mg * b.own; rev += b.rev * b.own; }
  return { op, rev };
}

export function sideMe(core: RCore): ChSide {
  const me = core.st.me;
  const f = myFirm(core);
  return { nw: core.g.totalAssets(), fl: me.fl, div: me.div, rent: me.rent, firm: 0, rev: f.rev, s: [] };
}
export function sideRival(r: Rival): ChSide {
  const f = rivalFirm(r);
  return { nw: r.nw, fl: r.fl, div: r.div, rent: r.rent, firm: 0, rev: f.rev, s: [] };
}

/** 成績（大きいほうが勝ち）。a＝開始、now＝現在 */
export function score(kind: ChKind, a: ChSide, now: ChSide): number {
  const flow = now.fl - a.fl;
  switch (kind) {
    case 'ret': { const base = a.nw + flow / 2; return base > 0 ? (now.nw - a.nw - flow) / base : 0; }
    case 'grow': return a.nw > 0 ? (now.nw - flow) / a.nw - 1 : 0;
    case 'div': return now.div - a.div;
    case 'firm': return now.firm - a.firm;
    case 'rent': return now.rent - a.rent;
    case 'biz': return a.rev > 0 ? now.rev / a.rev - 1 : now.rev > 0 ? 1 : 0;
    case 'nw': return now.nw - a.nw - flow;
  }
}
export const isPct = (k: ChKind) => k === 'ret' || k === 'grow' || k === 'biz';
export const fmtScore = (k: ChKind, v: number) => (isPct(k) ? `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%` : man(v));

/** 対決を始める（相手が受けた後に呼ぶ） */
export function startChallenge(core: RCore, r: Rival, kind: ChKind, days: number): Challenge | null {
  if (core.st.ch) return null;
  if (!CH_DAYS.some((x) => x.d === days)) return null;
  const c: Challenge = { id: core.st.nid++, rid: r.id, kind, days, d0: core.day, d1: core.day + days, a: sideMe(core), b: sideRival(r) };
  c.a.s.push([core.day, 0]); c.b.s.push([core.day, 0]);
  core.st.ch = c;
  core.st.stat.ev['challenge'] = (core.st.stat.ev['challenge'] ?? 0) + 1;
  core.news({ t: `あなたと${r.nm}が対決（${chKindName(kind)}・${chDaysName(days)}）`, b: `${chDaysName(days)}後に${chKindName(kind)}で勝敗を決める。`, lv: 1, rid: r.id, tone: 'neu', go: '/rivals/duel' });
  return c;
}

/** 現在の成績（画面用） */
export function current(core: RCore, c: Challenge): { me: number; op: number } {
  const r = core.rival(c.rid);
  const nowA = { ...sideMe(core), firm: accFirm(c, 'a') };
  const nowB = r ? { ...sideRival(r), firm: accFirm(c, 'b') } : c.b;
  return { me: score(c.kind, c.a, nowA), op: score(c.kind, c.b, nowB) };
}
// 企業利益は5日ごとに積み上げる（年率の営業利益×5/240）
function accFirm(c: Challenge, side: 'a' | 'b'): number { return c.fa?.[side] ?? 0; }
function addFirm(c: Challenge, side: 'a' | 'b', v: number) { const x = (c.fa ??= { a: 0, b: 0 }); x[side] += v; }

/** 毎日：5日ごとに記録し、期限で勝敗を決める */
export function stepChallenge(core: RCore) {
  const c = core.st.ch;
  if (!c) return;
  const r = core.rival(c.rid);
  if ((core.day - c.d0) % 5 === 0 && core.day > c.d0) {
    addFirm(c, 'a', myFirm(core).op * 5 / 240);
    if (r) addFirm(c, 'b', rivalFirm(r).op * 5 / 240);
    const cur = current(core, c);
    c.a.s.push([core.day, cur.me]); c.b.s.push([core.day, cur.op]);
    if (c.a.s.length > 250) { c.a.s = c.a.s.filter((_, i) => i % 2 === 0); c.b.s = c.b.s.filter((_, i) => i % 2 === 0); }
  }
  // 相手が破産・引退したら、その時点で終える
  const early = !r || r.st === 'bankrupt' || r.st === 'retired';
  if (core.day < c.d1 && !early) return;
  finish(core, c, early ? (r ? (r.st === 'bankrupt' ? '相手が破産したため' : '相手が引退したため') : '相手がいなくなったため') : '');
}

export const TITLES: Record<string, { name: string; desc: string }> = {
  duel1: { name: '挑戦者', desc: '初めてライバルとの対決に勝った' },
  duel5: { name: '勝負師', desc: 'ライバルとの対決に5回勝った' },
  duel10: { name: '常勝', desc: 'ライバルとの対決に10回勝った' },
  duelLong: { name: '長期戦の覇者', desc: '3年以上の対決に勝った' },
  giant: { name: '巨人殺し', desc: '自分より資産が10倍以上大きい相手に対決で勝った' },
  top1: { name: '世界一の資産家', desc: '資産家ランキングで1位になった' },
  top10: { name: '十傑', desc: '資産家ランキングで10位以内に入った' },
  rescuer: { name: '救いの手', desc: '困っているライバルを3回助けた' },
};
export function grant(core: RCore, id: string) {
  if (core.st.titles.some((t) => t.id === id)) return false;
  core.st.titles.push({ id, d: core.day });
  core.news({ t: `称号「${TITLES[id]?.name ?? id}」を獲得`, b: TITLES[id]?.desc ?? '', lv: 1, tone: 'pos', go: '/rivals/duel' });
  return true;
}

function finish(core: RCore, c: Challenge, early: string) {
  const r = core.rival(c.rid);
  const cur = current(core, c);
  const win: 0 | 1 | 2 = early ? 1 : Math.abs(cur.me - cur.op) < 1e-9 ? 0 : cur.me > cur.op ? 1 : 2;
  const why: string[] = [];
  if (early) why.push(early);
  why.push(`あなた ${fmtScore(c.kind, cur.me)}・${r?.nm ?? '相手'} ${fmtScore(c.kind, cur.op)}`);
  // 勝因・敗因（内訳の大きな差）
  const nowNw = core.g.totalAssets();
  const myFlow = core.st.me.fl - c.a.fl;
  if (c.kind === 'ret' || c.kind === 'grow' || c.kind === 'nw') {
    if (Math.abs(myFlow) > Math.abs(nowNw - c.a.nw) * 0.3) why.push(`期間中の給与などの入金 ${man(myFlow)} は成績から除いています`);
    if (r && r.mdd > 0.25) why.push(`${r.nm}は期間中に大きく資産を減らした場面がありました`);
  }
  if (c.kind === 'firm' && cur.me <= 0) why.push('あなたの会社の利益が出ていませんでした');
  if (c.kind === 'rent' && cur.me <= 0) why.push('期間中に家賃の収入がありませんでした');
  if (c.kind === 'div' && cur.me <= 0) why.push('期間中に配当の受け取りがありませんでした');
  let title: string | undefined;
  if (win === 1) {
    const n = (core.st.ach.duelWin = (core.st.ach.duelWin ?? 0) + 1);
    core.st.fame += 3 + Math.round(Math.log2(c.days / 20 + 1) * 3);
    if (n === 1 && grant(core, 'duel1')) title = 'duel1';
    if (n === 5 && grant(core, 'duel5')) title = 'duel5';
    if (n === 10 && grant(core, 'duel10')) title = 'duel10';
    if (c.days >= 720 && grant(core, 'duelLong')) title = 'duelLong';
    if (c.b.nw > c.a.nw * 10 && grant(core, 'giant')) title = 'giant';
    if (r) { bump(core, r, { comp: 8, trust: 4 }, '対決に敗れた'); if (r.rel.comp >= 60) bump(core, r, { like: r.ab.pat >= 50 ? 4 : -4 }, '負けを認めた'); }
  } else if (win === 2) {
    core.st.ach.duelLose = (core.st.ach.duelLose ?? 0) + 1;
    if (r) { r.fame += 2; bump(core, r, { comp: 4, like: 2 }, '対決に勝った'); }
  }
  c.res = { win, me: cur.me, op: cur.op, why, title };
  core.st.chLog.unshift(c);
  if (core.st.chLog.length > 20) core.st.chLog.length = 20;
  core.st.ch = null;
  core.news({ t: win === 1 ? `対決に勝利：${r?.nm ?? ''}を下す` : win === 2 ? `対決に敗北：${r?.nm ?? ''}の勝ち` : `対決は引き分け`, b: why.join('。'), lv: 2, rid: r?.id, tone: win === 1 ? 'pos' : win === 2 ? 'neg' : 'neu', go: '/rivals/duel' });
  void clamp;
}

/** 対決をやめる（負け扱い。称号・名声は増えない） */
export function quitChallenge(core: RCore) {
  const c = core.st.ch; if (!c) return;
  const r = core.rival(c.rid);
  const cur = current(core, c);
  c.res = { win: 2, me: cur.me, op: cur.op, why: ['途中で棄権しました'] };
  core.st.chLog.unshift(c); if (core.st.chLog.length > 20) core.st.chLog.length = 20;
  core.st.ch = null;
  if (r) bump(core, r, { like: -3, comp: -5 }, '対決を棄権された');
}
