// v21：プログレッシブジャックポット（MINI・MAJOR・GRAND）とNPCの利用者
import { expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';
import { deserialize, serialize, checksum } from '../src/engine/save';
import { JP_MAP, JP_TIERS, jpRtp, newJpBook, npcTurnover, playerSpinJp, stepJp, wheelJp, type JpHost } from '../src/engine/jackpot';
import { TICKS_PER_DAY } from '../src/engine/data';

const steps = (g: Game, n: number) => { for (let i = 0; i < n; i++) g.step(); };

test('時間が進むと3つとも増え、止まっている間は増えない', () => {
  const g = new Game(newState('normal', 1), new SeededRng(1));
  g.guardMs = 0; g.decisionsOn = false;
  const p0 = { ...g.s.jp!.pool };
  const json0 = JSON.stringify(g.s.jp!.pool);
  expect(JSON.stringify(g.s.jp!.pool)).toBe(json0); // step しなければ変わらない
  steps(g, TICKS_PER_DAY);
  const p1 = g.s.jp!.pool;
  // 1日で当たっていなければ必ず増えている（当たった種類は初期値から積み直し）
  for (const t of JP_TIERS) if (!g.s.jp!.wins.some((w) => w.tier === t.id)) expect(p1[t.id]).toBeGreaterThan(p0[t.id]);
  // 同じティックを2回処理しない
  const snap = JSON.stringify(g.s.jp);
  stepJp({ s: g.s, econ: () => ({ gdp: 1, unemp: 3, conf: 50, tourism: 1, realWage: 1 }), news: () => {} });
  expect(JSON.stringify(g.s.jp)).toBe(snap);
});

test('NPCの当選：頻度は MINI＞MAJOR＞GRAND。当選した種類だけ初期値に戻り、名前・金額・日時が残る。同じシードなら同じ結果', () => {
  const run = () => {
    const s = newState('normal', 7);
    s.jp = newJpBook(7);
    const host: JpHost = { s, econ: () => ({ gdp: 1.5, unemp: 3, conf: 50, tourism: 1, realWage: 1 }), news: () => {} };
    const n = 240 * 8 * 4; // 4年
    let atWin: Record<string, number[]> = { mini: [], major: [], grand: [] };
    for (let i = 0; i < n; i++) {
      s.tick++;
      const before = s.jp!.wins[0];
      stepJp(host);
      if (s.jp!.wins[0] !== before) { const w = s.jp!.wins[0]; atWin[w.tier].push(w.amount); expect(s.jp!.pool[w.tier]).toBe(JP_MAP[w.tier].seed); expect(w.name).toMatch(/さん/); expect(w.who).toBe('npc'); expect(w.tick).toBe(s.tick); }
    }
    return { atWin, jp: JSON.stringify(s.jp) };
  };
  const a = run(), b = run();
  expect(a.jp).toBe(b.jp);
  const m = a.atWin;
  expect(m.mini.length).toBeGreaterThan(m.major.length);
  expect(m.major.length).toBeGreaterThan(m.grand.length);
  expect(m.mini.length / 4).toBeGreaterThan(60);           // MINI：年に数十〜百数十回
  expect(m.major.length / 4).toBeGreaterThan(4); expect(m.major.length / 4).toBeLessThan(30);
  expect(m.grand.length).toBeLessThan(12);                  // GRAND：数年に数回
  // 当選時の平均賞金は「初期金額＋積立割合×K」に近い（MINI・MAJORは回数が多いので確かめられる）
  for (const t of ['mini', 'major'] as const) {
    const avg = m[t].reduce((x, y) => x + y, 0) / m[t].length;
    const exp = JP_MAP[t].seed + JP_MAP[t].rate * JP_MAP[t].k;
    expect(Math.abs(avg / exp - 1)).toBeLessThan(0.35);
  }
});

test('景気・観光客・時間帯で利用者の賭け金が変わる（当選確率は変わらない）', () => {
  const base = { gdp: 1.5, unemp: 3, conf: 50, tourism: 1, realWage: 1 };
  const boom = npcTurnover({ ...base, gdp: 4, unemp: 2.2, conf: 70, tourism: 1.6 }, 7, 0);
  const slump = npcTurnover({ ...base, gdp: -2, unemp: 6, conf: 25, tourism: 0.6 }, 7, 0);
  expect(boom).toBeGreaterThan(slump * 1.3);
  expect(npcTurnover(base, 7, 0)).toBeGreaterThan(npcTurnover(base, 2, 0) * 2); // 夜は深夜より多い
});

test('プレイヤーの抽選：賭け金の積み立て、賭け金に比例した確率、1回に当たるのは1つだけ、当たった種類だけ初期値に戻る', () => {
  const s = newState('normal', 3); s.jp = newJpBook(3);
  const p0 = { ...s.jp.pool };
  // 必ず GRAND と MINI が当たる乱数（0）
  const zero = { next: () => 0 } as any;
  const r = playerSpinJp(s, 10_000, zero)!;
  expect(r.tier).toBe('grand');
  expect(r.amount).toBe(Math.floor(p0.grand + 10_000 * JP_MAP.grand.rate));
  expect(s.jp.pool.grand).toBe(JP_MAP.grand.seed);
  expect(s.jp.pool.mini).toBe(Math.round(p0.mini + 10_000 * JP_MAP.mini.rate)); // MINI は当たっていない（1回に1つ）
  // 外れる乱数（1に近い）
  const one = { next: () => 0.999999 } as any;
  expect(playerSpinJp(s, 10_000, one)).toBeNull();
  // 確率は賭け金に比例（1円あたり同じ）
  let hits = 0; const rng = new SeededRng(5);
  const s2 = newState('normal', 4); s2.jp = newJpBook(4);
  for (let i = 0; i < 200_000; i++) { const x = playerSpinJp(s2, 30_000, rng); if (x?.tier === 'mini') hits++; }
  const exp = 200_000 * 30_000 / JP_MAP.mini.k;
  expect(Math.abs(hits - exp)).toBeLessThan(4 * Math.sqrt(exp));
  // ホイールの MINI：総ベット÷10万円の割合（上限は全額）
  const before = s2.jp.pool.mini;
  const w = wheelJp(s2, 20_000);
  expect(w.amount).toBe(Math.floor(before * 0.2));
  expect(jpRtp()).toBeGreaterThan(0.01); expect(jpRtp()).toBeLessThan(0.02);
});

test('所持金や直近の損益で抽選は変わらない（同じ乱数なら同じ結果）', () => {
  const mk = (cash: number) => { const s = newState('normal', 9); s.cash = cash; s.stats.casinoNet = cash > 1e6 ? 1e9 : -1e9; s.jp = newJpBook(9); return s; };
  const a = mk(1e3), b = mk(1e10);
  const ra = new SeededRng(11), rb = new SeededRng(11);
  for (let i = 0; i < 50_000; i++) expect(JSON.stringify(playerSpinJp(a, 5_000, ra))).toBe(JSON.stringify(playerSpinJp(b, 5_000, rb)));
});

test('保存・読み込みで金額と当選履歴が残る。旧セーブの単一ジャックポットは MAJOR に引き継ぐ', () => {
  const g = new Game(newState('normal', 2), new SeededRng(2));
  g.guardMs = 0; g.decisionsOn = false;
  steps(g, TICKS_PER_DAY * 30);
  const g2 = new Game(deserialize(serialize(g.s)), new SeededRng(3));
  expect(JSON.stringify(g2.s.jp)).toBe(JSON.stringify(g.s.jp));
  expect(g2.s.version).toBe(SAVE_VERSION);
  // 旧セーブ（v25・jp なし・jackpotPool 3,456,789円）
  const d = deserialize(serialize(g.s)) as any;
  delete d.jp; delete d.cstats; d.version = 25; d.jackpotPool = 3_456_789;
  const raw = JSON.stringify(d);
  const text = JSON.stringify({ app: 'kabu-casino', version: 25, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw);
  const g3 = new Game(deserialize(text));
  expect(g3.s.jp!.pool.major).toBe(3_456_789);
  expect(g3.s.jp!.pool.mini).toBe(JP_MAP.mini.seed);
  expect(g3.s.cstats).toBeTruthy();
});

test('ジャックポットの払い戻しは通常の精算で現金と取引履歴に同じ額が入る（二重払いなし）', () => {
  const g = new Game(newState('normal', 5), new SeededRng(5));
  const led = () => (g.s.ledger ?? []).reduce((a, l: any) => a + l.amount, 0);
  const c0 = g.s.cash, l0 = led();
  const bet = 20_000;
  expect(g.casinoDebit(bet)).toBe(true);
  const hit = playerSpinJp(g.s, bet, { next: () => 0 } as any)!;
  const id = g.casinoPending('slot:TEST', bet, hit.amount, 'jp', true);
  g.casinoResolve(id); g.casinoResolve(id); // 2回呼んでも1回だけ
  expect(g.s.cash - c0).toBe(hit.amount - bet);
  expect(Math.round(led() - l0)).toBe(Math.round(hit.amount - bet));
  expect(g.s.cstats!.slot.n).toBe(1);
  expect(g.s.jp!.wins[0].who).toBe('player');
});
