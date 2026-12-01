// ニュースの「株価への影響（見込み）」の表示文
import { describe, expect, test } from 'vitest';
import { newsImpact } from '../src/engine/newsImpact';
import type { NewsItem } from '../src/engine/types';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';

const base = (p: Partial<NewsItem>): NewsItem => ({ id: 1, tick: 0, day: 0, title: '', body: '', importance: 3, tone: 'neu', sectors: [], companies: [], kind: 'indicator', ...p });

describe('株価への影響（見込み）', () => {
  test('金利据え置き（予想どおり）は「大きな動きはない」、予想外の据え置き（利下げ予想）は下落、予想外の利下げは上昇', () => {
    expect(newsImpact(base({ title: '中央銀行が政策金利を据え置き', eff: { mkt: 0, sec: { finance: 0, realestate: 0 } } }))!.text).toBe('株価：大きな動きはない見込み（市場予想どおり）');
    const hawk = newsImpact(base({ title: '中央銀行が政策金利を据え置き', eff: { mkt: -0.25 * 0.12, sec: { finance: 0, realestate: 0 } } }))!;
    expect(hawk.dir).toBe('down');
    expect(hawk.text).toContain('下落');
    const cut = newsImpact(base({ title: '中央銀行が0.25%の利下げを発表', eff: { mkt: 0.25 * 0.12 + 0.25 * 0.03, sec: { finance: -0.015, realestate: 0.025 } } }))!;
    expect(cut.dir).toBe('up');
    expect(cut.note).toContain('不動産株は上がりやすい');
  });
  test('海外の中央銀行：その国の株と、基軸通貨国なら国内株への波及', () => {
    const im = newsImpact(base({ cat: 'policy', kind: 'world', eff: { mkt: -0.02, scope: 'armelia', home: -0.02 } }))!;
    expect(im.text.startsWith('アルメリア株：')).toBe(true);
    expect(im.note).toContain('国内株も下がりやすい');
  });
  test('予想外に小さい利上げ（織り込みより緩和的）は株高で、理由を添える', () => {
    const im = newsImpact(base({ cat: 'policy', kind: 'world', data: { label: '政策金利の変更幅', fc: 0.25, act: 0.25, unit: '%' }, eff: { mkt: 0.008, scope: 'indra' } }))!;
    expect(im.dir).toBe('up');
    expect(im.note).toContain('織り込んでいたより緩和的');
  });
  test('商品価格：急騰は生産企業に追い風・使う企業に逆風。景気判断は流れの向き', () => {
    const im = newsImpact(base({ cat: 'commodity', kind: 'world', title: '小麦・米の国際価格が急騰' }))!;
    expect(im.text).toContain('上昇');
    expect(im.note).toContain('逆風');
    expect(newsImpact(base({ kind: 'macro', title: '不況入りを正式に認定', tone: 'neg', eff: { drift: -1 } }))!.text).toContain('下落しやすい流れ');
  });
  test('TOB は対象銘柄が買付価格まで上昇、市場予想のニュースは発表まで動かない', () => {
    expect(newsImpact(base({ title: 'AがBにTOB、1株1,000円', kind: 'company', tone: 'pos', companies: ['c1'] }), () => 'ABCD')!.text).toBe('ABCD：買付価格の近くまで上昇の見込み');
    expect(newsImpact(base({ kind: 'forecast', title: '【市場予想】' }))!.dir).toBe('flat');
  });
  test('ゲームで実際に出た重要ニュースには影響の見込みが付き、金融政策・指標はエンジンがかけた力から書く', () => {
    const g = new Game(newState('normal', 5), new SeededRng(5));
    for (let i = 0; i < 8 * 120; i++) g.step();
    const imp = g.s.news.filter((n) => n.importance >= 2);
    expect(imp.length).toBeGreaterThan(5);
    const withEff = g.s.news.filter((n) => n.eff);
    expect(withEff.length).toBeGreaterThan(0);
    // 金融政策・指標・決算・予想・企業の個別ニュースには必ず付く（上場廃止の告知やカジノ・競馬の話題などには付けない）
    const must = imp.filter((n) => ['indicator', 'forecast', 'earnings'].includes(n.kind) || n.cat === 'policy' || (n.eff?.co !== undefined && g.company(n.companies[0])));
    expect(must.length).toBeGreaterThan(3);
    for (const n of must) expect(newsImpact(n, (id) => g.company(id)?.ticker), n.title).not.toBeNull();
    for (const n of g.s.news) if (n.title.includes('大観衆')) expect(newsImpact(n)).toBeNull();
  });
});
