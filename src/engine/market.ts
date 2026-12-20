import { CYCLES, domesticRows, DIFFICULTY, EPOCH, MAX_CANDLES, MAX_TICKS, SECTOR_MAP, SECTORS, TICKS_PER_DAY, priceLimit } from './data';
import { gauss, type Rng } from './rng';
import { dayDraws, idioDayVol, marketBeta, marketDraw, MKT_DAY, nextVarianceRatio, SEC_DAY, sectorRel, totalDayVol } from './pricemodel';
import type { Company, Difficulty, Economy, GameState, SectorId } from './types';
import { wxOf } from './wx/registry';
import { ALL_PROFILES, FOREIGN_SEEDS } from './wx/companies';

/** 海外企業の本来の利益率（創業時の事業構造。競争で少しずつ薄まるが、一律12%には戻さない） */
const SEED_MARGIN = new Map(FOREIGN_SEEDS.map((x) => [x.ticker, x.margin]));
export function baseMargin(c: Company): number {
  const m = SEED_MARGIN.get(c.ticker);
  return m === undefined ? 0.12 : Math.max(0.04, m * 0.85 + 0.12 * 0.15);
}

/** 国内企業か（所属国家が未設定＝瑞穂国） */
export const isHome = (c: Pick<Company, 'cty'>) => !c.cty || c.cty === 'mizuho';

/** 収益力（赤字企業でも成長性からみた潜在的な利益率を使う） */
function earningPower(c: Company): number {
  return Math.max(c.margin, 0.035 + c.growth * 0.28);
}

/**
 * v19：成長率に応じたPERの倍率。成長が業界の想定より鈍ると、PERも市場の平均に向かって下がる（高い評価は成長が続く前提）。
 * 成長率gに見合うPERを 15×(1＋(g−5%)×10) とし、業界の成長率のときの値との比を掛ける（0.35〜1.6倍）。
 * 業界の成長率が5%以下の業界は従来どおり（直線で1.5倍）。成長株が「成長産業だから」上がり続けないようにする
 */
export function growthPEFactor(g: number, secG: number): number {
  if (secG <= 0.05) return 1 + (g - secG) * 1.5;
  const implied = (x: number) => Math.max(0.2, 1 + (x - 0.05) * 10);
  return Math.max(0.35, Math.min(1.6, implied(g) / implied(secG)));
}

export function fairPE(c: Company, e: Economy): number {
  const sec = SECTOR_MAP[c.sector];
  let pe = sec.basePE * growthPEFactor(c.growth, sec.growth) * (c.peMul ?? 1);
  pe *= 1 - (e.rate - 2) * 0.045 * sec.rateSens;
  pe *= 1 + 0.12 * e.sentiment;
  return Math.max(4, Math.min(120, pe));
}

export function fairValue(c: Company, e: Economy): number {
  const sps = c.revenue / c.shares;
  return Math.max(1, sps * earningPower(c) * 0.7 * fairPE(c, e));
}

export function eps(c: Company): number {
  return (c.revenue * c.margin * 0.7) / c.shares;
}

export function per(c: Company): number | null {
  const e = eps(c);
  return e > 0 ? c.price / e : null;
}

export function marketCap(c: Company): number {
  return c.price * c.shares;
}

/** 1日あたりの平均売買代金（流動性） */
export function liquidity(c: Company): number {
  const turnover = 0.0035 + 0.0012 * c.risk;
  return Math.max(2e8, marketCap(c) * turnover);
}

export function spreadRate(c: Company, e: Economy): number {
  const vm = CYCLES[e.state].volMult;
  // v39：値付け業者の撤退（S66）・呼値の細分化（S65）でスプレッドの倍率が変わる（既定は1）
  return (0.0004 + c.risk * 0.0004) * (0.7 + 0.3 * vm) * (c.status === 'distressed' ? 3 : 1) * (c.tc?.spr ?? 1);
}

export function bidAsk(c: Company, e: Economy): { bid: number; ask: number } {
  const s = spreadRate(c, e);
  return { bid: c.price * (1 - s / 2), ask: c.price * (1 + s / 2) };
}

export function initialEconomy(): Economy {
  return {
    state: 'expansion', stateDays: 0, rate: 2.0, inflation: 2.1, sentiment: 0.2, gdp: 2.2, oil: 100,
    indexBase: 0, scheduled: [],
  };
}

export function makeCompany(
  id: string, sector: SectorId, ticker: string, name: string, desc: string,
  price: number, revenueOku: number, margin: number, growth: number, div: number, health: number,
  rng: Rng, e: Economy,
): Company {
  const sec = SECTOR_MAP[sector];
  const c: Company = {
    id, ticker, name, sector, desc,
    shares: 1, price, prevClose: price, dayOpen: price, dayHigh: price, dayLow: price, dayVolume: 0,
    revenue: revenueOku * 1e8, margin, growth, divYield: div,
    vol: sec.vol * (0.85 + rng.next() * 0.35) * (health <= 2 ? 1.15 : 1),
    health, risk: Math.min(5, Math.max(1, sec.risk + (health <= 1 ? 1 : 0) - (health >= 5 ? 1 : 0) + (sec.risk === 1 && health >= 5 ? 1 : 0))),
    beta: sec.cycleBeta * (0.8 + rng.next() * 0.4),
    alpha: 0, flow: 0, pendingShock: 0,
    hue: (sec.hue + Math.floor(rng.next() * 40) - 20 + 360) % 360, shape: Math.floor(rng.next() * 4),
    candles: [], ticks: [], status: 'listed', earningsDay: 0, lastEps: 0,
  };
  c.risk = Math.max(1, Math.min(5, sec.risk + (health <= 1 ? 1 : 0)));
  // v12.4 の高配当企業：成熟した高配当株は市場全体より低いPERで取引される。
  // 配当方針の目標性向に収まるよう、その企業だけ適正PERを下げる（既存企業には付けない）
  const dvp = ALL_PROFILES[ticker]?.dv;
  if (dvp && div > 0) {
    const target: Record<string, number> = { progressive: 0.65, stable: 0.7, reit: 0.85, variable: 0.45, growth: 0.3 };
    const pe0 = fairPE(c, e);
    const mul = (target[dvp.pol ?? 'stable'] ?? 0.7) / (div * pe0);
    if (mul < 1) c.peMul = Math.max(0.45, Math.round(mul * 1000) / 1000);
  }
  // 株価が適正価格の±10%程度になるよう発行済株式数を決める
  const premium = 0.92 + rng.next() * 0.16;
  const sps = (price / premium) / (earningPower(c) * 0.7 * fairPE(c, e));
  c.shares = Math.round(c.revenue / sps / 1000) * 1000;
  c.lastEps = eps(c) / 4;
  return c;
}

export function createCompanies(rng: Rng, e: Economy): Company[] {
  const list: Company[] = [];
  let n = 0;
  for (const [sec, row] of domesticRows()) {
    const [ticker, name, desc, price, , rev, margin, growth, div, health] = row;
    const c = makeCompany(`c${n}`, sec, ticker, name, desc, price, rev, margin, growth, div, health, rng, e);
    c.earningsDay = 4 + ((n * 7) % 56);
    list.push(c);
    n++;
  }
  return list;
}

/** 過去データを生成してチャートを最初から埋めておく */
export function warmup(s: GameState, rng: Rng, days: number) {
  for (const c of s.companies) {
    // 逆方向にランダムウォークを作り、現在値で終わる系列にする
    const closes: number[] = [c.price];
    let p = c.price;
    for (let d = 1; d < days; d++) {
      const r = c.vol * gauss(rng) - 0.0004 * c.beta;
      p = Math.max(1, p / Math.exp(r));
      closes.unshift(p);
    }
    c.candles = closes.map((close, i) => {
      const open = i === 0 ? close : closes[i - 1];
      const wig = c.vol * 0.6;
      const high = Math.max(open, close) * (1 + Math.abs(gauss(rng)) * wig);
      const low = Math.min(open, close) * (1 - Math.abs(gauss(rng)) * wig);
      const v = Math.round((liquidity(c) / close) * (0.6 + rng.next() * 0.8));
      return { t: EPOCH + (i - days + 1) * 86400, o: open, h: high, l: low, c: close, v };
    });
    // 当日足は現在値から開始
    c.candles[c.candles.length - 1] = { t: EPOCH, o: c.price, h: c.price, l: c.price, c: c.price, v: 0 };
    c.prevClose = closes[closes.length - 2] ?? c.price;
  }
}

export const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY);

export function tickTime(tick: number) { return EPOCH + tick * (86400 / TICKS_PER_DAY); }
export function dayTime(day: number) { return EPOCH + day * 86400; }

/** 1ティック分の株価更新 */
const SECTOR_IDS = SECTORS.map((x) => x.id);
/**
 * 企業固有の値動きのうち、乱数で作る分の割合。残りは決算・ニュース・業績・需給から入るので、合計が現実の変動率になるよう小さくする。
 * ニュースの量は企業の規模によらずほぼ同じなので、大型株ほど乱数の分を小さくする（1兆円以上0.65〜100億円以下1.0。検証で調整）
 */
const idioK = (cap: number) => 0.65 + 0.35 * Math.max(0, Math.min(1, (12 - Math.log10(Math.max(1, cap))) / 2));
export function stepPrices(s: GameState, rng: Rng) {
  const e = s.economy;
  const cyc = CYCLES[e.state];
  const dif = DIFFICULTY[s.difficulty as Difficulty];
  const sq = Math.sqrt(TICKS_PER_DAY);
  const day = dayOf(s.tick);
  // v19：変動率の集中（前日の市場の衝撃で分散の倍率を1日1回更新。荒れた日・下げた日のあとは荒れやすい）
  if (e.vhDay !== day) {
    if (e.vhDay !== undefined && e.vhDay < day) e.vh = nextVarianceRatio(e.vh ?? 1, marketDraw(s.seed, e.vhDay));
    e.vhDay = day;
  }
  // 局面の倍率×集中の倍率は通常時の4.5倍まで（2008年の日次変動率は通常の約4〜5倍）
  const vq = Math.min(Math.sqrt(e.vh ?? 1), 4.5 / cyc.volMult);
  // v19：その日の衝撃（市場・業界・企業）を1日1回決め、8ティックに分けて織り込む。日中のゆらぎを少し足す（日次の分散は変えない）
  const D = dayDraws(s.seed, day, s.companies, SECTOR_IDS);
  const WIG = 0.35, NORM = 1 / Math.sqrt(1 + WIG * WIG), inv = 1 / TICKS_PER_DAY;
  const part = (z: number) => NORM * (z * inv + WIG * gauss(rng) / sq);
  // 市場全体の共通ショック（全銘柄が市場ベータに応じて同じ方向に動く）
  const common = MKT_DAY * cyc.volMult * vq * part(D.mkt);
  const sectorShock: Partial<Record<SectorId, number>> = {};
  for (const sec of SECTORS) sectorShock[sec.id] = SEC_DAY * sectorRel(sec.id) * cyc.volMult * vq * part(D.sec[sec.id] ?? 0);

  const byId = new Map(s.companies.map((c) => [c.id, c]));
  const wx = wxOf(s);
  for (const c of s.companies) {
    if (c.status === 'delisted') continue;
    const sec = SECTOR_MAP[c.sector];
    const pin = actionTarget(c, byId);
    const f = wx?.factor(c) ?? null;
    const fair = fairValue(c, e) * (f?.foreign ? f.fair : 1);
    const gap = Math.log(c.price / fair);
    const overheat = Math.abs(gap) > 0.35 ? 0.05 : 0.012;
    let r = 0;
    if (f?.foreign) {
      // 海外企業：所属国の株式市場（景気・金利・センチメント）と為替（円換算）が共通要因
      // 国の株価指数への感応度（ベータ）は大型株ほど1に近い
      r += c.alpha / TICKS_PER_DAY + f.macro * Math.min(c.beta, 0.9 + 0.4 * sizeDamp(c)) + f.fx;
    } else {
      r += (cyc.drift * c.beta + (cyc.bias[c.sector] ?? 0) + c.alpha) / TICKS_PER_DAY;
      // 投資家心理：楽観時は高リスク株に資金が向かう
      r += e.sentiment * (c.risk - 3) * 0.00025 / TICKS_PER_DAY;
      r += common * marketBeta(c, sec.cycleBeta);
    }
    // 業界の需給・評価（世界の産業サイクル）
    if (f) r += f.ind * (f.foreign ? 1 : 0.6);
    r += (-gap * overheat) / TICKS_PER_DAY;
    // 資源価格の影響
    r += ((e.oil - 100) / 100) * sec.oilSens * 0.0006 / TICKS_PER_DAY;
    // 業界の共通要因（海外企業は国の指数に業界の分も含まれるので小さめ）
    r += (sectorShock[c.sector] ?? 0) * (isHome(c) ? 1 : 0.6);
    // v19：企業固有の値動き。総変動率（時価総額・業界・財務・上場直後）から市場・業界の分を差し引いた残り
    const total = totalDayVol(c, marketCap(c), day);
    const idio = idioK(marketCap(c)) * idioDayVol(total, f?.foreign ? 0.9 : marketBeta(c, sec.cycleBeta), SEC_DAY * sectorRel(c.sector))
      * dif.volMult * Math.pow(cyc.volMult, 0.6) * Math.sqrt(vq);
    if (s.tick % TICKS_PER_DAY === 0) c.vol = Math.round(total * 1e5) / 1e5; // 画面の「変動率」も同じ目安にそろえる
    const sigma = idio / sq;
    r += idio * part(D.idio.get(c.id) ?? 0);
    // ニュースショックを数ティックかけて織り込む
    const take = c.pendingShock * 0.45;
    c.pendingShock -= take;
    if (Math.abs(c.pendingShock) < 1e-5) c.pendingShock = 0;
    r += take;
    // 需給による一時的な乖離の解消
    const fl = -c.flow * 0.2;
    c.flow += fl;
    r += fl;
    if (c.action?.kind === 'standards') r -= 0.012 / TICKS_PER_DAY;
    const cap = 0.05 + c.risk * 0.018;
    r = Math.max(-cap, Math.min(cap, r));
    // TOB・MBO・株式交換：買付価格（交換比率）に張り付く
    if (pin !== null) r = Math.log(pin / c.price) * 0.35 + gauss(rng) * 0.0015;
    let np = Math.max(1, c.price * Math.exp(r));
    // v39：売買停止中（個別の停止・市場全体の停止）は値が付かない。動くはずだった分は再開後に織り込む（乱数の使い方は変えない）
    const halted = (c.tc?.halt !== undefined && day < c.tc.halt) || (s.th?.hall !== undefined && s.tick < s.th.hall && isHome(c));
    if (halted && pin === null) { c.pendingShock += r; np = c.price; }
    // 値幅制限（ストップ高・ストップ安）。超えた分は翌日以降に持ち越す
    if (!limitFree(c, s.tick)) {
      const [lo, hi] = limitBand(c);
      if (np > hi) { if (pin === null) c.pendingShock += Math.log(np / hi) * 0.8; np = hi; }
      else if (np < lo) { if (pin === null) c.pendingShock += Math.log(np / lo) * 0.8; np = lo; }
    }
    c.price = np;

    const sharesPerTick = liquidity(c) / c.price / TICKS_PER_DAY;
    const rv = rng.next();
    const vol = halted ? 0 : Math.round(sharesPerTick * (0.5 + rv) * (1 + Math.min(4, Math.abs(r) / Math.max(sigma, 1e-6)) * 0.35));
    c.dayVolume += vol;
    c.dayHigh = Math.max(c.dayHigh, c.price);
    c.dayLow = Math.min(c.dayLow, c.price);
    const last = c.candles[c.candles.length - 1];
    if (last) {
      last.c = c.price;
      last.h = Math.max(last.h, c.price);
      last.l = Math.min(last.l, c.price);
      last.v += vol;
    }
    c.ticks.push({ t: tickTime(s.tick), p: Math.round(c.price * 100) / 100, v: vol });
    const maxT = isHome(c) ? MAX_TICKS : 40;
    if (c.ticks.length > maxT) c.ticks.splice(0, c.ticks.length - maxT);
  }
}

/** 値幅制限の範囲（前日終値±制限値幅） */
export function limitBand(c: Company): [number, number] {
  const w = priceLimit(c.prevClose);
  return [Math.max(1, c.prevClose - w), c.prevClose + w];
}
/** 上場初日は公開価格の4倍まで（ここでは制限なしとして扱う） */
export const limitFree = (c: Company, tick: number) => !isHome(c) || (c.listedDay !== undefined && c.listedDay === Math.floor(tick / TICKS_PER_DAY));
export function limitState(c: Company): 'up' | 'down' | null {
  const [lo, hi] = limitBand(c);
  return c.price >= hi - 1e-6 ? 'up' : c.price <= lo + 1e-6 ? 'down' : null;
}

/** 上場廃止予定銘柄の株価が向かう水準（なければ null） */
export function actionTarget(c: Company, byId: Map<string, Company>): number | null {
  const a = c.action;
  if (!a) return null;
  if (a.kind === 'tob' || a.kind === 'mbo') return (a.price ?? c.price) * 0.99;
  if (a.kind === 'merger') { const into = byId.get(a.intoId ?? ''); return into && into.status !== 'delisted' ? into.price * (a.ratio ?? 1) * 0.985 : null; }
  return null;
}

/** 日付が変わった時のローソク足・前日終値の更新 */
export function rollDay(s: GameState, day: number) {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  for (const c of s.companies) {
    if (c.status === 'delisted') continue;
    // 確定した足は小数2桁に丸めて保存容量を節約
    const lc = c.candles[c.candles.length - 1];
    if (lc) { lc.o = r2(lc.o); lc.h = r2(lc.h); lc.l = r2(lc.l); lc.c = r2(lc.c); lc.v = sig3(lc.v); }
    // 海外企業はチャートの保存期間を短くする（セーブデータの容量対策）
    const maxC = isHome(c) ? MAX_CANDLES : 60;
    if (c.candles.length > maxC) c.candles.splice(0, c.candles.length - maxC);
    c.prevClose = c.price;
    c.dayOpen = c.dayHigh = c.dayLow = c.price;
    c.dayVolume = 0;
    c.candles.push({ t: dayTime(day), o: c.price, h: c.price, l: c.price, c: c.price, v: 0 });
    if (c.candles.length > MAX_CANDLES) c.candles.splice(0, c.candles.length - MAX_CANDLES);
  }
}

/** 出来高は有効数字3桁で保存する（表示は万株単位なので精度は足りる） */
function sig3(v: number) {
  if (!(v > 1000)) return Math.round(v);
  const p = 10 ** (Math.floor(Math.log10(v)) - 2);
  return Math.round(v / p) * p;
}

/** 時価総額による値動きの抑制（1兆円で1、10兆円で0.75、100兆円で0.5） */
export function sizeDamp(c: Company): number {
  const cap = c.price * c.shares;
  return cap <= 1e12 ? 1 : Math.max(0.45, 1 - 0.25 * Math.log10(cap / 1e12));
}

const MATURE_G = 0.055;
/** 企業の規模に応じた長期の成長率の目標 */
export function matureGrowth(c: Company, sectorG: number): number {
  if (sectorG <= MATURE_G) return sectorG;
  // v19：高い成長は長く続かない（成長率は数年で平均に戻る）。売上が1兆円に近づくほど成熟した成長率に近づき、
  // 若い企業でも業界の成長率の6割までを長期の目標にする（成長産業の株がいつまでも年20%以上で伸び続けないように）
  const youth = Math.max(0, Math.min(1, Math.log(1e12 / Math.max(1, c.revenue)) / Math.log(100)));
  return MATURE_G + (sectorG - MATURE_G) * youth * 0.6;
}

/**
 * 配当の留保効果（v12.4）：企業ごとの「適正価格に対する配当利回り」と市場平均（時価総額加重）の差。
 * 配当は企業の外へ出ていく現金なので、配当の多い企業ほど成長に回せる資金が少ない。
 * この差を売上の成長率から差し引かないと、配当が多いほど総合リターンが高くなり続ける（配当が無から価値を生む）。
 * 平均との差だけを使うので、市場全体の成長率は変わらない。株価ではなく適正価格で測るので、株価の上下で増減しない。
 */
function retentionGaps(s: GameState, e: Economy): Map<string, number> {
  const wx = wxOf(s);
  const ys: [string, number, number][] = [];
  let num = 0, den = 0;
  for (const c of s.companies) {
    if (c.status === 'delisted' || !c.dv) continue;
    const fx = isHome(c) || !wx?.ready ? 1 : wx.fx(c.cty);
    const fv = fairValue(c, e);
    if (!(fv > 0)) continue;
    const y = Math.min(0.15, (c.dv.dps * fx) / fv);
    const cap = fv * c.shares;
    ys.push([c.id, y, cap]);
    num += y * cap; den += cap;
  }
  const avg = den > 0 ? num / den : 0;
  const out = new Map<string, number>();
  for (const [id, y] of ys) out.set(id, Math.max(-0.05, Math.min(0.06, y - avg)));
  return out;
}

/** 日次のファンダメンタルズ更新 */
export function stepFundamentals(s: GameState, rng: Rng) {
  const e = s.economy;
  const cyc = CYCLES[e.state];
  const byId = new Map(s.companies.map((c) => [c.id, c]));
  const wx = wxOf(s);
  const payGap = retentionGaps(s, e);
  for (const c of s.companies) {
    if (c.status === 'delisted') continue;
    const sec = SECTOR_MAP[c.sector];
    const pin = actionTarget(c, byId);
    const fu = wx?.fundamentals(c);
    // 国内企業は国内の景気、海外企業は所属国の景気（世界経済エンジン）。どちらも業界の需給を加える
    const demand = (isHome(c) ? (cyc.gdp - 2) * 0.012 * sec.cycleBeta + (cyc.bias[c.sector] ?? 0) * 40 : 0) + (fu?.demand ?? 0);
    // 配当の留保効果：利益を多く配当に回す企業ほど事業に再投資できず、売上の伸びが鈍る（市場平均との差だけ。平均では変わらない）
    const g = (c.growth + demand - (payGap.get(c.id) ?? 0)) / 240 + gauss(rng) * 0.002;
    c.revenue *= Math.exp(g);
    // 利益率は事業構造に応じた水準へ回帰する（国内企業は12%、海外企業は本来の利益率をやや薄めた水準）
    const mTarget = isHome(c) ? 0.12 : baseMargin(c);
    c.margin += gauss(rng) * 0.0015 + (mTarget - c.margin) * 0.0008 * (c.growth > 0.3 ? 1 : 0.2) + (fu?.margin ?? 0);
    c.margin = Math.max(-1.2, Math.min(0.6, c.margin));
    // 成長率はセクター平均へゆっくり回帰。ただし企業が大きくなるほど成熟した企業の成長率（名目GDP並み）に近づく
    // （売上300億円以下は業界の成長率、3兆円以上は年5.5%。何十年も高成長が続いて株価が際限なく上がるのを防ぐ）
    c.growth += (matureGrowth(c, sec.growth) - c.growth) * 0.0015 + gauss(rng) * 0.0008;
    // 個別の超過トレンド（数十日単位で変化）
    c.alpha = c.alpha * 0.985 + gauss(rng) * 0.00012 * c.risk;
  }
}

/** 国内の株価指数（MERIDIAN総合）。海外企業は含めない */
export function marketIndex(s: GameState): number {
  let cap = 0;
  for (const c of s.companies) if (c.status !== 'delisted' && isHome(c)) cap += marketCap(c);
  if (!s.economy.indexBase) s.economy.indexBase = cap;
  return (cap / s.economy.indexBase) * 1000;
}

export function dayChange(c: Company): number {
  return c.prevClose ? c.price / c.prevClose - 1 : 0;
}

/** 新しく追加された銘柄を既存セーブに追加（既存銘柄・株価・保有は変更しない） */
export function addMissingCompanies(s: GameState, rng: Rng): Company[] {
  const have = new Set(s.companies.map((c) => c.ticker).concat((s.delistedLog ?? []).map((d) => d.ticker)));
  const added: Company[] = [];
  const before = marketIndex(s);
  let n = 0;
  for (const [sec, row] of domesticRows()) {
    {
      const [ticker, name, desc, price, , rev, margin, growth, div, health] = row;
      if (have.has(ticker)) continue;
      let id = `c${s.nextId++}`;
      while (s.companies.some((x) => x.id === id)) id = `c${s.nextId++}`;
      const c = makeCompany(id, sec, ticker, name, desc, price, rev, margin, growth, div, health, rng, s.economy);
      const day = Math.floor(s.tick / TICKS_PER_DAY);
      c.earningsDay = day + 10 + ((n * 11) % 50);
      // 過去60日分の値動きを生成（現在値で終わる）
      const closes: number[] = [c.price];
      let p = c.price;
      for (let d = 1; d < 60; d++) { p = Math.max(1, p / Math.exp(c.vol * gauss(rng))); closes.unshift(p); }
      c.candles = closes.map((close, i) => ({ t: EPOCH + (day - 59 + i) * 86400, o: i ? closes[i - 1] : close, h: Math.max(close, i ? closes[i - 1] : close) * (1 + c.vol * 0.3), l: Math.min(close, i ? closes[i - 1] : close) * (1 - c.vol * 0.3), c: close, v: Math.round(liquidity(c) / close) }));
      c.prevClose = closes[closes.length - 2] ?? c.price;
      s.companies.push(c);
      added.push(c);
      n++;
    }
  }
  if (added.length) {
    let cap = 0;
    for (const x of s.companies) if (x.status !== 'delisted' && isHome(x)) cap += marketCap(x);
    s.economy.indexBase = (cap / before) * 1000;
  }
  return added;
}
