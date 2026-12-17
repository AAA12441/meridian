// 国家運営モード：画面用の読み取り（状態を変えない・乱数を使わない）。国家診断・閣僚の報告・国民の声・順位
import { NDEF, provName, provsOf, worldMap } from './data';
import { stageOf } from './content';
import { N, activeWars, alive, canReach, heldProvs, leaderOf, mods, power, powerEst, sanctioned, scoreFor, sideOf, threat, treatiesOf, warsOf, TREATY_NAME, tradeDep, op, trust } from './core';
import { avgDmg, reconRate, revenueYear, spendYear, warCostMonth } from './economy';
import { bi, structural } from './tension';
import { hasDispute } from './war';
import type { NationState, War } from './types';

export interface Advice { lv: 1 | 2 | 3; who: string; t: string; fix: string; go: string }
/** 国家診断と閣僚の報告：原因と改善案。費用や懸念も添える */
export function advice(s: NationState): Advice[] {
  const n = N(s, s.player), out: Advice[] = [];
  const bal = (revenueYear(s, n).total - spendYear(n)) / n.gdp, dr = n.debt / n.gdp;
  const mn = (post: string) => s.ministers.find((x) => x.post === post)?.name ?? post;
  if (bal < -0.04) out.push({ lv: bal < -0.08 ? 3 : 2, who: `財務相 ${mn('財務')}`, t: `年間の赤字がGDPの${(-bal * 100).toFixed(1)}%あります。このままでは債務（いまGDPの${(dr * 100).toFixed(0)}%）と金利が上がります。`, fix: '消費税を1〜2%上げるか、予算の自動配分で歳出を抑える。増税は支持率を下げ、歳出の削減は幸福度を下げます', go: 'finance' });
  if (dr > 1.3) out.push({ lv: 2, who: `財務相 ${mn('財務')}`, t: `債務がGDPの${(dr * 100).toFixed(0)}%です。国債の金利は${(n.rate * 100).toFixed(1)}%で、利払いが予算を圧迫しています。`, fix: '黒字の年に国債を償還する。緊縮財政は早いが、成長と支持率が下がります', go: 'finance' });
  if (n.unemp > 0.08) out.push({ lv: 2, who: `厚生労働相 ${mn('厚生労働')}`, t: `失業率が${(n.unemp * 100).toFixed(1)}%です。`, fix: '職業訓練の拡充・起業支援・積極財政が効きます（積極財政は債務と物価を上げます）', go: 'domestic' });
  if (n.infl > 0.06) out.push({ lv: 2, who: `経済産業相 ${mn('経済産業')}`, t: `物価の上昇が年${(n.infl * 100).toFixed(1)}%です。`, fix: '赤字を減らす・備蓄を増やす・制裁や戦争による輸入の減少を解く', go: 'finance' });
  if (n.approval < 42) out.push({ lv: n.approval < 35 ? 3 : 2, who: '官房', t: `支持率が${n.approval.toFixed(0)}%です。${n.nextElect ? `次の選挙は${Math.max(0, n.nextElect - s.m)}か月後。46%が勝敗の目安です。` : '安定度が下がると政変の危険があります。'}`, fix: '幸福度（医療・福祉・失業・物価）を上げる政策が、時間はかかるが確実です', go: 'domestic' });
  const rivals = alive(s).filter((o) => o.id !== n.id && canReach(n.id, o.id)).sort((a, b) => bi(s, n.id, b.id) - bi(s, n.id, a.id));
  const r = rivals[0];
  if (r && bi(s, n.id, r.id) >= 40 && !warsOf(s, n.id).length) {
    const v = bi(s, n.id, r.id), st = structural(s, n.id, r.id);
    out.push({ lv: v >= 60 ? 3 : 2, who: `外務相 ${mn('外務')}`, t: `${r.name}との二国間緊張度が${v.toFixed(0)}（${stageOf(v).name}）です。${hasDispute(s, r.id, n.id) ? `${r.name}は${provName(hasDispute(s, r.id, n.id)!.prov)}の領有を主張しています。` : hasDispute(s, n.id, r.id) ? `わが国は${provName(hasDispute(s, n.id, r.id)!.prov)}の領有を主張しています。` : ''}`, fix: `使節の派遣・首脳会談・支援で下げられます。原因（領土問題・制裁・互いの評価）を解かないと${st.toFixed(0)}より下がりません`, go: `dip/${r.id}` });
  }
  const pw = power(s, n), top = rivals.filter((o) => threat(s, n.id, o.id) > 45).sort((a, b) => power(s, b) - power(s, a))[0];
  if (top && power(s, top) > pw * 1.5) out.push({ lv: 2, who: `防衛相 ${mn('防衛')}`, t: `${top.name}の戦力は、推定でわが国の${(powerEst(s, n.id, top.id)[0] / pw).toFixed(1)}〜${(powerEst(s, n.id, top.id)[1] / pw).toFixed(1)}倍です。`, fix: '防衛条約を結ぶのがいちばん安く抑止できます。防衛費の増額は周辺国の警戒も招きます', go: 'security' });
  const low = Math.min(n.stock.food, n.stock.fuel, n.stock.med, n.stock.arms);
  if (low < 3) out.push({ lv: warsOf(s, n.id).length ? 3 : 1, who: `防衛相 ${mn('防衛')}`, t: `備蓄がいちばん少ないもので${low.toFixed(1)}か月分です。`, fix: '安全保障の画面で積み増せます（1か月分でGDPの0.15%）', go: 'security' });
  for (const w of warsOf(s, n.id)) {
    const sc = scoreFor(w, n.id);
    out.push({ lv: 3, who: `防衛相 ${mn('防衛')}`, t: `${w.name}：${w.truce !== null ? `停戦中（あと${Math.max(0, w.truce - s.m)}か月）` : `戦況は${sc > 20 ? '優勢' : sc < -20 ? '劣勢' : '拮抗'}（${sc.toFixed(0)}）`}。今月の戦費は${(warCostMonth(s, n).total / 1e8).toFixed(0)}億円、戦争疲弊は${n.exh.toFixed(0)}。`, fix: n.exh > 50 ? '疲弊が高く、支持率と労働力が落ちています。停戦か講和を検討してください' : '停戦・講和はいつでも提案できます', go: `war/${w.id}` });
  }
  if (avgDmg(s, n.id) > 5 && !warsOf(s, n.id).length) out.push({ lv: 2, who: `国土交通相 ${mn('国土交通')}`, t: `戦争や災害の被害が残っています（復興率 ${(reconRate(s, n) * 100).toFixed(0)}%・避難民 ${Math.round(n.displaced / 1e4)}万人）。`, fix: '公共事業の予算・復興庁・住宅団地で復興が早まります', go: 'build' });
  if (n.edu < 45) out.push({ lv: 1, who: `文部科学相 ${mn('文部科学')}`, t: `教育の水準が${n.edu.toFixed(0)}と低く、成長の足を引いています。`, fix: '教育予算を増やす（効果が出るまで数年かかります）', go: 'finance' });
  if (!out.length) out.push({ lv: 1, who: '官房', t: '大きな問題はありません。研究や建設、周辺国との条約で将来に備える好機です。', fix: '', go: 'home' });
  return out.sort((a, b) => b.lv - a.lv);
}

/** 国民の声（代表国民の評価と、いまの状況から） */
export function voices(s: NationState): { name: string; job: string; t: string; tone: 'pos' | 'neg' | 'neu' }[] {
  const n = N(s, s.player);
  return s.citizens.slice(0, 12).map((c, i) => {
    const last = c.log[c.log.length - 1];
    let t = '', tone: 'pos' | 'neg' | 'neu' = 'neu';
    if (last && s.m - last.m < 12) { t = `${last.t}。`; tone = /減った|失った|避難|取り崩|負担/.test(last.t) ? 'neg' : 'pos'; }
    else if (warsOf(s, n.id).length && i % 3 === 0) { t = n.exh > 50 ? 'いつまで戦争が続くのか。早く終わらせてほしい。' : '不安だが、国を守るためなら耐える。'; tone = n.exh > 50 ? 'neg' : 'neu'; }
    else if (n.unemp > 0.08 && i % 3 === 1) { t = `仕事が見つからない人が周りに増えた（失業率 ${(n.unemp * 100).toFixed(1)}%）。`; tone = 'neg'; }
    else if (n.infl > 0.05 && i % 3 === 2) { t = `何でも値上がりして、暮らしが苦しい（物価 +${(n.infl * 100).toFixed(1)}%）。`; tone = 'neg'; }
    else if (c.view > 60) { t = 'いまの政権はよくやっていると思う。'; tone = 'pos'; }
    else if (c.view < 40) { t = '暮らしがよくなる実感がない。'; tone = 'neg'; }
    else t = 'よくも悪くもない。次の選挙までに見極めたい。';
    return { name: c.name, job: c.job, t, tone };
  });
}

export type RankKey = 'total' | 'gdp' | 'pc' | 'pop' | 'mil' | 'happy' | 'edu' | 'health' | 'tech' | 'stab';
export const RANK_NAME: Record<RankKey, string> = { total: '総合国力', gdp: 'GDP', pc: '1人あたりGDP', pop: '人口', mil: '軍事力（指数）', happy: '幸福度', edu: '教育', health: '医療', tech: '技術', stab: '安定度' };
export function ranking(s: NationState, k: RankKey): { id: string; v: number }[] {
  const ns = alive(s);
  let tot: Record<string, number> = {};
  if (k === 'total') {
    const wg = ns.reduce((a, x) => a + x.gdp, 0) || 1, tp = ns.reduce((a, x) => a + power(s, x), 0) || 1, tpop = ns.reduce((a, q) => a + q.pop, 0) || 1;
    tot = Object.fromEntries(ns.map((x) => [x.id, (x.gdp / wg) * 50 + (power(s, x) / tp) * 30 + x.tech * 0.02 + (x.pop / tpop) * 10]));
  }
  return ns.map((n) => ({ id: n.id, v: k === 'total' ? tot[n.id] : k === 'gdp' ? n.gdp / n.priceLv : k === 'pc' ? n.gdp / n.priceLv / n.pop : k === 'pop' ? n.pop : k === 'mil' ? power(s, n) : k === 'happy' ? n.happy : k === 'edu' ? n.edu : k === 'health' ? n.health : k === 'tech' ? n.tech : n.stability })).sort((a, b) => b.v - a.v);
}

/** 相手国の外交の要約（外交画面・一覧・比較に使う） */
export function relation(s: NationState, me: string, id: string) {
  const o = N(s, id), est = powerEst(s, me, id), pw = power(s, N(s, me)) || 1;
  return {
    id, name: o.name, alive: o.alive, tension: bi(s, me, id), floor: structural(s, me, id), opTo: op(s, id, me), opFrom: op(s, me, id), trustTo: trust(s, id, me), trustFrom: trust(s, me, id), threatTo: threat(s, id, me), threatFrom: threat(s, me, id),
    treaties: treatiesOf(s, me, id).map((t) => ({ kind: t.kind, name: TREATY_NAME[t.kind], left: t.end ? t.end - s.m : 0 })), dep: tradeDep(s, me, id), depThem: tradeDep(s, id, me),
    sancBy: sanctioned(s, id, me), sancTo: sanctioned(s, me, id), claimBy: hasDispute(s, id, me)?.prov ?? null, claimMine: hasDispute(s, me, id)?.prov ?? null,
    power: [est[0] / pw, est[1] / pw] as [number, number], reach: canReach(me, id), war: activeWars(s).find((w) => { const x = sideOf(w, me), y = sideOf(w, id); return !!x && !!y && x.side !== y.side; }) ?? null,
    wars: warsOf(s, id).length, gdp: o.gdp, pop: o.pop,
  };
}

/** 戦争の要約（専用画面用） */
export function warView(s: NationState, w: War, me: string) {
  const n = N(s, me), mySide = sideOf(w, me);
  const cost = mySide ? warCostMonth(s, n) : { total: 0, per: {} as Record<number, number> };
  const occ = s.ctrl.map((c, p) => ({ p, c, o: s.owner[p] })).filter((x) => x.c !== x.o && w.sides.some((q) => q.id === x.c) && w.sides.some((q) => q.id === x.o));
  const stockLeft = Math.min(n.stock.fuel, n.stock.arms) / (mySide?.stance === 'push' ? 0.27 : mySide?.stance === 'defend' ? 0.07 : 0.15);
  const peaceCost = mySide ? (n.gdp / 12) * 0.0 : 0;
  return { months: (w.end ?? s.m) - w.start, score: mySide ? scoreFor(w, me) : w.score, cost: mySide ? cost.per[w.id] ?? 0 : 0, costAll: cost.total, total: mySide?.cost ?? 0, occ, stockLeft, peaceCost, atk: leaderOf(w, 'atk'), def: leaderOf(w, 'def'), M: mods(s, n) };
}
export const heldCount = (s: NationState, id: string) => heldProvs(s, id).length;
export { provsOf, worldMap, NDEF };
