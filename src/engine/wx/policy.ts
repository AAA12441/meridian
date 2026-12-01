// 中央銀行（金融政策）と政府（財政・通商政策）。国ごとに方針が異なり、状況に応じて自動で決定する。
import { gauss, type Rng } from '../rng';
import { COUNTRY_MAP, HOME } from './countries';
import { INDUSTRY_MAP } from './industries';
import { MONTH, QUARTER, clamp, nominalGdp } from './model';
import type { CountryId, CountryState, IndustryId, PolicyInst, PolicyKind, WxState } from './types';

/** 政策金利の理想値（テイラー・ルール。タカ派ほど物価を、ハト派ほど景気を重視） */
export function taylor(c: CountryState) {
  const d = COUNTRY_MAP[c.id];
  const rStar = 0.5 + c.pot * 0.4;
  const h = d.cb.hawk;
  let r = rStar + c.infl + (0.4 + h * 0.8) * (c.infl - d.target) + (0.9 - h * 0.5) * c.gap - c.stress * 3;
  // 中央銀行の性格による上乗せ（macro.ts の cbFocus）
  const m = c.mx;
  if (m) {
    if (m.focus === 'employment') r += (c.nairu - c.unemp) * 0.35;
    if (m.focus === 'stability') r -= c.stress * 2 + Math.max(0, m.std) * 0.5;
    if (m.focus === 'currency') r += clamp(-fxYoY(c) * 100, -10, 30) * 0.08; // 自国通貨安には利上げで対応
    if (m.focus === 'growth') r -= 0.25;
    // 物価への信頼が揺らいでいるときは、物価により強く反応する
    r += (1 - m.cred) * 0.4 * (c.infl - d.target);
  }
  return r;
}

/** 円に対する過去1年の自国通貨の変化（対数。上昇＝通貨高） */
function fxYoY(c: CountryState) {
  if (c.id === HOME || c.hist.length < 4) return 0;
  return Math.log(c.fx / c.hist[c.hist.length - 4].fx);
}

/** 次回会合の市場の織り込み：判断材料のぶれを正規分布で表し、利下げ・据え置き・利上げの確率と期待値を出す */
export function marketProbs(c: CountryState, bias: number): { cut: number; hold: number; hike: number; exp: number } {
  const zs = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2];
  let cut = 0, hold = 0, hike = 0, exp = 0, tw = 0;
  for (const z of zs) {
    const wgt = Math.exp(-z * z / 2);
    const mv = plannedMove(c, bias + z * 0.3);
    tw += wgt; exp += mv * wgt;
    if (mv > 0) hike += wgt; else if (mv < 0) cut += wgt; else hold += wgt;
  }
  return { cut: cut / tw, hold: hold / tw, hike: hike / tw, exp: Math.round(exp / tw * 1000) / 1000 };
}

const floorOf = (c: CountryState) => (COUNTRY_MAP[c.id].safe > 0.8 ? -0.75 : COUNTRY_MAP[c.id].cb.qe > 0.6 ? -0.25 : 0);
const round25 = (x: number) => Math.round(x * 4) / 4;

/** 次回会合の変更幅（据え置き＝0） */
export function plannedMove(c: CountryState, noise = 0): number {
  const d = COUNTRY_MAP[c.id];
  const gap = taylor(c) + noise - c.rate;
  const pace = 1 - d.cb.inertia;
  // 物価が目標から大きく外れているときは大幅な変更も辞さない
  const lim = Math.abs(c.infl - d.target) > 5 ? 2 : Math.abs(c.infl - d.target) > 2.5 ? 1 : 0.75;
  let mv = round25(clamp(gap * (pace + 0.15), -lim, lim));
  if (Math.abs(gap) < 0.35) mv = 0;
  if (c.rate + mv < floorOf(c)) mv = round25(floorOf(c) - c.rate);
  return mv;
}

export interface CbResult { country: CountryId; move: number; consensus: number; surprise: number; qe: 'qe' | 'qt' | null; emergency: boolean; /** 市場が織り込んでいた変更幅（確率で加重）。市場はこの値との差に反応する */ expected: number }

/** 中央銀行の会合（月1回）。会合の5日前に市場予想を作る */
export function stepCentralBank(w: WxState, c: CountryState, day: number, r: Rng): CbResult | null {
  if (c.id === HOME) return null; // 国内は既存の金融政策モデル（瑞穂中央銀行）が担当
  const d = COUNTRY_MAP[c.id];
  // 緊急対応：金融危機
  if (c.stress > 0.62 && c.cbStance !== 'emergency') {
    const mv = Math.max(round25(floorOf(c) - c.rate), -1.0);
    c.rate += mv;
    c.qe += 4 * d.cb.qe;
    c.stress = Math.max(0, c.stress - 0.12);
    c.cbStance = 'emergency';
    if (c.mx) c.mx.guide = 'ease';
    return { country: c.id, move: mv, consensus: 0, surprise: mv, qe: 'qe', emergency: true, expected: 0 };
  }
  if (day === c.nextMeeting - 5) {
    const bias = gauss(r) * 0.35; // 市場の見方のずれ
    c.consensus = plannedMove(c, bias);
    if (c.mx) c.mx.prob = marketProbs(c, bias);
  }
  if (day < c.nextMeeting) return null;
  const consensus = c.consensus ?? plannedMove(c);
  let move = plannedMove(c);
  // 予想外の決定（政策当局の独自判断）
  if (r.next() < 0.1) move += r.next() < 0.5 ? 0.25 : -0.25;
  if (c.rate + move < floorOf(c)) move = round25(floorOf(c) - c.rate);
  c.rate = Math.round((c.rate + move) * 100) / 100;
  // 量的緩和・引き締め
  let qe: CbResult['qe'] = null;
  if (c.rate <= floorOf(c) + 0.3 && (c.gap < -1.5 || c.stress > 0.35) && d.cb.qe > 0.2) { c.qe += 3 * d.cb.qe; qe = 'qe'; }
  else if (c.qe > 8 && c.infl > COUNTRY_MAP[c.id].target + 0.8 && c.gap > -0.5) { c.qe = Math.max(0, c.qe - 2); qe = 'qt'; }
  c.cbStance = c.stress > 0.62 ? 'emergency' : qe === 'qe' ? 'qe' : qe === 'qt' ? 'qt' : move > 0 ? 'hike' : move < 0 ? 'cut' : 'hold';
  const expected = c.mx?.prob?.exp ?? consensus;
  // 政策発表後の今後の方針（フォワードガイダンス）
  if (c.mx) {
    const gap2 = taylor(c) - c.rate;
    c.mx.guide = gap2 > 0.5 ? 'tighten' : gap2 < -0.5 ? 'ease' : Math.abs(gap2) < 0.2 ? 'hold' : 'watch';
    c.mx.prob = null;
  }
  c.consensus = null;
  c.nextMeeting = day + MONTH;
  return { country: c.id, move, consensus, surprise: move - consensus, qe, emergency: false, expected };
}

export const POLICY_NAME: Record<PolicyKind, string> = {
  infra: '公共インフラ投資', taxcut: '減税', taxhike: '増税', subsidy: '企業補助金', chips: '半導体産業支援', green: '再生可能エネルギー支援',
  housing: '住宅購入支援', stimulus: '消費刺激策', tariff: '輸入関税の引き上げ', exportban: '輸出規制', austerity: '財政支出の削減', rescue: '経済危機対策（金融支援）',
};

/** 政策の財政効果（GDP比%・正＝景気刺激） */
export function fiscalOf(p: PolicyInst) {
  switch (p.kind) {
    case 'infra': case 'stimulus': case 'taxcut': case 'housing': case 'rescue': return p.size;
    case 'subsidy': case 'chips': case 'green': return p.size * 0.6;
    case 'austerity': case 'taxhike': return -p.size;
    default: return 0;
  }
}

/** 政府の政策決定（四半期ごと）。新しく決めた政策を返す */
export function stepGovernment(w: WxState, c: CountryState, day: number, r: Rng): PolicyInst | null {
  // 期限切れの政策を外す
  c.policies = c.policies.filter((p) => p.end > day);
  c.fiscal = c.policies.reduce((a, p) => a + fiscalOf(p), 0);
  c.tariff = 3 + c.policies.filter((p) => p.kind === 'tariff').reduce((a, p) => a + p.size, 0);
  if (c.id === HOME) return null; // 国内の財政は既存モデルに含まれる（ニュースのみ別途）
  if (c.policies.length >= 4 || r.next() < 0.45) return null;
  const d = COUNTRY_MAP[c.id];
  const has = (k: PolicyKind) => c.policies.some((p) => p.kind === k);
  const opts: { k: PolicyKind; w: number; size: number; q: number; ind?: IndustryId; target?: CountryId }[] = [];
  const room = clamp(1.6 - c.debt / 120 - c.rating / 6, 0.1, 1.5);
  if (c.stress > 0.45 && !has('rescue')) opts.push({ k: 'rescue', w: 6, size: 1.5, q: 4 });
  // 金融政策が下限に張り付いてデフレ気味なら、景気が深い後退でなくても財政で下支えする
  const trap = c.rate <= floorOf(c) + 0.3 && c.infl < d.target - 1.5;
  if (c.gap < -1.5 || trap) {
    if (!has('stimulus')) opts.push({ k: 'stimulus', w: 3 * room, size: 0.6 + r.next() * 0.8, q: 4 });
    if (!has('infra')) opts.push({ k: 'infra', w: 2 * room, size: 0.5 + r.next() * 0.6, q: 8 });
    if (!has('taxcut')) opts.push({ k: 'taxcut', w: 1.5 * room, size: 0.4 + r.next() * 0.5, q: 8 });
    if (c.hpiMom < -2 && !has('housing')) opts.push({ k: 'housing', w: 1.5, size: 0.3, q: 6 });
  }
  if ((c.debt > 140 || c.rating > 5) && c.gap > -1 && !trap && c.infl > d.target - 1 && !has('austerity')) opts.push({ k: 'austerity', w: 2.5, size: 0.5 + r.next() * 0.5, q: 8 });
  if (c.gap > 1.8 && c.infl > d.target + 1.5 && !has('taxhike')) opts.push({ k: 'taxhike', w: 1.5, size: 0.4, q: 6 });
  // 産業政策：その国の強い（または育てたい）産業へ
  if (d.tech > 70 && !has('chips')) opts.push({ k: 'chips', w: 0.6 + ((d.ind.foundry ?? 0) + (d.ind.chipdesign ?? 0) + (d.ind.memory ?? 0)) / 60, size: 0.2 + r.next() * 0.2, q: 12, ind: 'foundry' });
  if (!has('green')) opts.push({ k: 'green', w: 0.5 + ((d.ind.renew ?? 0) + (d.ind.ev ?? 0)) / 60, size: 0.2, q: 12, ind: (d.ind.ev ?? 0) > (d.ind.renew ?? 0) ? 'ev' : 'renew' });
  if (!has('subsidy')) {
    const top = (Object.entries(d.ind) as [IndustryId, number][]).sort((a, b) => b[1] - a[1])[0];
    if (top) opts.push({ k: 'subsidy', w: 0.5, size: 0.15, q: 8, ind: top[0] });
  }
  // 通商政策：地政学リスクと貿易赤字が大きいと関税・輸出規制に傾く
  const deficitPartner = c.partners[0]?.id;
  if (w.tension > 0.35 && c.tb < 0 && deficitPartner && !has('tariff')) opts.push({ k: 'tariff', w: w.tension * 3, size: 5 + Math.round(r.next() * 15), q: 8, target: deficitPartner });
  if (w.tension > 0.5 && d.tech > 80 && !has('exportban')) {
    const rival = (['huaron', 'armelia'] as CountryId[]).find((x) => x !== c.id);
    if (rival) opts.push({ k: 'exportban', w: w.tension * 1.5, size: 1, q: 12, target: rival, ind: 'chipdesign' });
  }
  if (!opts.length) return null;
  const tot = opts.reduce((a, o) => a + o.w, 0);
  let x = r.next() * tot;
  const o = opts.find((p) => (x -= p.w) < 0) ?? opts[0];
  const p: PolicyInst = { kind: o.k, start: day, end: day + o.q * QUARTER / 4 * 4 / 4 * 1, size: Math.round(o.size * 100) / 100, target: o.target, ind: o.ind };
  p.end = day + Math.round(o.q * QUARTER / 4);
  c.policies.push(p);
  c.fiscal = c.policies.reduce((a, q) => a + fiscalOf(q), 0);
  c.tariff = 3 + c.policies.filter((q) => q.kind === 'tariff').reduce((a, q) => a + q.size, 0);
  if (p.kind === 'rescue') {
    c.stress = Math.max(0, c.stress - 0.15); c.debt += 4;
    // 公的資金の注入：銀行の自己資本を補い、融資基準を緩める
    if (c.mx) { c.mx.cap += 3; c.mx.std = Math.max(-0.5, c.mx.std - 0.3); }
  }
  return p;
}

/** 政策の産業への効果（年率%の需要押し上げ） */
export function policyIndustryBoost(w: WxState): Partial<Record<IndustryId, number>> {
  const out: Partial<Record<IndustryId, number>> = {};
  for (const c of w.countries) {
    const share = nominalGdp(c) / 9000;
    for (const p of c.policies) {
      if (!p.ind) continue;
      const k = p.kind === 'exportban' ? -1.5 : p.kind === 'chips' ? 6 : p.kind === 'green' ? 5 : 3;
      out[p.ind] = (out[p.ind] ?? 0) + k * p.size * Math.min(1, share * 3);
      if (p.kind === 'chips') { out.semiequip = (out.semiequip ?? 0) + 4 * p.size * Math.min(1, share * 3); }
    }
  }
  for (const k of Object.keys(out) as IndustryId[]) out[k] = clamp(out[k]!, -5, 5);
  void INDUSTRY_MAP;
  return out;
}
