// 株式上場（IPO）・上場維持基準・非上場化（v14）。
// 市場区分（グロース・スタンダード・プライム）の条件は、東京証券取引所の上場審査基準（形式要件）を参考にした値で、
// 「現実の基準」と「ゲーム独自の簡略化」を criteria の real/game で区別して表示する。
import { FIRM_IND } from './industries';
import { MONTH, YEAR, clamp, equityOf, estimateValue, metrics, ownership, sumP, opInc } from './model';
import type { FirmSim, Res } from './sim';
import { MARKET_NAME } from './sim';
import type { Firm, IpoPrep, MarketSeg } from './types';

export const IPO_STEPS: { name: string; days: number; cost: number; desc: string }[] = [
  { name: '上場準備開始', days: 1, cost: 0, desc: '上場の方針を決め、準備室を作る' },
  { name: '証券会社の選定', days: 20, cost: 1000e4, desc: '主幹事証券会社と契約し、上場までの計画を立てる' },
  { name: '財務監査', days: 120, cost: 2000e4, desc: '監査法人が決算書を監査する（現実は通常2期分）' },
  { name: '内部管理体制の整備', days: 120, cost: 3000e4, desc: '規程・内部監査・取締役会・コンプライアンスを整える' },
  { name: '上場申請', days: 10, cost: 500e4, desc: '取引所に上場を申請する' },
  { name: '上場審査', days: 60, cost: 1000e4, desc: '取引所が事業・財務・管理体制を審査する' },
  { name: '企業価値の算定', days: 10, cost: 0, desc: '同業他社の株価などから企業価値を算定する' },
  { name: '公募価格の決定', days: 5, cost: 0, desc: '想定価格と仮条件を決める' },
  { name: '投資家への株式販売', days: 5, cost: 0, desc: '需要を集めて（ブックビルディング）公募価格を決める' },
  { name: '株式市場への上場', days: 0, cost: 0, desc: '取引所で売買が始まる' },
];

/** 準備費用の規模の倍率（大きな会社ほど監査・体制整備の費用がかかる） */
const costScale = (f: Firm) => clamp(1 + Math.log10(Math.max(1e8, metrics(f).rev) / 10e8) * 0.6, 0.7, 3);
export const prepCost = (f: Firm, step: number) => Math.round(IPO_STEPS[step].cost * costScale(f));
export const prepTotal = (f: Firm) => IPO_STEPS.reduce((a, _, i) => a + prepCost(f, i), 0);

export interface CritItem { id: string; label: string; ok: boolean; value: string; need: string; real: boolean }

/** 上場後の流通株式の見込み（公募・売出し後）。10%以上を持つ大株主・役員・親会社は流通株に数えない */
export function floatPlan(sim: FirmSim, f: Firm, seg: MarketSeg, plan?: Pick<IpoPrep, 'primary' | 'secondary'>) {
  const need = seg === 'prime' ? 0.35 : 0.25;
  const ps = sim.playerShares(f);
  const small = f.holders.filter((h) => h.kind !== 'player' && h.kind !== 'parent' && h.kind !== 'cofounder' && h.shares / f.shares < 0.1).reduce((a, h) => a + h.shares, 0);
  const primary = plan?.primary ?? Math.round(f.shares * 0.15);
  const total = f.shares + primary;
  const want = Math.max(0, Math.ceil(total * (need + 0.03)) - primary - small);
  const secondary = plan?.secondary ?? Math.min(ps, want);
  const floatSh = primary + secondary + small;
  return { primary, secondary, total, floatSh, ratio: floatSh / total, need };
}

/** 上場審査の基準の達成状況 */
export function ipoCriteria(sim: FirmSim, f: Firm, seg: MarketSeg, plan?: Pick<IpoPrep, 'primary' | 'secondary'>) {
  const m = metrics(f);
  const day = sim.day;
  const years = (day - f.founded) / YEAR;
  const fp = floatPlan(sim, f, seg, plan);
  // 上場時の時価総額の見込み：非上場の評価額から流動性の割引を外したもの
  const peers = sim.h.peers(f);
  const listedV = Math.max(f.value, estimateValue({ ...f, listing: { status: 'listed' } }, peers, day).equity);
  const per = listedV / Math.max(1, f.shares);
  const mcap = per * fp.total;
  const floatCap = per * fp.floatSh;
  const holdersEst = f.holders.length + Math.round(floatCap / 300e4);
  const eq = equityOf(f);
  const y2 = sumP(f.months.slice(-24));
  const prof2 = opInc(y2);
  const audit = !!f.ipo && f.ipo.step > 2;
  const ctrl = !!f.ipo && f.ipo.step > 3;
  const hasCfo = f.mgrs.some((x) => x.role === 'cfo');
  const items: CritItem[] = [];
  const add = (id: string, label: string, ok: boolean, value: string, need: string, real = true) => items.push({ id, label, ok, value, need, real });
  const oku = (v: number) => `${(v / 1e8).toFixed(v < 10e8 ? 1 : 0)}億円`;
  const gro = Math.max(m.growth, FIRM_IND[f.ind].growth);
  if (seg === 'growth') {
    add('holders', '株主数', holdersEst >= 150, `約${holdersEst}人（見込み）`, '150人以上');
    add('float', '流通株式比率', fp.ratio >= 0.25, `${(fp.ratio * 100).toFixed(0)}%`, '25%以上');
    add('floatcap', '流通株式時価総額', floatCap >= 5e8, oku(floatCap), '5億円以上');
    add('years', '事業継続年数', years >= 1, `${years.toFixed(1)}年`, '1年以上');
    add('growth', '高い成長可能性（事業計画）', gro >= 0.12 || m.growth >= 0.15 || (m.op > 0 && m.growth >= 0.05), `売上成長率 ${(m.growth * 100).toFixed(0)}%・業界 ${(FIRM_IND[f.ind].growth * 100).toFixed(0)}%`, '成長率15%以上か成長産業（赤字でも可）', false);
  } else if (seg === 'standard') {
    add('holders', '株主数', holdersEst >= 400, `約${holdersEst}人（見込み）`, '400人以上');
    add('float', '流通株式比率', fp.ratio >= 0.25, `${(fp.ratio * 100).toFixed(0)}%`, '25%以上');
    add('floatcap', '流通株式時価総額', floatCap >= 10e8, oku(floatCap), '10億円以上');
    add('years', '事業継続年数', years >= 3, `${years.toFixed(1)}年`, '3年以上');
    add('profit', '利益（直近1年）', m.op >= 1e8, oku(m.op), '1億円以上');
    add('equity', '純資産', eq > 0, oku(eq), '正であること');
  } else {
    add('holders', '株主数', holdersEst >= 800, `約${holdersEst}人（見込み）`, '800人以上');
    add('float', '流通株式比率', fp.ratio >= 0.35, `${(fp.ratio * 100).toFixed(0)}%`, '35%以上');
    add('floatcap', '流通株式時価総額', floatCap >= 100e8, oku(floatCap), '100億円以上');
    add('mcap', '時価総額', mcap >= 250e8, oku(mcap), '250億円以上');
    add('profit', '利益（直近2年の合計）または売上・時価総額', prof2 >= 25e8 || (m.rev >= 100e8 && mcap >= 1000e8), `${oku(prof2)}（売上 ${oku(m.rev)}）`, '25億円以上、または売上100億円以上かつ時価総額1,000億円以上');
    add('equity', '純資産', eq >= 50e8, oku(eq), '50億円以上');
    add('years', '事業継続年数', years >= 3, `${years.toFixed(1)}年`, '3年以上');
    add('cfo', '経営管理の責任者', hasCfo, hasCfo ? 'CFOあり' : 'なし', '最高財務責任者（CFO）を置く', false);
  }
  const govNeed = seg === 'prime' ? 70 : seg === 'standard' ? 60 : 50;
  add('gov', '内部管理体制', f.gov >= govNeed || ctrl, `${Math.round(f.gov)}点${ctrl ? '（整備済み）' : ''}`, `${govNeed}点以上（体制整備の工程で上がる）`, false);
  add('audit', '監査体制（監査法人の監査）', audit, audit ? '監査済み' : '未了', '財務監査の工程を終える', false);
  add('comp', '法令遵守', f.comp >= 60, `${Math.round(f.comp)}点`, '60点以上', false);
  add('trust', '社会的信用', f.trust >= (seg === 'prime' ? 55 : 40), `${Math.round(f.trust)}点`, `${seg === 'prime' ? 55 : 40}点以上`, false);
  add('stress', '財務の健全性（延滞なし）', f.ap <= 0 && f.rating !== 'CCC' && f.rating !== 'D', `格付け ${f.rating}`, '支払いの延滞がない・CCC以下でない', false);
  return { items, pass: items.every((x) => x.ok), mcap, floatCap, per, fp, holdersEst };
}

export function startIpo(sim: FirmSim, f: Firm, seg: MarketSeg): Res {
  if (f.listing.status === 'listed') return { ok: false, error: 'すでに上場しています' };
  if (f.ipo) return { ok: false, error: 'すでに上場準備中です' };
  if (sim.stage(f) < 2) return { ok: false, error: '上場準備は小規模企業の段階から始められます' };
  if (f.ind === 'holding' && !sim.subsOf(f).length) return { ok: false, error: '子会社のない持株会社は上場できません' };
  const c0 = prepCost(f, 0);
  if (f.cash < c0) return { ok: false, error: '準備費用が足りません' };
  f.ipo = { step: 0, stepEnd: sim.day + IPO_STEPS[0].days, start: sim.day, target: seg, spent: 0, fails: 0, primary: 0, secondary: 0 };
  f.listing.status = 'prep';
  sim.meetDemand(f, 'ipo');
  sim.note(f, `${MARKET_NAME[seg]}への上場準備を始めました。証券会社の選定・監査・体制整備・審査を経て、約1年半で上場できます（費用の目安 ${(prepTotal(f) / 1e8).toFixed(1)}億円）`, 'pos', 'ipo');
  return { ok: true };
}
export function cancelIpo(sim: FirmSim, f: Firm): Res {
  if (!f.ipo) return { ok: false, error: '上場準備中ではありません' };
  sim.note(f, `上場準備を取りやめました（これまでの費用 ${(f.ipo.spent / 1e4).toLocaleString('ja-JP', { maximumFractionDigits: 0 })}万円は戻りません）`, 'neu', 'ipo');
  f.ipo = undefined; f.listing.status = 'private';
  return { ok: true };
}
export function setIpoTarget(sim: FirmSim, f: Firm, seg: MarketSeg): Res {
  if (!f.ipo) return { ok: false, error: '上場準備中ではありません' };
  if (f.ipo.step >= 6) return { ok: false, error: '企業価値の算定に入った後は市場を変更できません' };
  f.ipo.target = seg;
  return { ok: true };
}
/** 売出し（あなたの既存株の売却）の株数を指定する。公募（新株）は会社の資金になり、売出しの代金はあなたに入る */
export function setIpoPlan(sim: FirmSim, f: Firm, primaryPct: number, secondary: number): Res {
  if (!f.ipo) return { ok: false, error: '上場準備中ではありません' };
  if (f.ipo.step >= 8) return { ok: false, error: '販売の開始後は変更できません' };
  if (!(primaryPct >= 0 && primaryPct <= 0.5)) return { ok: false, error: '公募は発行済株式の0〜50%で指定してください' };
  const ps = sim.playerShares(f);
  if (!(secondary >= 0) || secondary > ps) return { ok: false, error: '売出しは持株数の範囲で指定してください' };
  f.ipo.primary = Math.round(f.shares * primaryPct);
  f.ipo.secondary = Math.round(secondary);
  return { ok: true };
}

function pay(sim: FirmSim, f: Firm, step: number) {
  const c = prepCost(f, step);
  f.cash -= c; f.today.other += c;
  if (f.ipo) f.ipo.spent += c;
}

/** 上場準備を1日進める */
export function advanceIpo(sim: FirmSim, f: Firm, day: number) {
  const p = f.ipo!;
  if (day < p.stepEnd) return;
  const next = (n: number, extraDays = 0) => { p.step = n; p.stepEnd = day + IPO_STEPS[n].days + extraDays; pay(sim, f, n); };
  const mood = sim.st.ipoMood;
  switch (p.step) {
    case 0: next(1); break;
    case 1: p.broker = sim.pick(['蒼和証券', 'みずなみ証券', 'ノムラス証券', '大東証券', 'SBN証券']); sim.note(f, `主幹事証券会社に${p.broker}を選びました`, 'neu', 'ipo'); next(2); break;
    case 2: sim.note(f, '監査法人による財務監査が終わりました', 'neu', 'ipo'); next(3); break;
    case 3: f.gov = Math.min(100, f.gov + 25 + (f.mgrs.some((x) => x.role === 'cfo') ? 15 : 0)); f.comp = Math.min(100, f.comp + 8); sim.note(f, `内部管理体制を整備しました（内部管理 ${Math.round(f.gov)}点）`, 'neu', 'ipo'); next(4); break;
    case 4: {
      if (!p.primary && !p.secondary) { const fp = floatPlan(sim, f, p.target); p.primary = fp.primary; p.secondary = fp.secondary; }
      const c = ipoCriteria(sim, f, p.target, p);
      if (!c.pass) { p.stepEnd = day + MONTH; p.note = `上場申請の条件を満たしていません：${c.items.filter((x) => !x.ok).map((x) => x.label).join('・')}`; if (day % (MONTH * 3) === 0) sim.note(f, p.note, 'neg', 'ipo'); return; }
      p.note = undefined;
      sim.note(f, `${MARKET_NAME[p.target]}に上場を申請しました`, 'pos', 'ipo'); next(5); break;
    }
    case 5: {
      const recession = ['recession', 'crisis', 'bust'].includes(sim.ctx().state);
      if (f.comp < 50) { sim.note(f, '上場審査：法令遵守の問題が見つかり、申請を取り下げました。体制を立て直してから再申請できます', 'neg', 'ipo'); p.fails++; p.step = 3; p.stepEnd = day + 120; return; }
      const pr = clamp(0.55 + (f.gov - 60) / 150 + (f.comp - 60) / 200 + (f.trust - 50) / 250 + mood * 0.2 - p.fails * 0.05 - (recession ? 0.15 : 0), 0.08, 0.95);
      if (sim.rnd() > pr) {
        p.fails++;
        sim.note(f, `上場審査で指摘を受け、上場が延期になりました（${p.fails}回目）。内部管理体制の見直しから再開します（合格の見込みは約${Math.round(pr * 100)}%でした）`, 'neg', 'ipo');
        p.step = 3; p.stepEnd = day + 60; pay(sim, f, 3);
        return;
      }
      sim.note(f, '上場審査に合格しました', 'pos', 'ipo'); next(6); break;
    }
    case 6: {
      const c = ipoCriteria(sim, f, p.target, p);
      // 公募価格は、上場後の想定株価より割り引く（IPOディスカウント）。IPO市場の状況でも変わる
      p.price = Math.max(100, Math.round((c.per * (0.75 + mood * 0.15)) / 10) * 10);
      sim.note(f, `企業価値を算定しました：想定時価総額 ${(c.mcap / 1e8).toFixed(0)}億円・想定価格 1株${p.price.toLocaleString()}円`, 'neu', 'ipo');
      next(7); break;
    }
    case 7: sim.note(f, `仮条件を決めました（1株${Math.round(p.price! * 0.95).toLocaleString()}〜${Math.round(p.price! * 1.05).toLocaleString()}円）`, 'neu', 'ipo'); next(8); break;
    case 8: {
      const m = metrics(f);
      p.demand = clamp(0.4 + mood * 2.2 + clamp(m.growth, -0.3, 1) * 1.5 + (f.trust - 50) / 50 + sim.gauss() * 0.4, 0.2, 8);
      if (p.demand < 1) {
        sim.decide(f, 'ipo_weak', '上場の需要が弱い', `投資家の申込が募集株数の${p.demand.toFixed(1)}倍にとどまりました（IPO市場の状況 ${Math.round(mood * 100)}点）。`, [
          { label: '価格を下げて上場する', desc: `公募価格を約20%下げる（1株${Math.round(p.price! * 0.8).toLocaleString()}円）` },
          { label: '上場を延期する', desc: '60日後に販売をやり直す（費用はかからないが、時間がかかる）' },
        ], 0);
        return;
      }
      if (p.demand > 3) p.price = Math.round(p.price! * 1.05);
      sim.note(f, `ブックビルディング：申込は募集の${p.demand.toFixed(1)}倍。公募価格を1株${p.price!.toLocaleString()}円に決めました`, 'pos', 'ipo');
      next(9); break;
    }
    case 9: list(sim, f, day); break;
  }
}

/** IPOの需要が弱いときの判断（イベント resolve から呼ぶ） */
export function ipoWeak(sim: FirmSim, f: Firm, choice: number) {
  const p = f.ipo;
  if (!p) return;
  if (choice === 0) { p.price = Math.max(100, Math.round(p.price! * 0.8)); p.step = 9; p.stepEnd = sim.day; sim.note(f, `公募価格を1株${p.price.toLocaleString()}円に下げて上場します`, 'neu', 'ipo'); }
  else { p.step = 8; p.stepEnd = sim.day + 60; sim.note(f, '上場を延期しました。60日後に販売をやり直します', 'neu', 'ipo'); }
}

/** 上場の実行：公募（新株の発行。代金は会社へ）と売出し（あなたの既存株の売却。代金はあなたへ）を区別する */
function list(sim: FirmSim, f: Firm, day: number) {
  const p = f.ipo!;
  const price = p.price!;
  const FEE = 0.07; // 引受手数料（ゲーム独自の値）
  const pl = f.holders.find((h) => h.kind === 'player');
  const sec = Math.min(p.secondary, pl?.shares ?? 0);
  // 公募：新株を発行して会社の現金に
  const newSh = p.primary;
  const gross = newSh * price;
  f.shares += newSh; f.cash += gross * (1 - FEE); f.paidIn += gross * (1 - FEE); f.today.raised += gross; f.today.other += 0;
  // 上場料（ゲーム独自の値）
  const fee = 2000e4 * (p.target === 'prime' ? 2 : 1);
  f.cash -= fee; f.today.other += fee;
  // 売出し：あなたの既存株の売却代金はあなたに入る（会社には入らない）
  let pShares = pl?.shares ?? 0, pCost = pl?.cost ?? 0;
  if (sec > 0 && pl) {
    const costPart = pCost * (sec / Math.max(1, pShares));
    const proceeds = Math.floor(sec * price * (1 - FEE));
    sim.h.earn(proceeds, 'firm', `${f.name} 上場時の売出し（${sec.toLocaleString()}株）`);
    sim.h.tax(proceeds - costPart);
    sim.st.personal.sales += proceeds; sim.st.personal.received += proceeds;
    pShares -= sec; pCost -= costPart;
  }
  if (pl) { pl.shares = 0; pl.cost = 0; }
  const c = sim.h.list(f, price, pShares, pCost);
  f.listing = { status: 'listed', seg: p.target, cid: c.id, day, was: true };
  f.ipo = undefined;
  f.trust = Math.min(100, f.trust + 6); f.brand = Math.min(100, f.brand + 12);
  f.value = price * f.shares;
  sim.note(f, `${MARKET_NAME[p.target]}に上場しました（証券コード ${c.ticker}）。公募 ${newSh.toLocaleString()}株で会社に${(gross * (1 - FEE) / 1e8).toFixed(1)}億円、売出し ${sec.toLocaleString()}株であなたに${(sec * price * (1 - FEE) / 1e8).toFixed(2)}億円（税引前）`, 'pos', 'ipo');
  sim.h.notify(`${f.name}が${MARKET_NAME[p.target]}に上場しました`, 'gold');
  sim.h.changed();
}

/** 上場維持基準（年1回の判定）。満たさない状態が1年続くと上場廃止（非上場の会社として続く） */
export function checkMaintenance(sim: FirmSim, f: Firm, day: number) {
  const c = f.listing.cid ? sim.h.company(f.listing.cid) : undefined;
  if (!c) return;
  const seg = f.listing.seg ?? 'growth';
  const own = ownership(f, sim.playerShares(f));
  const small = f.holders.filter((h) => h.kind !== 'player' && h.kind !== 'parent' && h.shares / f.shares < 0.1).reduce((a, h) => a + h.shares, 0);
  const floatSh = own.pub + small;
  const ratio = floatSh / Math.max(1, f.shares), floatCap = floatSh * c.price, mcap = c.price * c.shares;
  const fails: string[] = [];
  if (ratio < (seg === 'prime' ? 0.35 : 0.25)) fails.push(`流通株式比率 ${(ratio * 100).toFixed(0)}%`);
  if (floatCap < (seg === 'prime' ? 100e8 : seg === 'standard' ? 10e8 : 5e8)) fails.push(`流通株式時価総額 ${(floatCap / 1e8).toFixed(1)}億円`);
  if (seg === 'growth' && day - (f.listing.day ?? day) >= YEAR * 10 && mcap < 40e8) fails.push(`上場10年後の時価総額 ${(mcap / 1e8).toFixed(0)}億円（40億円以上が必要）`);
  if (equityOf(f) < 0) fails.push('債務超過');
  if (!fails.length) { if (f.listing.warn !== undefined) sim.note(f, '上場維持基準を満たす状態に戻りました', 'pos', 'ipo'); f.listing.warn = undefined; return; }
  if (f.listing.warn === undefined) { f.listing.warn = day; sim.note(f, `上場維持基準を満たしていません（${fails.join('・')}）。1年以内に改善しないと上場廃止になります`, 'neg', 'ipo'); return; }
  if (day - f.listing.warn >= YEAR) delistToPrivate(sim, f, 'standards', `上場維持基準の未達（${fails.join('・')}）`);
}

/** 上場廃止して非上場の会社に戻す（保有株は現金化せず、株主のまま残る） */
export function delistToPrivate(sim: FirmSim, f: Firm, reason: 'standards' | 'mbo', why: string) {
  const cid = f.listing.cid;
  if (!cid) return;
  const ps = sim.playerShares(f);
  const hh = sim.h.s.holdings[cid];
  const p = sim.playerHolderOrNew(f);
  p.shares = ps; p.cost = hh?.cost ?? 0;
  // 一般の株主（流通株）は「元の一般株主」として名簿に残す
  const own = ownership(f, 0);
  const pub = own.pub - ps;
  if (pub > 0) f.holders.push({ id: sim.st.next++, kind: 'retail', name: '上場廃止前からの一般株主', shares: pub, style: 'patient', cost: 0, since: sim.day, mood: 30 });
  sim.h.delist(cid, reason, 'none');
  f.listing = { status: 'private', was: true };
  f.trust = Math.max(0, f.trust - (reason === 'standards' ? 10 : 0));
  sim.note(f, `上場を廃止しました：${why}。株式は非上場株として持ち続けます`, reason === 'standards' ? 'neg' : 'neu', 'ipo');
}

/**
 * 非上場化：あなた（MBO）または会社（自己株式の公開買付け）が、一般の株主から株を買い取る。
 * 3分の2以上が応募すれば、残りも同じ価格で買い取って（スクイーズアウト）上場廃止にする。
 */
export function goPrivateQuote(sim: FirmSim, f: Firm, premium: number) {
  const c = f.listing.cid ? sim.h.company(f.listing.cid) : undefined;
  if (!c) return null;
  const ps = sim.playerShares(f);
  const parent = f.holders.filter((h) => h.kind === 'parent').reduce((a, h) => a + h.shares, 0);
  const target = f.shares - ps - parent;
  const price = Math.round(c.price * (1 + premium));
  const cost = target * price;
  const p = clamp(0.25 + premium * 1.6 + (sim.votePct(f) - 0.3) * 0.8 - (f.holders.some((h) => h.kind === 'activist') ? 0.15 : 0), 0.05, 0.95);
  return { price, target, cost, odds: p };
}
export function goPrivate(sim: FirmSim, f: Firm, how: 'mbo' | 'self', premium: number): Res {
  const q = goPrivateQuote(sim, f, premium);
  if (!q) return { ok: false, error: '上場していません' };
  if (premium < 0.1 || premium > 1) return { ok: false, error: 'プレミアムは10〜100%で指定してください' };
  if (sim.mnpiBlocked(f)) return { ok: false, error: '重要事実の公表前は公開買付けを始められません（インサイダー取引の規制）' };
  if (how === 'mbo' && sim.h.s.cash < q.cost) return { ok: false, error: `買付資金 ${(q.cost / 1e8).toFixed(2)}億円 が現金を超えています` };
  if (how === 'self' && f.cash < q.cost) return { ok: false, error: `会社の現金が買付資金（${(q.cost / 1e8).toFixed(2)}億円）に足りません（先に借入で用意できます）` };
  const advisory = Math.max(3000e4, q.cost * 0.01);
  f.cash -= advisory; f.today.extra -= advisory;
  if (sim.rnd() > q.odds) { sim.note(f, `非上場化の公開買付けは応募が3分の2に届かず、不成立でした（成立の見込み 約${Math.round(q.odds * 100)}%）`, 'neg', 'ipo'); return { ok: false, error: '応募が3分の2に届かず不成立でした' }; }
  if (how === 'mbo') {
    if (!sim.h.pay(q.cost, 'firm', `${f.name} MBO（${q.target.toLocaleString()}株の買付け）`)) return { ok: false, error: '現金が足りません' };
    sim.st.personal.invested += q.cost;
    const hh = sim.h.s.holdings[f.listing.cid!];
    if (hh) { hh.shares += q.target; hh.cost += q.cost; } else sim.h.s.holdings[f.listing.cid!] = { shares: q.target, reserved: 0, cost: q.cost };
  } else {
    f.cash -= q.cost; f.retained -= q.cost; f.today.buyback += q.cost; f.shares -= q.target;
  }
  f.holders = f.holders.filter((h) => h.kind === 'player' || h.kind === 'parent');
  delistToPrivate(sim, f, 'mbo', how === 'mbo' ? `MBO（1株${q.price.toLocaleString()}円・プレミアム${Math.round(premium * 100)}%）` : `自己株式の公開買付けによる自主的な上場廃止（1株${q.price.toLocaleString()}円）`);
  f.holders = f.holders.filter((h) => h.kind !== 'retail' || h.shares > 0);
  f.holders = f.holders.filter((h) => !(h.kind === 'retail' && h.name.startsWith('上場廃止前')));
  return { ok: true };
}

/** 市場区分の変更（上の市場へ） */
export function changeSegment(sim: FirmSim, f: Firm, seg: MarketSeg): Res {
  if (f.listing.status !== 'listed') return { ok: false, error: '上場していません' };
  if (f.listing.seg === seg) return { ok: false, error: 'すでにその市場です' };
  const c = ipoCriteria(sim, f, seg, { primary: 0, secondary: 0 });
  const failing = c.items.filter((x) => !x.ok && x.id !== 'audit' && x.id !== 'holders');
  if (failing.length) return { ok: false, error: `条件を満たしていません：${failing.map((x) => x.label).join('・')}` };
  const cost = 3000e4;
  if (f.cash < cost) return { ok: false, error: '申請費用が足りません' };
  f.cash -= cost; f.today.other += cost;
  f.listing.seg = seg;
  sim.note(f, `${MARKET_NAME[seg]}に市場区分を変更しました`, 'pos', 'ipo');
  return { ok: true };
}

/** 上場した場合と非上場のままの場合の比較（目安） */
export function compareListing(sim: FirmSim, f: Firm, seg: MarketSeg) {
  const c = ipoCriteria(sim, f, seg);
  const m = metrics(f);
  const ps = sim.playerShares(f);
  const fp = c.fp;
  const price = c.per * (0.75 + sim.st.ipoMood * 0.15);
  const listedPct = (ps - fp.secondary) / fp.total;
  const bank = Math.max(0, m.ebitda * 3.5 - (f.loans.reduce((a, l) => a + l.bal, 0)));
  const upkeep = (seg === 'prime' ? 3.0e8 : seg === 'standard' ? 1.5e8 : 0.9e8);
  return {
    listed: {
      raise: fp.primary * price * 0.93, cashOut: fp.secondary * price * 0.93, upkeep, prep: prepTotal(f) + 2000e4 * (seg === 'prime' ? 2 : 1),
      pct: listedPct, freedom: listedPct > 0.5 ? 55 : 35, liquidity: '高い（市場でいつでも売れる。ただし大量に売ると株価が下がる）',
      valuation: c.mcap, risks: '四半期ごとの決算・開示、株価の変動、アクティビスト、敵対的買収、経営者の交代要求、インサイダー取引の規制',
      perks: '公募増資・社債での大型調達、株式交換による買収、採用のしやすさ・知名度、融資金利の優遇',
    },
    priv: {
      raise: bank, cashOut: 0, upkeep: 0, prep: 0, pct: ps / Math.max(1, f.shares), freedom: ps / Math.max(1, f.shares) > 0.5 ? 90 : 60,
      liquidity: '低い（買い手を探す必要があり、評価額から30%程度割り引かれる）', valuation: f.value,
      risks: '資金調達の手段が限られる（銀行融資・内部留保が中心）、資産が自社株に集中する、事業承継時の株式の処理',
      perks: '長期的な経営判断・研究開発がしやすい、上場維持費がかからない、敵対的買収を受けにくい、開示の範囲を抑えられる',
    },
  };
}
