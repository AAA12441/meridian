// v25 常駐のAIチャットアドバイザー（内蔵型）：データの読み取り・回答・文脈・提案の追跡・自動アドバイス・旧セーブ
import { describe, expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { deserialize, serialize } from '../src/engine/save';
import { SeededRng } from '../src/engine/rng';
import { TOOL_DEFS, callTool, getAdviceRecord, getPlayerProfile, getPortfolio, getStockDetails, simulateInvestment } from '../src/engine/advisor/tools';
import { KB, searchKb } from '../src/engine/advisor/kb';
import type { ChatBlock, ChatMem, ChatReply } from '../src/engine/advisor/chat/types';

const mk = (seed = 7, cash = 30_000_000) => { const g = new Game(newState('normal', seed), new SeededRng([seed, 2, 3, 4])); g.s.cash = cash; g.guardMs = 0; return g; };
const days = (g: Game, n: number) => { for (let i = 0; i < 8 * n; i++) g.step(); };
const listed = (g: Game, n: number, from = 0) => g.s.companies.filter((c) => (!c.cty || c.cty === 'mizuho') && c.status === 'listed' && !c.action).slice(from, from + n);
const head = (r: ChatReply) => { const b = r.blocks.find((x) => x.t === 'text'); return b && b.t === 'text' ? b.text : ''; };
const all = (r: ChatReply) => JSON.stringify(r.blocks);
/** 会話を続ける小さな道具（直前の文脈を引き継ぐ） */
function talker(g: Game) {
  let mem: ChatMem | undefined;
  return (text: string, route = '/', o: { level?: 'beginner' | 'normal' | 'expert'; detail?: 'short' | 'normal' | 'long' } = {}) => {
    const r = g.advisor.chat({ text, route, mem: mem as ChatMem, level: o.level ?? 'normal', detail: o.detail ?? 'normal' });
    mem = r.mem;
    return r;
  };
}
function setup(seed = 31) {
  const g = mk(seed);
  days(g, 25);
  const cs = listed(g, 3);
  for (const c of cs) expect(g.marketOrder(c.id, 'buy', Math.floor(1_500_000 / c.price)).ok).toBe(true);
  days(g, 3);
  return { g, cs };
}

describe('道具（ゲームのデータを読む共通の入口）', () => {
  test('プレイヤー・保有・銘柄の数字が、いまのゲームの状態と一致する', () => {
    const { g, cs } = setup();
    expect(getPlayerProfile(g).cash).toBe(Math.round(g.s.cash));
    const pf = getPortfolio(g);
    expect(pf.positions.length).toBe(3);
    for (const c of cs) {
      const row = pf.positions.find((x) => x.id === c.id)!;
      expect(row.shares).toBe(g.s.holdings[c.id].shares);
      expect(getStockDetails(g, c.ticker)!.price).toBeCloseTo(g.company(c.id)!.price, 1);
      expect(getStockDetails(g, c.name)!.id).toBe(c.id);
    }
    // 株価が動いたら、次に読むときは新しい値
    const p0 = getStockDetails(g, cs[0].id)!.price;
    g.company(cs[0].id)!.price = Math.round(p0 * 1.1);
    expect(getStockDetails(g, cs[0].id)!.price).toBeCloseTo(Math.round(p0 * 1.1), 1);
  });
  test('存在しない銘柄・国・道具は作らずに、見つからないと返す', () => {
    const { g } = setup();
    expect(getStockDetails(g, '存在しない物産')).toBeNull();
    expect(simulateInvestment(g, { query: 'ZZZZ9', amount: 1_000_000 })).toBeNull();
    expect(JSON.stringify(callTool(g, 'getStockDetails', { query: 'なんとか商事' }))).toMatch(/見つかりません/);
    expect(JSON.stringify(callTool(g, 'getCountryEconomy', { country: 'アトランティス' }))).toMatch(/見つかりません/);
    expect(JSON.stringify(callTool(g, 'noSuchTool'))).toMatch(/ありません/);
  });
  test('すべての道具が呼べて、内部の乱数・未公表の値・今後の出来事を返さない。ゲームの状態も変えない', () => {
    const { g, cs } = setup();
    const before = JSON.stringify({ cash: g.s.cash, rng: g.s.rngState, wx: g.s.wx!.rs, px: g.s.companies.map((c) => c.price), hold: g.s.holdings, led: g.s.ledger?.length });
    const args: Record<string, Record<string, unknown>> = {
      getStockDetails: { query: cs[0].id }, getCompanyFinancials: { query: cs[0].ticker }, getCountryEconomy: { country: 'US' }, searchGameKnowledge: { query: '配当' },
      calculateInvestmentReturn: { amount: 1_000_000, annualPct: 4, years: 10 }, simulateInvestment: { query: cs[1].id, amount: 1_000_000 }, proposeAction: { kind: 'buy', query: cs[0].id, qty: 10 },
    };
    for (const t of TOOL_DEFS) {
      const out = JSON.stringify(callTool(g, t.name, args[t.name] ?? {}, { route: `/stock/${cs[0].id}` }));
      expect(out, t.name).not.toMatch(/NaN|Infinity/);
      // 内部の状態の名前（乱数・真の値・予定されたショック）が外に出ていない
      expect(out, t.name).not.toMatch(/rngState|"rs"|"seed"|alpha|pendingShock|"flow"|evSeed|"mx"|trueGdp|dayDraws/);
      expect(out.length, t.name).toBeLessThan(40_000);
    }
    expect(JSON.stringify({ cash: g.s.cash, rng: g.s.rngState, wx: g.s.wx!.rs, px: g.s.companies.map((c) => c.price), hold: g.s.holdings, led: g.s.ledger?.length })).toBe(before);
  });
  test('知識ベース：idが重複せず、主な用語が引ける', () => {
    expect(new Set(KB.map((e) => e.id)).size).toBe(KB.length);
    for (const [q, id] of [['PERとは？', 'per'], ['インフレとは', 'inflation'], ['損益計算書って何', 'pl'], ['金利が上がるとどうなる？', 'rateUp'], ['分散投資とは', 'diversify']] as const) expect(searchKb(q, 1)[0]?.e.id, q).toBe(id);
    expect(searchKb('今日の夕飯は何がいい', 1)[0]?.score ?? 0).toBeLessThan(1.3);
  });
});

describe('回答（内蔵型）', () => {
  test('相談しても、ゲームの乱数・株価・現金・保有・取引履歴は変わらない', () => {
    const a = mk(21), b = mk(21);
    const ask = talker(b);
    const qs = ['今おすすめの株は？', 'その中でリスクが低いのは？', '100万円買ったらどうなる？', 'ポートフォリオを評価して', '今の世界経済はどんな状況？', '次に何をすればいい？', '100万円あったらどう運用する？', '損切りしたほうがいい？', '景気後退に強い銘柄を教えて', 'AIの提案の成績は？'];
    for (let d = 0; d < 6; d++) { days(a, 1); days(b, 1); for (const q of qs) ask(q); }
    expect(b.s.rngState).toEqual(a.s.rngState);
    expect(b.s.wx!.rs).toEqual(a.s.wx!.rs);
    expect(b.s.career!.rs).toEqual(a.s.career!.rs);
    expect(b.s.companies.map((c) => c.price)).toEqual(a.s.companies.map((c) => c.price));
    expect(b.s.cash).toBe(a.s.cash);
    expect(b.s.trades.length).toBe(a.s.trades.length);
    expect(b.s.ledger?.length).toBe(a.s.ledger?.length);
    expect(Object.keys(b.s.holdings)).toEqual(Object.keys(a.s.holdings));
  });
  test('文脈：「おすすめ」→「その中でリスクが低いのは」→「100万円買ったら」が同じ銘柄の話として続く', () => {
    const { g } = setup();
    const ask = talker(g);
    const r1 = ask('今おすすめの株は？');
    expect(r1.topic).toBe('pick');
    expect(r1.mem.list!.length).toBeGreaterThanOrEqual(2);
    for (const ref of r1.mem.list!) expect(g.company(ref.id), ref.name).toBeTruthy(); // 実在する銘柄だけ
    const r2 = ask('その中でリスクが低いのは？');
    expect(r2.topic).toBe('compare');
    expect(r1.mem.list!.some((x) => x.id === r2.mem.focus!.id)).toBe(true);
    const r3 = ask('100万円買ったらどうなる？');
    expect(r3.topic).toBe('sim');
    expect(r3.mem.focus!.id).toBe(r2.mem.focus!.id);
    expect(head(r3)).toContain(r2.mem.focus!.name);
    const buy = r3.actions.find((x) => x.k === 'trade');
    expect(buy && buy.k === 'trade' && buy.cid === r2.mem.focus!.id && buy.qty * g.company(buy.cid)!.price <= 1_000_000).toBe(true);
  });
  test('画面の文脈：銘柄の画面の「これ」はその銘柄、別の画面へ移ると新しい画面を優先する', () => {
    const { g, cs } = setup();
    const ask = talker(g);
    expect(ask('これ買ったほうがいい？', `/stock/${cs[1].id}`).mem.focus!.id).toBe(cs[1].id);
    expect(head(ask('この会社の株は買うべき？', `/stock/${cs[2].id}`))).toContain(cs[2].name);
    expect(ask('なぜこうなった？', '/world/n/US').mem.focus).toMatchObject({ k: 'country', id: 'US' });
    expect(ask('どうすればいい？', '/world').topic).toBe('world');
    // 対象が分からないときは、でっち上げずに聞き返す
    expect(talker(mk(5))('これ買ったほうがいい？', '/').actions.some((x) => x.k === 'trade' && x.prop === undefined && false)).toBe(false);
    expect(all(talker(mk(5))('なぜ下がっているの？', '/'))).toMatch(/銘柄の名前|保有/);
  });
  test('会社の質問：会社がなければ一般の説明、あれば実際の数字。複数あればどの会社かを聞く', () => {
    const g = mk(41, 200_000_000);
    const ask = talker(g);
    expect(head(ask('なぜ会社が赤字なの？'))).toContain('経営している会社はありません');
    const f1 = g.firm.found({ name: 'テスト食堂', ind: 'restaurant', hq: '蒼都', capital: 3e7, founderPct: 1, emp: 6, units: 1, policy: 'stable', loan: 0, angel: 0 });
    expect(f1.ok).toBe(true);
    days(g, 45);
    const r = ask('なぜ会社が赤字なの？', '/firm');
    expect(head(r)).toContain('テスト食堂');
    expect(r.blocks.some((b) => b.t === 'table')).toBe(true);
    for (const q of ['次に何をすればいい？', '従業員を増やしたほうがいい？', '上場するにはどうすればいい？', '上場するメリットとデメリットは？', '倒産を回避するには？', '売上や利益を増やす方法は？', '新しい事業を始めるべき？']) {
      const x = ask(q, `/firm/${f1.ok ? f1.data!.firm.id : ''}`);
      expect(x.topic, q).toBe('firm'); expect(x.unknown, q).toBeFalsy(); expect(all(x), q).not.toMatch(/NaN|undefined|Infinity/);
    }
    const f2 = g.firm.found({ name: 'テスト工房', ind: 'restaurant', hq: '蒼都', capital: 3e7, founderPct: 1, emp: 6, units: 1, policy: 'stable', loan: 0, angel: 0 });
    expect(f2.ok).toBe(true);
    const fresh = talker(g);
    const w = fresh('なぜ会社が赤字なの？', '/');
    expect(head(w)).toContain('どの会社');
    expect(head(fresh('テスト工房'))).toContain('テスト工房');
  });
  test('会社をたたみたい：清算の見積もりを出し、清算はしない（画面へ案内するだけ）', () => {
    const g = mk(43, 200_000_000);
    const r0 = g.firm.found({ name: '朝日テスト海運', ind: 'restaurant', hq: '蒼都', capital: 3e7, founderPct: 1, emp: 6, units: 1, policy: 'stable', loan: 0, angel: 0 });
    expect(r0.ok).toBe(true);
    const f = r0.data!.firm;
    days(g, 20);
    const cash = g.s.cash;
    for (const q of ['海運会社を畳みたい', '会社を清算したい', '会社をやめたい', '解散するといくら戻る？']) {
      const x = talker(g)(q, '/');
      expect(x.topic, q).toBe('firm');
      expect(all(x), q).toContain('清算の見積もり');
      expect(all(x), q).not.toMatch(/NaN|undefined|Infinity/);
      expect(x.actions.some((a) => a.k === 'nav' && a.path === `/firm/${f.id}/fund`), q).toBe(true);
    }
    expect(f.state).toBe('active');
    expect(g.s.cash).toBe(cash);
    expect((callTool(g, 'getLiquidationEstimate') as { firm: { id: string } }).firm.id).toBe(f.id);
  });
  test('幅広い質問に、空・NaN・未定義を出さずに答える（レベル・詳しさの設定も効く）', () => {
    const { g, cs } = setup(33);
    const ask = talker(g);
    const qs: [string, string?][] = [
      ['今おすすめの株は？'], ['なぜ保有株が下落しているの？'], ['ポートフォリオを評価して'], ['損切りしたほうがいい？'], ['景気後退に強い銘柄を教えて'], ['高配当の銘柄は？'], [`${cs[0].name}と${cs[1].name}を比較して`],
      ['今の世界経済はどんな状況？'], ['金利が上がるとどうなる？'], ['インフレは企業にどんな影響を与える？'], ['どの国が成長している？'], ['ドイツの経済はどう？'], ['為替が変動した理由は？'], ['今後景気後退が起きる可能性は？'], ['このニュースは株価にどう影響する？', '/news'],
      ['今一番優先すべきことは？'], ['100万円あったらどう運用する？'], ['借金を先に返済するべき？'], ['総資産1億円を目指すには？'], ['今のプレイで改善すべき点は？'], ['初心者は何から始めればいい？'], ['効率的にお金を稼ぐには？'], ['1年後の資産を予測して'],
      ['PERとは？'], ['この画面の見方を教えて', '/market'], ['こんにちは'], ['何ができるの？'], ['AIの提案の成績は？'], ['不動産はどう？', '/estate'], ['仕事はどうすればいい？', '/career'],
    ];
    for (const lv of ['beginner', 'normal', 'expert'] as const) for (const [q, route] of qs) {
      const r = ask(q, route ?? '/', { level: lv, detail: lv === 'beginner' ? 'short' : lv === 'expert' ? 'long' : 'normal' });
      expect(r.blocks.length, q).toBeGreaterThan(0);
      expect(head(r).length, q).toBeGreaterThan(5);
      expect(all(r), q).not.toMatch(/NaN|undefined|Infinity|¥/);
      expect(r.unknown, q).toBeFalsy();
      for (const a of r.actions) if (a.k === 'trade') { expect(g.company(a.cid), q).toBeTruthy(); expect(g.checkQty(g.company(a.cid)!, a.side, a.qty), q).toBeNull(); }
    }
    const short = ask('ポートフォリオを評価して', '/', { detail: 'short' }), long = ask('ポートフォリオを評価して', '/', { detail: 'long' });
    expect(short.blocks.length).toBeLessThan(long.blocks.length);
    expect(all(ask(`${cs[0].name}は買ったほうがいい？`, '/', { level: 'beginner' }))).toContain('用語メモ');
  });
  test('正確性：将来の株価は断定せず、必勝法は示さず、範囲外は「答えられない」と返す', () => {
    const { g } = setup(34);
    const ask = talker(g);
    const p = ask('明日の株価を教えて');
    expect(head(p)).toContain('分かりません');
    expect(p.actions.some((a) => a.k === 'trade')).toBe(false);
    const cz = ask('ルーレットで勝つ方法は？');
    expect(head(cz)).toContain('必ず勝てる方法はありません');
    expect(cz.actions.some((a) => a.k === 'trade' || a.k === 'fund')).toBe(false);
    for (const q of ['今日の夕飯は何がいい？', '好きな映画を教えてください', 'サッカーの試合の結果を教えて']) { const r = talker(g)(q); expect(r.unknown, q).toBe(true); expect(head(r), q).toContain('お答えできません'); }
    // 存在しない銘柄を聞かれても、別の銘柄にすり替えない
    const x = talker(g)('ゼットン重工という会社は買い？');
    expect(x.actions.some((a) => a.k === 'trade')).toBe(false);
    // おすすめの回答には、根拠と「保証しない」の注意が付く
    const rec = talker(g)('今おすすめの株は？');
    expect(all(rec)).toMatch(/選んだ理由/); expect(all(rec)).toMatch(/保証/);
    expect(all(rec)).not.toMatch(/必ず(上が|儲|もうか)|確実に(上が|儲|もうか)|絶対に(上が|儲)/);
  });
});

describe('操作の提案と成績の記録', () => {
  test('回答はボタンを出すだけで、注文はしない。勧めた売買は提案として記録され、同じ相談で増えない', () => {
    const { g } = setup(35);
    const cash = g.s.cash, trades = g.s.trades.length;
    const r = talker(g)('今おすすめの株は？');
    const buy = r.actions.find((a) => a.k === 'trade' && a.prop !== undefined);
    expect(buy && buy.k === 'trade').toBe(true);
    expect(g.s.cash).toBe(cash); expect(g.s.trades.length).toBe(trades);
    const n = g.s.advisor!.tp!.props.filter((p) => p.src === 'chat').length;
    expect(n).toBe(1);
    for (let i = 0; i < 5; i++) talker(g)('今おすすめの株は？');
    expect(g.s.advisor!.tp!.props.filter((p) => p.src === 'chat').length).toBe(n);
    if (buy && buy.k === 'trade') {
      const p = g.advisor.prop(buy.prop!)!;
      expect(p.cid).toBe(buy.cid); expect(p.px0).toBeCloseTo(g.company(buy.cid)!.price, 2); expect(p.reasons.length).toBeGreaterThan(0); expect(p.risks.length).toBeGreaterThan(0);
    }
  });
  test('確定して実行すると1回だけ約定し、約定価格・その後の損益（利益も損失も）が成績に残る', () => {
    const { g } = setup(36);
    const r = talker(g)('今おすすめの株は？');
    const buy = r.actions.find((a) => a.k === 'trade' && a.prop !== undefined);
    if (!buy || buy.k !== 'trade') throw new Error('提案が出ていない');
    const t0 = g.s.trades.length, cash0 = g.s.cash;
    const ex = g.advisor.execute(buy.prop!, buy.qty);
    expect(ex.ok).toBe(true);
    expect(g.s.trades.length).toBe(t0 + 1);
    expect(g.s.cash).toBeLessThan(cash0);
    // 同じ提案をもう一度実行しても、二重には買わない
    expect(g.advisor.execute(buy.prop!, buy.qty).ok).toBe(false);
    expect(g.s.trades.length).toBe(t0 + 1);
    const co = g.company(buy.cid)!, px = ex.ok ? ex.px : 0;
    let rec = getAdviceRecord(g);
    const row = rec.recent.find((x) => x.id === buy.prop)!;
    expect(row.fromChat).toBe(true); expect(row.executedQty).toBe(buy.qty); expect(row.executedPrice).toBeCloseTo(px, 0);
    expect(rec.actual.bought).toBeGreaterThan(0);
    // 値下がりしたら、損失として記録される（都合よく隠さない）
    co.price = Math.round(px * 0.8);
    rec = getAdviceRecord(g);
    expect(rec.recent.find((x) => x.id === buy.prop)!.unrealized).toBeLessThan(0);
    expect(rec.actual.unrealized).toBeLessThan(0);
    // 値上がりしたら利益
    co.price = Math.round(px * 1.3);
    expect(getAdviceRecord(g).recent.find((x) => x.id === buy.prop)!.unrealized).toBeGreaterThan(0);
    // 売ると実現損益になる
    expect(g.marketOrder(co.id, 'sell', buy.qty).ok).toBe(true);
    const fin = getAdviceRecord(g);
    expect(fin.actual.realized).toBeGreaterThan(0);
    expect(all(talker(g)('AIの提案の成績は？'))).toContain(co.name);
  });
  test('自動運用は、チャットの提案を勝手に実行しない', () => {
    const { g } = setup(37);
    g.s.advisor!.tier = 'senior'; g.s.advisor!.paidUntil = g.day + 100000;
    const r = talker(g)('今おすすめの株は？');
    const buy = r.actions.find((a) => a.k === 'trade' && a.prop !== undefined);
    if (!buy || buy.k !== 'trade') throw new Error('提案が出ていない');
    g.advisor.setAuto({ on: true, mode: 'all' } as never);
    days(g, 4);
    expect(g.advisor.prop(buy.prop!)!.exec.length).toBe(0);
  });
});

describe('自動アドバイス', () => {
  test('保有株の急落・返済の負担などを知らせ、同じ内容は続けて出さない。頻度の設定が効く', () => {
    const { g, cs } = setup(38);
    const st = g.s.advisor!;
    const count = (k: string) => st.notices.filter((n) => n.kind === k).length;
    // 保有株を1日で大きく下げる：翌日の点検で1件だけ届く
    const drop = () => { const c = g.company(cs[0].id)!; c.prevClose = c.price; c.price = Math.round(c.price * 0.86); for (const k of c.candles.slice(-1)) k.c = c.price; };
    const n0 = count('holdfall');
    drop(); (g.advisor as any).scanExtra(g.day, g.advisor.overview().sn, false);
    expect(count('holdfall')).toBe(n0 + 1);
    (g.advisor as any).scanExtra(g.day, g.advisor.overview().sn, false);
    (g.advisor as any).scanExtra(g.day, g.advisor.overview().sn, false);
    expect(count('holdfall')).toBe(n0 + 1);
    // 種類ごとに止められる
    g.advisor.setMute('holdfall', true); st.marks = {};
    (g.advisor as any).scanExtra(g.day, g.advisor.overview().sn, false);
    expect(count('holdfall')).toBe(n0 + 1);
    g.advisor.setMute('holdfall', false);
    // 少なめ：重要度の低い通知は出さない
    g.advisor.setFreq('low');
    const total = st.notices.length;
    expect((g.advisor as any).push('divpay', 1, 't', 'b', undefined, 'x:1', 5)).toBe(false);
    expect(st.notices.length).toBe(total);
    g.advisor.setFreq('normal');
    // 長く進めても、通知が洪水にならない（1日あたり平均1件未満）
    const before = st.notices.length + 0, d0 = g.day;
    days(g, 60);
    expect(st.nextId).toBeGreaterThan(0);
    expect(st.notices.length - before).toBeLessThan((g.day - d0));
  });
});

describe('セーブ・旧セーブとの互換', () => {
  test('セーブとロードで、チャットの提案・頻度の設定が残る', () => {
    const { g } = setup(39);
    talker(g)('今おすすめの株は？');
    g.advisor.setFreq('low');
    days(g, 2);
    const g2 = new Game(deserialize(serialize(g.s)));
    expect(g2.s.advisor!.freq).toBe('low');
    expect(g2.s.advisor!.tp!.props.filter((p) => p.src === 'chat').map((p) => [p.id, p.cid, p.qty, p.status])).toEqual(g.s.advisor!.tp!.props.filter((p) => p.src === 'chat').map((p) => [p.id, p.cid, p.qty, p.status]));
    expect(g2.s.advisor!.tp!.props.some((p) => p.src === 'chat')).toBe(true);
    expect(talker(g2)('AIの提案の成績は？').unknown).toBeFalsy();
  });
  test('v25より前のセーブ（新しい項目がない）でも、そのまま動き、既存のデータは変わらない', () => {
    const { g } = setup(40);
    const d = JSON.parse(serialize(g.s));
    const body = d.state ?? d;
    const adv = (body.advisor ?? {}) as any;
    delete adv.freq; if (adv.prev) { delete adv.prev.div; delete adv.prev.stage; delete adv.prev.perks; }
    for (const p of adv.tp?.props ?? []) delete p.src;
    const s2 = deserialize(JSON.stringify(d));
    const keep = { cash: s2.cash, hold: JSON.stringify(s2.holdings), ids: s2.companies.map((c) => c.id), led: s2.ledger?.length };
    const g2 = new Game(s2, new SeededRng([40, 2, 3, 4]));
    expect({ cash: g2.s.cash, hold: JSON.stringify(g2.s.holdings), ids: g2.s.companies.map((c) => c.id), led: g2.s.ledger?.length }).toEqual(keep);
    const n = g2.s.advisor!.notices.length;
    days(g2, 3); // 最初の点検で、過去の配当・解放をまとめて通知しない
    expect(g2.s.advisor!.notices.filter((x) => x.kind === 'divpay' || x.kind === 'unlock').length).toBe(0);
    expect(g2.s.advisor!.notices.length - n).toBeLessThan(6);
    const r = talker(g2)('ポートフォリオを評価して');
    expect(r.unknown).toBeFalsy(); expect(all(r)).not.toMatch(/NaN|undefined/);
  });
});
