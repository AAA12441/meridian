// 売買提案の生成・提案画面からの注文・提案後の追跡と成績評価。
// ・提案は公開されている数字（現在値・業績・配当・景気の公表値）だけで作る。将来の株価・未発生のイベント・乱数は使わない
// ・注文は既存の売買処理（Game.marketOrder / FundSim.buy）をそのまま呼ぶ。プレイヤーが確定したときだけ実行する
// ・「従った場合／従わなかった場合」の比較は仮想の計算で、実際の資産・株数・株価には影響しない
import type { Game } from '../game';
import type { Company } from '../types';
import { SECTOR_MAP } from '../data';
import { divMetrics } from '../dividends';
import { FUND_DEFS, FUND_MAP, type FundId } from '../funds/defs';
import type { PersonaId, PropEval, PropKind, Proposal, TradeReal, TradeState } from './types';
import { EVAL_DAYS, EVAL_MAIN, PERSONAS, PERSONA_MAP, PROP_KIND } from './defs';
import { man, pc, spc } from './analyze';
import { clamp, type PosRow, type Snap } from './snapshot';
import { pickStocks } from './answer';

export const MAX_PROPS = 400;
export const OPEN_BY_RANK = [0, 3, 6, 8];
const COOLDOWN = 20;
const r3 = (v: number) => Math.round(v * 1000) / 1000; // セーブは小数3桁で保存されるので、記録も同じ桁にそろえる
export const newTradeState = (): TradeState => ({ props: [], lots: {}, real: {}, pl: [], flags: {}, cd: {} });
export const isOpen = (p: Proposal) => !p.shadow && !p.closed && (p.status === 'new' || p.status === 'seen' || p.status === 'deferred' || p.status === 'partial');
export const evalDone = (p: Proposal) => p.ev[String(EVAL_DAYS[EVAL_DAYS.length - 1][0])] !== undefined;

/** 担当者ごとの売買の方針（損切り・利益確定・集中の上限など）。事実の数値は共通で、判断の基準だけが違う */
const STYLE: Record<PersonaId, { stop: number; stopF: number; take: number; maxW: number; avg: boolean; buy: number; trend?: boolean }> = {
  balance: { stop: -0.12, stopF: 1, take: 0.35, maxW: 0.25, avg: true, buy: 0.2 }, career: { stop: -0.12, stopF: 1, take: 0.35, maxW: 0.25, avg: false, buy: 0.2 },
  stable: { stop: -0.08, stopF: 1, take: 0.25, maxW: 0.2, avg: false, buy: 0.15 }, risk: { stop: -0.07, stopF: 1, take: 0.2, maxW: 0.18, avg: false, buy: 0.1 },
  growth: { stop: -0.18, stopF: 2, take: 0.6, maxW: 0.3, avg: true, buy: 0.3 }, income: { stop: -0.15, stopF: 1, take: 0.5, maxW: 0.25, avg: false, buy: 0.25 },
  index: { stop: -0.12, stopF: 1, take: 0.3, maxW: 0.15, avg: false, buy: 0.35 }, macro: { stop: -0.1, stopF: 1, take: 0.3, maxW: 0.25, avg: false, buy: 0.2 },
  contra: { stop: -0.2, stopF: 2, take: 0.3, maxW: 0.25, avg: true, buy: 0.25 }, trend: { stop: -0.06, stopF: 1, take: 0.5, maxW: 0.3, avg: false, buy: 0.25, trend: true },
};

interface Sig { F: number; fNotes: string[]; M: number; mNotes: string[] }
/** 企業の中身の悪化（F）と、市場・業種など外の要因（M）を分けて数える */
export function signals(g: Game, sn: Snap, c: Company, tp: TradeState): Sig {
  const f: string[] = [], m: string[] = [], d = g.day, fl = tp.flags[c.id];
  if (c.status === 'distressed') f.push('経営危機に指定されている');
  if (c.growth < 0) f.push(`売上が年${pc(c.growth, 0)}で減っている`);
  if (c.margin < 0 || (c.lastEps ?? 0) < 0) f.push('利益が赤字');
  if (c.health <= 2) f.push(`財務健全性が ${c.health}/5 と低い`);
  if (fl?.earn !== undefined && d - fl.earn <= 60) f.push(`${d - fl.earn}日前の決算で1株利益が大きく減った`);
  if (fl?.cut !== undefined && d - fl.cut <= 60) f.push(`${d - fl.cut}日前に減配した`);
  const t = sn.sectorTrend.find((x) => x.id === c.sector);
  if (t && t.m20 < -0.05) m.push(`${t.name}の株が1か月で平均 ${spc(t.m20)}`);
  if (sn.idx.d20 !== null && sn.idx.d20 < -0.05) m.push(`市場全体が1か月で ${spc(sn.idx.d20)}`);
  if (sn.cycle.tone === 'neg') m.push(`景気は${sn.cycle.name}`);
  return { F: f.length, fNotes: f, M: m.length, mNotes: m };
}

type Draft = Pick<Proposal, 'kind' | 't' | 'cid' | 'qty' | 'horizon' | 'prio' | 'conf' | 'reasons' | 'risks'> & { alts?: Proposal['alts']; days?: number };
const conf = (n: number, against = 0) => Math.round(clamp(42 + n * 12 - against * 10, 20, 90));

/** その担当者なら今どんな売買を提案するか（まだ記録しない） */
export function draft(g: Game, sn: Snap, pid: PersonaId, tp: TradeState): Draft[] {
  const S = STYLE[pid], P = PERSONA_MAP[pid], out: Draft[] = [];
  const base = sn.stock + sn.fund, refExp = sn.expense.livingRef + sn.expense.loan;
  const lowCash = sn.fundMonths !== null && sn.fundMonths < 3;
  const sellable = (p: PosRow, q: number) => Math.max(0, Math.min(Math.floor(q), g.availableShares(p.c.id)));
  for (const p of sn.pos) {
    const c = p.c;
    if (c.action && c.status !== 'distressed') continue; // 買収・統合の手続き中は条件に沿って動くので提案しない
    const sg = signals(g, sn, c, tp);
    const holdAlt = { label: '継続保有', note: sg.F ? `中身の悪化が${sg.F}点あり、戻りを待つ根拠が弱い` : '中身は崩れておらず、待つ根拠はある' };
    const cutAlt = { label: '損切り（全株）', note: `いま売ると ${man(p.pl)} の損失が確定する` };
    const halfAlt = { label: '一部売却', note: '損失の拡大を半分に抑えつつ、戻りにも半分参加できる' };
    const fx = sg.fNotes.slice(0, 3), mx = sg.mNotes.slice(0, 2);
    if (c.status === 'distressed') { const q = sellable(p, p.shares); if (q > 0) out.push({ kind: 'stoploss', t: 'stock', cid: c.id, qty: q, horizon: 0, prio: 3, conf: conf(4), reasons: ['経営危機に指定されており、上場廃止になると保有額のほぼ全額を失うおそれがある', ...fx.slice(1)], risks: ['再建が決まれば株価が戻ることもある'], alts: [cutAlt, holdAlt] }); continue; }
    const trendBreak = !!S.trend && (p.m20 ?? 0) < -0.08 && p.plPct < -0.03;
    if ((p.plPct <= S.stop && sg.F >= S.stopF) || (p.plPct <= S.stop * 2 && sg.F >= 1) || trendBreak) {
      const all = sg.F >= 2 || p.plPct <= S.stop * 2;
      const q = sellable(p, all ? p.shares : Math.max(1, p.shares / 2));
      if (q > 0) out.push({ kind: 'stoploss', t: 'stock', cid: c.id, qty: q, horizon: 0, prio: all ? 3 : 2, conf: conf(sg.F + (trendBreak ? 1 : 0) + (p.w > S.maxW ? 1 : 0), sg.M && !sg.F ? 1 : 0),
        reasons: [`含み損 ${spc(p.plPct)}（${man(p.pl)}）。平均取得単価 ${man(p.cost / p.shares)} に対して現在値 ${man(c.price)}`, ...(fx.length ? fx : [`1か月で ${spc(p.m20 ?? 0)} と下落の流れが続いている`]), ...(p.w > S.maxW ? [`株式・投資信託の${pc(p.w, 0)}を占め、下げが資産全体に響く`] : []), ...(lowCash ? ['手元の現金が支出の3か月分を下回っている'] : [])],
        risks: ['売ったあとに株価が戻ると、その分は取り逃がす', ...(sg.M && !sg.F ? ['下げの主因が市場全体なら、戻りも早いことがある'] : [])], alts: [all ? cutAlt : halfAlt, all ? halfAlt : cutAlt, holdAlt] });
      continue;
    }
    if (p.plPct <= -0.08 && sg.F === 0) {
      const wAfter = base > 0 ? (p.value * 1.25) / (base + p.value * 0.25) : 1;
      if (S.avg && sg.M >= 1 && c.health >= 3 && wAfter <= S.maxW && (sn.fundMonths ?? 0) >= 6 && sn.cash > p.value * 0.5) {
        const q = Math.min(Math.max(1, Math.floor(p.shares * 0.25)), g.maxBuyQty(c.id, sn.cash * 0.2));
        if (q > 0) out.push({ kind: 'avgdown', t: 'stock', cid: c.id, qty: q, horizon: 120, prio: 1, conf: conf(2 + (c.health >= 4 ? 1 : 0), 1),
          reasons: [`含み損 ${spc(p.plPct)} だが、売上成長 年${pc(c.growth, 0)}・営業利益率 ${pc(c.margin, 0)}・財務健全性 ${c.health}/5 で中身は崩れていない`, ...mx.map((x) => `下げの主因は外の要因：${x}`), `買い増しても保有比率は${pc(wAfter, 0)}で、上限の目安（${pc(S.maxW, 0)}）に収まる`, `現金は支出の${(sn.fundMonths ?? 0).toFixed(1)}か月分ある`],
          risks: ['下げが続くと損失が大きくなる。買い増しは保有の4分の1までに抑えている', '業績の悪化が後から分かることがある'], alts: [{ label: 'ナンピン買い', note: '平均取得単価は下がるが、この銘柄への集中は強まる' }, holdAlt, cutAlt] });
      } else out.push({ kind: 'hold', t: 'stock', cid: c.id, qty: p.shares, horizon: 60, prio: 1, conf: conf(1 + sg.M),
        reasons: [`含み損 ${spc(p.plPct)} だが、業績・財務に悪化の材料が見当たらない`, ...(mx.length ? mx.map((x) => `下げの主因は外の要因とみられる：${x}`) : ['日々の売り買いによる値動きの範囲とみられる'])],
        risks: ['悪材料が後から出ることがある。決算と配当の変更は確認を続ける'], alts: [holdAlt, halfAlt, cutAlt] });
      continue;
    }
    if (p.w > S.maxW + 0.05 && base > sn.total * 0.2) {
      const target = base * S.maxW, q = sellable(p, (p.value - target) / c.price);
      if (q > 0) { out.push({ kind: 'rebalance', t: 'stock', cid: c.id, qty: q, horizon: 0, prio: 2, conf: conf(2 + (sg.F ? 1 : 0)), reasons: [`株式・投資信託の${pc(p.w, 0)}（${man(p.value)}）がこの1銘柄。${P.title}の上限の目安は${pc(S.maxW, 0)}`, `30%下がった場合の損失は ${man(p.value * 0.3)}。目安まで減らすと ${man(target * 0.3)}`, ...fx.slice(0, 1)], risks: ['売った分は、その後の値上がりを取り逃がす', p.pl > 0 ? `売却益 約${man(p.pl * q / p.shares)} に税金がかかる（税金の計算がオンの場合）` : '含み損の一部が確定する'] }); continue; }
    }
    const rich = p.per !== null && p.per > 40;
    if (p.plPct >= S.take || (p.day >= 0.08 && p.plPct > 0.1 && !S.trend) || (S.trend && p.plPct > 0.15 && (p.m20 ?? 0) < -0.04)) {
      if (pid === 'income' && p.yld >= 0.03) continue; // 配当が目的の銘柄は、利回りが保たれているかぎり売らない
      const q = sellable(p, Math.max(1, p.shares * (rich || p.w > S.maxW ? 0.5 : 0.33)));
      if (q > 0) out.push({ kind: 'takeprofit', t: 'stock', cid: c.id, qty: q, horizon: 0, prio: 1, conf: conf(1 + (rich ? 1 : 0) + (p.w > S.maxW ? 1 : 0)),
        reasons: [`含み益 ${spc(p.plPct)}（${man(p.pl)}）`, ...(p.day >= 0.08 ? [`今日だけで ${spc(p.day)} 上げている`] : []), ...(rich ? [`PER ${p.per!.toFixed(1)}倍と割高`] : []), ...(p.w > S.maxW ? [`保有比率が${pc(p.w, 0)}まで膨らんでいる`] : []), ...(S.trend && (p.m20 ?? 0) < 0 ? [`1か月で ${spc(p.m20 ?? 0)} と上昇の流れが止まった`] : [])],
        risks: ['上昇が続くと、売った分の値上がりを取り逃がす', '売却益に税金がかかる（税金の計算がオンの場合）'], alts: [{ label: '一部を利益確定', note: '利益の一部を確保し、残りで上昇にも参加する' }, { label: '継続保有', note: '上昇が続けば利益は増えるが、下げれば含み益が減る' }] });
      continue;
    }
    if ((pid === 'growth' || pid === 'trend' || pid === 'balance') && sg.F === 0 && p.plPct > 0.03 && (p.m20 ?? 0) > 0.02 && p.w < S.maxW * 0.5 && (sn.fundMonths ?? 0) >= 6) {
      const q = g.maxBuyQty(c.id, Math.min(sn.cash * 0.15, base * S.maxW * 0.5 - p.value));
      if (q > 0) out.push({ kind: 'add', t: 'stock', cid: c.id, qty: q, horizon: 120, prio: 1, conf: conf(2 + (c.growth > 0.08 ? 1 : 0)), reasons: [`保有中で含み益 ${spc(p.plPct)}・1か月 ${spc(p.m20 ?? 0)}`, `売上成長 年${pc(c.growth, 0)}・営業利益率 ${pc(c.margin, 0)}・財務健全性 ${c.health}/5`, `保有比率は${pc(p.w, 0)}で、買い増しの余地がある`], risks: [`投資リスク ${c.risk}/5`, '高値で買い増すことになる。流れが変わると下げも大きい'] });
    }
  }
  // 現金が足りない：いちばん弱い保有から現金を作る
  if (lowCash && sn.pos.length && refExp > 0 && !out.some((x) => PROP_KIND[x.kind].side === 'sell')) {
    const need = refExp * 3 - sn.cash;
    const p = [...sn.pos].filter((x) => !x.c.action).sort((a, b) => a.plPct - b.plPct)[0];
    if (p && need > 0) { const q = sellable(p, Math.ceil(need / p.c.price)); if (q > 0) out.push({ kind: 'raiseCash', t: 'stock', cid: p.c.id, qty: q, horizon: 0, prio: 3, conf: conf(3), reasons: [`現金 ${man(sn.cash)} は支出（月 ${man(refExp)}）の${(sn.fundMonths ?? 0).toFixed(1)}か月分。3か月分まで ${man(need)} 足りない`, `保有の中で値動きがいちばん弱い（評価損益 ${spc(p.plPct)}）銘柄から現金にする`], risks: ['売った分の値上がりは取り逃がす', p.pl < 0 ? '含み損の一部が確定する' : '売却益に税金がかかる（税金の計算がオンの場合）'] }); }
  }
  // 余っている現金の使い道
  const surplus = sn.cash - refExp * 6;
  const negCycle = sn.cycle.tone === 'neg' && (pid === 'macro' || pid === 'stable' || pid === 'risk');
  if (surplus > 50_000 && (sn.saving >= 0 || (sn.runway ?? 0) > 24) && !lowCash && !negCycle) {
    const budget = Math.min(surplus * S.buy, Math.max(sn.total * 0.1, 30_000));
    const fundOf = (cat: string) => FUND_DEFS.filter((x) => x.cat === cat).sort((a, b) => a.fee - b.fee || a.id.localeCompare(b.id))[0];
    const wantIndex = pid === 'index' || ((pid === 'stable' || pid === 'risk' || pid === 'balance' || pid === 'career') && sn.indexFundW < 0.3);
    if (wantIndex && budget >= 10_000) {
      const d = fundOf(pid === 'stable' || pid === 'risk' ? 'balanced' : 'global');
      if (d && g.funds.fund(d.id)) out.push({ kind: 'toIndex', t: 'fund', cid: d.id, qty: Math.floor(budget / 1000) * 1000, horizon: 240, prio: 1, conf: conf(2 + (sn.topW > 0.3 ? 1 : 0)), reasons: [`現金 ${man(sn.cash)} のうち、支出の6か月分（${man(refExp * 6)}）を超える分が ${man(surplus)} ある`, `分散型ファンドの割合は${pc(sn.indexFundW, 0)}。${d.short || d.name}（信託報酬 年${d.fee}%）は1本で広く分散できる`, ...(sn.topW > 0.3 ? [`個別株の最大の1銘柄が${pc(sn.topW, 0)}と偏っている`] : [])], risks: [`リスク ${d.risk}/5。市場全体が下がると基準価額も下がる`, '短い期間では元本を下回ることがある'] });
    } else if (pid === 'income' && budget >= 10_000 && sn.dividendW < 0.4) {
      const d = fundOf('dividend');
      if (d && g.funds.fund(d.id)) out.push({ kind: 'toDividend', t: 'fund', cid: d.id, qty: Math.floor(budget / 1000) * 1000, horizon: 240, prio: 1, conf: conf(2), reasons: [`余っている現金 ${man(surplus)}。配当を出す資産の割合は${pc(sn.dividendW, 0)}`, `${d.short || d.name}（信託報酬 年${d.fee}%）は配当を出す企業に分散して投資する`, `いまの配当の予想は月 ${man(sn.div.monthly)}`], risks: [`リスク ${d.risk}/5。分配金は減ることがある`, '高配当株は景気の悪化で株価も配当も下がりやすい'] });
    } else if (budget >= 10_000) {
      const held = new Set(sn.pos.map((p) => p.c.id));
      const tr = new Map(sn.sectorTrend.map((x) => [x.id, x.m20]));
      for (const r of pickStocks({ g, sn, P }, 6)) {
        if (held.has(r.co.id)) continue;
        const q = g.maxBuyQty(r.co.id, budget);
        if (q <= 0) continue;
        const m = divMetrics(r.co, g.fxOf(r.co));
        out.push({ kind: 'buy', t: 'stock', cid: r.co.id, qty: q, horizon: pid === 'trend' ? 60 : 240, prio: 1, conf: conf(1 + (r.co.health >= 4 ? 1 : 0) + ((tr.get(r.co.sector) ?? 0) > 0 ? 1 : 0), r.co.risk >= 4 ? 1 : 0),
          reasons: [r.reason, `${SECTOR_MAP[r.co.sector].name}・PER ${m.per !== null ? `${m.per.toFixed(1)}倍` : '—'}・配当利回り ${pc(m.yld)}`, `余っている現金 ${man(surplus)} のうち ${man(budget)} まで。買ったあとも保有比率は${pc((q * r.co.price) / Math.max(1, base + q * r.co.price), 0)}`], risks: [r.risk, '株価は下がることがある。値上がりを約束するものではない'] });
        break;
      }
    }
  }
  return out.sort((a, b) => b.prio - a.prio || b.conf - a.conf);
}

function priceOf(g: Game, p: Pick<Proposal, 't' | 'cid'>): number | null {
  if (p.t === 'fund') return g.funds.fund(p.cid) ? g.funds.navNow(p.cid) : null;
  const c = g.company(p.cid);
  return c && c.status !== 'delisted' ? c.price : null;
}
const idxNow = (g: Game) => { const h = g.s.indexHistory; return h.length ? h[h.length - 1].v : 0; };

/** 提案を記録する（同じ銘柄・同じ向きの提案は一定期間は出さない） */
export function record(g: Game, tp: TradeState, pid: PersonaId, d: Draft, shadow: boolean, nextId: () => number): Proposal | null {
  const side = PROP_KIND[d.kind].side, key = `${pid}:${d.cid}:${side}`, day = g.day;
  if (tp.cd[key] !== undefined && day - tp.cd[key] < COOLDOWN) return null;
  if (tp.props.some((p) => p.persona === pid && p.cid === d.cid && (isOpen(p) || (p.side === side && day - p.d < COOLDOWN)))) return null;
  const px0 = r3(priceOf(g, d) ?? 0);
  if (!px0 || !(d.qty > 0)) return null;
  const c = d.t === 'stock' ? g.company(d.cid)! : null, f = d.t === 'fund' ? FUND_MAP[d.cid as FundId] : null;
  const h = c ? g.s.holdings[c.id] : null;
  const p: Proposal = {
    id: nextId(), persona: pid, ...(shadow ? { shadow: true } : {}), kind: d.kind, side, t: d.t, cid: d.cid, name: c ? c.name : f!.short || f!.name, tk: c ? c.ticker : f!.ticker,
    d: day, tick: g.s.tick, px0, idx0: r3(idxNow(g)), qty: d.qty, amt: Math.round(d.t === 'fund' ? d.qty : d.qty * px0), held0: h?.shares ?? 0, avg0: h && h.shares > 0 ? r3(h.cost / h.shares) : 0, pl0: h && h.shares > 0 ? Math.round(h.shares * px0 - h.cost) : 0,
    horizon: d.horizon, expire: day + (d.prio === 3 ? 5 : 10), prio: d.prio, conf: d.conf, reasons: d.reasons.slice(0, 5), risks: d.risks.slice(0, 3), ...(d.alts ? { alts: d.alts } : {}),
    status: shadow ? 'seen' : 'new', sd: day, exec: [], ev: {}, div: 0,
  };
  tp.cd[key] = day;
  tp.props.unshift(p);
  // 古いものから消す（評価が終わったものだけ。成績の良し悪しでは選ばない）
  if (tp.props.length > MAX_PROPS) { for (let i = tp.props.length - 1; i >= 0 && tp.props.length > MAX_PROPS; i--) if (evalDone(tp.props[i]) && !isOpen(tp.props[i])) tp.props.splice(i, 1); }
  return p;
}

/** v25：チャットの相談から出た提案を記録する。同じ銘柄・同じ向きの受付中の提案があればそれを返す（同じ提案を増やさない）。
 *  記録の形・追跡・成績の計算は担当者の提案と同じ（利益が出ても損失が出ても同じ基準で残る） */
export const MAX_CHAT_OPEN = 8;
export function recordChat(g: Game, tp: TradeState, pid: PersonaId, d: { t: 'stock' | 'fund'; cid: string; side: 'buy' | 'sell'; qty: number; reasons: string[]; risks: string[]; horizon?: number }, nextId: () => number): Proposal | null {
  const ex = tp.props.find((p) => p.src === 'chat' && p.cid === d.cid && p.side === d.side && isOpen(p) && p.status !== 'partial');
  if (ex) return ex;
  if (tp.props.filter((p) => p.src === 'chat' && isOpen(p)).length >= MAX_CHAT_OPEN) return null;
  const day = g.day, px0 = r3(priceOf(g, d) ?? 0);
  if (!px0 || !(d.qty > 0)) return null;
  const c = d.t === 'stock' ? g.company(d.cid) : null, f = d.t === 'fund' ? FUND_MAP[d.cid as FundId] : null;
  if (!c && !f) return null;
  const h = c ? g.s.holdings[c.id] : null, held = h?.shares ?? 0;
  const pl0 = h && held > 0 ? Math.round(held * px0 - h.cost) : 0;
  const kind: PropKind = d.side === 'buy' ? (held > 0 ? 'add' : 'buy') : pl0 < 0 ? 'stoploss' : d.qty >= held ? 'sellall' : pl0 > 0 ? 'takeprofit' : 'trim';
  const p: Proposal = {
    id: nextId(), persona: pid, src: 'chat', kind, side: d.side, t: d.t, cid: d.cid, name: c ? c.name : f!.short || f!.name, tk: c ? c.ticker : f!.ticker,
    d: day, tick: g.s.tick, px0, idx0: r3(idxNow(g)), qty: d.qty, amt: Math.round(d.t === 'fund' ? d.qty : d.qty * px0), held0: held, avg0: h && held > 0 ? r3(h.cost / held) : 0, pl0,
    horizon: d.horizon ?? 240, expire: day + 10, prio: 2, conf: 50, reasons: d.reasons.slice(0, 5), risks: d.risks.slice(0, 3), status: 'new', sd: day, exec: [], ev: {}, div: 0,
  };
  tp.props.unshift(p);
  if (tp.props.length > MAX_PROPS) { for (let i = tp.props.length - 1; i >= 0 && tp.props.length > MAX_PROPS; i--) if (evalDone(tp.props[i]) && !isOpen(tp.props[i])) tp.props.splice(i, 1); }
  return p;
}

/** 「従った場合 − 従わなかった場合」（円）。同じ開始資金・同じ手数料の条件で、売った資金は現金のまま持つと仮定する */
export function diffAt(g: Game, p: Proposal, px: number): number {
  if (p.t === 'fund') return (p.amt / p.px0) * (px - p.px0);
  const fee = g.feeFor(p.qty * p.px0);
  if (p.side === 'buy') return p.qty * (px - p.px0) + p.qty * p.div - fee;
  if (p.side === 'sell') return p.qty * (p.px0 - px) - p.qty * p.div - fee;
  return p.qty * (px - p.px0) + p.qty * p.div + fee; // 継続保有：売らずに持った場合 − 提案時に売った場合
}

/** 1日1回：期限切れ・撤回・評価の更新 */
export function stepProps(g: Game, tp: TradeState, sn: Snap) {
  const day = g.day, idx = idxNow(g);
  for (const p of tp.props) {
    const px = p.end ?? priceOf(g, p);
    if (px === null) { // 上場廃止：最後の価格で追跡を終える
      const info = g.delistedInfo(p.cid);
      p.end = info ? info.price : 0;
      if (isOpen(p)) { p.status = p.status === 'partial' ? 'partial' : 'withdrawn'; p.sd = day; p.note = '上場廃止のため'; }
    }
    const cur = p.end ?? px ?? 0;
    if (isOpen(p) && p.status !== 'partial') {
      const mv = cur / p.px0 - 1;
      const sg = p.t === 'stock' && g.company(p.cid) ? signals(g, sn, g.company(p.cid)!, tp) : null;
      let why = '';
      if (p.side === 'buy' && mv >= 0.12) why = `提案後に株価が ${spc(mv)} 上がり、提案時の価格では買えなくなったため`;
      else if (p.side === 'buy' && sg && sg.F >= 2) why = `提案後に悪材料（${sg.fNotes[0]}）が出たため`;
      else if (p.side === 'buy' && p.t === 'stock' && g.company(p.cid)?.action) why = '買収・統合の手続きが始まったため';
      else if ((p.kind === 'stoploss' || p.kind === 'raiseCash') && mv >= 0.12 && sg && sg.F === 0) why = `提案後に株価が ${spc(mv)} 戻り、売る理由が弱まったため`;
      else if (p.kind === 'takeprofit' && mv <= -0.12) why = `提案後に株価が ${spc(mv)} 下がり、利益確定の前提が変わったため`;
      else if (p.side !== 'buy' && p.t === 'stock' && !(g.s.holdings[p.cid]?.shares > 0)) why = 'すでに保有していないため';
      if (why) { p.status = 'withdrawn'; p.sd = day; p.note = why; }
      else if (day > p.expire) { p.status = 'expired'; p.sd = day; }
    } else if (p.status === 'partial' && !p.closed && day > p.expire) p.closed = true; // 一部採用のまま期限を過ぎたら受付を終える（記録は一部採用のまま）
    for (const [n] of EVAL_DAYS) {
      const k = String(n);
      if (p.ev[k] === undefined && day >= p.d + n) p.ev[k] = { px: r3(cur), diff: Math.round(diffAt(g, p, cur)), idx: r3(idx) } as PropEval;
    }
  }
  for (const k of Object.keys(tp.cd)) if (day - tp.cd[k] > 60) delete tp.cd[k];
  for (const k of Object.keys(tp.flags)) { const f = tp.flags[k]; if (Math.max(f.cut ?? -999, f.earn ?? -999) < day - 120) delete tp.flags[k]; }
}

// ===== 実際の取引の追跡（平均取得単価の方式に合わせ、売却は保有株に対する割合で按分する） =====
const realOf = (tp: TradeState, p: PersonaId): TradeReal => (tp.real[p] ??= { buy: 0, sell: 0, fee: 0, realized: 0, div: 0 });
const pushPl = (tp: TradeState, d: number, p: PersonaId, v: number, cid: string, k: 'r' | 'd') => { if (!v) return; tp.pl.push({ d, p, v: Math.round(v), cid, k }); if (tp.pl.length > 600) tp.pl.splice(0, tp.pl.length - 600); };
/** 株を売ったとき（どの画面からでも）：提案で買った分の割合だけ、実現損益を担当者の成績に入れる */
export function onSell(tp: TradeState, day: number, cid: string, qty: number, sharesBefore: number, realized: number) {
  const lot = tp.lots[cid];
  if (!lot || !(sharesBefore > 0)) return;
  const frac = Math.min(1, qty / sharesBefore);
  for (const pid of Object.keys(lot) as PersonaId[]) {
    const own = lot[pid] ?? 0;
    if (!(own > 0)) continue;
    const part = realized * (own / sharesBefore);
    const r = realOf(tp, pid); r.realized = Math.round(r.realized + part);
    pushPl(tp, day, pid, part, cid, 'r');
    lot[pid] = r3(own * (1 - frac));
    if (lot[pid]! < 1e-6) delete lot[pid];
  }
  if (!Object.keys(lot).length) delete tp.lots[cid];
}
export function onExDiv(tp: TradeState, day: number, cid: string, per: number) {
  for (const p of tp.props) if (p.t === 'stock' && p.cid === cid && !evalDone(p)) p.div = r3(p.div + per);
  const lot = tp.lots[cid];
  if (lot) for (const pid of Object.keys(lot) as PersonaId[]) { const v = Math.round((lot[pid] ?? 0) * per); realOf(tp, pid).div += v; pushPl(tp, day, pid, v, cid, 'd'); }
}
export function onSplit(tp: TradeState, cid: string, n: number) {
  for (const p of tp.props) if (p.t === 'stock' && p.cid === cid) {
    p.px0 /= n; p.qty *= n; p.held0 *= n; p.avg0 /= n; p.div /= n; if (p.end !== undefined) p.end /= n;
    for (const e of Object.values(p.ev)) e.px /= n;
    for (const x of p.exec) { x.qty *= n; x.px /= n; }
  }
  const lot = tp.lots[cid];
  if (lot) for (const k of Object.keys(lot) as PersonaId[]) lot[k] = (lot[k] ?? 0) * n;
}

// ===== 注文の見積もりと実行 =====
export interface Preview { ok: boolean; error?: string; qty: number; price: number; gross: number; fee: number; total: number; cashAfter: number; realized: number | null; held: number; heldAfter: number; wBefore: number; wAfter: number; max: number }
export function preview(g: Game, p: Proposal, qty: number): Preview {
  const s = g.s, z = { ok: false, qty, price: 0, gross: 0, fee: 0, total: 0, cashAfter: s.cash, realized: null, held: 0, heldAfter: 0, wBefore: 0, wAfter: 0, max: 0 };
  const base = g.stockValue() + g.funds.assets();
  if (p.t === 'fund') {
    const nav = g.funds.fund(p.cid) ? g.funds.navNow(p.cid) : 0, a = Math.floor(qty), held = g.funds.holdingValue(p.cid);
    const r = { ...z, price: nav, gross: a, total: a, cashAfter: s.cash - a, held, heldAfter: held + a, wBefore: base > 0 ? held / base : 0, wAfter: (held + a) / Math.max(1, base + a), max: Math.floor(s.cash) };
    if (!(nav > 0)) return { ...r, error: 'このファンドは取引できません' };
    if (!(a >= 100)) return { ...r, error: '100円以上で指定してください' };
    if (a > s.cash) return { ...r, error: '現金が不足しています' };
    return { ...r, ok: true };
  }
  const c = g.company(p.cid), side = p.side === 'buy' ? 'buy' : 'sell';
  if (!c || c.status === 'delisted') return { ...z, error: 'この銘柄は取引できません' };
  const h = s.holdings[c.id], held = h?.shares ?? 0, lim = g.limits(c.id);
  const max = side === 'buy' ? Math.min(g.maxBuyQty(c.id, s.cash), lim.buyable) : Math.min(g.availableShares(c.id), lim.sellable);
  const q = Number.isInteger(qty) && qty > 0 ? g.quote(c.id, side, qty) : null;
  if (!q) return { ...z, held, heldAfter: held, max, error: '株数は1株以上の整数で入力してください' };
  const realized = side === 'sell' && held > 0 ? q.total - (h!.cost / held) * qty : null;
  const dv = side === 'buy' ? q.gross : -q.gross, val = held * c.price;
  const r = { ...z, price: q.price, gross: q.gross, fee: q.fee, total: q.total, cashAfter: side === 'buy' ? s.cash - q.total : s.cash + q.total, realized, held, heldAfter: side === 'buy' ? held + qty : held - qty, wBefore: base > 0 ? val / base : 0, wAfter: Math.max(0, val + dv) / Math.max(1, base + dv), max };
  const bad = g.checkQty(c, side, qty);
  if (bad) return { ...r, error: bad };
  if (side === 'buy' && q.total > s.cash) return { ...r, error: '現金が不足しています' };
  if (side === 'sell' && qty > g.availableShares(c.id)) return { ...r, error: '保有株数が不足しています' };
  return { ...r, ok: true };
}

/** 提案に沿って注文する。既存の売買処理を呼ぶだけで、確定の直前に価格・資金・株数・取引できる状態を確かめ直す */
export function execute(g: Game, tp: TradeState, p: Proposal, qty: number): { ok: true; px: number; qty: number } | { ok: false; error: string } {
  if (p.shadow) return { ok: false, error: '担当外のアドバイザーの参考提案は注文できません' };
  if (!isOpen(p)) return { ok: false, error: 'この提案は受付を終えています' };
  if (p.side === 'hold') return { ok: false, error: '継続保有の提案に注文はありません' };
  const pv = preview(g, p, qty);
  if (!pv.ok) return { ok: false, error: pv.error ?? '注文できません' };
  const day = g.day, tick = g.s.tick;
  if (p.t === 'fund') {
    const r = g.funds.buy(p.cid, Math.floor(qty));
    if (!r.ok) return { ok: false, error: r.error };
    p.exec.push({ d: day, tick, qty: Math.floor(qty), px: r3(r.nav), fee: 0, amt: Math.floor(qty) });
    realOf(tp, p.persona).buy += Math.floor(qty);
  } else {
    const side = p.side === 'buy' ? 'buy' : 'sell';
    const before = g.s.trades[0]?.id;
    const r = g.marketOrder(p.cid, side, qty);
    if (!r.ok) return { ok: false, error: r.error ?? '注文できません' };
    const t = g.s.trades[0];
    if (!t || t.id === before) return { ok: false, error: '約定を確認できませんでした' };
    p.exec.push({ d: day, tick, qty: t.qty, px: r3(t.price), fee: t.fee, amt: Math.round(t.price * t.qty), ...(t.realized !== undefined ? { realized: Math.round(t.realized) } : {}) });
    const rr = realOf(tp, p.persona); rr.fee += t.fee;
    if (side === 'buy') { rr.buy += Math.round(t.price * t.qty + t.fee); const lot = (tp.lots[p.cid] ??= {}); lot[p.persona] = (lot[p.persona] ?? 0) + t.qty; }
    else rr.sell += Math.round(t.price * t.qty - t.fee);
  }
  const done = p.exec.reduce((a, x) => a + x.qty, 0);
  p.status = done >= p.qty * 0.999 ? 'adopted' : 'partial';
  p.sd = day;
  return { ok: true, px: p.exec[p.exec.length - 1].px, qty: p.exec[p.exec.length - 1].qty };
}

// ===== 成績 =====
export interface Perf {
  persona: PersonaId | null; total: number; buy: number; sell: number; stop: number; take: number; hold: number;
  decided: number; adopted: number; adoptRate: number | null;
  evaluated: number; wins: number; winRate: number | null;
  /** 仮想の比較（評価期間 EVAL_MAIN 日） */
  hypo: number; avoided: number; missed: number; buyGain: number; best: number; worst: number; maxDd: number;
  /** 買い提案の平均騰落率と、同じ期間の市場指数 */
  buyRet: number | null; idxRet: number | null;
  /** 実際の取引 */
  real: TradeReal & { unrealized: number; roi: number | null };
}
export function perfOf(g: Game, tp: TradeState, persona: PersonaId | null, from = -1e9): Perf {
  const ps = tp.props.filter((p) => (persona === null || p.persona === persona) && p.d >= from).sort((a, b) => a.d - b.d || a.id - b.id);
  const k = String(EVAL_MAIN);
  const r: Perf = { persona, total: ps.length, buy: 0, sell: 0, stop: 0, take: 0, hold: 0, decided: 0, adopted: 0, adoptRate: null, evaluated: 0, wins: 0, winRate: null, hypo: 0, avoided: 0, missed: 0, buyGain: 0, best: 0, worst: 0, maxDd: 0, buyRet: null, idxRet: null, real: { buy: 0, sell: 0, fee: 0, realized: 0, div: 0, unrealized: 0, roi: null } };
  let cum = 0, peak = 0, br = 0, ir = 0, bn = 0;
  const seen = new Map<string, number>();
  for (const p of ps) {
    if (p.side === 'buy') r.buy++; else if (p.side === 'sell') r.sell++; else r.hold++;
    if (p.kind === 'stoploss') r.stop++; if (p.kind === 'takeprofit') r.take++;
    if (!p.shadow && !isOpen(p) || p.status === 'partial') { if (p.side !== 'hold') { r.decided++; if (p.status === 'adopted' || p.status === 'partial') r.adopted++; } }
    const e = p.ev[k];
    if (!e) continue; // 評価期間に達していない提案は集計しない
    // 全員の合計では、同じ銘柄・同じ向きの提案が評価期間内に重なったら最初の1件だけを数える（回避損失などの二重計上を防ぐ）
    if (persona === null) { const dk = `${p.cid}:${p.side}`, last = seen.get(dk); if (last !== undefined && p.d - last < EVAL_MAIN) continue; seen.set(dk, p.d); }
    r.evaluated++; if (e.diff > 0) r.wins++;
    r.hypo += e.diff; cum += e.diff; peak = Math.max(peak, cum); r.maxDd = Math.max(r.maxDd, peak - cum);
    r.best = Math.max(r.best, e.diff); r.worst = Math.min(r.worst, e.diff);
    if (p.side === 'sell') { if (e.diff >= 0) r.avoided += e.diff; else r.missed += e.diff; }
    if (p.side === 'buy') { r.buyGain += e.diff; br += e.px / p.px0 - 1; ir += p.idx0 > 0 ? e.idx / p.idx0 - 1 : 0; bn++; }
  }
  r.adoptRate = r.decided ? r.adopted / r.decided : null;
  r.winRate = r.evaluated ? r.wins / r.evaluated : null;
  if (bn) { r.buyRet = br / bn; r.idxRet = ir / bn; }
  for (const pid of (persona ? [persona] : PERSONAS.map((x) => x.id))) {
    const x = tp.real[pid];
    if (x && from < -1e8) { r.real.buy += x.buy; r.real.sell += x.sell; r.real.fee += x.fee; r.real.realized += x.realized; r.real.div += x.div; }
    for (const [cid, lot] of Object.entries(tp.lots)) { const own = lot[pid] ?? 0, c = g.company(cid), h = g.s.holdings[cid]; if (own > 0 && c && h && h.shares > 0) r.real.unrealized += own * (c.price - h.cost / h.shares); }
  }
  if (from > -1e8) for (const x of tp.pl) if (x.d >= from && (persona === null || x.p === persona)) { if (x.k === 'r') r.real.realized += x.v; else r.real.div += x.v; }
  r.real.roi = r.real.buy > 0 ? (r.real.realized + r.real.div + r.real.unrealized) / r.real.buy : null;
  return r;
}
