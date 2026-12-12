import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { SOLO_DEFS, SOLO_MAX_LV, SOLO_RESALE, type SoloId } from '../src/engine/solo';

const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const ledgerSum = (g: Game) => (g.s.ledger ?? []).reduce((a, e) => a + e.amount, 0);

/** 回収日数が limit 日以内の拡大を、効率のよい順に買えるだけ買う（自動プレイの簡単な方針） */
function greedy(g: Game, limit: number) {
  for (;;) {
    let best: { id: SoloId; r: number } | null = null;
    for (const d of SOLO_DEFS) {
      const q = g.solo.quote(d.id)!;
      if (q.next === null || q.cost > g.s.cash || q.payback > limit) continue;
      const r = (q.after - q.now) / q.cost;
      if (!best || r > best.r) best = { id: d.id, r };
    }
    if (!best) return;
    if (!g.solo.invest(best.id).ok) return;
  }
}

describe('個人事業（v31）', () => {
  test('新しいゲームは空の状態で始まり、何もしなければ現金は動かない', () => {
    const g = new Game(newState('normal', 5));
    expect(g.s.solo).toBeTruthy();
    expect(g.s.solo!.biz).toEqual([]);
    expect(g.solo.assets()).toBe(0);
    const before = g.s.cash;
    days(g, 3);
    expect((g.s.ledger ?? []).filter((e) => e.cat === 'solo')).toEqual([]);
    expect(g.s.cash).toBe(before);
  });

  test('開業・拡大は費用を現金から払い、利益は1日1回だけ入る（取引履歴と一致）', () => {
    const g = new Game(newState('normal', 7));
    const cash0 = g.s.cash, sum0 = ledgerSum(g);
    const q = g.solo.quote('flea')!;
    expect(q.lv).toBe(0);
    expect(g.solo.invest('flea').ok).toBe(true);
    expect(g.s.cash).toBe(cash0 - q.cost);
    days(g, 5);
    const entries = (g.s.ledger ?? []).filter((e) => e.cat === 'solo' && e.amount > 0);
    expect(entries.length).toBe(5);
    expect(new Set(entries.map((e) => e.day)).size).toBe(5);
    // stepDay を同じ日に何度呼んでも二重に入らない
    const c = g.s.cash;
    g.solo.stepDay(g.day); g.solo.stepDay(g.day);
    expect(g.s.cash).toBe(c);
    // 個人事業の取引は履歴の合計と同じだけ現金を動かす
    const soloSum = (g.s.ledger ?? []).filter((e) => e.cat === 'solo').reduce((a, e) => a + e.amount, 0);
    expect(soloSum).toBe(g.s.solo!.totals.earned - g.s.solo!.totals.spent);
    expect(g.s.cash - cash0).toBe(ledgerSum(g) - sum0);
  });

  test('現金が足りなければ始められない・上限より上げられない・やめると費用の半分が戻る', () => {
    const g = new Game(newState('normal', 9));
    g.s.cash = 10e4;
    const r = g.solo.invest('cafe');
    expect(r.ok).toBe(false);
    expect(g.s.cash).toBe(10e4);
    g.s.cash = 1e12;
    for (let i = 0; i < SOLO_MAX_LV; i++) expect(g.solo.invest('handmade').ok).toBe(true);
    expect(g.solo.invest('handmade').ok).toBe(false);
    const inv = g.solo.owned('handmade')!.inv;
    expect(g.solo.assets()).toBe(Math.round(inv * SOLO_RESALE));
    const c = g.s.cash;
    const s = g.solo.sell('handmade');
    expect(s.ok && s.amount).toBe(Math.round(inv * SOLO_RESALE));
    expect(g.s.cash).toBe(c + Math.round(inv * SOLO_RESALE));
    expect(g.solo.owned('handmade')).toBeUndefined();
  });

  test('個人事業は独自の乱数を使い、株価・世界経済の道筋を変えない', () => {
    const a = new Game(newState('normal', 21));
    const b = new Game(newState('normal', 21));
    b.s.cash += 1e8; a.s.cash += 1e8;
    for (const d of SOLO_DEFS) b.solo.invest(d.id);
    days(a, 10); days(b, 10);
    expect(b.s.rngState).toEqual(a.s.rngState);
    expect(b.s.companies.slice(0, 50).map((c) => c.price)).toEqual(a.s.companies.slice(0, 50).map((c) => c.price));
  });

  test('旧セーブ（v30）を読み込むと、ほかの値はそのままで空の個人事業が加わる', () => {
    const g0 = new Game(newState('normal', 31));
    days(g0, 2);
    const d = deserialize(serialize(g0.s)) as any;
    delete d.solo;
    d.version = 30;
    const raw = JSON.stringify(d);
    const text = JSON.stringify({ app: 'kabu-casino', version: 30, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
    const st = deserialize(text);
    expect(st.version).toBe(SAVE_VERSION);
    const g = new Game(st);
    expect(g.s.cash).toBe(d.cash);
    expect(g.s.solo!.biz).toEqual([]);
    expect(g.s.solo!.lastDay).toBe(g.day - 1);
  });

  test('100万円から：個人事業を広げると1年ほどで1,000万円に届き、後半は頭打ちになる', () => {
    const g = new Game(newState('normal', 3));
    const at: Record<number, number> = {};
    for (let d = 1; d <= 480; d++) {
      greedy(g, 180);
      days(g, 1);
      if (d === 120 || d === 240 || d === 480) at[d] = g.totalAssets();
    }
    // 従来（給与なし・株なし）は100万円のまま。個人事業だけで大きく増える
    expect(at[120]).toBeGreaterThan(250e4);
    expect(at[240]).toBeGreaterThan(700e4);
    expect(at[240]).toBeLessThan(3000e4);
    expect(at[480]).toBeGreaterThan(2500e4);
    // 1日の利益は頭打ち（すべて最高レベルでも数十万円）
    const cap = SOLO_DEFS.reduce((a, d) => a + d.profit * (1 + 0.5 * (SOLO_MAX_LV - 1)), 0);
    expect(g.solo.dailyEstimate()).toBeLessThan(cap * 2);
    console.log('個人事業の推移', Object.fromEntries(Object.entries(at).map(([k, v]) => [k, Math.round(v / 1e4) + '万'])), g.s.solo!.biz.map((b) => `${b.id}:${b.lv}`).join(' '), '1日', g.solo.dailyEstimate());
  }, 120_000);
});
