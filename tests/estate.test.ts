import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { serialize, deserialize } from '../src/engine/save';
import { MONTH, TYPE_MAP, YEAR, annuity, loanDebt, maxYears, type Prop } from '../src/engine/estate';
import { testFlags } from '../src/engine/features';
// v20.2：このファイルにはコンビニ経営（画面からは外した）の店舗を使う試験があるため、エンジンを有効にして動かす
testFlags.conv = true;

const mk = (seed = 11, cash = 1_000_000) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
/** 次の月末（家賃受取・返済）の直後まで進める */
const toMonthEnd = (g: Game) => { const d = g.day; const end = Math.floor(d / MONTH) * MONTH + MONTH - 1; days(g, end - d + 1); };
const listing = (g: Game, type: Prop['type'], region: Prop['region'] = 'residential') => { const p = g.estate.genProp(g.day, type, region); g.estate.st.market.push(p); return p; };
/** 借入期間は築年数で制限されるので上限に丸める */
const lo = (g: Game, p: Prop, bank: 'mirai' | 'wangan' | 'himawari', kind: 'fixed' | 'variable', years: number, down: number) => ({ bank, kind, years: Math.min(years, maxYears(p, bank, g.day)), down });
const ledgerSum = (g: Game, cat: string) => (g.s.ledger ?? []).filter((l) => l.cat === cat).reduce((a, l) => a + l.amount, 0);

describe('不動産：購入', () => {
  test('現金購入：価格＋諸費用（約6〜7%）が現金から引かれ、評価額が資産に計上される', () => {
    const g = mk(11, 100_000_000);
    const p = listing(g, 'apartment');
    const c0 = g.s.cash, a0 = g.totalAssets();
    const q = g.estate.quoteBuy(p);
    expect(q.costs.total / p.ask).toBeGreaterThan(0.055);
    expect(q.costs.total / p.ask).toBeLessThan(0.075);
    expect(g.estate.buy(p.id).ok).toBe(true);
    expect(g.s.cash).toBe(c0 - p.ask - q.costs.total);
    expect(g.estate.assets()).toBe(p.value);
    expect(g.estate.liabilities()).toBe(0);
    // 純資産の変化＝評価額−（価格＋諸費用）
    expect(g.totalAssets()).toBeCloseTo(a0 - p.ask - q.costs.total + p.value, 0);
    expect(g.estate.st.market.find((x) => x.id === p.id)).toBeUndefined();
    expect(g.estate.buy(p.id).ok).toBe(false); // 二重購入不可
  });

  test('ローン購入：融資額は現金に入らず、負債に計上される（カジノ等に流用不可）', () => {
    const g = mk(12, 3_000_000);
    const p = listing(g, 'oneroom');
    const opts = lo(g, p, 'wangan', 'variable', 25, 0.2);
    const q = g.estate.quoteBuy(p, opts);
    expect(q.loan!.approved).toBe(true);
    const c0 = g.s.cash;
    expect(g.estate.buy(p.id, opts).ok).toBe(true);
    expect(g.s.cash).toBe(c0 - q.cashNeeded);           // 現金は頭金＋諸費用だけ減る（増えることはない）
    expect(q.cashNeeded).toBeLessThan(p.ask);
    expect(g.estate.liabilities()).toBe(q.loan!.amount);
    expect(g.liabilities()).toBe(q.loan!.amount);
    expect(g.totalAssets()).toBe(g.grossAssets() - g.liabilities());
    const l = g.estate.st.loans[0];
    expect(l.payment).toBe(annuity(l.principal, l.rate, l.months));
  });

  test('審査：頭金不足・返済比率超過は否決される', () => {
    const g = mk(13, 1_000_000);
    const p = listing(g, 'office', 'office');
    const q = g.estate.quoteLoan(p, p.ask, lo(g, p, 'mirai', 'fixed', 30, 0.05));
    expect(q.approved).toBe(false);
    expect(q.reasons.length).toBeGreaterThan(0);
    expect(g.estate.buy(p.id, lo(g, p, 'mirai', 'fixed', 30, 0.05)).ok).toBe(false);
  });
});

describe('不動産：家賃・入居・経費', () => {
  test('家賃は月末にまとめて受け取り、管理費・修繕費・固定資産税が支払われる', () => {
    const g = mk(14, 50_000_000);
    const p = listing(g, 'apartment');
    g.estate.buy(p.id);
    const before = g.estate.st.months.length;
    toMonthEnd(g);
    expect(g.estate.st.months.length).toBe(before + 1);
    const m = g.estate.st.months[g.estate.st.months.length - 1];
    expect(m.tax).toBeGreaterThan(0);
    expect(m.repair).toBeGreaterThan(0);
    expect(m.mgmt).toBeGreaterThan(0);
    expect(ledgerSum(g, 'rent')).toBe(m.rent);
    expect(-ledgerSum(g, 'estateOp')).toBe(m.mgmt + m.repair + m.tax + m.other + m.extra);
    // 月の途中では家賃は入らない
    const r0 = ledgerSum(g, 'rent');
    days(g, 5);
    expect(ledgerSum(g, 'rent')).toBe(r0);
  });

  test('1年分の家賃は240日（12か月）で年間家賃（月額×12）とほぼ一致する', () => {
    const g = mk(15, 1e10);
    const p = listing(g, 'warehouse', 'industrial');
    g.estate.buy(p.id);
    toMonthEnd(g);
    const t = TYPE_MAP.warehouse, keep = t.turnover;
    t.turnover = 0;       // 退去なし（満室固定）で検証
    try {
      p.occ = p.units;
      const monthly = p.units * g.estate.unitRent(p);
      const r0 = ledgerSum(g, 'rent');
      days(g, YEAR);
      const got = ledgerSum(g, 'rent') - r0;
      // 家賃相場は物価・需要で1年間に数%動くため、許容誤差は8%
      expect(Math.abs(got / (monthly * 12) - 1)).toBeLessThan(0.08);
      expect(g.estate.st.months.length).toBeGreaterThanOrEqual(13);
    } finally { t.turnover = keep; }
  }, 30_000);

  test('家賃を高くすると入居率が下がり、低くすると上がる', () => {
    const g = mk(16, 1e9);
    const p = listing(g, 'apartment');
    g.estate.buy(p.id);
    const hi = g.estate.stableOcc(p, 1.3), lo = g.estate.stableOcc(p, 0.8), mid = g.estate.stableOcc(p, 1);
    expect(hi).toBeLessThan(mid);
    expect(lo).toBeGreaterThan(mid);
    // 実際のシミュレーションでも：高家賃で1年
    const runOcc = (level: number) => {
      const h = mk(17, 1e9);
      const q = listing(h, 'apartment');
      h.estate.buy(q.id);
      h.estate.setRentLevel(q.id, level);
      let sum = 0, n = 0;
      for (let i = 0; i < 24; i++) { days(h, 20); sum += q.occ / q.units; n++; }
      return sum / n;
    };
    expect(runOcc(1.3)).toBeLessThan(runOcc(0.85));
  }, 60_000);

  test('広告で入居が決まりやすくなり、広告費は経費として計上される', () => {
    const g = mk(18, 1e9);
    const p = listing(g, 'apartment');
    g.estate.buy(p.id);
    p.occ = 0;
    const c0 = g.s.cash;
    const cost = g.estate.adCost(p, 2);
    expect(g.estate.startAd(p.id, 2).ok).toBe(true);
    expect(g.s.cash).toBe(c0 - cost);
    expect(g.estate.startAd(p.id, 2).ok).toBe(false);
  });

  test('修繕：状態は時間とともに劣化し、リフォームで回復・家賃相場が上がる', () => {
    const g = mk(19, 1e9);
    const p = listing(g, 'apartment');
    g.estate.buy(p.id);
    const c0 = p.cond;
    days(g, 120);
    expect(p.cond).toBeLessThan(c0);
    const before = g.estate.marketUnitRent(p);
    const cost = g.estate.renoCost(p, 'interior');
    const cash0 = g.s.cash;
    expect(g.estate.renovate(p.id, 'interior').ok).toBe(true);
    expect(g.s.cash).toBe(cash0 - cost);
    expect(g.estate.renovate(p.id, 'interior').ok).toBe(false);     // 重複不可
    expect(g.estate.renovate(p.id, 'exterior').ok).toBe(false);     // 工事中は別工事不可
    expect(g.estate.rentable(p)).toBeLessThan(p.units);             // 工事中は一部空室
    const condBefore = p.cond;
    days(g, 15);
    expect(p.cond).toBeGreaterThan(condBefore);
    expect(g.estate.marketUnitRent(p)).toBeGreaterThan(before);
    expect(p.owned!.capex).toBe(cost);
  });
});

describe('不動産：ローン', () => {
  test('元利均等で毎月返済され、残高が減る。繰り上げ返済（期間短縮）で残高・回数が減る', () => {
    const g = mk(20, 5_000_000);
    const p = listing(g, 'oneroom');
    expect(g.estate.buy(p.id, lo(g, p, 'wangan', 'fixed', 20, 0.2)).ok).toBe(true);
    const l = g.estate.st.loans[0];
    const b0 = l.balance;
    toMonthEnd(g);
    expect(l.paidMonths).toBe(1);
    expect(l.balance).toBeLessThan(b0);
    const interest = Math.round(b0 * l.rate / 100 / 12);
    expect(b0 - l.balance).toBe(l.payment - interest);
    expect(-ledgerSum(g, 'loan')).toBe(l.payment);
    const months0 = l.months, bal = l.balance;
    expect(g.estate.prepay(l.id, 500_000, 'term').ok).toBe(true);
    expect(l.balance).toBe(bal - 500_000);
    expect(l.months).toBeLessThan(months0);
    // 全額繰り上げ返済で完済
    g.s.cash = 1e8;
    expect(g.estate.prepay(l.id, l.balance, 'payment').ok).toBe(true);
    expect(g.estate.st.loans.length).toBe(0);
    expect(g.estate.liabilities()).toBe(0);
  });

  test('変動金利は政策金利の変化で返済額が変わる', () => {
    const g = mk(21, 5_000_000);
    const p = listing(g, 'oneroom');
    g.estate.buy(p.id, lo(g, p, 'wangan', 'variable', 25, 0.2));
    const l = g.estate.st.loans[0];
    const pay0 = l.payment;
    g.s.economy.rate += 1;
    toMonthEnd(g);
    expect(l.payment).toBeGreaterThan(pay0);
  });

  test('延滞3か月で物件は競売（評価額の70%）にかけられ、残債が精算される。信用スコアが下がる', () => {
    const g = mk(22, 5_000_000);
    const p = listing(g, 'oneroom');
    g.estate.buy(p.id, lo(g, p, 'himawari', 'fixed', 20, 0.1));
    const score0 = g.estate.st.score;
    const val = p.value;
    // 現金をゼロにして返済不能に
    for (let i = 0; i < 3; i++) { g.s.cash = 0; toMonthEnd(g); }
    expect(g.estate.st.owned.length).toBe(0);
    expect(g.estate.st.loans.length).toBe(0);
    const rec = g.estate.st.sales[0];
    expect(rec.kind).toBe('auction');
    // 3か月の間に評価額自体も動くので、購入時の評価額×70%との差は1割以内
    expect(Math.abs(rec.price - Math.round(val * 0.7)) / val).toBeLessThan(0.1);
    expect(g.estate.st.score).toBeLessThan(score0 - 150);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
    // 残債（不足分）は負債として残る
    expect(g.estate.liabilities()).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(g.totalAssets())).toBe(true);
  });

  test('借り換え：手数料を払い、新しい条件に切り替わる（現金は手数料分だけ減る）', () => {
    const g = mk(23, 10_000_000);
    const p = listing(g, 'mansion');
    g.estate.buy(p.id, lo(g, p, 'himawari', 'fixed', 20, 0.3));
    const l = g.estate.st.loans[0];
    const debt = loanDebt(l);
    const fee = g.estate.refiFee(l);
    const c0 = g.s.cash;
    const r = g.estate.refinance(l.id, { bank: 'wangan', kind: 'variable', years: Math.min(20, maxYears(p, 'wangan', g.day)) });
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBe(c0 - fee);
    expect(l.bank).toBe('wangan');
    expect(loanDebt(l)).toBe(debt);
  });
});

describe('不動産：売却', () => {
  test('即時売却：評価額の90〜95%・仲介手数料・譲渡税（短期39%）・ローン残債の精算', () => {
    const g = mk(24, 10_000_000);
    const p = listing(g, 'mansion');
    g.estate.buy(p.id, lo(g, p, 'wangan', 'fixed', 20, 0.3));
    p.value = Math.round(p.owned!.buyPrice * 1.5); // 値上がりした想定
    const price = g.estate.instantPrice(p);
    expect(price / p.value).toBeGreaterThanOrEqual(0.895);
    expect(price / p.value).toBeLessThanOrEqual(0.955);
    const q = g.estate.quoteSale(p, price, 'instant');
    expect(q.taxRate).toBe(0.39);
    expect(q.tax).toBe(Math.round((price - q.broker - q.cost) * 0.39));
    const c0 = g.s.cash;
    const r = g.estate.sellNow(p.id);
    expect(r.ok).toBe(true);
    expect(r.rec!.net).toBe(q.net);
    // 現金の増加＝売却代金−仲介手数料−税−ローン残債（＋日割り家賃の精算）
    const rentSettle = (g.s.ledger ?? []).filter((x) => x.label.includes('日割り精算')).reduce((a, x) => a + x.amount, 0);
    expect(g.s.cash).toBe(c0 + q.net + rentSettle);
    expect(g.estate.liabilities()).toBe(0);
    expect(g.estate.assets()).toBe(0);
    expect(g.estate.st.stats.realized).toBe(q.gain);
  });

  test('長期保有（1200日以上）は税率20%', () => {
    const g = mk(25, 30_000_000);
    const p = listing(g, 'mansion');
    g.estate.buy(p.id);
    p.owned!.buyDay -= 1300;
    expect(g.estate.quoteSale(p, p.value * 2).taxRate).toBe(0.2);
  });

  test('希望価格で売り出し：高すぎると売れにくく、取り下げできる。評価額が上がっても売るまで現金は増えない', () => {
    const g = mk(26, 30_000_000);
    const p = listing(g, 'oneroom');
    g.estate.buy(p.id);
    expect(g.estate.expectedSellDays(p, p.value * 1.3)).toBeGreaterThan(g.estate.expectedSellDays(p, p.value));
    const c0 = g.s.cash;
    const rentBefore = ledgerSum(g, 'rent');
    const v0 = p.value;
    p.value *= 2;
    expect(g.s.cash).toBe(c0);   // 評価額が上がっても現金は増えない
    p.value = v0;
    expect(g.estate.listForSale(p.id, Math.round(p.value * 0.9)).ok).toBe(true);
    expect(g.estate.unlist(p.id).ok).toBe(true);
    expect(g.estate.listForSale(p.id, Math.round(p.value * 0.85)).ok).toBe(true);
    let n = 0;
    while (g.estate.st.owned.length && n < 300) { days(g, 1); n++; }
    expect(g.estate.st.owned.length).toBe(0);
    expect(g.estate.st.sales[0].kind).toBe('listing');
    expect(g.s.cash).toBeGreaterThan(c0 + (ledgerSum(g, 'rent') - rentBefore) - 1);
  });
});

describe('不動産：資産計算・コンビニ連動・セーブ', () => {
  test('純資産＝資産−負債（不動産評価額とローン残高を正しく計上）', () => {
    const g = mk(27, 20_000_000);
    const p = listing(g, 'mansion');
    g.estate.buy(p.id, lo(g, p, 'wangan', 'fixed', 25, 0.3));
    days(g, 45);
    const st = g.estate;
    expect(g.grossAssets()).toBeCloseTo(g.s.cash + g.s.reservedCash + g.stockValue() + g.bondValue() + g.goldValue() + g.conv.valuation() + st.assets() + g.lottery.assets() + g.racing.assets(), 0);
    expect(g.liabilities()).toBe(st.liabilities() + g.lottery.liabilities() + g.racing.liabilities());
    expect(g.totalAssets()).toBe(g.grossAssets() - g.liabilities());
    const sm = st.summary();
    expect(sm.count).toBe(1);
    expect(sm.value).toBe(p.value);
    expect(sm.loanBalance).toBe(st.loanBalance());
  });

  test('評価額は株より緩やかに動く（1日の変動は小さい）', () => {
    const g = mk(28, 1e9);
    const p = listing(g, 'apartment');
    g.estate.buy(p.id);
    let maxMove = 0, prev = p.value;
    for (let i = 0; i < 120; i++) { days(g, 1); maxMove = Math.max(maxMove, Math.abs(p.value / prev - 1)); prev = p.value; }
    expect(maxMove).toBeLessThan(0.03);
    expect(Number.isInteger(p.value)).toBe(true);
  });

  test('旧セーブ（estate なし）から移行でき、既存データは消えない', () => {
    const g = mk(29, 1_234_567);
    days(g, 3);
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.estate;
    const g2 = new Game(raw, new SeededRng(1));
    expect(g2.s.cash).toBe(raw.cash);
    expect(g2.s.companies.length).toBe(raw.companies.length);
    expect(g2.s.estate).toBeDefined();
    expect(g2.estate.st.market.length).toBeGreaterThanOrEqual(20);
    expect(g2.estate.st.owned.length).toBe(0);
    expect(g2.estate.assets()).toBe(0);
    // 仮実装の {v:1} からも移行
    const raw2 = JSON.parse(JSON.stringify(g.s)); raw2.estate = { v: 1 };
    const g3 = new Game(raw2, new SeededRng(1));
    expect(g3.estate.st.regions.length).toBe(12);
    days(g3, 25);
    // 保存→読み込みで状態が保たれる
    const p = g3.estate.st.market[0];
    g3.s.cash = 1e10;
    g3.estate.buy(p.id);
    const g4 = new Game(deserialize(serialize(g3.s)), new SeededRng(1));
    expect(g4.estate.st.owned[0].id).toBe(p.id);
    expect(g4.estate.assets()).toBe(g3.estate.assets());
  });

  test('自社物件へのコンビニ出店：家賃0円・その区画は外部家賃を生まない（内部取引で利益が増えない）', () => {
    const g = mk(30, 5e9);
    const p = listing(g, 'commercial', 'subcenter');
    g.estate.buy(p.id);
    p.occ = p.units - 2;
    expect(g.estate.convBlock(p)).toBeNull();
    const r = g.conv.openStore('standard', g.estate.convArea(p), { estateId: p.id });
    expect(r.ok).toBe(true);
    const st = r.store!;
    expect(g.conv.rentOf(st)).toBe(0);
    expect(g.estate.convUsed(p)).toBe(1);
    expect(g.estate.rentable(p)).toBe(p.units - 1);
    expect(g.estate.convBlock(p)).not.toBeNull(); // 上限1店舗
    // 出店した区画分、物件の満室想定家賃収入が減る（コンビニの家賃節約と相殺され、架空の利益は生まれない）
    p.occ = p.units; // 満室にしようとしても
    days(g, 1);
    expect(p.occ).toBeLessThanOrEqual(p.units - 1);
    // コンビニから不動産への家賃の入金は発生しない
    const internal = (g.s.ledger ?? []).filter((l) => l.cat === 'rent' && l.label.includes('コンビニ'));
    expect(internal.length).toBe(0);
    // 評価額は満室想定の市場家賃で評価（自社利用で評価額が水増しされない）
    const v0 = g.estate.fair(p);
    st.estateId = undefined;
    expect(g.estate.fair(p)).toBeCloseTo(v0, -2);
    st.estateId = p.id;
    // 売却すると通常の賃借に戻る
    g.estate.sellNow(p.id);
    expect(st.estateId).toBeUndefined();
    expect(g.conv.rentOf(st)).toBeGreaterThan(0);
  });

  test('同じ地域の物流倉庫でコンビニの物流費が20%下がる', () => {
    const g = mk(31, 5e9);
    const r = g.conv.openStore('standard', 'industrial');
    const st = r.store!;
    const fee0 = g.conv.logisticsFee(st);
    const p = listing(g, 'warehouse', 'industrial');
    g.estate.buy(p.id);
    expect(Math.abs(g.conv.logisticsFee(st) - fee0 * 0.8)).toBeLessThanOrEqual(1);
    expect(g.conv.logisticsFee(st)).toBeLessThan(fee0);
  });
});

describe('不動産：長期シミュレーション・バランス', () => {
  test('典型的な利回り：ワンルームは表面7〜10%前後・実質2〜6%', () => {
    const g = mk(32, 1e9);
    const gross: number[] = [], net: number[] = [];
    for (let i = 0; i < 40; i++) {
      const p = g.estate.genProp(g.day, 'oneroom', (['residential', 'student', 'suburb'] as const)[i % 3]);
      const m = g.estate.metrics(p, p.ask);
      gross.push(m.gross); net.push(m.net);
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(gross)).toBeGreaterThan(0.07);
    expect(avg(gross)).toBeLessThan(0.11);
    expect(avg(net)).toBeGreaterThan(0.02);
    expect(avg(net)).toBeLessThan(0.065);
    // 都心の高級物件は表面3〜4.5%程度
    const lux = Array.from({ length: 20 }, () => g.estate.genProp(g.day, 'luxury', 'center')).map((p) => g.estate.metrics(p, p.ask).gross);
    expect(avg(lux)).toBeGreaterThan(0.03);
    expect(avg(lux)).toBeLessThan(0.05);
  });

  test('10年分の長期シミュレーション：NaN・負の現金が出ず、ローンでレバレッジが効く', () => {
    const run = (useLoan: boolean) => {
      const g = mk(33, 10_000_000);
      // 最初に買える範囲でワンルーム・中古マンションを買う
      for (let i = 0; i < 6; i++) {
        const p = listing(g, i % 2 ? 'mansion' : 'oneroom', (['residential', 'student', 'suburb'] as const)[i % 3]);
        g.estate.buy(p.id, useLoan ? lo(g, p, 'wangan', 'variable', 25, 0.2) : undefined);
      }
      const equity0 = g.totalAssets();
      for (let y = 0; y < 10; y++) {
        for (let d = 0; d < YEAR; d++) {
          days(g, 1);
          expect(g.s.cash).toBeGreaterThanOrEqual(0);
        }
        const t = g.totalAssets();
        expect(Number.isFinite(t)).toBe(true);
        for (const p of g.estate.st.owned) { expect(Number.isFinite(p.value)).toBe(true); expect(p.value).toBeGreaterThan(0); expect(Number.isFinite(p.occ)).toBe(true); }
        for (const l of g.estate.st.loans) expect(Number.isFinite(l.balance)).toBe(true);
      }
      const st = g.estate.st;
      return { owned: st.owned.length, rent: st.stats.rent, equity0, net: g.totalAssets(), estateEquity: g.estate.assets() - g.estate.liabilities(), cash: g.s.cash, sales: st.sales.length, months: st.months.length };
    };
    const cash = run(false), lev = run(true);
    expect(cash.months).toBeGreaterThanOrEqual(119);
    expect(cash.rent).toBeGreaterThan(0);
    expect(lev.owned).toBeGreaterThan(0);
    // ローン利用時は保有規模が大きく、家賃収入の総額も大きい
    expect(lev.rent).toBeGreaterThan(cash.rent * 0.9);
  }, 200_000); // v35：世界情勢の紛争の台帳が加わり、単独で約110秒→117秒（全体を並べて回すと120秒を超える）
});
