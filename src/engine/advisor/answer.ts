// 回答の組み立て：結論 → 現在の状況 → 判断した理由 → 具体的な改善策 → 期待できる効果 → 注意点とリスク → 関連画面
// 数値と判断の根拠は takeSnap / health / findings の結果だけを使う（言い回しを変えても数値は変わらない）。
import type { Game } from '../game';
import type { Company } from '../types';
import { SECTOR_MAP } from '../data';
import { SKILL_MAP } from '../career/skills';
import { divMetrics } from '../dividends';
import { newsImpact } from '../newsImpact';
import { FUND_DEFS, type FundDef } from '../funds/defs';
import { periodReturn } from '../funds/analytics';
import type { Answer, AnsLink, AnsSection, AnsTable, Finding, PersonaId, TierId } from './types';
import { AI_ADVISOR, PERSONAS, PERSONA_MAP, TIER_MAP, tierRank, type PersonaDef } from './defs';
import { bankRisk, findings, health, man, months, pc, prioritize, spc, yen, type BankRisk, type Health } from './analyze';
import { clamp, takeSnap, type Snap } from './snapshot';
import { SUGGEST, type IntentId, type Parsed } from './intent';
import { BASE_RET, OPT_ADD, PES_SUB, PROJ_MARKS, defaultInput, goalStatus, project } from './project';
import { allStockRows, type StockRow } from '../lco/view';
import { lcoDef, SUB_MAP } from '../lco/catalog';
import { lcoFin } from '../lco/sim';
import { WORLD_MAP } from '../wx/world/registry';

export interface Ctx { g: Game; sn: Snap; h: Health; risk: BankRisk; fs: Finding[]; P: PersonaDef; tier: TierId; rank: number; seq: number; p: Parsed }

/** 意図ごとに必要な契約ランク（基本的な警告と点検は無料） */
export const INTENT_TIER: Record<IntentId, TierId> = {
  todo: 'free', safe: 'free', bankrupt: 'free', rich: 'free', debt: 'free', cost: 'free', contract: 'free', help: 'free', greet: 'free', unknown: 'free', goal: 'free', casino: 'free', economy: 'free',
  picks: 'standard', lstock: 'standard', whyfall: 'standard', policy: 'standard', job: 'standard', skill: 'standard', divlife: 'standard', stock: 'standard', second: 'standard',
  future: 'senior', news: 'senior', compare: 'senior', report: 'private', stress: 'private',
};
/** 優先行動を何件まで示すか */
export const ACTIONS_BY_RANK = [1, 3, 5, 5];

const pick = <T,>(seq: number, arr: T[]): T => arr[((seq % arr.length) + arr.length) % arr.length];
const sec = (h: string, lines: (string | false | null | undefined)[]): AnsSection => ({ h, lines: lines.filter(Boolean) as string[] });
const L = (label: string, path: string): AnsLink => ({ label, path });
const H = { now: '現在の状況', why: '判断した理由', fix: '具体的な改善策', eff: '期待できる効果', risk: '注意点とリスク' };

export function makeCtx(g: Game, persona: PersonaId, tier: TierId, seq: number, p: Parsed): Ctx {
  const sn = takeSnap(g);
  return { g, sn, h: health(sn), risk: bankRisk(sn), fs: prioritize(findings(sn), persona), P: PERSONA_MAP[persona], tier, rank: tierRank(tier), seq, p };
}
function out(c: Ctx, head: string, sections: AnsSection[], links: AnsLink[], chips: string[], extra: Partial<Answer> = {}): Answer {
  return { intent: c.p.intent, persona: c.P.id, tier: c.tier, lead: pick(c.seq, c.P.voice.open), head, sections: sections.filter((s) => s.lines.length), links, chips, note: pick(c.seq + 1, c.P.voice.close), ...extra };
}
const cashLine = (sn: Snap) => `純資産 ${man(sn.total)}（現金 ${man(sn.cash)}・株式 ${man(sn.stock)}・投資信託 ${man(sn.fund)}${sn.safe > 0 ? `・国債/金 ${man(sn.safe)}` : ''}${sn.estate > 0 ? `・不動産 ${man(sn.estate)}` : ''}${sn.biz > 0 ? `・店舗 ${man(sn.biz)}` : ''}${sn.debt > 0 ? `・負債 ${man(sn.debt)}` : ''}）`;
const flowLine = (sn: Snap) => `毎月の収入 ${man(sn.income.total)}・支出 ${man(sn.expense.total)}・差し引き ${sn.saving >= 0 ? '+' : ''}${man(sn.saving)}${sn.savingRate !== null && sn.savingRate > -1 ? `（貯蓄率 ${pc(sn.savingRate, 0)}）` : ''}`;
const mixLine = (c: Ctx) => { const m = c.P.mix; return `${c.P.name}の目安配分：現金${m.cash}%・インデックス${m.index}%・高配当${m.dividend}%・成長株${m.growth}%・債券${m.bond}%（考え方の一例です）`; };

function locked(c: Ctx, need: TierId, what: string): Answer {
  const basic = c.fs.filter((f) => f.basic).slice(0, 1);
  return out(c, `${what}は「${TIER_MAP[need].name}」以上の契約でお答えできます。`, [
    sec(H.now, [`いまの契約は「${TIER_MAP[c.tier].name}」です。`, `資産健全度は ${c.h.score}点（${c.h.label}）、資金が尽きるおそれは「${c.risk.label}」です。`]),
    sec('無料でお伝えできる警告', basic.map((f) => `${f.title}：${f.why}`)),
  ], [L('契約を確認する', '/advisor/contract')], ['今何をするべき？', '今の資産状況は安全？'], { locked: need });
}

// ---------- 個別の回答 ----------
function aTodo(c: Ctx): Answer {
  const n = ACTIONS_BY_RANK[c.rank];
  const top = c.fs.slice(0, n);
  if (!top.length) {
    return out(c, pick(c.seq, ['いま急いで直すべき点は見当たりません。今の形を続けてください。', '大きな問題はありません。現状維持で大丈夫です。']), [
      sec(H.now, [cashLine(c.sn), flowLine(c.sn), `資産健全度 ${c.h.score}点（${c.h.label}）`]),
      sec(H.fix, [c.sn.plans ? '積立を続け、年に1回だけ配分を見直してください' : '目標を設定すると、次の一手を具体的に示せます']),
      sec(H.risk, ['相場や景気は変わります。月に一度は点検してください']),
    ], [L('目標を設定', '/advisor/goals')], ['10年後にはいくら貯まる？', '今の投資方針に問題はある？']);
  }
  const f = top[0];
  return out(c, pick(c.seq, [`いちばん先にやることは「${f.title}」への対応です。`, `最優先は「${f.title}」の解消です。`, `まず「${f.title}」から手をつけましょう。`]), [
    sec(H.now, [cashLine(c.sn), flowLine(c.sn)]),
    sec(H.why, top.map((x, i) => `${i + 1}. ${x.title}：${x.why}`)),
    sec(H.fix, top.map((x, i) => `${i + 1}. ${x.fix}`)),
    sec(H.eff, top.map((x, i) => `${i + 1}. ${x.effect}`)),
    sec(H.risk, [c.fs.length > n ? `ほかに${c.fs.length - n}件の指摘があります（上位の契約で表示）` : null, '優先順位は担当アドバイザーの考え方で変わります。数字は同じです']),
  ], top.map((x) => x.link).filter(Boolean).slice(0, 3) as AnsLink[], ['今の資産状況は安全？', c.rank >= 1 ? 'セカンドオピニオンを聞きたい' : '破産する可能性はある？']);
}
function aSafe(c: Ctx): Answer {
  const { h, sn } = c;
  const weak = [...h.parts].sort((a, b) => a.got / a.max - b.got / b.max).slice(0, 2);
  return out(c, `資産健全度は ${h.score}点（${h.grade}・${h.label}）です。${h.score >= 70 ? '大きな不安はありません。' : h.score >= 55 ? 'いくつか直したい点があります。' : '早めの立て直しが必要です。'}`, [
    sec(H.now, [cashLine(sn), flowLine(sn), sn.fundMonths !== null ? `現金は支出（生活費の目安＋ローン返済）の約${months(sn.fundMonths)}分` : null]),
    sec(H.why, c.rank >= 1 ? h.parts.map((p) => `${p.name} ${p.got}/${p.max}点：${p.note}`) : [`弱い項目：${weak.map((p) => `${p.name}（${p.got}/${p.max}点）`).join('・')}`, '項目ごとの内訳は一般アドバイザー以上で表示します']),
    sec(H.fix, c.fs.slice(0, ACTIONS_BY_RANK[c.rank]).map((f) => f.fix)),
    sec(H.risk, [`資金が尽きるおそれ：${c.risk.label}${c.risk.reasons[0] ? `（${c.risk.reasons[0]}）` : ''}`]),
  ], [L('資産の内訳を見る', '/advisor')], ['今何をするべき？', '破産する可能性はある？'], { score: h.score });
}
function aBankrupt(c: Ctx): Answer {
  const { sn, risk } = c;
  const head = risk.level === 2 ? '破産のおそれが高い状態です。すぐに手を打つ必要があります。' : risk.level === 1 ? 'すぐに破産する状態ではありませんが、注意が必要です。' : 'いまの状態が続くかぎり、破産のおそれは低いです。';
  return out(c, head, [
    sec(H.now, [cashLine(sn), flowLine(sn), sn.runway !== null ? `この赤字が続くと、現金は約${months(sn.runway)}で尽きます` : '毎月の収支は黒字で、現金は減っていません', sn.debt > 0 ? `負債 ${man(sn.debt)}（資産の${pc(sn.debtRatio, 0)}）・毎月の返済 ${man(sn.expense.loan)}` : null]),
    sec(H.why, risk.reasons.length ? risk.reasons : ['純資産がプラスで、支払いに困る要因が見当たりません']),
    sec(H.fix, c.fs.filter((f) => f.cat === 'cash' || f.cat === 'debt' || f.cat === 'casino' || f.id === 'nojob').slice(0, 3).map((f) => f.fix)),
    sec(H.risk, ['この判定は今の収支と資産からの計算です。株価の急落・失業・大きな賭けで状況は変わります', 'このゲームでは純資産がほぼ0円になると破産です']),
  ], [L('取引履歴で収支を見る', '/history')], ['今何をするべき？', '生活費を見直したい']);
}
function aRich(c: Ctx): Answer {
  const { sn } = c;
  const small = sn.total < 5_000_000;
  const raise = sn.ready[0] ? sn.ready[0].pay - (sn.job?.pay ?? 0) : 0;
  const inp = defaultInput(sn, 10), p10 = project(inp)[120];
  const head = sn.saving <= 0 ? 'まず毎月の収支を黒字にすることが出発点です。黒字がないと資産は増えません。' : small ? '今の資産規模では、投資の利回りより「収入を増やして黒字を大きくする」ほうが効きます。' : '黒字を保ちながら、分散した投資を長く続けることが近道です。';
  return out(c, head, [
    sec(H.now, [cashLine(sn), flowLine(sn)]),
    sec(H.why, [
      `資産が ${man(sn.total)} のとき、年${BASE_RET}%で増える額は年 ${man(sn.total * BASE_RET / 100)}。一方、毎月の黒字は年 ${man(sn.saving * 12)} です`,
      raise > 0 ? `応募できる求人に移ると、月 ${man(raise)}（年 ${man(raise * 12)}）の増収になります` : null,
      c.rank >= 2 ? `今の収支を10年続けると、標準シナリオで約 ${man(p10.base)}（楽観 ${man(p10.opt)}・悲観 ${man(p10.pes)}）の試算です` : null,
    ]),
    sec(H.fix, ['1. 収支を黒字にし、生活費の3〜6か月分の現金を確保する', small ? '2. スキルを伸ばして給与の高い職に移る（資産が小さいうちはこれが最も効きます）' : '2. 黒字を毎月自動で積み立てる', '3. 1つの銘柄・業種に偏らず、広く分散して長く持つ', '4. 娯楽に使う額は上限を決める（賭けは資産を増やす手段にはなりません）']),
    sec(H.eff, [c.rank >= 1 ? mixLine(c) : null]),
    sec(H.risk, ['必ず増える方法はありません。試算は前提を置いた計算で、結果を保証しません']),
  ], [L('将来の試算', '/advisor/plan'), L('求人を見る', '/career/jobs'), L('積立を設定', '/funds/plans')], ['10年後にはいくら貯まる？', '次はどの職業に就くべき？', '投資戦略を比較して']);
}

/** 銘柄の候補（いま上場していて公開されている指標だけで選ぶ。値上がりを保証しない） */
export function pickStocks(c: Pick<Ctx, 'g' | 'sn' | 'P'>, n = 4): { co: Company; reason: string; risk: string; yld: number; per: number | null }[] {
  const { g, sn, P } = c;
  const held = new Map(sn.pos.map((p) => [p.c.id, p.w]));
  const heldSec = new Set(sn.sectorW.filter((x) => x.w > 0.2).map((x) => x.id));
  const tr = new Map(sn.sectorTrend.map((x) => [x.id, x.m20]));
  const rows: { co: Company; sc: number; m: ReturnType<typeof divMetrics> }[] = [];
  let r20: Map<string, number> | undefined;
  for (const co of g.s.companies) {
    if (co.status !== 'listed' || co.action || !(co.price > 0) || (held.get(co.id) ?? 0) > 0.2) continue;
    if (sn.cash >= 10_000 && co.price > sn.cash * 0.5) continue;
    const m = divMetrics(co, g.fxOf(co));
    const y = m.yld * 100, gr = co.growth * 100, base = co.health * 1.2 - co.risk + Math.min(gr, 25) * 0.1 + y * 0.4 + (co.margin < 0 ? -3 : 0) + (!co.cty || co.cty === 'mizuho' ? 0.5 : 0);
    let sc = base;
    if (P.id === 'stable') sc = co.health * 2 - co.risk * 2 - co.vol * 120 + y * 0.5 + (m.per !== null && m.per < 20 ? 1 : 0);
    else if (P.id === 'growth') sc = gr * 0.6 + co.margin * 12 + ((tr.get(co.sector) ?? 0) > 0 ? 1 : 0) - (m.per !== null && m.per > 60 ? 2 : 0) + co.health * 0.3;
    else if (P.id === 'income') sc = m.yld >= 0.03 && m.safety >= 50 ? y * 1.2 + m.safety / 20 + (co.dv?.streak ?? 0) * 0.1 : -99;
    else if (P.id === 'risk') sc = co.health * 2 - co.risk * 2 - co.vol * 140 + (heldSec.has(co.sector) ? -2 : 2);
    else if (P.id === 'macro') sc = (tr.get(co.sector) ?? 0) * 40 + co.health + y * 0.2;
    else if (P.id === 'contra' || P.id === 'trend') {
      const k = co.candles, b = k.length > 20 ? k[k.length - 21].c : 0, m20 = b > 0 ? co.price / b - 1 : 0;
      // 逆張り：大きく下げたが中身（成長・利益・財務）が崩れていない銘柄。トレンド：上がっている銘柄と業種
      sc = P.id === 'contra' ? (m20 <= -0.08 && co.health >= 4 && co.growth >= 0 && co.margin > 0 ? -m20 * 40 + co.health : -99) : (m20 > 0.03 ? m20 * 40 + (tr.get(co.sector) ?? 0) * 30 + co.health * 0.5 : -99);
      if (sc > -50) (r20 ??= new Map()).set(co.id, m20);
    }
    if (heldSec.has(co.sector)) sc -= 1;
    rows.push({ co, sc, m });
  }
  rows.sort((a, b) => b.sc - a.sc || a.co.id.localeCompare(b.co.id));
  const outRows: ReturnType<typeof pickStocks> = [], used = new Set<string>();
  for (const r of rows) {
    if (r.sc <= -50 || used.has(r.co.sector)) continue;
    used.add(r.co.sector);
    const { co, m } = r;
    const why: string[] = [];
    if (P.id === 'income' || m.yld >= 0.035) why.push(`配当利回り ${pc(m.yld)}・配当の安全性スコア（推定）${Math.round(m.safety)}`);
    if (P.id === 'growth' || co.growth >= 0.08) why.push(`売上成長率 年${pc(co.growth, 0)}・営業利益率 ${pc(co.margin, 0)}`);
    if (P.id === 'stable' || P.id === 'risk' || co.health >= 4) why.push(`財務健全性 ${co.health}/5・日々の値動き 約${pc(co.vol)}`);
    if (P.id === 'macro') why.push(`${SECTOR_MAP[co.sector].name}は直近1か月で ${spc(tr.get(co.sector) ?? 0)}`);
    if (r20?.has(co.id)) why.unshift(P.id === 'contra' ? `1か月で ${spc(r20.get(co.id)!)} と大きく下げたが、売上成長 年${pc(co.growth, 0)}・財務健全性 ${co.health}/5 は保たれている` : `1か月で ${spc(r20.get(co.id)!)} と上昇の流れにある`);
    if (!heldSec.has(co.sector) && sn.pos.length) why.push('今の保有と違う業種で、分散になる');
    const rk: string[] = [`投資リスク ${co.risk}/5`];
    if (m.per !== null && m.per > 35) rk.push(`PER ${m.per.toFixed(1)}倍と割高で、期待が外れると下げが大きい`);
    if (m.per === null) rk.push('赤字のためPERは計算できません');
    if (co.cty && co.cty !== 'mizuho') rk.push('海外株のため為替でも評価額が動く');
    if (m.yld >= 0.05) rk.push('利回りが高い銘柄は減配で株価も下がりやすい');
    outRows.push({ co, reason: why.slice(0, 2).join('／') || `${SECTOR_MAP[co.sector].name}の中で財務と成長のバランスが良い`, risk: rk.slice(0, 2).join('／'), yld: m.yld, per: m.per });
    if (outRows.length >= n) break;
  }
  return outRows;
}
/** v20：標準銘柄からの候補（公開されている指標だけ。値上がりを保証しない） */
export function pickLco(c: Pick<Ctx, 'g' | 'sn' | 'P'>, n = 2): { r: StockRow; reason: string; risk: string }[] {
  const { g, sn, P } = c;
  const held = new Set(sn.pos.map((p) => p.c.sector));
  const rows = allStockRows(g.s, (co) => g.fxOf(co)).filter((r) => r.kind === 'l' && !r.distressed && r.price > 0 && (sn.cash < 10_000 || r.price * 100 <= sn.cash * 0.5));
  const score = (r: StockRow) => {
    const y = r.yld * 100, gr = r.g * 100, base = r.health * 1.2 + Math.min(gr, 25) * 0.1 + y * 0.4 + (r.m < 0 ? -3 : 0);
    if (P.id === 'stable' || P.id === 'risk') return r.health * 2 + (r.per !== null && r.per < 20 ? 1 : 0) + y * 0.3 - (r.arch === 'startup' || r.arch === 'turnaround' ? 5 : 0);
    if (P.id === 'growth') return r.m > 0 ? gr * 0.6 + r.m * 12 - (r.per !== null && r.per > 60 ? 2 : 0) + r.health : -99;
    if (P.id === 'income') return r.yld >= 0.03 && r.yld < 0.08 && r.health >= 3 ? y * 1.2 + r.health : -99;
    return base + (held.has(r.sector) ? -1 : 0);
  };
  const scored = rows.map((r) => ({ r, sc: score(r) })).filter((x) => x.sc > -50).sort((a, b) => b.sc - a.sc || a.r.id.localeCompare(b.r.id));
  const out: ReturnType<typeof pickLco> = [], used = new Set<string>();
  for (const { r } of scored) {
    if (used.has(r.subName)) continue;
    used.add(r.subName);
    const why: string[] = [];
    if (r.yld >= 0.03) why.push(`配当利回り ${pc(r.yld)}`);
    if (r.g >= 0.08) why.push(`売上成長率 年${pc(r.g, 0)}`);
    why.push(`財務の健全度（推定）${r.health}/5・${r.archName ?? ''}`);
    const rk = [`${r.subName}（${r.iso === 'JP' ? '国内' : '海外'}）の銘柄`];
    if (r.per === null) rk.push('赤字のためPERは計算できません');
    else if (r.per > 35) rk.push(`PER ${r.per.toFixed(1)}倍と割高`);
    if (r.iso !== 'JP') rk.push('海外株のため為替でも評価額が動く');
    out.push({ r, reason: why.slice(0, 2).join('／'), risk: rk.join('／') });
    if (out.length >= n) break;
  }
  return out;
}
/** v20：標準銘柄の分析 */
function aLStock(c: Ctx): Answer {
  const i = c.p.li ?? -1;
  const x = c.g.s.lco?.c.find((y) => y.i === i);
  const promoted = c.g.s.companies.find((y) => y.lidx === i);
  if (!x) return out(c, promoted ? `${promoted.name}は詳しい銘柄になっています。銘柄の画面で確認してください。` : 'この銘柄は上場していないようです。', [], promoted ? [L(`${promoted.ticker}を見る`, `/stock/${promoted.id}`)] : [], ['おすすめの株は？']);
  const d = lcoDef(i), f = lcoFin(x, d), sub = SUB_MAP[d.sub];
  const sw = c.sn.sectorW.find((w) => w.id === sub.sec)?.w ?? 0;
  const pros: string[] = [], cons: string[] = [];
  if (f.per !== null && f.per < 12) pros.push(`PER ${f.per.toFixed(1)}倍と利益に対して割安`);
  if (f.roe !== null && f.roe >= 0.12) pros.push(`ROE ${pc(f.roe, 0)}と資本の効率が高い`);
  if (f.yld >= 0.03) pros.push(`配当利回り ${pc(f.yld)}`);
  if (x.g >= 0.08) pros.push(`売上成長率 年${pc(x.g, 0)}`);
  if (f.health >= 4) pros.push(`財務の健全度（推定）${f.health}/5と高い`);
  if (f.per === null) cons.push('赤字のためPERは計算できません');
  else if (f.per > 40) cons.push(`PER ${f.per.toFixed(1)}倍と割高で、期待が外れると下げが大きい`);
  if (f.health <= 2) cons.push(`財務の健全度（推定）${f.health}/5・負債資本倍率 ${f.de.toFixed(1)}倍`);
  if (x.st === 1) cons.push('経営危機に指定されている');
  if (d.iso !== 'JP') cons.push('海外株のため為替でも評価額が動く');
  if (sw > 0.25) cons.push(`同じ業種（${SECTOR_MAP[sub.sec].name}）の保有がすでに${pc(sw, 0)}あり、偏りが増える`);
  return out(c, `${d.name}（${d.ticker}）は${WORLD_MAP[d.iso]?.name ?? d.iso}の${sub.name}の企業です。公開されている指標から見た点を挙げます。`, [
    sec(H.now, [`株価 ${yen(x.p)}・時価総額 ${man(f.cap)}・売上 ${man(x.rev)}・営業利益率 ${pc(x.m, 0)}`, `PER ${f.per !== null ? `${f.per.toFixed(1)}倍` : '―'}・PBR ${f.pbr !== null ? `${f.pbr.toFixed(2)}倍` : '―'}・ROE ${f.roe !== null ? pc(f.roe, 0) : '―'}・配当利回り ${f.yld > 0 ? pc(f.yld) : 'なし'}・格付け（推定）${f.rating}`]),
    sec('良い点', pros.length ? pros : ['目立つ強みは指標からは読み取れません']),
    sec(H.risk, [...cons, '分析は今の指標によるもので、値上がりを約束するものではありません']),
    sec(H.fix, ['買う場合は投資に回せる現金の1〜2割までにし、数回に分ける']),
  ], [L(`${d.ticker}を見る`, `/lstock/${i}`)], ['おすすめの株は？', '今の投資方針に問題はある？']);
}
function pickFunds(c: Ctx): { d: FundDef; nav: number; r1y: number | null }[] {
  const want: string[] = c.P.id === 'income' ? ['dividend', 'global'] : c.P.id === 'stable' || c.P.id === 'risk' ? ['balanced', 'bond', 'global'] : c.P.id === 'growth' ? ['global', 'tech'] : ['global', 'balanced'];
  const res: ReturnType<typeof pickFunds> = [];
  for (const cat of want) {
    const d = FUND_DEFS.filter((x) => x.cat === cat).sort((a, b) => a.fee - b.fee || a.id.localeCompare(b.id))[0];
    const f = d && c.g.funds.fund(d.id);
    if (d && f) res.push({ d, nav: c.g.funds.navNow(d.id), r1y: periodReturn(f, 240, c.g.funds.navNow(d.id)) });
  }
  return res.slice(0, 2);
}
function aPicks(c: Ctx): Answer {
  const { sn } = c;
  const fundsFirst = c.P.id === 'index' || (sn.stock + sn.fund <= 0 && c.P.id !== 'growth' && c.P.id !== 'income');
  const st = pickStocks(c, c.rank >= 2 ? 5 : 3), fu = pickFunds(c), lc = pickLco(c, c.rank >= 2 ? 2 : 1);
  const warn = c.fs.find((f) => f.sev >= 80 && (f.cat === 'cash' || f.cat === 'debt'));
  const table: AnsTable = { cols: ['銘柄', '現在値', 'PER', '配当利回り', 'リスク'], rows: [
    ...fu.map((f) => ({ cells: [`${f.d.short || f.d.name}（ファンド）`, `基準価額 ${yen(f.nav)}`, '—', f.r1y !== null ? `1年 ${spc(f.r1y)}` : '—', `${f.d.risk}/5`], path: `/fund/${f.d.id}` })),
    ...st.map((r) => ({ cells: [`${r.co.name}（${r.co.ticker}）`, yen(r.co.price), r.per !== null ? `${r.per.toFixed(1)}倍` : '—', pc(r.yld), `${r.co.risk}/5`], path: `/stock/${r.co.id}` })),
    ...lc.map(({ r }) => ({ cells: [`${r.name}（${r.ticker}・標準銘柄）`, yen(r.price), r.per !== null ? `${r.per.toFixed(1)}倍` : '—', pc(r.yld), `健全度${r.health}/5`], path: `/lstock/${r.i}` })),
  ] };
  const head = warn ? `先に「${warn.title}」を解消してください。そのうえで候補を挙げます。` : fundsFirst ? `${c.P.id === 'index' ? '私の立場では' : '最初の一歩としては'}、個別の銘柄より広く分散したファンドを軸にすることを勧めます。` : `${c.P.title}の基準で、いまの公開データから候補を${st.length}社挙げます。`;
  return out(c, head, [
    sec(H.now, [`使える現金 ${man(sn.cash)}。${sn.fundMonths !== null ? `支出の約${months(sn.fundMonths)}分です` : ''}`, sn.pos.length ? `保有 ${sn.pos.length}銘柄・最大の1銘柄は${pc(sn.topW, 0)}${sn.sectorW[0] ? `・最も多い業種は${sn.sectorW[0].name}（${pc(sn.sectorW[0].w, 0)}）` : ''}` : '個別株は保有していません']),
    sec(H.why, [...fu.map((f) => `${f.d.short || f.d.name}：信託報酬 年${f.d.fee}%・連動の目標は${f.d.bench}`), ...st.map((r) => `${r.co.name}：${r.reason}`), ...lc.map((x) => `${x.r.name}（標準銘柄）：${x.reason}`)]),
    sec(H.fix, [`1回で買う額は投資に回せる現金の2〜3割までにし、数回に分けて買う`, sn.fundMonths !== null && sn.fundMonths < 3 ? '現金が支出の3か月分を下回っています。買う前に現金を増やすことを優先してください' : '買ったあとも1銘柄が全体の2割を超えないようにする']),
    sec(H.risk, [...st.map((r) => `${r.co.name}：${r.risk}`), ...lc.map((x) => `${x.r.name}：${x.risk}`), '候補は今の指標で選んだもので、値上がりを約束するものではありません。株価は下がることがあります']),
  ], [...fu.slice(0, 1).map((f) => L(`${f.d.short || f.d.name}を見る`, `/fund/${f.d.id}`)), ...st.slice(0, 2).map((r) => L(`${r.co.ticker}を見る`, `/stock/${r.co.id}`)), L('売買提案を見る', '/advisor/trade')], ['今の投資方針に問題はある？', 'セカンドオピニオンを聞きたい', '投資戦略を比較して'], { table });
}
function fallReasons(c: Ctx, co: Company): string[] {
  const { g, sn } = c, rs: string[] = [];
  if (sn.idx.d1 !== null && sn.idx.d1 < -0.01) rs.push(`市場全体が前日比 ${spc(sn.idx.d1)} と下げている`);
  else if (sn.idx.d20 !== null && sn.idx.d20 < -0.05) rs.push(`市場全体がこの1か月で ${spc(sn.idx.d20)} 下げている`);
  const t = sn.sectorTrend.find((x) => x.id === co.sector);
  if (t && t.m20 < -0.03) rs.push(`${t.name}の株がこの1か月で平均 ${spc(t.m20)} と弱い`);
  const nw = g.s.news.filter((n) => n.day >= g.day - 10 && n.tone === 'neg' && (n.companies.includes(co.id) || n.sectors.includes(co.sector))).slice(0, 2);
  for (const n of nw) rs.push(`${g.day - n.day === 0 ? '今日' : `${g.day - n.day}日前`}のニュース「${n.title}」`);
  if (co.status === 'distressed') rs.push('経営危機に指定されている');
  if (co.action) rs.push('買収・統合などの手続きが進んでおり、株価は条件に沿って動く');
  if (sn.cycle.tone === 'neg') rs.push(`景気は${sn.cycle.name}の局面`);
  if (!rs.length) rs.push('目立つ悪材料は見当たらず、日々の売り買いによる値動きの範囲とみられます');
  return rs;
}
function aWhyFall(c: Ctx): Answer {
  const { sn } = c;
  if (!sn.pos.length) return out(c, '個別株を保有していないので、下落している保有株はありません。', [sec(H.now, [cashLine(sn), sn.funds.length ? `投資信託の評価損益は ${man(sn.funds.reduce((a, f) => a + f.pl, 0))}` : null])], [L('株式市場', '/market')], ['おすすめの株は？', '今の経済状況を教えて']);
  const target = c.p.cid ? sn.pos.filter((p) => p.c.id === c.p.cid) : [];
  const down = (target.length ? target : sn.pos.filter((p) => p.day < -0.003 || (p.m20 ?? 0) < -0.04 || p.plPct < -0.05)).sort((a, b) => a.pl - b.pl).slice(0, c.rank >= 2 ? 4 : 2);
  if (!down.length) return out(c, 'いま大きく下げている保有株はありません。', [sec(H.now, sn.pos.slice(0, 4).map((p) => `${p.c.name}：前日比 ${spc(p.day)}・評価損益 ${man(p.pl)}（${spc(p.plPct)}）`))], [L('保有資産', '/portfolio')], ['今の投資方針に問題はある？']);
  return out(c, `下げが目立つのは ${down.map((p) => p.c.name).join('・')} です。主な理由を挙げます。`, [
    sec(H.now, down.map((p) => `${p.c.name}（${p.c.ticker}）：現在値 ${yen(p.c.price)}・前日比 ${spc(p.day)}${p.m20 !== null ? `・1か月 ${spc(p.m20)}` : ''}・評価損益 ${man(p.pl)}（${spc(p.plPct)}）`)),
    sec(H.why, down.flatMap((p) => fallReasons(c, p.c).map((r) => `${p.c.name}：${r}`))),
    sec(H.fix, ['買った理由（業績・配当・成長）が今も変わっていないなら、値動きだけで売る必要はありません', '理由が崩れた（業績の悪化が続く・減配・経営危機）場合は、損失を限定する売却を検討してください', sn.topW > 0.35 ? `${sn.pos[0].c.name}が全体の${pc(sn.topW, 0)}を占めています。集中が下落の影響を大きくしています` : null]),
    sec(H.risk, ['ここに挙げた理由は公開されている情報からの推定です。株価がいつ戻るかは分かりません']),
  ], down.slice(0, 2).map((p) => L(`${p.c.ticker}を見る`, `/stock/${p.c.id}`)).concat(L('経済ニュース', '/news')), ['今の投資方針に問題はある？', '暴落したらどうなる？']);
}
function aPolicy(c: Ctx): Answer {
  const { sn } = c;
  const base = sn.stock + sn.fund;
  const issues = c.fs.filter((f) => f.cat === 'diversify' || f.cat === 'invest' || f.cat === 'macro' || f.cat === 'income');
  if (base <= 0) return out(c, 'まだ株式・投資信託を持っていないので、方針の良し悪しを判断する材料がありません。', [
    sec(H.now, [cashLine(sn), flowLine(sn)]), sec(H.fix, issues.map((f) => f.fix).concat(mixLine(c))), sec(H.risk, ['投資は元本が減ることがあります。生活費の3〜6か月分は現金で残してください']),
  ], [L('ファンドを見る', '/funds')], ['おすすめの株は？', '投資戦略を比較して']);
  const cashShare = sn.gross > 0 ? (sn.cash + sn.reserved) / sn.gross : 0;
  return out(c, issues.length ? `いまの投資には${issues.length}点の指摘があります。いちばん大きいのは「${issues[0].title}」です。` : '大きな偏りはなく、いまの方針に目立つ問題はありません。', [
    sec(H.now, [`株式 ${man(sn.stock)}（${sn.pos.length}銘柄）・投資信託 ${man(sn.fund)}（${sn.funds.length}本）・評価損益 ${man(sn.unrealized)}`, `最大の1銘柄 ${pc(sn.topW, 0)}・業種の上位：${sn.sectorW.slice(0, 3).map((x) => `${x.name} ${pc(x.w, 0)}`).join('、') || '—'}・海外株 ${pc(sn.foreignW, 0)}`, `分散型ファンド ${pc(sn.indexFundW, 0)}・高配当 ${pc(sn.dividendW, 0)}・現金の割合 ${pc(cashShare, 0)}・配当の予想 年 ${man(sn.div.annual)}`]),
    sec(H.why, issues.map((f) => `${f.title}：${f.why}`)),
    sec(H.fix, issues.map((f) => f.fix).concat(mixLine(c))),
    sec(H.eff, issues.map((f) => f.effect)),
    sec(H.risk, ['分散しても市場全体が下がるときは一緒に下がります。配分の目安は担当によって違います']),
  ], [L('保有資産', '/portfolio'), L('セクター分析', '/sectors'), L('ファンドの分析', '/funds/analysis')], ['おすすめの株は？', 'セカンドオピニオンを聞きたい', '暴落したらどうなる？']);
}
function aJob(c: Ctx): Answer {
  const { sn } = c;
  const r = sn.ready, a = sn.aims;
  const head = r.length ? `いま応募できて給与が上がるのは「${r[0].j.name}」（月給 ${man(r[0].pay)}）です。` : a.length ? `すぐ応募できる上位の求人はありません。次の目標は「${a[0].j.name}」（目安 ${man(a[0].j.pay)}）です。` : sn.job ? 'いまの職が、条件に合う中では最も良い選択です。' : '応募できる求人が見当たりません。未経験可の求人から始めましょう。';
  return out(c, head, [
    sec(H.now, [sn.job ? `現在：${sn.job.name}（${sn.job.employer}・${sn.job.rank}）月給 ${man(sn.job.pay)}・在籍 ${sn.job.years.toFixed(1)}年` : sn.mode === 'retired' ? '現在：退職（経済的自立）' : sn.mode === 'freelance' ? '現在：フリーランス' : '現在：仕事に就いていません', sn.topSkills.length ? `得意なスキル：${sn.topSkills.map((s) => `${s.name} Lv${s.lv}`).join('・')}` : 'スキルはまだ育っていません']),
    sec('いま応募できる求人', r.map((x) => `${x.j.name}（${x.l.name}）：月給 ${man(x.pay)}${sn.job ? `（今より月 ${man(x.pay - sn.job.pay)}）` : ''}・採用見込み ${pc(x.chance, 0)}・安定性 ${x.j.stability}/5`)),
    sec('将来めざせる職業と足りない条件', a.slice(0, c.rank >= 2 ? 4 : 2).map((x) => `${x.j.name}（目安 ${man(x.j.pay)}）：${x.blocks.length ? x.blocks.slice(0, 2).join('／') : `不足スキル：${x.gaps.slice(0, 3).map((g) => `${SKILL_MAP[g.skill].name} Lv${g.have}→${g.need}`).join('・')}`}`)),
    sec(H.fix, [r.length ? '条件の良い求人から応募する（複数に同時に応募できます）' : null, sn.courses[0] ? `講座「${sn.courses[0].c.name}」で不足スキルを埋める` : null, '内定が出てから今の仕事を辞める（空白の期間を作らない）']),
    sec(H.eff, [r.length && sn.job ? `年間で約 ${man((r[0].pay - sn.job.pay) * 12)}（額面）の増収` : r.length ? `月 ${man(r[0].pay)}（額面）の収入` : null]),
    sec(H.risk, ['採用見込みは目安で、不採用になることもあります', '給与が高い職は残業・ストレスが大きい場合があります。求人の条件を確認してください']),
  ], [r[0] ? L('求人を見る', `/career/listing/${r[0].l.id}`) : L('求人検索', '/career/jobs'), L('キャリア', '/career')], ['どのスキルを勉強すればいい？', 'どうすればお金持ちになれる？']);
}
function aSkill(c: Ctx): Answer {
  const { sn } = c;
  const cs = sn.courses.slice(0, c.rank >= 2 ? 4 : 2);
  return out(c, cs.length ? `いま学ぶなら「${cs[0].c.name}」が最も効きます（${cs[0].forJob}に必要なスキル）。` : '目標の職に対して不足しているスキルは見当たりません。今の学習を続けてください。', [
    sec(H.now, [sn.topSkills.length ? `スキル上位：${sn.topSkills.map((s) => `${s.name} Lv${s.lv}`).join('・')}` : 'スキルはまだ育っていません', `受講中 ${sn.studying}件`]),
    sec(H.why, sn.aims.slice(0, 2).map((a) => `${a.j.name}（目安 ${man(a.j.pay)}）に必要：${a.blocks[0] ?? '推奨スキルの上積み'}`)),
    sec('おすすめの講座', cs.map((o) => `${o.c.name}：${o.fee > 0 ? yen(o.fee) : '無料'}・約${o.hours}時間・難易度 ${o.c.diff}/5${o.payback !== null && o.payback > 0 ? `・受講料の回収 約${months(o.payback)}（${o.forJob}に就けた場合）` : ''}`)),
    sec(H.eff, ['スキルが上がると応募できる求人が増え、採用の見込みと給与の上限が上がります']),
    sec(H.risk, ['講座を修了しても採用は約束されません。受講料は戻りません', '働きながらの学習は疲労がたまります。予定を詰めすぎないでください']),
  ], [cs[0] ? L('講座を見る', `/learn/course/${cs[0].c.id}`) : L('講座一覧', '/learn/courses'), L('スキルツリー', '/learn/tree')], ['次はどの職業に就くべき？', '今何をするべき？']);
}
function aDivLife(c: Ctx): Answer {
  const { sn } = c;
  const living = sn.expense.livingRef, m = sn.div.monthly, r = living > 0 ? m / living : 0;
  const y = sn.div.portYield > 0.005 ? sn.div.portYield : 0.035, need = living * 12 / y;
  return out(c, r >= 1 ? '配当の予想だけで生活費の目安をまかなえています。' : `まだできません。配当の予想は生活費の目安の${pc(r, 0)}です。`, [
    sec(H.now, [`受け取る配当・分配金の予想：年 ${man(sn.div.annual)}（月 ${man(m)}・税引前）`, `生活費の目安：月 ${man(living)}`, `配当を出す資産の利回り：${sn.div.portYield > 0.005 ? pc(sn.div.portYield) : '保有がないため 3.5% と仮定'}`]),
    sec(H.why, [`月 ${man(living)} を配当でまかなうには、利回り${pc(y)}で約 ${man(need)} の資産が必要です`, `税金（約20%）を引くと、さらに約1.25倍（${man(need * 1.25)}）が目安です`]),
    sec(H.fix, ['毎月の黒字を配当を出す資産に回し、受け取った配当も再投資する', '利回りの高さだけでなく、減配の少なさ（配当の安全性）で選ぶ', sn.saving > 0 ? `今の黒字（月 ${man(sn.saving)}）をすべて回すと、配当は毎年およそ ${man(sn.saving * 12 * y)} ずつ増えます` : null]),
    sec(H.risk, ['配当は業績しだいで減ることがあります。予想は今の1株配当と保有数からの計算です']),
  ], [L('配当金管理', '/dividend'), L('高配当株式', '/dividend/stocks')], ['おすすめの株は？', '10年後にはいくら貯まる？']);
}
function aFuture(c: Ctx): Answer {
  const { sn } = c;
  const years = c.p.years ?? 10;
  const inp = defaultInput(sn, Math.max(years, 20)), pts = project(inp);
  const at = pts[Math.min(pts.length - 1, years * 12)];
  const table: AnsTable = { cols: ['時点', '悲観', '標準', '楽観'], rows: PROJ_MARKS.map(([m, label]) => ({ cells: [label, man(pts[m].pes), man(pts[m].base), man(pts[m].opt)] })) };
  return out(c, `今の収支が続くと、${years}年後は標準シナリオで約 ${man(at.base)} の試算です（悲観 ${man(at.pes)}〜楽観 ${man(at.opt)}）。`, [
    sec(H.now, [cashLine(sn), flowLine(sn)]),
    sec('試算の前提', [`現金 ${man(inp.cash)} は増えない・投資資産 ${man(inp.invested)} は年${inp.ret}%で増える（楽観 +${OPT_ADD}・悲観 −${PES_SUB}ポイント）`, `毎月の黒字 ${man(inp.income - inp.expense)} のうち${pc(inp.investRate, 0)}を投資に回す（楽観は黒字1.1倍、悲観は0.8倍）`, '昇給・転職・物価・税金・大きな買い物は入れていません']),
    sec(H.fix, ['前提（収入・支出・投資額・利回り）を変えた結果は「将来の試算」で確認できます']),
    sec(H.risk, ['これは計算上の見通しで、将来の結果を保証するものではありません']),
  ], [L('将来の試算を開く', '/advisor/plan')], ['どうすればお金持ちになれる？', '目標の進み具合は？'], { table });
}
function aEconomy(c: Ctx): Answer {
  const { sn } = c;
  const head = `いまは「${sn.cycle.name}」の局面で、政策金利は ${sn.rate.toFixed(2)}% です。`;
  const basic = [`景気：${sn.cycle.name}（${sn.cycle.days}日目）`, `政策金利 ${sn.rate.toFixed(2)}%${sn.gdp !== null ? `・実質成長率 ${sn.gdp.toFixed(1)}%` : ''}${sn.cpi !== null ? `・物価上昇率 ${sn.cpi.toFixed(1)}%` : ''}${sn.unemp !== null ? `・失業率 ${sn.unemp.toFixed(1)}%` : ''}（公表値）`, sn.idx.d20 !== null ? `株式市場はこの1か月で ${spc(sn.idx.d20)}` : null];
  if (c.rank < 2) return out(c, head, [sec(H.now, basic), sec(H.risk, ['業種別の動向・進行中の出来事・あなたへの影響の分析は、上級アドバイザー以上でお答えします'])], [L('世界経済', '/world'), L('契約を確認する', '/advisor/contract')], ['今何をするべき？'], { locked: 'senior' });
  const up = sn.sectorTrend.slice(0, 3), dn = sn.sectorTrend.slice(-3).reverse();
  const mine: string[] = [];
  for (const x of sn.sectorW.slice(0, 3)) { const t = sn.sectorTrend.find((y) => y.id === x.id); if (t) mine.push(`保有の${pc(x.w, 0)}を占める${x.name}は、この1か月で ${spc(t.m20)}`); }
  if (sn.debt > 0) mine.push(`負債 ${man(sn.debt)}：金利が1ポイント上がると、利息は年およそ ${man(sn.debt * 0.01)} 増える計算です`);
  if (sn.cpi !== null && sn.expense.livingRef > 0) mine.push(`物価が年${sn.cpi.toFixed(1)}%上がると、生活費の目安（月 ${man(sn.expense.livingRef)}）は1年で月 ${man(sn.expense.livingRef * sn.cpi / 100)} 増えます`);
  if (sn.job) mine.push(`仕事：${sn.cycle.tone === 'neg' ? '不況の局面では求人が減り、賞与も下がりやすくなります' : '景気が良い局面は求人が多く、転職の好機です'}（求人 ${c.g.career.st.listings.length}件）`);
  return out(c, head, [
    sec(H.now, basic.concat(sn.events.map((e) => `進行中：${e.name}（${e.dir > 0 ? '追い風' : '逆風'}）`))),
    sec('業種別の動き（直近1か月）', [`強い：${up.map((x) => `${x.name} ${spc(x.m20)}`).join('、')}`, `弱い：${dn.map((x) => `${x.name} ${spc(x.m20)}`).join('、')}`]),
    sec('あなたへの影響', mine.length ? mine : ['保有資産・負債・仕事への目立つ影響は見当たりません']),
    sec(H.fix, [sn.cycle.tone === 'neg' ? '下げ局面では買い急がず、積立は止めずに続ける。現金の厚みを確認する' : '好況でも1つの業種に寄せすぎない。局面はいずれ変わります']),
    sec(H.risk, ['指標は公表された過去の数字です。次に何が起きるかは分かりません']),
  ], [L('世界経済', '/world'), L('経済ニュース', '/news'), L('セクター分析', '/sectors')], ['最近のニュースは自分に影響ある？', '暴落したらどうなる？']);
}
function aNews(c: Ctx): Answer {
  const { g, sn } = c;
  const list = g.s.news.filter((n) => n.importance >= 2 && n.day >= g.day - 10).slice(0, 5);
  if (!list.length) return out(c, 'この10日間に、重要なニュースは出ていません。', [sec(H.now, [`景気：${sn.cycle.name}・政策金利 ${sn.rate.toFixed(2)}%`])], [L('経済ニュース', '/news')], ['今の経済状況を教えて']);
  const lines: string[] = [], pers: string[] = [];
  for (const n of list) {
    const im = newsImpact(n, (id) => g.company(id)?.ticker);
    lines.push(`${g.day - n.day === 0 ? '今日' : `${g.day - n.day}日前`}「${n.title}」${im ? `：${im.text}` : ''}`);
    const hit = sn.pos.filter((p) => n.companies.includes(p.c.id) || n.sectors.includes(p.c.sector));
    const v = hit.reduce((a, p) => a + p.value, 0);
    if (hit.length) pers.push(`「${n.title}」→ 保有の ${hit.slice(0, 3).map((p) => p.c.name).join('・')}（計 ${man(v)}・資産の${pc(v / Math.max(sn.gross, 1), 0)}）に関係します${im ? `。${im.text}` : ''}`);
    else if (n.kind === 'macro' || n.kind === 'indicator' || n.cat === 'policy') pers.push(`「${n.title}」→ 市場全体の材料です。${sn.stock + sn.fund > 0 ? `株式・投資信託（${man(sn.stock + sn.fund)}）全体に影響します` : '株式を持っていないため直接の影響はありません'}${sn.debt > 0 && /金利|利上げ|利下げ/.test(n.title) ? `。負債 ${man(sn.debt)} の利息にも関係します` : ''}`);
  }
  return out(c, pers.length ? `直近の重要ニュース${list.length}件のうち、${pers.length}件があなたの資産に関係します。` : `直近の重要ニュース${list.length}件に、あなたの保有資産へ直接関係するものはありません。`, [
    sec('直近の重要ニュース', lines), sec('あなたへの影響', pers.length ? pers : ['保有銘柄・保有業種に直接あたるニュースはありません']),
    sec(H.risk, ['「見込み」はニュースの方向からの目安で、実際の値動きを保証しません']),
  ], [L('経済ニュース', '/news'), L('保有資産', '/portfolio')], ['今の経済状況を教えて', 'なぜ保有株が下落している？']);
}
function aCasino(c: Ctx): Answer {
  const { sn } = c, k = sn.casino;
  const table: AnsTable | undefined = c.rank >= 1 && k.games.length ? { cols: ['ゲーム', '回数', '賭けた額', '収支', '実際の戻り', '理論上の還元率'], rows: k.games.slice(0, 8).map((x) => ({ cells: [x.name, `${x.n}回`, man(x.bet), man(x.net), x.bet > 0 ? pc(x.payout / x.bet) : '—', x.rtp !== null ? pc(x.rtp, 2) : '—'], path: x.path })) } : undefined;
  const pred = c.p.predict ? '次の結果は予測できません。どのゲームも毎回独立した抽選で、過去の結果・賭け方・資産は次の結果に影響しません。必ず勝てる方法はありません。' : null;
  const head = pred ?? (k.allNet < 0 ? `娯楽の累計収支は ${man(k.allNet)} です。${sn.expense.gamble > Math.max(sn.income.total * 0.2, 1) ? '収入に対して損失が大きくなっています。' : ''}` : k.rounds + (k.lotteryNet !== 0 || k.racingNet !== 0 ? 1 : 0) > 0 ? `娯楽の累計収支は ${man(k.allNet)} です。ただし続けるほど理論どおりの損失に近づきます。` : 'まだ娯楽の記録がありません。');
  return out(c, head, [
    sec(H.now, [`累計：カジノ ${man(k.net)}（${k.rounds}回・勝った回 ${k.rounds ? pc(k.wins / k.rounds, 0) : '—'}）・宝くじ ${man(k.lotteryNet)}・競馬 ${man(k.racingNet)}`, `直近1か月の収支：${man(k.all20)}${sn.income.total > 0 && k.all20 < 0 ? `（月収の${pc(-k.all20 / sn.income.total, 0)}）` : ''}`, k.maxLoss > 0 ? `1回の最大損失 ${man(k.maxLoss)}・平均の賭け金 ${man(k.avgBet)}（純資産の${pc(k.avgBet / Math.max(sn.total, 1))}）` : null]),
    sec(H.why, [k.betRecorded > 0 ? `記録に残る賭け金 ${man(k.betRecorded)} に対する理論上の損失（賭け金×（1−還元率））は ${man(k.expLoss)}。実際の収支との差は運によるぶれです` : null, 'どのゲームも還元率は100%未満です。回数を重ねるほど、収支は「賭けた総額×（1−還元率）」の損失に近づきます', '勝率や過去の出目から次の結果は分かりません（毎回独立した抽選です）']),
    sec(H.fix, c.fs.filter((f) => f.cat === 'casino').map((f) => f.fix).concat(['娯楽に使う額は、なくなっても生活と投資に影響しない範囲に'])),
    sec(H.risk, [sn.expense.gamble > 0 && sn.saving < 0 ? `いまの損失の速さだと、毎月の収支は ${man(sn.saving)} の赤字です。生活費や投資に回す資金が減っています` : null, c.rank < 1 ? 'ゲーム別の収支と還元率の表は、一般アドバイザー以上で表示します' : null]),
  ], [L('カジノの履歴', '/history')], ['破産する可能性はある？', '今何をするべき？'], { table });
}
function aStress(c: Ctx): Answer {
  const { sn } = c;
  const base = sn.stock + sn.fund;
  const sc = (x: number) => { const loss = base * x; const t = sn.total - loss; return `株式・投資信託が${pc(x, 0)}下がる：損失 ${man(loss)} → 純資産 ${man(t)}（${spc(-loss / Math.max(sn.total, 1))}）${sn.debt > 0 ? `・負債は資産の${pc(sn.debt / Math.max(sn.gross - loss, 1), 0)}に` : ''}`; };
  const top = sn.pos[0];
  const ok = (sn.fundMonths ?? 99) >= 6 && sn.debtRatio < 0.4 && sn.topW < 0.35;
  return out(c, base <= 0 ? '株式・投資信託を持っていないので、株価の急落で資産は減りません。' : ok ? '大きな下落が来ても、生活に困らず持ち続けられる形になっています。' : '大きな下落が来たときに困る点があります。先に備えを整えましょう。', [
    sec('下落の場合の試算', base > 0 ? [sc(0.2), sc(0.4), top ? `${top.c.name}だけが50%下がる：損失 ${man(top.value * 0.5)}（純資産の${pc(top.value * 0.5 / Math.max(sn.total, 1))}）` : null, sn.debt > 0 ? `金利が2ポイント上がる：利息が年およそ ${man(sn.debt * 0.02)} 増える` : null] : []),
    sec(H.now, [sn.fundMonths !== null ? `現金は支出の約${months(sn.fundMonths)}分。${sn.fundMonths >= 6 ? '下落中に株を売らずに暮らせます' : '下落中に生活費のため株を売ることになりかねません'}` : null, sn.job ? `給与収入 月 ${man(sn.income.salary)} があるあいだは、下落しても生活費を取り崩さずに済みます` : '給与収入がないため、下落と支出が重なると資産の減りが速くなります']),
    sec(H.fix, c.fs.filter((f) => f.cat === 'diversify' || f.cat === 'cash' || f.cat === 'debt').slice(0, 3).map((f) => f.fix).concat(['下落時に売らないと決められる額だけを株式に置く'])),
    sec(H.risk, ['下落の大きさと時期は予測できません。ここでは仮の下落率で計算しています']),
  ], [L('保有資産', '/portfolio')], ['今の投資方針に問題はある？', '今の経済状況を教えて']);
}
function aCompare(c: Ctx): Answer {
  const { g, sn } = c;
  const fn = g.funds;
  const row = (label: string, cat: string, memo: string) => {
    const d = FUND_DEFS.filter((x) => x.cat === cat).sort((a, b) => a.fee - b.fee || a.id.localeCompare(b.id))[0], f = d && fn.fund(d.id);
    const nav = d ? fn.navNow(d.id) : 0, r1 = f ? periodReturn(f, 240, nav) : null, r1m = f ? periodReturn(f, 20, nav) : null;
    return { cells: [label, d ? d.short || d.name : '—', r1 !== null ? spc(r1) : '記録不足', r1m !== null ? spc(r1m) : '—', d ? `${d.risk}/5` : '—', memo], path: d ? `/fund/${d.id}` : undefined };
  };
  const table: AnsTable = { cols: ['戦略', '代表ファンド', '過去1年', '過去1か月', 'リスク', '特徴'], rows: [
    row('インデックス積立', 'global', '手間が少なく分散が広い'), row('高配当', 'dividend', '現金収入が得られる。成長は控えめ'), row('成長株', 'tech', '伸びは大きいが下げも大きい'), row('バランス', 'balanced', '株と債券を混ぜて振れを抑える'), row('債券', 'bond', '値動きは小さい。金利上昇に弱い'),
  ] };
  const inp = defaultInput(sn, 10);
  const m = Math.max(0, sn.saving);
  const fv = (ret: number) => project({ ...inp, cash: 0, invested: 0, income: m, expense: 0, investRate: 1, ret })[120].base;
  return out(c, `${c.P.name}としては「${c.P.title}」の立場ですが、まず事実として各戦略の実績を並べます。`, [
    sec(H.now, [flowLine(sn), `投資に回せる黒字：月 ${man(m)}`]),
    sec(H.why, m > 0 ? [`月 ${man(m)} を10年積み立てた場合の計算：年2%なら ${man(fv(2))}・年4%なら ${man(fv(4))}・年7%なら ${man(fv(7))}（元本 ${man(m * 120)}）`, '利回りの差より「続けた年数」と「積み立てる額」の影響が大きいことが分かります'] : ['毎月の黒字がないため、どの戦略でも積み立てる元手がありません']),
    sec(H.fix, [mixLine(c), '1つに決める必要はなく、軸（分散型）＋好みの戦略を少し、という組み合わせが扱いやすい形です']),
    sec(H.risk, ['過去の実績は将来を示しません。表はゲーム内の実際の基準価額の推移です']),
  ], [L('ファンド比較', '/funds/compare'), L('積立を設定', '/funds/plans')], ['おすすめの株は？', '10年後にはいくら貯まる？'], { table });
}
function aGoal(c: Ctx): Answer {
  const { g, sn } = c;
  const goals = g.s.advisor?.goals ?? [];
  if (!goals.length) return out(c, 'まだ目標が設定されていません。目標があると、逆算して行動を示せます。', [sec(H.fix, ['例：純資産1,000万円／月の配当金10万円／借金の完済／経済的自立', '「目標」の画面から設定できます'])], [L('目標を設定', '/advisor/goals')], ['どうすればお金持ちになれる？']);
  const st = goals.map((x) => goalStatus(g, sn, x));
  return out(c, `目標は${goals.length}件。${st.filter((x) => x.done).length ? `${st.filter((x) => x.done).length}件を達成済みです。` : `いちばん進んでいるのは「${[...st].sort((a, b) => b.pct - a.pct)[0].title}」（${pc([...st].sort((a, b) => b.pct - a.pct)[0].pct, 0)}）です。`}`, [
    sec(H.now, st.map((x) => `${x.title}：${x.now} → ${x.target}（${pc(x.pct, 0)}）・${x.eta}`)),
    sec(H.fix, c.rank >= 3 ? st.filter((x) => !x.done).flatMap((x) => [`${x.title}：${x.need}`, `　${x.advice}`]) : st.filter((x) => !x.done).slice(0, 1).map((x) => x.need).concat(c.rank < 3 ? ['目標ごとの逆算した行動計画は、専属プライベートアドバイザーでお伝えします'] : [])),
    sec(H.risk, ['達成の見込みは標準シナリオ（年4%）での計算で、保証ではありません']),
  ], [L('目標を見る', '/advisor/goals')], ['10年後にはいくら貯まる？', '今何をするべき？']);
}
function aDebt(c: Ctx): Answer {
  const { sn } = c;
  if (sn.debt <= 0) return out(c, '負債はありません。', [sec(H.now, [cashLine(sn)]), sec(H.risk, ['借入で投資を大きくすると、下落時の損失も大きくなります'])], [L('不動産', '/estate')], ['今の資産状況は安全？']);
  const f = c.fs.filter((x) => x.cat === 'debt');
  return out(c, sn.loanOverdue ? '返済が延滞しています。最優先で支払ってください。' : sn.debtRatio > 0.5 ? `負債は資産の${pc(sn.debtRatio, 0)}で、重い水準です。` : `負債は資産の${pc(sn.debtRatio, 0)}で、返済は収入の範囲に収まっています。`, [
    sec(H.now, [`負債 ${man(sn.debt)}・毎月の返済 ${man(sn.expense.loan)}（月収の${sn.income.total > 0 ? pc(sn.expense.loan / sn.income.total, 0) : '—'}）`, `家賃などの不動産収入 月 ${man(sn.income.rent)}`]),
    sec(H.why, f.map((x) => x.why)), sec(H.fix, f.map((x) => x.fix).concat(['余裕資金がある場合、借入金利より確実に高い運用先がなければ繰上げ返済が有利です'])),
    sec(H.risk, [`金利が1ポイント上がると利息は年およそ ${man(sn.debt * 0.01)} 増えます`]),
  ], [L('ローンを確認', '/estate/loans')], ['破産する可能性はある？']);
}
function aCost(c: Ctx): Answer {
  const { sn } = c, e = sn.expense, i = sn.income;
  return out(c, sn.saving >= 0 ? `毎月 ${man(sn.saving)} の黒字です${sn.savingRate !== null ? `（貯蓄率 ${pc(sn.savingRate, 0)}）` : ''}。` : `毎月 ${man(-sn.saving)} の赤字です。支出の見直しが必要です。`, [
    sec('収入（月）', [`給与の手取り ${man(i.salary)}${i.salaryEst ? '（概算）' : ''}${i.benefit ? `・失業給付 ${man(i.benefit)}` : ''}・副業 ${man(i.side)}・配当（予想） ${man(i.dividend)}・不動産 ${man(i.rent)}・店舗 ${man(i.biz)}`]),
    sec('支出（月）', [`生活費 ${man(e.living)}${e.livingOn ? '' : `（差し引きなし。目安は ${man(e.livingRef)}）`}・ローン返済 ${man(e.loan)}・教育費 ${man(e.edu)}・アドバイザー料 ${man(e.fee)}・娯楽の損失 ${man(e.gamble)}`]),
    sec(H.fix, [e.gamble > 0 ? `娯楽の損失 ${man(e.gamble)} がいちばん削りやすい支出です` : null, e.fee > i.total * 0.1 && e.fee > 0 ? `アドバイザー料が月収の${pc(e.fee / Math.max(i.total, 1), 0)}です。ランクを下げることも検討してください` : null, '生活費の設定は「生活」の画面で変えられます']),
    sec(H.risk, ['配当・店舗の利益は月によって変わります']),
  ], [L('生活・収支', '/career/life'), L('取引履歴', '/history')], ['今何をするべき？']);
}
function aStock(c: Ctx): Answer {
  const { g, sn } = c;
  const co = g.company(c.p.cid ?? '');
  if (!co) return aPicks(c);
  const m = divMetrics(co, g.fxOf(co)), p = sn.pos.find((x) => x.c.id === co.id);
  const t = sn.sectorTrend.find((x) => x.id === co.sector);
  return out(c, `${co.name}（${co.ticker}）は、${co.health >= 4 ? '財務が健全' : co.health <= 2 ? '財務に不安があり' : '財務は標準的'}で、${co.growth >= 0.08 ? '成長率が高い' : co.growth <= 0 ? '売上が伸びていない' : '成長は緩やかな'}会社です。${p ? `あなたは ${man(p.value)}（評価損益 ${spc(p.plPct)}）保有しています。` : ''}`, [
    sec(H.now, [`現在値 ${yen(co.price)}（前日比 ${spc(co.prevClose ? co.price / co.prevClose - 1 : 0)}）・業種 ${SECTOR_MAP[co.sector].name}`, `PER ${m.per !== null ? `${m.per.toFixed(1)}倍` : '—（赤字）'}・PBR ${m.pbr !== null ? `${m.pbr.toFixed(2)}倍` : '—'}・配当利回り ${pc(m.yld)}・配当の安全性（推定）${Math.round(m.safety)}`, `売上成長率 年${pc(co.growth, 0)}・営業利益率 ${pc(co.margin, 0)}・財務健全性 ${co.health}/5・投資リスク ${co.risk}/5`]),
    sec(H.why, [t ? `${t.name}の株はこの1か月で平均 ${spc(t.m20)}` : null, ...fallReasons(c, co).filter((x) => x.includes('ニュース') || x.includes('危機') || x.includes('手続き'))]),
    sec(H.fix, [p && p.w > 0.25 ? `すでに全体の${pc(p.w, 0)}を占めています。買い増すと集中が強まります` : '買う場合は、1銘柄が全体の2割を超えない額に', '買う理由（配当・成長・割安）を1つ決め、それが崩れたら見直す']),
    sec(H.risk, [co.status === 'distressed' ? '経営危機に指定されています。上場廃止になると大きな損失になります' : null, m.per !== null && m.per > 35 ? `PER ${m.per.toFixed(1)}倍は割高で、期待が外れると下げが大きくなります` : null, 'この先の株価は予測できません']),
  ], [L(`${co.ticker}の詳細`, `/stock/${co.id}`)], ['おすすめの株は？', '今の投資方針に問題はある？']);
}
function aReport(c: Ctx): Answer {
  const { sn, h } = c;
  const top = c.fs.slice(0, 5);
  const p10 = project(defaultInput(sn, 10))[120];
  return out(c, `総合評価：資産健全度 ${h.score}点（${h.grade}・${h.label}）。資金が尽きるおそれは「${c.risk.label}」。最優先は${top[0] ? `「${top[0].title}」` : '現状の維持'}です。`, [
    sec('資産', [cashLine(sn), flowLine(sn), sn.chg20 !== null ? `純資産の推移：1か月 ${spc(sn.chg20)}${sn.chg240 !== null ? `・1年 ${spc(sn.chg240)}` : ''}` : null, ...h.parts.map((p) => `${p.name} ${p.got}/${p.max}：${p.note}`)]),
    sec('投資', [`株式 ${sn.pos.length}銘柄・投資信託 ${sn.funds.length}本・評価損益 ${man(sn.unrealized)}・最大の1銘柄 ${pc(sn.topW, 0)}`, `配当の予想 年 ${man(sn.div.annual)}・積立 ${sn.plans}件（月 ${man(sn.planMonthly)}）`]),
    sec('キャリア', [sn.job ? `${sn.job.name}（月給 ${man(sn.job.pay)}）` : '仕事に就いていません', sn.ready[0] ? `応募できる上位の求人：${sn.ready[0].j.name}（${man(sn.ready[0].pay)}）` : null, sn.courses[0] ? `勧める講座：${sn.courses[0].c.name}` : null]),
    sec('経済', [`${sn.cycle.name}・政策金利 ${sn.rate.toFixed(2)}%${sn.idx.d20 !== null ? `・株式市場 1か月 ${spc(sn.idx.d20)}` : ''}`]),
    sec('娯楽', [`累計収支 ${man(sn.casino.allNet)}・直近1か月 ${man(sn.casino.all20)}`]),
    sec('優先行動', top.map((x, i) => `${i + 1}. ${x.title} → ${x.fix}`)),
    sec('将来の見通し', [`今の収支が続くと10年後は 悲観 ${man(p10.pes)}／標準 ${man(p10.base)}／楽観 ${man(p10.opt)}（試算。保証ではありません）`, mixLine(c)]),
  ], [L('将来の試算', '/advisor/plan'), L('目標', '/advisor/goals')], ['セカンドオピニオンを聞きたい', '暴落したらどうなる？'], { score: h.score });
}
function aSecond(c: Ctx): Answer {
  const others = PERSONAS.filter((p) => p.id !== c.P.id);
  const n = c.rank >= 3 ? others.length : c.rank >= 2 ? 3 : 1;
  const base = findings(c.sn);
  const start = c.seq % others.length;
  const list = Array.from({ length: n }, (_, i) => others[(start + i) % others.length]);
  const mine = c.fs[0];
  return out(c, `${list.length}人の別のアドバイザーに同じデータを見てもらいました。数字は同じで、優先順位と配分の考え方が違います。`, [
    sec(`${c.P.name}（${c.P.title}）`, [mine ? `最優先：${mine.title}` : '最優先：現状維持']),
    ...list.map((p) => { const f = prioritize(base, p.id)[0]; const m = p.mix; return sec(`${p.name}（${p.title}）`, [f ? `最優先：${f.title} → ${f.fix}` : '最優先：現状維持', `目安配分：現金${m.cash}%・インデックス${m.index}%・高配当${m.dividend}%・成長株${m.growth}%・債券${m.bond}%`, `考え方：${p.style}`]); }),
    sec(H.risk, [c.rank < 3 ? `全員（${others.length}人）の意見は、専属プライベートアドバイザーで聞けます` : null, 'どの意見が合うかは、あなたが取れるリスクと目標で決まります']),
  ], [L('アドバイザーを変更', '/advisor/contract')], ['今何をするべき？', '投資戦略を比較して']);
}
function aContract(c: Ctx): Answer {
  const adv = c.g.advisor, own = adv.st.tier, t = TIER_MAP[own];
  if (adv.aiOn) return out(c, `いまの担当は${AI_ADVISOR.name}です（分析の方針：${c.P.title}）。担当のあいだは、契約ランクに関係なく全機能が使えます。`, [
    sec(H.now, [`AIアドバイザーの契約料：月 ${yen(adv.aiFee())}`, `契約ランク：${t.name}${t.fee > 0 ? `（月 ${yen(adv.monthlyFee(own))}）` : ''}・累計の契約料 ${yen(c.g.s.advisor?.fees ?? 0)}`, `利用できる内容：${TIER_MAP.private.features.join('・')}`]),
    sec(H.risk, ['機能が増えても、将来の株価や出来事が分かるようになるわけではありません']),
  ], [L('契約とアドバイザーの変更', '/advisor/contract')], ['今何をするべき？']);
  return out(c, `いまは「${t.name}」（担当：${c.P.name}・${c.P.title}）です。`, [
    sec(H.now, [t.fee > 0 ? `契約料：月 ${yen(adv.monthlyFee(own))}（累計 ${yen(c.g.s.advisor?.fees ?? 0)}）` : '契約料はかかりません', `利用できる内容：${t.features.join('・')}`]),
    sec(H.risk, ['上位のランクは分析の項目と説明の詳しさが増えます。将来の株価や出来事が分かるようになるわけではありません']),
  ], [L('契約とアドバイザーの変更', '/advisor/contract')], ['今何をするべき？']);
}
function aHelp(c: Ctx, unknown = false): Answer {
  const avail = SUGGEST.filter((s) => tierRank(INTENT_TIER[s.intent]) <= c.rank).map((s) => s.q);
  return out(c, unknown ? 'その質問には、いまの私ではお答えできません。次のような相談ならお答えできます。' : pick(c.seq, ['資産・投資・仕事・経済・娯楽の収支について、いまのデータを見てお答えします。', 'あなたの今の数字をもとに、次のような相談にお答えできます。']), [
    sec('お答えできる相談', avail.slice(0, 10)),
    sec(H.risk, unknown ? ['分からないことを推測で答えることはしません。言い方を変えるか、上の例から選んでください'] : []),
  ], [], avail.slice(0, 6));
}
function aGreet(c: Ctx): Answer {
  const f = c.fs[0];
  return out(c, `${c.P.name}です。${f ? `いま気になるのは「${f.title}」です。` : 'いまのところ大きな問題はありません。'}ご相談をどうぞ。`, [sec(H.now, [`資産健全度 ${c.h.score}点（${c.h.label}）`])], [], ['今何をするべき？', '今の資産状況は安全？', 'おすすめの株は？']);
}

const WHAT: Partial<Record<IntentId, string>> = { picks: '銘柄の提案', whyfall: '保有株の下落の分析', policy: 'ポートフォリオの診断', job: 'キャリアの分析', skill: '学習の提案', divlife: '配当生活の試算', stock: '個別銘柄の分析', lstock: '個別銘柄の分析', second: 'セカンドオピニオン', future: '長期の資産シミュレーション', news: 'ニュースの影響分析', compare: '投資戦略の比較', report: '総合レポート', stress: '下落時の耐久力の点検' };

export function answer(c: Ctx): Answer {
  const id = c.p.intent, need = INTENT_TIER[id];
  if (tierRank(need) > c.rank) return locked(c, need, WHAT[id] ?? 'この分析');
  switch (id) {
    case 'todo': return aTodo(c); case 'safe': return aSafe(c); case 'bankrupt': return aBankrupt(c); case 'rich': return aRich(c);
    case 'picks': return aPicks(c); case 'whyfall': return aWhyFall(c); case 'policy': return aPolicy(c); case 'job': return aJob(c);
    case 'skill': return aSkill(c); case 'divlife': return aDivLife(c); case 'future': return aFuture(c); case 'economy': return aEconomy(c);
    case 'news': return aNews(c); case 'casino': return aCasino(c); case 'goal': return aGoal(c); case 'compare': return aCompare(c);
    case 'report': return aReport(c); case 'second': return aSecond(c); case 'stress': return aStress(c); case 'debt': return aDebt(c);
    case 'cost': return aCost(c); case 'contract': return aContract(c); case 'stock': return aStock(c); case 'lstock': return aLStock(c); case 'greet': return aGreet(c);
    case 'help': return aHelp(c); default: return aHelp(c, true);
  }
}
export { clamp };
