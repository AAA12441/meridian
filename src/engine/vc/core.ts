// ベンチャー企業の成長のシミュレーション（純粋な計算。ゲーム本体に依存しない）
// ・企業価値の本当の水準は VBASE×exp(L)。L は月1回、能力・業界の景気・国の環境・出来事で動く
// ・資金調達ラウンドは「資金が少なくなった」か「予定の時期」に行う。成功するかは進み具合・調達能力・資金調達の環境で決まる
// ・結果（上場・買収・破綻・清算）は最初から決めない。成長の計算を重ねた結果として決まる
// ・乱数は呼び出し側が渡す（ゲームでは s.vc.rs。世界経済・メインの乱数は使わない）
import { ATTR_NAME, BUYERS, FAM_JP, FAM_W, GIV_JP, GIV_W, IPO_DIL, IPO_MIN, LEADS, MONTH, NAME_A, NAME_B, NAME_SUF, SEC, SECS, STAGES, VBASE } from './data';
import type { Attr, AttrKey, Round, Stage, VEvent, Venture, VSec } from './types';

export interface Climate {
  /** 資金調達のしやすさ（1が平常。金融危機・金利上昇で下がり、好況・ブームで上がる） */
  fund: number;
  /** 評価額の倍率（1が平常。市場の熱気） */
  val: number;
  /** 業界の勢い（-1〜1） */
  heat: number;
  /** 上場の窓（0〜1。株式市場が強いほど開く） */
  ipo: number;
  /** 国の環境（-1〜1。成長・政治の安定・技術力） */
  ctry: number;
  /** 補助金の出やすさ（0〜1。政府の産業政策） */
  sub: number;
}
export const NEUTRAL: Climate = { fund: 1, val: 1, heat: 0, ipo: 0.5, ctry: 0, sub: 0.3 };

/** 1か月分の計算で外に知らせる出来事 */
export interface CoreOut {
  ev: VEvent[];
  roundOpened?: Round;
  /** 上場の告知 */
  ipoPlanned?: boolean;
  exit?: boolean;
}

export interface CoreEnv {
  rnd(): number;
  day: number;
  clim(v: Venture): Climate;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const gauss = (rnd: () => number) => { const u = Math.max(1e-12, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const pick = <T>(rnd: () => number, xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length) % xs.length];
const r2 = (x: number) => Math.round(x * 100) / 100;

/** 本当の企業価値（非公開） */
export const trueVal = (v: Venture) => VBASE * Math.exp(v.L);
/** 能力の総合（偏差値のような尺度。標準偏差がおよそ1） */
export function quality(a: Attr): number {
  const q = a.tech * 0.2 + a.ceo * 0.22 + a.mkt * 0.18 + a.moat * 0.14 + a.monet * 0.14 + a.rnd * 0.07 + a.raise * 0.05;
  return (q - 50) / 6.6;
}

/** 調整できる係数（バランスの検証で使う） */
export const TUNE = {
  mu0: 0.025,      // 毎月の成長の基準
  muQ: 0.025,      // 能力の影響
  muSt: 0.016,    // 段階が進むほど成長が遅くなる
  muHeat: 0.02,   // 業界の勢い
  muCtry: 0.01,   // 国の環境
  sigMul: 0.5,   // ばらつきの倍率
  evMul: 1,       // 出来事の頻度
  maRate: 0.01, // 買収の基準（月あたり）
  rNoise: 0.08,   // 調達のときの評価額のばらつき
  ipoLo: 1.0,    // 上場の公募価格（本当の価値に対する下限）
  fire: 0.3,     // 資金が尽きたときに事業を売却できる確率の基準
  ipoMul: 1.5,      // 上場の起きやすさ
  extPen: 0.3,   // 同じ段階での調達を重ねるほど成功しにくい
  sigSt: 0.08,    // 段階が進むほど値動きが落ち着く
  ma0: 0.6,      // 買収されやすさ（段階0）と段階ごとの増え方
  maSt: 0.45,
  fireLo: 0.15,   // 資金が尽きたときの売却価格（本当の価値に対する下限）
  maLo: 0.8,      // 健全な会社の買収価格（本当の価値に対する下限）
  births: 10,      // 1か月に生まれる会社の数の目安
  sat: 1.2,       // 大きくなった会社ほど成長が鈍る（L が satAt を超えた分の指数で弱める）
  satAt: 5.5,
};

// ---------------------------------------------------------------- 誕生
export interface BirthCtx { iso: string; tech: number; stab: number; growth: number; jp: boolean }

export function newVenture(id: string, sec: VSec, c: BirthCtx, day: number, rnd: () => number, used: Set<string>, clim: Climate): Venture {
  const d = SEC[sec];
  const g = () => gauss(rnd);
  const at = (base: number, sd = 16) => Math.round(clamp(base + g() * sd, 3, 98));
  const techAdj = (c.tech - 60) / 3;
  const a: Attr = {
    tech: at(50 + techAdj), ceo: at(50), mkt: at(50 + clim.heat * 10), moat: at(46), fin: at(50),
    raise: at(48 + techAdj / 2), rnd: at(50 + techAdj / 2 + d.deep * 4), monet: at(50 - d.deep * 8), fame: at(25, 12),
    fraud: Math.round(clamp(22 + g() * 16 + (60 - c.stab) / 4, 2, 95)),
  };
  let name = '';
  for (let k = 0; k < 40; k++) {
    name = pick(rnd, NAME_A) + pick(rnd, NAME_B) + pick(rnd, NAME_SUF[sec]);
    if (!used.has(name)) break;
  }
  used.add(name);
  const fd = c.jp ? `${pick(rnd, FAM_JP)} ${pick(rnd, GIV_JP)}` : `${pick(rnd, GIV_W)}・${pick(rnd, FAM_W)}`;
  const cap0 = Math.round((100 + Math.floor(rnd() * 20) * 50) * 1e4);
  const L = g() * 0.3 + quality(a) * 0.12;
  const v: Venture = {
    id, n: name, iso: c.iso, sec, desc: pick(rnd, d.desc), fd, born: day, cap0, emp: 2 + Math.floor(rnd() * 4), st: 0, status: 'active', a,
    L, Lr: L, cash: cap0, burn: 150e4 * d.burn, rev: 0, shares: 10_000_000, pps: 0, post: 0, mark: 0, next: day, fail: 0, raised: 0, inv: 1,
    ev: [], vh: [], rh: [], md: Math.floor(rnd() * MONTH), rounds: [],
  };
  const V = trueVal(v) * clim.val;
  v.post = v.mark = Math.round(V);
  v.pps = V / v.shares;
  pushVh(v, day);
  return v;
}

/** 評価額の記録（画面のグラフ用）。百万円単位に丸め、36件を超えたら古い半分を間引く（期間全体を残しつつセーブを小さく） */
export function pushVh(v: Venture, day: number, max = 36) {
  const h = v.vh;
  const val = Math.round(v.mark / 1e6) * 1e6;
  if (h.length && h[h.length - 1][0] === day) h[h.length - 1][1] = val; else h.push([day, val]);
  if (h.length > max) { const half = Math.floor(h.length / 2); v.vh = h.filter((_, i) => i >= half || i % 2 === 0); }
}
/** 出口を迎えた会社の記録を小さくする（画面に出す分だけ残す） */
export function slimEnded(v: Venture) {
  v.rh = [];
  if (v.ev.length > 6) v.ev.length = 6;
  while (v.vh.length > 24) { const half = Math.floor(v.vh.length / 2); v.vh = v.vh.filter((_, i) => i >= half || i % 2 === 0); }
}

// ---------------------------------------------------------------- 表示用の値
export function revenueOf(v: Venture): number {
  const d = SEC[v.sec];
  const base = trueVal(v) / d.ps * (0.45 + v.a.monet / 100);
  const pre = v.st < d.revFrom ? 0.08 * (v.st + 1) / (d.revFrom + 1) : 1;
  const fake = v.scandal ? 1 : 1 + Math.max(0, v.a.fraud - 50) / 120;
  return Math.round(base * pre * fake);
}
/** 推定評価額（公表値）。直近の調達の評価額に、その後の公表された進み具合を一部だけ反映する */
export function markOf(v: Venture): number {
  if (v.status === 'dead') return 0;
  const k = Math.exp(clamp(0.55 * (v.L - v.Lr), -2.5, 1.2));
  return Math.round(v.post * k * (v.scandal ? 0.25 : 1));
}
export function employees(v: Venture): number {
  const st = STAGES[v.st];
  return Math.max(2, Math.round(st.emp * Math.exp(clamp((v.L - v.Lr) * 0.4, -1, 1)) * (0.7 + v.a.ceo / 170)));
}

// ---------------------------------------------------------------- 1か月の計算
export function monthStep(v: Venture, env: CoreEnv): CoreOut {
  const out: CoreOut = { ev: [] };
  if (v.status !== 'active') return out;
  const rnd = env.rnd, day = env.day, d = SEC[v.sec], cl = env.clim(v);
  const ev = (k: string, t: string, tone: VEvent['tone']) => { const e = { d: day, k, t, tone }; v.ev.unshift(e); if (v.ev.length > 6) v.ev.length = 6; out.ev.push(e); };
  const age = (day - v.born) / MONTH;
  const z = quality(v.a);

  // 成長（潜在値）
  let mu = TUNE.mu0 + TUNE.muQ * z + d.mu - TUNE.muSt * v.st + TUNE.muHeat * cl.heat + TUNE.muCtry * cl.ctry - (v.scandal ? 0.05 : 0) - (d.deep > 0.7 && age < 30 ? 0.015 : 0);
  let sig = d.sig * TUNE.sigMul * Math.max(0.5, 1.2 - TUNE.sigSt * v.st);
  // 大きくなった会社ほど成長が鈍り、値動きも出来事の影響も落ち着く（下がりやすくはしない）
  let jm = 1;
  if (v.L > TUNE.satAt) { const damp = Math.exp(-(v.L - TUNE.satAt) * TUNE.sat); if (mu > 0) mu *= damp; jm = 0.45 + 0.55 * damp; sig *= jm; }
  v.L += mu + sig * gauss(rnd);

  // 出来事（能力・財務・景気を反映）
  const E = TUNE.evMul;
  const P = (p: number) => rnd() < p * E;
  if (P(0.012 + v.a.tech * v.a.rnd / 1e4 * 0.02)) { v.L += jm * (0.25 + rnd() * 0.3); v.a.fame = Math.min(99, v.a.fame + 4); ev('product', '新製品の開発に成功', 'pos'); }
  else if (P(0.006 + (v.a.fame + v.a.ceo) / 200 * 0.012) && v.st >= 1) { v.L += jm * (0.18 + rnd() * 0.2); v.a.fame = Math.min(99, v.a.fame + 3); ev('alliance', `${pick(rnd, BUYERS)}と業務提携`, 'pos'); }
  else if (P(v.a.rnd / 100 * 0.018)) { v.a.moat = Math.min(98, v.a.moat + 3 + Math.floor(rnd() * 4)); v.L += jm * (0.08); ev('patent', '重要な特許を取得', 'pos'); }
  else if (d.sub && P(0.012 * (0.4 + cl.sub))) { const amt = Math.round(Math.min(trueVal(v) * 0.05, 30e8) * (0.4 + rnd() * 0.6)); v.cash += amt; v.L += jm * (0.05); ev('subsidy', `政府の補助金を獲得（${Math.round(amt / 1e6) / 100}億円）`, 'pos'); }
  else if (v.st >= 3 && P(0.01 + (v.a.ceo - 50) / 5000)) { v.L += jm * (0.15 + rnd() * 0.15); ev('global', '海外市場に進出', 'pos'); }
  else if (v.st >= d.revFrom && P(0.006 + Math.max(0, v.a.monet - 50) / 2500)) { v.L += jm * (0.3 + rnd() * 0.25); ev('surge', '売上高が急増', 'pos'); }
  else if (d.deep >= 0.4 && age > 18 && P(0.0035 * d.deep * (v.a.tech + v.a.rnd) / 110)) { v.L += Math.max(jm, 0.7) * (0.9 + rnd() * 0.9); v.a.moat = Math.min(98, v.a.moat + 10); v.a.fame = Math.min(99, v.a.fame + 15); ev('break', '技術革新に成功（長年の研究開発が実を結ぶ）', 'pos'); }
  if (P(0.012 * (1 - v.a.moat / 110) * (1 + Math.max(0, cl.heat)))) { v.a.moat = Math.max(2, v.a.moat - 5); v.L -= jm * (0.12 + rnd() * 0.15); ev('rival', '強力な競合企業が登場', 'neg'); }
  else if (P(0.006 + d.deep * 0.01)) { v.L -= jm * (0.25 + rnd() * 0.25 * (1 + d.deep)); ev('rdfail', '研究開発が失敗', 'neg'); }
  else if (P(0.004 * (110 - v.a.ceo) / 60)) { v.a.ceo = Math.max(5, v.a.ceo - 12 - Math.floor(rnd() * 10)); v.L -= jm * (0.15 + rnd() * 0.15); ev('ceo', '経営者が辞任', 'neg'); }
  if (!v.scandal && v.a.fraud >= 55 && P((v.a.fraud - 55) / 45 * 0.012)) {
    v.scandal = true; v.L -= jm * (1.3 + rnd() * 1.2); v.a.fame = Math.max(1, v.a.fame - 25); v.cash *= 0.35; v.fail += 2;
    ev('fraud', '会計不正が発覚', 'neg');
  }

  // 資金：売上を含めた純額で減っていく
  v.cash -= v.burn;
  v.rev = revenueOf(v);
  v.emp = employees(v);
  v.rh.push(v.rev); if (v.rh.length > 13) v.rh.shift();

  // 上場の予定日
  if (v.ipoDay !== undefined) {
    if (day >= v.ipoDay) { doIpo(v, env, cl); out.exit = true; ev('ipo', '株式市場に上場', 'pos'); }
    v.mark = markOf(v); pushVh(v, day);
    return out;
  }

  // 通常の買収（健全な会社）
  const V = trueVal(v);
  if (!v.r && V > v.post * 0.55 && rnd() < TUNE.maRate * d.ma * (TUNE.ma0 + v.st * TUNE.maSt) * cl.fund) {
    const val = Math.round(V * cl.val * (TUNE.maLo + rnd() * 0.6));
    exitTo(v, 'acq', val, day, pick(rnd, BUYERS));
    ev('acq', `${v.exit!.by}が${fmtOku(val)}で買収`, 'pos');
    out.exit = true; return out;
  }

  // 上場の判断（シリーズC以降・評価額・上場の窓）
  if (!v.r && v.st >= 3 && !v.scandal && v.fail === 0 && V * cl.val >= IPO_MIN * (v.st === 3 ? 1.3 : 1) && rnd() < (v.st === 5 ? 0.3 : v.st === 4 ? 0.12 : 0.05) * cl.ipo * 2 * TUNE.ipoMul) {
    v.ipoDay = day + MONTH;
    out.ipoPlanned = true;
    ev('ipoplan', '上場の承認を受け、上場日が決まりました', 'pos');
  }

  // 資金調達
  const runway = v.burn > 0 ? v.cash / v.burn : 99;
  if (!v.r && v.ipoDay === undefined && (day >= v.next || runway < 4)) {
    const r = tryRaise(v, env, cl);
    if (r) { v.r = r; out.roundOpened = r; ev('round', `${STAGES[r.st].name}${r.kind === 'ext' ? '（追加）' : r.kind === 'down' ? '（評価額を下げて）' : ''}の資金調達を開始（${fmtOku(r.amt)}）`, r.kind === 'down' ? 'neg' : 'pos'); }
    else {
      v.fail++; v.burn = Math.max(v.burn * 0.85, 60e4 * SEC[v.sec].burn * (1 + v.st)); v.next = day + MONTH * 2;
      ev('raisefail', '資金調達に失敗', 'neg');
    }
  }

  // 資金枯渇
  if (!v.r && v.cash <= 0) {
    if (V > v.post * 0.15 && rnd() < (TUNE.fire + v.a.moat / 400) * Math.min(1, 0.35 + v.st * 0.25)) {
      const val = Math.round(V * cl.val * (TUNE.fireLo + rnd() * 0.45));
      exitTo(v, 'acq', val, day, pick(rnd, BUYERS));
      ev('fire', `資金が尽き、${v.exit!.by}に${fmtOku(val)}で事業を売却`, 'neg');
      out.exit = true; return out;
    }
    if (!v.scandal && rnd() < 0.25 * v.a.raise / 60 * cl.fund) {
      // 既存の株主からのつなぎ資金（評価額を下げて新株を発行）
      const amt = Math.max(v.burn * 4, 2000e4);
      const pre = Math.max(v.post * 0.3, V * 0.6);
      issue(v, pre, amt, 'down', '既存の株主', day);
      v.cash = amt; v.burn *= 0.8;
      ev('bridge', `既存の株主からつなぎ資金を調達（${fmtOku(amt)}）`, 'neg');
    } else {
      ev('broke', '資金が尽き、経営破綻', 'neg');
      exitTo(v, 'dead', 0, day);
      out.exit = true; return out;
    }
  }

  // 長く次の段階に進めない会社は事業をたたむ（資金が残っていれば清算して分配、なければ破綻）
  const lastUp = [...v.rounds].reverse().find((x) => x.kind === 'up');
  const stall = (day - (lastUp?.d ?? v.born)) / MONTH;
  if (!v.r && stall > 30 + v.st * 6 && rnd() < 0.08) {
    if (v.cash > v.burn * 2) { const resid = Math.round(v.cash * 0.85); exitTo(v, 'liq', resid, day); ev('liq', `成長が止まり、会社を清算（残余財産${fmtOku(resid)}を株主に分配）`, 'neg'); }
    else { exitTo(v, 'dead', 0, day); ev('broke', '成長が止まり、事業を終了', 'neg'); }
    out.exit = true; return out;
  }

  // 成長が止まった会社の清算（資金が残っているうちに解散して残りを株主に分配）
  if (!v.r && v.cash > v.burn * 6 && v.L < v.Lr - 1.2 && age > 24 && rnd() < 0.08) {
    const resid = Math.round(v.cash * 0.85);
    exitTo(v, 'liq', resid, day);
    ev('liq', `事業を終了して会社を清算（残余財産${fmtOku(resid)}を株主に分配）`, 'neg');
    out.exit = true; return out;
  }

  v.mark = markOf(v);
  pushVh(v, day);
  return out;
}

export function fmtOku(y: number): string {
  if (y >= 1e12) return `${r2(y / 1e12)}兆円`;
  if (y >= 1e8) return `${Math.round(y / 1e6) / 100}億円`;
  return `${Math.round(y / 1e4).toLocaleString('ja-JP')}万円`;
}

/** 資金調達を試みる。成功ならラウンドを返す（募集は1か月。締め切りで株を発行） */
export function tryRaise(v: Venture, env: CoreEnv, cl: Climate): Round | null {
  const rnd = env.rnd;
  const V = trueVal(v);
  const fake = v.scandal ? 0.6 : 1 + Math.max(0, v.a.fraud - 55) / 150;
  const pre = Math.round(V * cl.val * fake * Math.exp(gauss(rnd) * TUNE.rNoise));
  const prog = Math.log(Math.max(1e-6, pre / Math.max(1, v.post)));
  // 同じ段階で何度も調達している会社は、投資家の関心が薄れる
  const same = v.rounds.filter((x) => x.st === v.st).length;
  const p = clamp(0.45 + 0.5 * prog + (v.a.raise - 50) / 120 + (cl.fund - 1) * 0.9 - v.fail * 0.08 - (v.scandal ? 0.35 : 0) - Math.max(0, same - 1) * TUNE.extPen, 0.03, 0.97);
  if (rnd() >= p) return null;
  let st = v.st;
  while (st < 5 && pre >= STAGES[st + 1].min && st <= v.st) st = (st + 1) as Stage;
  const kind: Round['kind'] = st > v.st || v.rounds.length === 0 ? 'up' : pre >= v.post * 0.95 ? 'ext' : 'down';
  const dil = STAGES[st].dil * (kind === 'up' ? 1 : 0.6);
  const amt = Math.round(pre * dil / (1 - dil) / 1e4) * 1e4;
  const hot = clamp(0.3 + prog * 0.35 + (v.a.fame - 40) / 120 + cl.heat * 0.2 + (cl.val - 1) * 0.5, 0, 1);
  return { st, kind, open: env.day, close: env.day + MONTH, pre, amt, pps: pre / v.shares, hot: r2(hot), lead: pick(rnd, LEADS), mine: 0, fund: 0 };
}

/** ラウンドの締め切り：新株を発行して資金を受け取る。投資家（プレイヤー）の株数は呼び出し側が計算する */
export function closeRound(v: Venture, env: CoreEnv): Round | null {
  const r = v.r;
  if (!r) return null;
  v.r = undefined;
  issue(v, r.pre, r.amt, r.kind, r.lead, env.day, r.st);
  const st = STAGES[r.st];
  const months = st.months * (0.8 + env.rnd() * 0.4);
  v.burn = Math.max(80e4, v.cash / (months + 4));
  v.next = env.day + Math.round(months * MONTH);
  v.fail = 0;
  v.inv += 1 + Math.floor(env.rnd() * 3);
  return r;
}

function issue(v: Venture, pre: number, amt: number, kind: Round['kind'], lead: string, day: number, st: Stage = v.st) {
  const pps = pre / v.shares;
  const add = Math.round(amt / pps);
  v.shares += add;
  v.pps = pps;
  v.post = Math.round(pre + amt);
  v.cash = Math.max(0, v.cash) + amt;
  v.raised += amt;
  v.st = st;
  v.Lr = v.L;
  v.lead = lead;
  v.mark = v.post;
  v.rounds.push({ d: day, st, kind, pre: Math.round(pre), amt: Math.round(amt), pps, lead });
}

function doIpo(v: Venture, env: CoreEnv, cl: Climate) {
  const V = trueVal(v);
  // 上場の公募価格は、上場できるほど順調な会社なので直近の調達の評価額を上回るのがふつう
  const pre = Math.round(Math.max(V * cl.val * (TUNE.ipoLo + env.rnd() * 0.25), v.post * (1.05 + env.rnd() * 0.35)));
  const amt = Math.round(pre * IPO_DIL / (1 - IPO_DIL));
  // 上場時の公募：新株を発行（既存の株主は希薄化する）
  const pps = pre / v.shares;
  v.shares += Math.round(amt / pps);
  v.post = pre + amt;
  v.pps = pps;
  v.cash += amt;
  v.ipoDay = undefined;
  exitTo(v, 'ipo', v.post, env.day);
  v.exit!.pps = pps;
  v.exit!.pp = v.rounds.map(() => pps);
}

/**
 * 売却・清算の代金の分け方（残余財産の優先分配）。各ラウンドの優先株は投資額の1倍まで普通株より先に受け取る（参加権なし・優先株どうしは同順位）。
 * 普通株に転換したほうが多く受け取れるラウンドは転換する。戻り値は「ラウンドごとの1株あたりの受取額」と「普通株（創業者など）の1株あたりの受取額」
 */
export function waterfall(v: Venture, W: number): { pp: number[]; common: number } {
  const rs = v.rounds.map((r) => ({ sh: Math.round(r.amt / r.pps), amt: r.amt, pps: r.pps }));
  const total = v.shares;
  if (W <= 0) return { pp: rs.map(() => 0), common: 0 };
  let pref = new Set<number>();
  let commonPps = W / total;
  for (let it = 0; it < 12; it++) {
    const next = new Set<number>();
    for (let i = 0; i < rs.length; i++) if (rs[i].pps > commonPps * 1.000001) next.add(i);
    // 優先分配（優先株どうしは同順位。足りなければ投資額に比例して分ける）
    let need = 0;
    for (const i of next) need += rs[i].amt;
    const k = need > 0 ? Math.min(1, W / need) : 0;
    const paid: number[] = rs.map((r, i) => (next.has(i) ? r.amt * k : 0));
    const left = W - need * k;
    let cs = total;
    for (const i of next) cs -= rs[i].sh;
    const cp = cs > 0 ? left / cs : 0;
    const same = next.size === pref.size && [...next].every((i) => pref.has(i));
    pref = next; commonPps = cp;
    if (same) {
      return { pp: rs.map((r, i) => (pref.has(i) ? (r.sh > 0 ? paid[i] / r.sh : 0) : cp)), common: cp };
    }
  }
  return { pp: rs.map(() => W / total), common: W / total };
}

export function exitTo(v: Venture, k: 'ipo' | 'acq' | 'dead' | 'liq', val: number, day: number, by?: string) {
  v.status = k === 'ipo' ? 'ipo' : k === 'acq' ? 'acq' : 'dead';
  v.r = undefined;
  const w = k === 'dead' ? { pp: v.rounds.map(() => 0), common: 0 } : k === 'ipo' ? { pp: v.rounds.map(() => val / v.shares), common: val / v.shares } : waterfall(v, val);
  const pps = w.common;
  v.exit = { d: day, k, val: Math.round(val), pps, by, pp: w.pp };
  v.mark = k === 'dead' ? 0 : Math.round(val);
  pushVh(v, day);
  slimEnded(v);
}

/** 1株あたりの今の推定価値 */
export const markPps = (v: Venture) => (v.status === 'active' ? markOf(v) / v.shares : v.exit ? v.exit.pps : 0);
/** 出口でラウンド ri の株1株が受け取る額 */
export const exitPps = (v: Venture, ri: number | undefined) => (!v.exit ? 0 : ri !== undefined && v.exit.pp && v.exit.pp[ri] !== undefined ? v.exit.pp[ri] : v.exit.pps);

// ---------------------------------------------------------------- 誕生する業種と国
export function pickSector(rnd: () => number, tags: string[], tech: number, heat: (s: VSec) => number): VSec {
  const ws = SECS.map((d) => {
    let w = d.w * (1 + d.tags.filter((t) => tags.includes(t)).length * 0.5) * (1 + heat(d.id) * 0.8);
    if (d.deep >= 0.8) w *= Math.max(0.2, (tech - 40) / 40);
    return Math.max(0.01, w);
  });
  let x = rnd() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < SECS.length; i++) { x -= ws[i]; if (x < 0) return SECS[i].id; }
  return 'ai';
}

/** 内部の能力の名前（説明用） */
export const attrLabel = (k: AttrKey) => ATTR_NAME[k];
