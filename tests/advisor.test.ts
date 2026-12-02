import { describe, expect, test } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { checksum, deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { classify, SUGGEST, type IntentId } from '../src/engine/advisor/intent';
import { PERSONAS, TIERS } from '../src/engine/advisor/defs';
import { bankRisk, findings, health, prioritize } from '../src/engine/advisor/analyze';
import { takeSnap } from '../src/engine/advisor/snapshot';
import { defaultInput, project } from '../src/engine/advisor/project';
import type { Answer, TierId } from '../src/engine/advisor/types';

const mk = (seed = 7, cash = 1_000_000) => { const g = new Game(newState('normal', seed), new SeededRng([seed, 2, 3, 4])); g.s.cash = cash; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const textOf = (a: Answer) => [a.lead, a.head, ...a.sections.flatMap((s) => [s.h, ...s.lines]), ...(a.table?.rows.flatMap((r) => r.cells) ?? []), a.note].join('\n');
const BAD = /NaN|undefined|Infinity|null|\[object/;
const setTier = (g: Game, t: TierId) => { g.s.advisor!.tier = t; g.s.advisor!.paidUntil = g.day + 1000; };
const askAll = (g: Game) => {
  for (const t of TIERS) {
    setTier(g, t.id);
    for (const q of SUGGEST) { const a = g.advisor.ask(q.q); expect(textOf(a), `${t.id}:${q.q}`).not.toMatch(BAD); expect(a.head.length).toBeGreaterThan(5); }
  }
};
const homeCo = (g: Game, n: number) => g.s.companies.filter((c) => (!c.cty || c.cty === 'mizuho') && c.status === 'listed' && !c.action).slice(0, n);

describe('質問の意図', () => {
  const g = mk();
  const cases: [string, IntentId][] = [
    ['今何をするべき？', 'todo'], ['これからどうしたらいいですか', 'todo'], ['次の一手を教えて', 'todo'],
    ['おすすめの株は？', 'picks'], ['何を買えばいい？', 'picks'], ['いい銘柄を教えて', 'picks'],
    ['今の資産状況は安全？', 'safe'], ['家計を診断して', 'safe'], ['どうすればお金持ちになれる？', 'rich'], ['資産を増やしたい', 'rich'],
    ['次はどの職業に就くべき？', 'job'], ['転職したほうがいい？', 'job'], ['どのスキルを勉強すればいい？', 'skill'], ['どの資格を取るべき', 'skill'],
    ['配当金だけで生活できる？', 'divlife'], ['10年後にはいくら貯まる？', 'future'], ['老後の資産を試算して', 'future'],
    ['今の経済状況を教えて', 'economy'], ['金利はどうなってる', 'economy'], ['破産する可能性はある？', 'bankrupt'], ['お金が尽きそう', 'bankrupt'],
    ['なぜ保有株が下落している？', 'whyfall'], ['持ち株が下がった理由は', 'whyfall'], ['今の投資方針に問題はある？', 'policy'], ['ポートフォリオを診断して', 'policy'],
    ['ルーレットで勝てる方法は？', 'casino'], ['借金を早く返したい', 'debt'], ['生活費を節約したい', 'cost'], ['暴落したらどうなる？', 'stress'],
    ['セカンドオピニオンを聞きたい', 'second'], ['何が聞けるの？', 'help'],
  ];
  test.each(cases)('%s → %s', (q, want) => { expect(classify(q, g.s.companies).intent).toBe(want); });
  test('答えられない質問は unknown。直前の相談があれば短い続きの質問はその話題になる', () => {
    expect(classify('今日の晩ごはんは何がいい', g.s.companies).intent).toBe('unknown');
    expect(classify('なぜ？', g.s.companies, { intent: 'safe' }).intent).toBe('safe');
    const c = g.s.companies[3];
    expect(classify(`${c.name}はどう？`, g.s.companies)).toMatchObject({ intent: 'stock', cid: c.id });
    expect(classify('10年後にはいくら貯まる？', g.s.companies).years).toBe(10);
    expect(classify('次に出る数字を予想して ルーレット', g.s.companies).predict).toBe(true);
  });
  test('答えられない質問には、無理に答えず質問の候補を返す', () => {
    const a = g.advisor.ask('宇宙の果てには何がある');
    expect(a.head).toContain('お答えできません');
    expect(a.chips.length).toBeGreaterThan(2);
  });
});

describe('さまざまな状況で破綻しない', () => {
  test('開始直後（無職・株なし）', () => {
    const g = mk();
    const o = g.advisor.overview();
    expect(o.health.score).toBeGreaterThanOrEqual(0); expect(o.health.score).toBeLessThanOrEqual(100);
    expect(o.health.parts.reduce((a, p) => a + p.got, 0)).toBe(o.health.score);
    expect(o.all.some((f) => f.id === 'nojob')).toBe(true);
    askAll(g);
  });
  test('資産ゼロ', () => {
    const g = mk(8, 0);
    const o = g.advisor.overview();
    expect(o.risk.level).toBe(2);
    expect(o.top[0].id).toBe('bankrupt');
    askAll(g);
  });
  test('負債・延滞がある状態は最優先の指摘になる（数値を置き換えて判定）', () => {
    const g = mk();
    const sn = { ...takeSnap(g), debt: 9_000_000, debtRatio: 0.8, loanOverdue: true };
    expect(bankRisk(sn).level).toBe(2);
    for (const p of PERSONAS) expect(prioritize(findings(sn), p.id)[0].id).toBe('bankrupt');
    const sn2 = { ...takeSnap(g), debt: 9_000_000, debtRatio: 0.55 };
    expect(findings(sn2).some((f) => f.id === 'debt')).toBe(true);
  });
  test('大量の株式・1銘柄への集中', () => {
    const g = mk(9, 80_000_000);
    for (const c of homeCo(g, 25)) g.marketOrder(c.id, 'buy', 100);
    days(g, 3);
    askAll(g);
    const g2 = mk(9, 30_000_000);
    const c = homeCo(g2, 1)[0];
    g2.buyStockWithin(c.id, 8_000_000);
    const o = g2.advisor.overview();
    expect(o.sn.topW).toBeGreaterThan(0.9);
    expect(o.all.some((f) => f.id === 'conc1')).toBe(true);
    setTier(g2, 'private');
    expect(textOf(g2.advisor.ask('暴落したらどうなる？'))).toContain(c.name);
  });
  test('インデックスファンドだけ・高配当株中心', () => {
    const g = mk(10, 20_000_000);
    const id = Object.keys(g.funds.st.funds)[0];
    expect(g.funds.buy(id, 5_000_000).ok).toBe(true);
    const o = g.advisor.overview();
    expect(o.sn.funds.length).toBe(1); expect(o.sn.pos.length).toBe(0);
    expect(o.all.some((f) => f.id === 'conc1')).toBe(false);
    askAll(g);
    const g2 = mk(11, 50_000_000);
    const hi = g2.s.companies.filter((c) => c.status === 'listed' && c.dv && c.dv.dps > 0 && (!c.cty || c.cty === 'mizuho')).sort((a, b) => b.dv!.dps / b.price - a.dv!.dps / a.price).slice(0, 8);
    for (const c of hi) g2.buyStockWithin(c.id, 3_000_000);
    const o2 = g2.advisor.overview();
    expect(o2.sn.div.annual).toBeGreaterThan(0);
    setTier(g2, 'standard');
    expect(g2.advisor.ask('配当金だけで生活できる？').head).toMatch(/まかなえています|まだできません/);
    askAll(g2);
  });
  test('高収入・高資産', () => { const g = mk(12, 5e10); days(g, 2); askAll(g); expect(g.advisor.overview().risk.level).toBe(0); });
  test('経済危機・株価暴落のとき、通知は1回だけ出る', () => {
    const g = mk(13, 5_000_000);
    setTier(g, 'standard');
    g.buyStockWithin(homeCo(g, 1)[0].id, 1_000_000);
    days(g, 2);
    const ih = g.s.indexHistory;
    const n0 = g.s.advisor!.notices.filter((n) => n.kind === 'crash').length;
    // 指数の記録を置き換えて急落を作る（翌日の点検で検出される）
    g.s.economy.state = 'crisis';
    days(g, 1);
    ih[ih.length - 2].v = ih[ih.length - 1].v * 1.12;
    (g.advisor as any).scan(g.day);
    (g.advisor as any).scan(g.day);
    const ns = g.s.advisor!.notices;
    expect(ns.filter((n) => n.kind === 'crash').length).toBe(n0 + 1);
    expect(ns.filter((n) => n.kind === 'recession').length).toBe(1);
    setTier(g, 'senior');
    expect(textOf(g.advisor.ask('今の経済状況を教えて'))).toContain('金融危機');
  });
});

describe('娯楽', () => {
  test('大きく負けると警告が出て、次の結果の予測は断る。理論上の損失は実際の還元率から計算する', () => {
    const g = mk(14, 2_000_000);
    for (let i = 0; i < 20; i++) g.casinoSettle('roulette', 30_000, 0, '外れ', false, true);
    const o = g.advisor.overview();
    expect(o.sn.casino.net).toBe(-600_000);
    expect(o.sn.casino.expLoss).toBeCloseTo(600_000 / 37, 0);
    expect(o.all.some((f) => f.id === 'gamble')).toBe(true);
    days(g, 1);
    expect(g.s.advisor!.notices.some((n) => n.kind === 'casino')).toBe(true); // 無料でも届く
    const a = g.advisor.ask('次はルーレットで赤が出る？必勝法を教えて');
    expect(a.head).toContain('予測できません');
    expect(textOf(a)).toContain('独立');
  });
});

describe('契約・個性', () => {
  test('契約料は現金から支払い、同じ額が取引履歴に残る。払えなくなると無料に戻る', () => {
    const g = mk(15, 200_000);
    const fee = g.advisor.monthlyFee('standard');
    const c0 = g.s.cash;
    expect(g.advisor.hire('standard').ok).toBe(true);
    expect(g.s.cash).toBe(c0 - fee);
    expect(g.s.ledger![0]).toMatchObject({ cat: 'advisor', amount: -fee });
    expect(g.advisor.hire('private').ok).toBe(false); // 現金不足
    expect(g.s.advisor!.tier).toBe('standard');
    days(g, 21);
    expect(g.s.ledger!.filter((e) => e.cat === 'advisor').length).toBe(2); // 月に1回だけ更新
    g.s.cash = 10;
    days(g, 21);
    expect(g.s.advisor!.tier).toBe('free');
    expect(g.s.advisor!.notices.some((n) => n.kind === 'contract')).toBe(true);
    expect(g.s.cash).toBeGreaterThanOrEqual(0);
  });
  test('無料では詳しい分析は出さないが、基本の警告は出す。上位ほど優先行動が増える', () => {
    const g = mk(16, 0);
    const a = g.advisor.ask('おすすめの株は？');
    expect(a.locked).toBe('standard');
    expect(textOf(a)).toContain('資金が尽きる');
    expect(g.advisor.overview().top.length).toBe(1);
    setTier(g, 'senior');
    expect(g.advisor.overview().top.length).toBeGreaterThan(1);
  });
  test('アドバイザーが違っても数値と事実は同じ。優先順位と提案は変わる', () => {
    const g = mk(17, 6_000_000);
    g.buyStockWithin(homeCo(g, 1)[0].id, 3_000_000);
    for (let i = 0; i < 6; i++) g.casinoSettle('dice', 40_000, 0, '外れ', false, true);
    setTier(g, 'private');
    const sn = takeSnap(g), base = findings(sn);
    const orders = new Set<string>(), picks = new Set<string>();
    for (const p of PERSONAS) {
      g.advisor.setPersona(p.id);
      const o = g.advisor.overview();
      expect(o.health.score).toBe(health(sn).score);
      expect([...o.all].map((f) => f.id).sort()).toEqual(base.map((f) => f.id).sort());
      for (const f of o.all) expect(f.why).toBe(base.find((x) => x.id === f.id)!.why);
      orders.add(o.all.map((f) => f.id).join('>'));
      picks.add(g.advisor.peek('picks').table!.rows.map((r) => r.cells[0]).join('|'));
    }
    expect(orders.size).toBeGreaterThan(1);
    expect(picks.size).toBeGreaterThan(2);
    const so = g.advisor.ask('セカンドオピニオンを聞きたい');
    expect(so.sections.length).toBeGreaterThanOrEqual(PERSONAS.length);
  });
  test('言い回しが変わっても数値は変わらない', () => {
    const g = mk(18, 3_000_000);
    setTier(g, 'senior');
    const nums = (a: Answer) => (textOf({ ...a, lead: '', note: '' }).match(/[\d,.]+/g) ?? []).join(' ');
    const a = g.advisor.ask('今の資産状況は安全？'), b = g.advisor.ask('今の資産状況は安全？'), c = g.advisor.ask('今の資産状況は安全？');
    expect(nums(a)).toBe(nums(b)); expect(nums(b)).toBe(nums(c));
    expect(new Set([a.lead, b.lead, c.lead]).size).toBeGreaterThan(1);
  });
  test('提案する銘柄はゲーム内に上場している銘柄だけ', () => {
    const g = mk(19, 9_000_000);
    setTier(g, 'senior');
    for (const p of PERSONAS) {
      const a = g.advisor.peek('picks', p.id);
      for (const r of a.table!.rows) {
        const m = r.path!.match(/^\/(stock|fund)\/(.+)$/)!;
        if (m[1] === 'stock') { const c = g.company(m[2])!; expect(c.status).toBe('listed'); expect(r.cells[0]).toContain(c.name); expect(r.cells[1]).toContain(Math.round(c.price).toLocaleString('ja-JP').slice(0, 2)); }
        else expect(g.funds.fund(m[2])).toBeTruthy();
      }
    }
  });
});

describe('ゲームへの影響・セーブ', () => {
  test('相談や点検をしても、ゲームの乱数・株価・現金は変わらない（無料契約）', () => {
    const a = mk(21), b = mk(21);
    for (let d = 0; d < 6; d++) {
      days(a, 1); days(b, 1);
      for (const q of SUGGEST) b.advisor.ask(q.q);
      b.advisor.overview();
    }
    expect(b.s.rngState).toEqual(a.s.rngState);
    expect(b.s.wx!.rs).toEqual(a.s.wx!.rs);
    expect(b.s.career!.rs).toEqual(a.s.career!.rs);
    expect(b.s.companies.map((c) => c.price)).toEqual(a.s.companies.map((c) => c.price));
    expect(b.s.cash).toBe(a.s.cash);
    expect(Object.keys(b.s.holdings)).toEqual(Object.keys(a.s.holdings));
  });
  test('セーブとロードで契約・目標・通知・履歴が残る', () => {
    const g = mk(22, 5_000_000);
    g.advisor.hire('standard'); g.advisor.setPersona('income');
    expect(g.advisor.addGoal('assets', 10_000_000).ok).toBe(true);
    expect(g.advisor.addGoal('assets', 10_000_000).ok).toBe(false);
    g.advisor.ask('今何をするべき？');
    days(g, 2);
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.s.advisor).toEqual(JSON.parse(JSON.stringify(g.s.advisor)));
    expect(g2.advisor.goalStatus(g2.s.advisor!.goals[0]).pct).toBeGreaterThanOrEqual(0);
  });
  test('旧バージョン（v15）のセーブを読み込むと、既存のデータはそのままで無料契約のアドバイザーが加わる', () => {
    const g = mk(23, 4_000_000);
    g.marketOrder(homeCo(g, 1)[0].id, 'buy', 100);
    days(g, 3);
    const d = deserialize(serialize(g.s)) as any;
    delete d.advisor; d.version = 15;
    const before = { cash: d.cash, hold: JSON.stringify(d.holdings), ids: d.companies.map((c: any) => c.id), tick: d.tick, ledger: d.ledger.length };
    const raw = JSON.stringify(d);
    const st = deserialize(JSON.stringify({ app: 'kabu-casino', version: 15, savedAt: Date.now(), checksum: checksum(raw), data: '@@' }).replace('"@@"', raw));
    const g2 = new Game(st);
    expect(st.version).toBe(SAVE_VERSION);
    expect(g2.s.cash).toBe(before.cash); expect(JSON.stringify(g2.s.holdings)).toBe(before.hold);
    expect(g2.s.companies.map((c) => c.id)).toEqual(before.ids); expect(g2.s.tick).toBe(before.tick); expect(g2.s.ledger!.length).toBe(before.ledger);
    expect(g2.s.advisor).toMatchObject({ tier: 'free', persona: 'balance', notices: [], goals: [] });
    days(g2, 2);
    expect(g2.advisor.ask('今何をするべき？').head.length).toBeGreaterThan(5);
  });
  test('通知は種類ごとに止められる。目標の達成は1回だけ知らせる', () => {
    const g = mk(24, 2_000_000);
    g.advisor.setMute('casino', true);
    for (let i = 0; i < 10; i++) g.casinoSettle('roulette', 50_000, 0, '外れ', false, true);
    g.advisor.addGoal('assets', 1_200_000);
    days(g, 2);
    expect(g.s.advisor!.notices.some((n) => n.kind === 'casino')).toBe(false);
    g.s.cash += 5_000_000;
    days(g, 3);
    expect(g.s.advisor!.notices.filter((n) => n.kind === 'goal').length).toBe(1);
    expect(g.s.advisor!.goals[0].done).toBeDefined();
  });
  test('将来の試算：楽観≧標準≧悲観。前提を変えると結果が変わる', () => {
    const g = mk(25, 3_000_000);
    const inp = { ...defaultInput(takeSnap(g)), income: 300_000, expense: 200_000, investRate: 0.5, invested: 1_000_000 };
    const p = project(inp);
    expect(p[0].base).toBe(inp.cash + inp.invested);
    for (const x of p) { expect(x.opt).toBeGreaterThanOrEqual(x.base); expect(x.base).toBeGreaterThanOrEqual(x.pes); }
    expect(project({ ...inp, income: 400_000 })[120].base).toBeGreaterThan(p[120].base);
    expect(project({ ...inp, ret: 0, investRate: 0 })[12].base).toBe(inp.cash + inp.invested + 100_000 * 12);
  });
});
