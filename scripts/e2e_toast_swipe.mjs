// v26.3 通知（上部のニュース）を左にスライドして消すブラウザ確認（iPhone幅はタッチ、パソコン幅はマウス）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_toast_swipe.mjs http://localhost:4173/
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H] of [[390, 844], [1280, 900]]) {
  const b = await chromium.launch();
  const mob = W < 700, t = `${W}px`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator(mob ? '.speed-m button' : '.speed button[aria-label="1倍速"]').first().click();
  for (let i = 0; i < 4 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); }
  const cdp = mob ? await c.newCDPSession(pg) : null;
  const swipe = async (sel, dx, dy = 0) => {
    const r = await pg.locator(sel).first().boundingBox();
    const x0 = r.x + r.width * 0.7, y0 = r.y + r.height / 2;
    if (cdp) {
      const tp = (x, y) => [{ x, y, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(x0, y0) });
      for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(x0 + dx * i / 8, y0 + dy * i / 8) }); await pg.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await pg.mouse.move(x0, y0); await pg.mouse.down();
      for (let i = 1; i <= 8; i++) { await pg.mouse.move(x0 + dx * i / 8, y0 + dy * i / 8); await pg.waitForTimeout(16); }
      await pg.mouse.up();
    }
    await pg.waitForTimeout(400);
  };
  const T = '.toast:has-text("テストのニュース")';
  const n = () => pg.locator(T).count();
  await pg.evaluate(() => { document.querySelectorAll('.toast').forEach((x) => x.remove()); });
  await pg.evaluate(() => window.__toast('テストのニュースA（左へスライドで消える）', 'neu'));
  await pg.waitForTimeout(300);
  check(`${t} 通知が出る`, await n() === 1);
  await swipe(T, -30);
  check(`${t} 少し動かしただけなら消えない`, await n() === 1);
  await swipe(T, 120);
  check(`${t} 右にスライドしても消えない`, await n() === 1);
  await swipe(T, -200);
  check(`${t} 左にスライドすると消える`, await n() === 0);
  // タップで開く通知：スライドで消しても画面は移らない。タップなら移る
  await pg.evaluate(() => window.__toast('テストのニュースB', 'neu', '', false, null, { path: '/news', label: 'ニュースを開く' }));
  await pg.waitForTimeout(300);
  const h0 = await pg.evaluate(() => location.hash);
  await swipe(T, -200);
  check(`${t} リンクの通知もスライドで消え、画面は移らない`, await n() === 0 && await pg.evaluate(() => location.hash) === h0);
  await pg.evaluate(() => window.__toast('テストのニュースC', 'neu', '', false, null, { path: '/news', label: 'ニュースを開く' }));
  await pg.waitForTimeout(300);
  await pg.locator(T).first().click(); await pg.waitForTimeout(400);
  check(`${t} タップすると詳細へ移る`, (await pg.evaluate(() => location.hash)).includes('news'));
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
