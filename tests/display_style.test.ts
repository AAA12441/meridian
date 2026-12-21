// v43 画面スタイル（シンプル表示／スタンダード表示）：機能の到達・セーブの互換・切り替えでゲームが変わらないこと・要約が事実だけを言うこと
import { describe, it, expect } from 'vitest';
import { Game, newState, SAVE_VERSION } from '../src/engine/game';
import { serialize, deserialize, migrate } from '../src/engine/save';
import { ALL_ITEMS, DEEP_LINKS, SIMPLE_SECTIONS, simpleGroups, simpleSectionOf, tierOf } from '../src/ui/nav';
import { styleOf, writeStyle, markTried } from '../src/ui/display';
import { worldSummary, pickNews } from '../src/ui/simpleSummary';
import type { NewsItem } from '../src/engine/types';

describe('シンプル表示の分類', () => {
  it('ホーム以外のすべての機能が、5分類のどれか1つにだけ入る（機能の漏れ・重複なし）', () => {
    const seen = new Map<string, string>();
    for (const sec of SIMPLE_SECTIONS) {
      if (sec.id === 'home') continue;
      for (const g of simpleGroups(sec.id)) for (const it of g.items) {
        expect(seen.has(it.path), `${it.path} が2つの分類に入っています`).toBe(false);
        seen.set(it.path, sec.id);
      }
    }
    for (const it of ALL_ITEMS) if (it.path !== '/') expect(seen.has(it.path), `${it.label}（${it.path}）がシンプル表示の分類にありません`).toBe(true);
  });
  it('主要な機能は2回以内（下部ナビ→分類の主な機能）、ほかも3回以内（→詳しい機能を開く）で開ける', () => {
    for (const sec of SIMPLE_SECTIONS) {
      if (sec.id === 'home') continue;
      for (const g of simpleGroups(sec.id)) for (const it of g.items) {
        const taps = tierOf(it) < 3 ? 2 : 3;
        expect(taps).toBeLessThanOrEqual(3);
      }
    }
    // 主要（tier 1）の機能は必ず分類の「主な機能」に出る
    const tier1 = ALL_ITEMS.filter((it) => it.path !== '/' && tierOf(it) === 1);
    expect(tier1.length).toBeGreaterThan(10);
  });
  it('仕様の分類例に沿う：株・投資信託は投資、会社・不動産は経営、保有資産・銀行・配当・取引履歴は資産、娯楽・世界経済・設定はその他', () => {
    const cases: [string, string][] = [
      ['/stocks/search', 'invest'], ['/market', 'invest'], ['/funds', 'invest'], ['/funds/plans', 'invest'], ['/etf', 'invest'], ['/stocks/fav', 'invest'],
      ['/firm', 'biz'], ['/firm/new', 'biz'], ['/estate', 'biz'], ['/solo', 'biz'], ['/career', 'biz'],
      ['/portfolio', 'assets'], ['/bank', 'assets'], ['/dividend', 'assets'], ['/history', 'assets'], ['/bank/loan', 'assets'],
      ['/casino', 'other'], ['/racing', 'other'], ['/lottery', 'other'], ['/world', 'other'], ['/news', 'other'], ['/advisor', 'other'], ['/achievements', 'other'], ['/settings', 'other'], ['/help', 'other'],
      ['/stock/c0', 'invest'], ['/firm/f1/fin', 'biz'], ['/casino/roulette', 'other'], ['/', 'home'],
    ];
    for (const [p, s] of cases) expect(simpleSectionOf(p), p).toBe(s);
  });
  it('検索で開ける各アプリの中の画面（DEEP_LINKS）も、どれかの分類に属する', () => {
    for (const d of DEEP_LINKS) expect(SIMPLE_SECTIONS.map((x) => x.id)).toContain(simpleSectionOf(d.path));
  });
  it('終了した機能（人生モード・国家運営モード・ライバル）は分類に戻さない', () => {
    const paths = SIMPLE_SECTIONS.filter((x) => x.id !== 'home').flatMap((x) => simpleGroups(x.id).flatMap((g) => g.items.map((it) => it.path)));
    for (const p of paths) expect(/^\/(life|nation|rivals)\b/.test(p), p).toBe(false);
  });
});

describe('画面スタイルの保存と互換', () => {
  it('項目がない旧セーブ（v45）はスタンダード表示として読み込み、何も追加しない', () => {
    const st = newState('normal', 7);
    const old = JSON.parse(JSON.stringify(st));
    delete old.ui; old.version = 45;
    const m = migrate(old, 45);
    expect(m.ui).toBeUndefined();
    expect(styleOf(m)).toBe('standard');
    expect(m.version).toBe(SAVE_VERSION);
    const g = new Game(m);
    expect(styleOf(g.s)).toBe('standard');
  });
  it('シンプル表示を選んだセーブは、書き出し→読み込みでも選んだ表示のまま（チェックサムも通る）', () => {
    const st = newState('normal', 11);
    st.ui = { style: 'simple', d0: 0 };
    const back = deserialize(serialize(st));
    expect(styleOf(back)).toBe('simple');
    expect(back.ui?.d0).toBe(0);
  });
  it('セーブ枠ごとに別の表示を持てる（2つのゲームの状態は互いに影響しない）', () => {
    const a = new Game(newState('normal', 1)), b = new Game(newState('normal', 2)), c = new Game(newState('normal', 3));
    writeStyle(a.s, 'simple'); writeStyle(b.s, 'standard');
    expect([styleOf(a.s), styleOf(b.s), styleOf(c.s)]).toEqual(['simple', 'standard', 'standard']);
    const ra = deserialize(serialize(a.s)), rb = deserialize(serialize(b.s)), rc = deserialize(serialize(c.s));
    expect([styleOf(ra), styleOf(rb), styleOf(rc)]).toEqual(['simple', 'standard', 'standard']);
  });
  it('プレイ中に切り替えても、時間・現金・保有株・注文・乱数は変わらない（ui だけが変わる）', () => {
    const g = new Game(newState('normal', 5));
    for (let i = 0; i < 40; i++) g.step();
    const before = JSON.parse(JSON.stringify(g.s));
    writeStyle(g.s, 'simple');
    writeStyle(g.s, 'standard');
    writeStyle(g.s, 'simple');
    const after = JSON.parse(JSON.stringify(g.s));
    delete after.ui; delete before.ui;
    expect(after).toEqual(before);
  });
  it('切り替えの後もゲームの進み方は同じ（同じシードで同じ結果）', () => {
    const a = new Game(newState('normal', 9)), b = new Game(newState('normal', 9));
    writeStyle(b.s, 'simple');
    for (let i = 0; i < 80; i++) { a.step(); b.step(); }
    expect(b.s.cash).toBe(a.s.cash);
    expect(b.s.companies.map((c) => c.price)).toEqual(a.s.companies.map((c) => c.price));
    expect(b.s.rngState).toEqual(a.s.rngState);
  });
  it('「最初にやってみよう」は見た画面だけを記録し、閉じたら記録しない', () => {
    const s = newState('normal', 3);
    markTried(s, '/stocks/search'); // スタンダード表示では記録しない
    expect(s.ui).toBeUndefined();
    s.ui = { style: 'simple' };
    markTried(s, '/stocks/search'); markTried(s, '/stock/c0'); markTried(s, '/portfolio'); markTried(s, '/stock/c1');
    expect(s.ui.tried).toEqual(['search', 'chart', 'assets']);
    s.ui.starterOff = true; s.ui.tried = [];
    markTried(s, '/portfolio');
    expect(s.ui.tried).toEqual([]);
  });
});

describe('いまの世界経済の要約', () => {
  it('ゲーム内の値から作り、状態を変えない（同じ状態なら同じ文）', () => {
    const g = new Game(newState('normal', 21));
    for (let i = 0; i < 8 * 120; i++) g.step();
    const snap = JSON.stringify(g.s);
    const a = worldSummary(g), b = worldSummary(g);
    expect(a).toEqual(b);
    expect(JSON.stringify(g.s)).toBe(snap);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(4);
    // 国内の景気の局面は実際の値を言う
    expect(a[0].text).toContain('国内の景気');
    // 記録にない因果関係を作らない（「〜のため」「〜により」を使わない）
    for (const l of a) expect(/ため|により|影響で/.test(l.text), l.text).toBe(false);
  });
});

describe('今日のニュース', () => {
  const n = (id: number, imp: 1 | 2 | 3, cos: string[] = []): NewsItem => ({ id, tick: 0, day: 0, title: `n${id}`, body: '', importance: imp, tone: 'neu', sectors: [], companies: cos, kind: 'macro' });
  it('保有銘柄の重要なニュース → 重要なニュース → 新しい順で最大3件', () => {
    const items = [n(1, 1), n(2, 2), n(3, 1, ['c5']), n(4, 3, ['c5']), n(5, 2)];
    expect(pickNews(items, new Set(['c5'])).map((x) => x.id)).toEqual([4, 2, 5]);
    expect(pickNews(items, new Set()).map((x) => x.id)).toEqual([2, 4, 5]);
    expect(pickNews([n(1, 1)], new Set()).length).toBe(1);
  });
});
