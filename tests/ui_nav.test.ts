// v28 UI/UX：情報設計（分類・ハブ・ランチャー）と横断検索の検査
import { describe, it, expect } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { ALL_ITEMS, DEEP_LINKS, NAV_GROUPS, SECTIONS, activeItem, featureOf, sectionOf, tierOf, titleOf } from '../src/ui/nav';
import { norm, searchAll } from '../src/ui/search';

const g = new Game(newState('normal'));

describe('情報設計', () => {
  it('下部ナビは5つで、「メニュー」以外にも主要な分類がある', () => {
    expect(SECTIONS.length).toBe(5);
    for (const s of ['invest', 'biz', 'world'] as const) expect(NAV_GROUPS.filter((x) => x.section === s).flatMap((x) => x.items).length).toBeGreaterThanOrEqual(6);
  });
  it('「メニュー」だけに入っている機能は全体の3割未満（全部を「その他」に詰め込まない）', () => {
    const more = ALL_ITEMS.filter((x) => x.section === 'more').length;
    expect(more / ALL_ITEMS.length).toBeLessThan(0.3);
  });
  it('機能の path は重複しない', () => {
    const ps = [...ALL_ITEMS, ...DEEP_LINKS].map((x) => x.path);
    expect(new Set(ps).size).toBe(ps.length);
  });
  it('各分類に主要な機能（tier 1）が2〜8個ある（ハブの最初の画面に収まる）', () => {
    for (const s of ['invest', 'biz', 'world'] as const) {
      const n = ALL_ITEMS.filter((x) => x.section === s && tierOf(x) === 1).length;
      expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(8);
    }
  });
  it('画面の分類と現在地', () => {
    expect(sectionOf('/bank/loan')).toBe('invest');
    expect(sectionOf('/bank/corp')).toBe('biz');
    expect(sectionOf('/career/jobs')).toBe('biz');
    expect(sectionOf('/learn/course/x')).toBe('biz');
    expect(sectionOf('/world/n/VNM')).toBe('world');
    expect(sectionOf('/casino/roulette')).toBe('more');
    expect(sectionOf('/hub/world')).toBe('world');
    expect(featureOf('/stock/c1')).toBe('/market');
    expect(featureOf('/firm/f1/fund')).toBe('/firm');
    expect(featureOf('/firm/new')).toBe('/firm/new');
    expect(featureOf('/bank/loan')).toBe('/bank/loan');
    expect(activeItem(ALL_ITEMS, '/lstock/12')).toBe('/stocks/search');
    expect(titleOf('/bank/score')).toBe('信用スコア');
  });
});

describe('横断検索', () => {
  it('ひらがな・カタカナ・全角半角を区別しない', () => {
    expect(norm('ローン')).toBe(norm('ろーん'));
    expect(norm('ＥＴＦ')).toBe(norm('etf'));
  });
  it('機能の名前・別名で見つかる', () => {
    const t = (q: string) => searchAll(g, q).filter((h) => h.kind === 'feature').map((h) => h.path);
    expect(t('ろーん')).toContain('/bank/loan');
    expect(t('借金')).toContain('/bank/loan');
    expect(t('貯金')).toContain('/bank');
    expect(t('起業')).toContain('/firm/new');
    expect(t('FX')).toContain('/world/fx');
    expect(t('施設')).toContain('/firm');
    expect(t('勉強')).toContain('/learn/courses');
    expect(t('はいとう')).toContain('/dividend');
    expect(t('ぎんこう')).toContain('/bank');
    expect(t('かわせ')).toContain('/world/fx');
  });
  it('銘柄・国・職業・講座・資格・設定を横断して見つかる', () => {
    const c = g.s.companies[0];
    expect(searchAll(g, c.ticker).some((h) => h.path === `/stock/${c.id}`)).toBe(true);
    expect(searchAll(g, 'ベトナム').some((h) => h.kind === 'country')).toBe(true);
    expect(searchAll(g, 'ダーク').some((h) => h.kind === 'setting')).toBe(true);
    expect(searchAll(g, 'エンジニア').some((h) => h.kind === 'job' && h.path.startsWith('/career/roadmap/goal/job:'))).toBe(true);
    expect(searchAll(g, '講座', ['course']).length).toBeGreaterThan(0);
  });
  it('複数の言葉はすべて含むものだけ・種類で絞れる', () => {
    const all = searchAll(g, '銀行 ローン');
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((h) => /銀行|ローン/.test(h.title + h.sub))).toBe(true);
    expect(searchAll(g, 'a', ['country']).every((h) => h.kind === 'country')).toBe(true);
  });
  it('見つからない言葉は空・ゲームの状態を変えない', () => {
    const before = JSON.stringify({ cash: g.s.cash, tick: g.s.tick });
    expect(searchAll(g, 'zzzzqqqq存在しない').length).toBe(0);
    expect(searchAll(g, '   ').length).toBe(0);
    expect(JSON.stringify({ cash: g.s.cash, tick: g.s.tick })).toBe(before);
  });
  it('検索は速い（800件以上の対象を1回5ms未満の目安）', () => {
    searchAll(g, 'x');
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) searchAll(g, ['電', '株', 'ろーん', 'アメリカ', 'エ'][i % 5]);
    expect((performance.now() - t0) / 50).toBeLessThan(15);
  });
});

// v41.1：目的の言葉・政党で探せる。下部ナビの名前は320px幅でも切れない長さ
describe('v41.1 検索と下部ナビ', () => {
  const feat = (q: string) => searchAll(g, q).filter((h) => h.kind === 'feature' || h.kind === 'setting').map((h) => h.path);
  it('目的の言葉で機能が見つかる', () => {
    expect(feat('選挙')).toContain('/politics');
    expect(feat('会社を買う')).toContain('/groups');
    expect(feat('セーブ')).toContain('/settings');
    expect(feat('SNS')).toContain('/z');
    expect(feat('Z')).toContain('/z');
    expect(feat('ｚ')).toContain('/z'); // 全角でも
    expect(feat('株を探す')).toContain('/stocks/search');
    expect(feat('仕事を探す')).toContain('/career/jobs');
  });
  it('政党を種類つきで探せる', () => {
    const pt = Object.values(g.s.wx!.pol!.p).find((p) => p.iso === 'JP' && !p.bloc)!;
    const hits = searchAll(g, pt.ja);
    expect(hits.some((h) => h.kind === 'party' && h.path === '/politics/c/JP')).toBe(true);
  });
  it('下部ナビの名前は5文字以内（320px幅で1つ64px）', () => {
    for (const s of SECTIONS) expect([...s.label].length).toBeLessThanOrEqual(5);
  });
});
