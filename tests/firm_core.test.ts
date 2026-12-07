// 起業・企業経営・株式上場（v14）の基本テスト
import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { FIRM_EVENTS } from '../src/engine/firm/events';
import { FIRM_INDS, FIRM_IND } from '../src/engine/firm/industries';
import { equityOf, issueMath, metrics, controlOf } from '../src/engine/firm/model';
import { advanceIpo, floatPlan, goPrivate, ipoCriteria, startIpo } from '../src/engine/firm/ipo';
import { createHolding, dealQuote, foundSub, launchDeal } from '../src/engine/firm/ma';
import type { Firm } from '../src/engine/firm/types';
import { testFlags } from '../src/engine/features';
// v20.2：このファイルにはコンビニ経営（画面からは外した）の店舗を使う試験があるため、エンジンを有効にして動かす
testFlags.conv = true;

const mk = (seed = 21, cash = 50e8) => { const g = new Game(newState('normal', seed), new SeededRng(1)); g.guardMs = 0; g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < n * 8; i++) g.step(); };
const found = (g: Game, over: Partial<Parameters<Game['firm']['found']>[0]> = {}) => {
  const r = g.firm.found({ name: 'テスト商事', ind: 'saas', hq: '蒼都', capital: 10e8, founderPct: 1, emp: 12, units: 1, policy: 'stable', loan: 0, angel: 0, ...over });
  expect(r.error).toBeUndefined();
  return r.data!.firm;
};
/** 現金＋拘束金の変化が取引履歴の合計と一致するか */
const ledgerSince = (g: Game, id: number) => (g.s.ledger ?? []).filter((e) => e.id >= id).reduce((a, e) => a + e.amount, 0);

describe('データ', () => {
  test('業種30種以上・イベント100種以上（id は一意）', () => {
    expect(FIRM_INDS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(FIRM_INDS.map((d) => d.id)).size).toBe(FIRM_INDS.length);
    expect(FIRM_EVENTS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(FIRM_EVENTS.map((e) => e.id)).size).toBe(FIRM_EVENTS.length);
    for (const d of FIRM_INDS) if (d.id !== 'holding' && d.id !== 'conv') { expect(d.unitRev).toBeGreaterThan(0); expect(d.gm).toBeGreaterThan(0); expect(d.gm).toBeLessThan(1); }
  });
});

describe('設立と資産の分離', () => {
  test('出資金はプレイヤーの現金から会社の現金へ移り、取引履歴に記録される', () => {
    const g = mk();
    const cash0 = g.s.cash, id0 = g.s.nextId;
    const f = found(g, { capital: 5e8, founderPct: 0.8 });
    expect(g.s.cash).toBe(cash0 - 4e8);
    expect(ledgerSince(g, id0)).toBe(-4e8);
    expect(f.cash).toBeLessThanOrEqual(5e8);
    expect(g.firm.playerShares(f) / f.shares).toBeCloseTo(0.8, 3);
    // 総資産：現金が減った分は非上場株の評価額として数える（会社の現金を二重に数えない）
    const v = g.firm.assets();
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThanOrEqual(f.value + 1);
  });
  test('最低資本金・許認可・持株比率のチェック', () => {
    const g = mk(21, 1e12);
    expect(g.firm.found({ name: 'x', ind: 'bank', hq: '蒼都', capital: 1e8, founderPct: 1, emp: 5, units: 0, policy: 'stable', loan: 0, angel: 0 }).ok).toBe(false);
    expect(g.firm.found({ name: 'x', ind: 'saas', hq: '蒼都', capital: 1e8, founderPct: 0, emp: 5, units: 0, policy: 'stable', loan: 0, angel: 0 }).ok).toBe(false);
    expect(g.firm.found({ name: '', ind: 'saas', hq: '蒼都', capital: 1e8, founderPct: 1, emp: 5, units: 0, policy: 'stable', loan: 0, angel: 0 }).ok).toBe(false);
  });
  test('会社の経費はプレイヤーの現金を動かさない', () => {
    const g = mk();
    const f = found(g);
    const cash0 = g.s.cash;
    const fc0 = f.cash;
    days(g, 30);
    expect(f.cash).not.toBe(fc0);
    // 株価・配当などの他の要因がない状態ではプレイヤーの現金は変わらない（給与・生活費はキャリア側の設定で0）
    const moved = (g.s.ledger ?? []).filter((e) => e.cat === 'firm' || e.cat === 'exec').length;
    expect(moved).toBe(1); // 設立時の出資のみ
    void cash0;
  });
});

describe('増資と希薄化', () => {
  test('issueMath：ポストマネー＝プレマネー＋調達額、新株の比率＝調達額÷ポストマネー', () => {
    const m = issueMath(9e8, 100_000, 1e8);
    expect(m.post).toBe(10e8);
    expect(m.dilution).toBeCloseTo(0.1, 3);
    expect(m.newShares / m.after).toBeCloseTo(0.1, 3);
    expect(m.price * m.newShares).toBeCloseTo(1e8, -4);
  });
  test('プレイヤーの追加出資：会社の現金が増え、持株比率が上がる。現金は取引履歴と一致', () => {
    const g = mk();
    const f = found(g, { founderPct: 0.6 });
    const pct0 = g.firm.playerShares(f) / f.shares;
    const id0 = g.s.nextId, cash0 = g.s.cash, fc = f.cash;
    const r = g.firm.raise(f, 'player', 2e8);
    expect(r.ok).toBe(true);
    expect(g.s.cash).toBe(cash0 - 2e8);
    expect(ledgerSince(g, id0)).toBe(-2e8);
    expect(f.cash).toBeCloseTo(fc + 2e8, -2);
    expect(g.firm.playerShares(f) / f.shares).toBeGreaterThan(pct0);
  });
  test('支配の区分（100%・3分の2・過半数・3分の1・少数）', () => {
    expect(controlOf(1).id).toBe('full');
    expect(controlOf(0.7).id).toBe('special');
    expect(controlOf(0.55).id).toBe('majority');
    expect(controlOf(0.4).id).toBe('block');
    expect(controlOf(0.12).id).toBe('minor');
  });
});

describe('配当・役員報酬', () => {
  test('配当は会社の現金から引かれ、プレイヤーには持分の分だけ（税引前）入る', () => {
    const g = mk();
    const f = found(g, { founderPct: 0.7 });
    f.retained = 3e8; // 利益剰余金がある状態
    const fc = f.cash, cash0 = g.s.cash, id0 = g.s.nextId;
    const r = g.firm.payDividend(f, 1e8);
    expect(r.ok).toBe(true);
    expect(f.cash).toBeCloseTo(fc - 1e8, 0);
    const got = (g.s.ledger ?? []).filter((e) => e.id >= id0 && e.cat === 'dividend').reduce((a, e) => a + e.amount, 0);
    expect(got).toBeCloseTo(0.7e8, -3);
    expect(g.s.cash - cash0).toBe(ledgerSince(g, id0));
  });
  test('利益剰余金を超える配当はできない', () => {
    const g = mk();
    const f = found(g);
    f.retained = 0;
    expect(g.firm.payDividend(f, 1e8).ok).toBe(false);
  });
  test('役員報酬は月1回、税・社会保険料を引いた額が入る', () => {
    const g = mk();
    const f = found(g);
    expect(g.firm.setExecPay(f, 100e4).ok).toBe(true);
    const id0 = g.s.nextId;
    days(g, 41);
    const got = (g.s.ledger ?? []).filter((e) => e.id >= id0 && e.cat === 'exec');
    expect(got.length).toBe(2);
    expect(got[0].amount).toBe(80e4);
  });
});

describe('株式上場', () => {
  /** 上場の条件を満たす会社を作る */
  function bigFirm(g: Game): Firm {
    const f = found(g, { capital: 40e8, founderPct: 1 });
    f.segs[0].units = 20; f.segs[0].base = 5; f.segs[0].age = 2000;
    f.emp = 300; f.empTarget = 300;
    f.quality = 70; f.brand = 50; f.gov = 75; f.comp = 80; f.trust = 70;
    f.founded = g.day - 240 * 4;
    days(g, 200);
    f.prevRev = metrics(f).rev / 1.25;
    return f;
  }
  test('10工程を経て上場し、公募は会社に・売出しはプレイヤーに入る（区別される）', () => {
    const g = mk(31, 100e8);
    const f = bigFirm(g);
    g.firm.st.ipoMood = 0.8;
    const r = startIpo(g.firm, f, 'growth');
    expect(r.ok).toBe(true);
    let guard = 0;
    while (f.listing.status !== 'listed' && guard++ < 1200) {
      days(g, 1);
      if (f.decisions.length) g.firm.resolve(f, f.decisions[0].id, 0);
      if (f.ipo && f.ipo.step === 5) { f.gov = 95; f.comp = 95; f.trust = 90; }
    }
    expect(f.listing.status).toBe('listed');
    const c = g.s.companies.find((x) => x.pf === f.id)!;
    expect(c).toBeTruthy();
    expect(/^\d{4}$/.test(c.ticker)).toBe(true);
    expect(c.shares).toBe(f.shares);
    // プレイヤーの持分は株式市場の保有株になり、非上場株としては数えない（二重に数えない）
    expect(g.s.holdings[c.id].shares).toBeGreaterThan(0);
    expect(f.holders.find((h) => h.kind === 'player')?.shares ?? 0).toBe(0);
    expect(g.firm.assets()).toBe(0);
    // 売出しの代金は取引履歴（firm）に記録されている
    expect((g.s.ledger ?? []).some((e) => e.cat === 'firm' && e.label.includes('売出し'))).toBe(true);
    // 決算前は自社株を売買できない（インサイダー取引の規制）
    c.earningsDay = g.day + 3;
    expect(g.checkQty(c, 'sell', 100)).toMatch(/インサイダー/);
    c.earningsDay = g.day + 40;
    f.listing.mnpi = undefined;
    expect(g.checkQty(c, 'sell', 100)).toBeNull();
    // 上場後の財務は銘柄に同期される
    days(g, 2);
    expect(c.revenue).toBeGreaterThan(0);
    // MBO で非上場化：買付けの現金はプレイヤーから出て、保有株は非上場株に戻る
    g.s.cash = 1e13;
    let ok = false;
    for (let k = 0; k < 20 && !ok; k++) { f.listing.mnpi = undefined; c.earningsDay = g.day + 40; ok = goPrivate(g.firm, f, 'mbo', 0.9).ok; }
    expect(ok).toBe(true);
    expect(f.listing.status).toBe('private');
    expect(g.s.companies.find((x) => x.id === c.id)).toBeUndefined();
    expect(g.firm.playerShares(f)).toBe(f.shares);
  }, 120000);
  test('上場基準：赤字でもグロース市場の成長性の基準は満たしうるが、スタンダードは利益1億円が必要', () => {
    const g = mk();
    const f = found(g);
    const s = ipoCriteria(g.firm, f, 'standard');
    expect(s.items.find((x) => x.id === 'profit')!.ok).toBe(false);
    const fp = floatPlan(g.firm, f, 'growth');
    expect(fp.ratio).toBeGreaterThanOrEqual(0.25);
  });
});

describe('株式分割', () => {
  test('上場した自分の会社の株式が分割されても、会社の発行済株式数・株主名簿が追従し、持分が発行済株式を超えない', () => {
    const g = mk(81);
    const f = found(g, { founderPct: 0.7 });
    const ps = g.firm.playerShares(f);
    const p = f.holders.find((h) => h.kind === 'player')!; p.shares = 0;
    const c = g.listFirm(f, 5000, ps, 1e8);
    f.listing = { status: 'listed', seg: 'growth', cid: c.id, day: g.day };
    const co = f.holders.find((h) => h.kind === 'cofounder')!.shares;
    g.splitStock(c, 4);
    days(g, 1);
    expect(f.shares).toBe(c.shares);
    expect(g.s.holdings[c.id].shares).toBe(ps * 4);
    expect(f.holders.find((h) => h.kind === 'cofounder')!.shares).toBe(co * 4);
    expect(g.firm.playerShares(f) / f.shares).toBeCloseTo(0.7, 2);
  });
});

describe('M&A・持株会社', () => {
  test('買収の代金は買い手の会社から出て、子会社になる（お金が増えない）', () => {
    const g = mk(41, 500e8);
    const f = found(g, { capital: 300e8 });
    f.segs[0].units = 30; f.segs[0].base = 5; f.segs[0].age = 3000; f.emp = 400;
    days(g, 120);
    g.firm.refreshPool();
    const t = g.firm.st.targets[0];
    expect(t).toBeTruthy();
    const q = dealQuote(g.firm, f, { target: t.id, pct: 1, premium: 0, hostile: false, debtPct: 0, stockPct: 0 })!;
    f.cash = q.total * 2 + 10e8;
    const before = f.cash;
    const r = launchDeal(g.firm, f, { target: t.id, pct: 1, premium: 0.3, hostile: false, debtPct: 0, stockPct: 0 });
    expect(r.ok).toBe(true);
    const d = g.firm.st.deals[0];
    d.odds = 1;
    days(g, 25);
    expect(d.status).toBe('done');
    const sub = g.firm.st.firms.find((x) => x.name === t.name)!;
    expect(sub).toBeTruthy();
    expect(sub.holders.find((h) => h.kind === 'parent')?.firm).toBe(f.id);
    expect(f.invest).toBeGreaterThan(0);
    // 現金は代金＋手数料だけ減っている（その間の営業の損益を除いて）
    expect(before - f.cash).toBeGreaterThan(q.total * 0.9);
    // 連結：子会社の売上が加わり、子会社株式は消去される
    const con = g.firm.consolidated(f);
    expect(con.rev).toBeGreaterThan(metrics(f).rev);
    // プレイヤーの総資産では、親会社の評価額に子会社の価値が含まれる（子会社を別に数えない）
    expect(g.firm.assets()).toBeCloseTo(f.value, -2);
  }, 60000);
  test('子会社の設立と持株会社：株式移転で持株会社の100%を持つ', () => {
    const g = mk();
    const f = found(g, { capital: 20e8 });
    f.segs[0].units = 15; f.emp = 200;
    days(g, 60);
    f.retained = 0;
    const s = foundSub(g.firm, f, 'テスト物流', 'logistics', 5e8);
    // 中小企業の段階に満たなければ設立できない
    if (!s.ok) expect(s.error).toMatch(/段階/);
    const h = createHolding(g.firm, 'テストHD', [f.id]);
    expect(h.ok).toBe(true);
    const hd = h.data!.firm;
    expect(g.firm.playerShares(hd)).toBe(hd.shares);
    expect(g.firm.playerShares(f)).toBe(0);
    expect(g.firm.votePct(f)).toBe(1);
    // 総資産：持株会社（子会社の価値を含む）だけを数える
    g.firm.revalue(f); g.firm.revalue(hd);
    expect(g.firm.assets()).toBeCloseTo(hd.value, -2);
  });
});

describe('倒産', () => {
  test('資金が尽きると倒産し、株式は無価値に。個人保証の借入は不足分をプレイヤーが払う', () => {
    const g = mk(51, 1e8);
    const f = found(g, { ind: 'restaurant', capital: 3000e4, founderPct: 1, emp: 30, units: 0, loan: 3000e4 });
    expect(f.loans[0].guarantee).toBe(true);
    f.emp = 80; f.empTarget = 80; // 売上のないまま人件費だけがかかる
    const id0 = g.s.nextId, cash0 = g.s.cash;
    days(g, 400);
    expect(f.state).toBe('bankrupt');
    expect(g.firm.assets()).toBe(0);
    expect(g.firm.st.personal.guaranteePaid).toBeGreaterThan(0);
    expect(g.s.cash - cash0).toBe(ledgerSince(g, id0));
  }, 60000);
});

describe('セーブ', () => {
  test('会社を含むセーブを保存・読込しても変わらない', () => {
    const g = mk();
    const f = found(g);
    days(g, 25);
    const text = serialize(g.s);
    const g2 = new Game(deserialize(text), new SeededRng(2));
    const f2 = g2.firm.firm(f.id)!;
    expect(f2.cash).toBeCloseTo(f.cash, 0);
    expect(f2.shares).toBe(f.shares);
    expect(g2.firm.assets()).toBeCloseTo(g.firm.assets(), 0);
  });
  test('v19 のセーブ（起業の項目なし）を読み込むと空の状態が加わり、現金・保有株は変わらない', () => {
    const g = mk(61, 5e6);
    days(g, 3);
    const d = deserialize(serialize(g.s)) as any;
    delete d.firm; delete d.conv.corp;
    d.version = 19;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 19, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const before = { cash: d.cash, hold: JSON.stringify(d.holdings) };
    const g2 = new Game(deserialize(text));
    expect(g2.s.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash);
    expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    expect(g2.s.firm).toBeTruthy();
    expect(g2.s.firm!.firms.length).toBe(0);
  });
});

describe('コンビニの法人化', () => {
  test('既存のコンビニを法人化すると、店舗の損益は会社の口座に入り、個人の総資産で二重に数えない', () => {
    const g = mk(71, 3e8);
    const r = g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true });
    expect(r.ok).toBe(true);
    days(g, 40);
    const val = g.conv.valuation();
    const f = found(g, { ind: 'conv', capital: 1e8, emp: 1, units: 0 });
    expect(g.s.conv.corp).toBe(f.id);
    expect(f.segs[0].units).toBe(1);
    const cash0 = g.s.cash, id0 = g.s.nextId;
    days(g, 30);
    // 個人の現金はコンビニの損益で動かない（取引履歴にもコンビニの記録が増えない）
    expect((g.s.ledger ?? []).filter((e) => e.id >= id0 && (e.cat === 'conv' || e.cat === 'convInvest')).length).toBe(0);
    expect(g.s.cash - cash0).toBe(ledgerSince(g, id0));
    expect(f.months.length + (f.today.rev > 0 ? 1 : 0)).toBeGreaterThan(0);
    // 個人の資産としてのコンビニの評価額は0（会社の株式として数える）
    expect(g.convPersonal()).toBe(0);
    void val; void equityOf; void FIRM_IND;
  });
});
