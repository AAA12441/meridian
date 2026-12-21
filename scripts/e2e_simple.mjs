// シンプル表示（v43）のブラウザ確認：開始時の選択・設定での切り替え・再読み込み・セーブ枠ごとの記憶・取り消し・売買・画面サイズ・テーマ
// 使い方: npx vite preview --port 4173 & node scripts/e2e_simple.mjs http://localhost:4173/ [画像の出力先]
// 新しいブラウザコンテキスト（＝クリーンな初回起動）で試す。利用者の保存データには触れない。
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.argv[3] ?? '';
if (OUT) mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (n, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${info ? ` ${info}` : ''}`); if (!ok) fails.push(n); return ok; };

const SIZES = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [844, 390], [1366, 768], [1920, 1080]];
const ROUTES = ['/', '/hub/invest', '/hub/biz', '/hub/assets', '/hub/other', '/stocks/search', '/stock/c0', '/firm', '/world', '/news', '/casino', '/settings', '/more'];

async function ctx(b, w = 390, h = 844, theme = 'light') {
  const c = await b.newContext({ viewport: { width: w, height: h } });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ theme: '${theme}', speed: 0, realNotice: true, pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const p = await c.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(String(e)));
  return { c, p, errs };
}
const disp = (p) => p.evaluate(() => document.documentElement.dataset.disp);
const go = async (p, r) => { await p.evaluate((r) => { location.hash = r === '/' ? '' : r.slice(1).replace(/\//g, '-'); }, r); await p.waitForTimeout(500); };
const ready = (p) => p.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });

const b = await chromium.launch();
try {
  // 1. はじめての起動：シンプル表示が最初に選ばれている → 始めるとシンプル表示
  {
    const { c, p, errs } = await ctx(b);
    await p.goto(`${BASE}?startpick&debug`);
    await p.waitForSelector('.start-pick .style-opt');
    const sel = await p.$$eval('.style-opt', (xs) => xs.map((x) => x.getAttribute('aria-checked')));
    check('開始時はシンプル表示が選択済み', sel[0] === 'true' && sel[1] === 'false', JSON.stringify(sel));
    check('「どちらもすべての機能」「あとから設定で変更」の明記', await p.locator('.start-pick', { hasText: 'どちらもすべての機能を利用できます' }).count() === 1 && await p.locator('.start-pick', { hasText: 'あとから設定で変更できます' }).count() === 1);
    check('シンプル表示に「おすすめ」', await p.locator('.style-opt').nth(0).locator('.tag', { hasText: 'おすすめ' }).count() === 1);
    if (OUT) await p.screenshot({ path: `${OUT}/picker_390.png` });
    await p.click('.dq-foot .btn.gold');
    await p.waitForSelector('.sp-hero');
    check('始めるとシンプル表示', (await disp(p)) === 'simple');
    check('ホームに総資産・4つのアクション・最初にやってみよう', await p.locator('.sp-total').count() === 1 && await p.locator('.sp-action').count() === 4 && await p.locator('.sp-starter').count() === 1);
    check('下部ナビは ホーム／投資／経営／資産／その他', (await p.$$eval('.bottom-nav .bn-lbl', (xs) => xs.map((x) => x.textContent))).join(',') === 'ホーム,投資,経営,資産,その他');
    // 時間を少し進めてから再読み込み
    await p.evaluate(() => { for (let i = 0; i < 16; i++) window.__game.step(); });
    const day0 = await p.evaluate(() => window.__game.day);
    await p.waitForTimeout(300);
    await p.reload(); // 閉じる瞬間に保存される（beforeunload）
    await ready(p);
    await p.waitForTimeout(600);
    check('再読み込みの後もシンプル表示', (await disp(p)) === 'simple');
    check('再読み込みの後もゲーム内の日付がそのまま', (await p.evaluate(() => window.__game.day)) === day0, `day ${day0}`);

    // 2. 設定で切り替え：時間・現金・保有はそのまま、ホームがスタンダードの画面に
    await go(p, '/stock/c0');
    await p.fill('#ord-qty', '3');
    await p.click('#order-panel .btn.lg.buy');
    await p.waitForTimeout(500);
    const before = await p.evaluate(() => ({ day: window.__game.day, tick: window.__game.s.tick, cash: window.__game.s.cash, sh: window.__game.s.holdings.c0?.shares ?? 0 }));
    check('シンプル表示の注文パネルで成行で買える', before.sh === 3, JSON.stringify(before));
    await go(p, '/settings');
    await p.click('#set-style .style-opt >> nth=1');
    await p.waitForTimeout(300);
    check('設定でスタンダード表示に切り替わる（再読み込みなし）', (await disp(p)) === 'standard');
    const after = await p.evaluate(() => ({ day: window.__game.day, tick: window.__game.s.tick, cash: window.__game.s.cash, sh: window.__game.s.holdings.c0?.shares ?? 0 }));
    check('切り替えで時間・現金・保有株は変わらない', JSON.stringify(before) === JSON.stringify(after));
    check('切り替えても設定の画面のまま', (await p.evaluate(() => location.hash)) === '#settings');
    await go(p, '/');
    check('スタンダード表示のホームは従来の画面', await p.locator('.hm-top').count() === 1 && await p.locator('.sp-hero').count() === 0);
    await go(p, '/settings');
    await p.click('#set-style .style-opt >> nth=0');
    await p.waitForTimeout(300);
    check('シンプル表示に戻せる', (await disp(p)) === 'simple');

    // 3. 新しく始めるのを取り消す：表示は変わらない
    await p.locator('.slot').nth(1).locator('button', { hasText: 'ここで始める' }).click();
    await p.waitForSelector('.start-pick');
    await p.click('.start-pick .style-opt >> nth=1');
    await p.click('.dq-foot .btn:not(.gold)');
    await p.waitForTimeout(300);
    check('新規作成を取り消すと表示は変わらない', (await disp(p)) === 'simple');

    // 4. セーブ2はスタンダードで始める → セーブ1に戻るとシンプル、セーブ2に戻るとスタンダード
    await p.locator('.slot').nth(1).locator('button', { hasText: 'ここで始める' }).click();
    await p.waitForSelector('.start-pick');
    await p.click('.start-pick .style-opt >> nth=1');
    await p.click('.dq-foot .btn.gold');
    await p.waitForTimeout(1200);
    check('セーブ2をスタンダード表示で開始', (await disp(p)) === 'standard');
    await go(p, '/settings');
    await p.locator('.slot').nth(0).locator('button', { hasText: 'このデータで遊ぶ' }).click();
    await p.waitForTimeout(1500);
    check('セーブ1に戻るとシンプル表示', (await disp(p)) === 'simple');
    await go(p, '/settings');
    await p.locator('.slot').nth(1).locator('button', { hasText: 'このデータで遊ぶ' }).click();
    await p.waitForTimeout(1500);
    check('セーブ2に戻るとスタンダード表示', (await disp(p)) === 'standard');
    check('コンソールエラーなし（流れの確認）', errs.length === 0, errs.slice(0, 3).join(' | '));
    await c.close();
  }

  // 5. 旧セーブ（ui なし）はスタンダード表示で、選択を強制しない
  {
    const { c, p, errs } = await ctx(b);
    await p.goto(`${BASE}?debug`);
    await ready(p);
    await p.waitForTimeout(500);
    check('選択画面なしで始めた（旧セーブ相当）ゲームはスタンダード表示', (await disp(p)) === 'standard' && await p.locator('.start-pick').count() === 0);
    check('旧セーブ相当でコンソールエラーなし', errs.length === 0, errs.slice(0, 3).join(' | '));
    await c.close();
  }

  // 6. 画面サイズ×テーマ：横スクロールなし・ボタンが画面に収まる
  for (const theme of ['light', 'dark']) {
    for (const [w, h] of SIZES) {
      const { c, p, errs } = await ctx(b, w, h, theme);
      await p.goto(`${BASE}?startpick&debug`);
      await p.waitForSelector('.start-pick .style-opt');
      // 開始の画面：始めるボタンに届く
      const btn = await p.locator('.dq-foot .btn.gold').boundingBox();
      check(`開始ボタンが画面内 ${w}x${h} ${theme}`, !!btn && btn.y + btn.height <= h + 1 && btn.x >= 0 && btn.x + btn.width <= w + 1);
      await p.click('.dq-foot .btn.gold');
      await p.waitForSelector('.sp-hero');
      const bad = [];
      for (const r of ROUTES) {
        await go(p, r);
        const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (ov > 1) bad.push(`${r}:${ov}`);
        if (OUT && (w === 390 || w === 1366) && ['/', '/hub/invest', '/stock/c0', '/world', '/casino', '/firm'].includes(r)) await p.screenshot({ path: `${OUT}/${theme}_${r === '/' ? 'home' : r.slice(1).replace(/\//g, '_')}_${w}.png`, fullPage: false });
      }
      check(`横スクロールなし ${w}x${h} ${theme}`, !bad.length, bad.join(' '));
      check(`コンソールエラーなし ${w}x${h} ${theme}`, errs.length === 0, errs.slice(0, 2).join(' | '));
      await c.close();
    }
  }
} finally {
  await b.close();
}
console.log(fails.length ? `\n${fails.length}件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
