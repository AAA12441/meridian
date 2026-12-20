// v39 経済テーマのブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_themes.mjs http://localhost:4173/ [/tmp/shots]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H] of [[390, 844], [1280, 900]]) {
  const b = await chromium.launch();
  const mob = W < 700, t = `${W}px`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 700) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/th_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; for (let i = 0; i < 8 * 200; i++) g.step(); g.afterChange(); });
  await closeOverlays();
  const n = await pg.evaluate(() => window.__game.s.th.cases.length);
  check(`${t} 200日で案件が起きている`, n > 10, String(n));
  for (const [h, sel, nm] of [['themes', '.chips-row', 'world'], ['themes-stocks', '.th-case', 'stocks'], ['themes-rights', '.panel', 'rights'], ['themes-done', '.th-case', 'done'], ['themes-list', 'table', 'list']]) {
    await go(h);
    check(`${t} ${nm} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${nm} は横にはみ出さない`, await noOverflow());
    await shot(nm, true);
  }
  await go('themes-stocks');
  await pg.locator('.th-case a').first().click(); await pg.waitForTimeout(700);
  check(`${t} 案件の詳細が出る`, await pg.locator('.th-steps li').count() > 0);
  check(`${t} 詳細は横にはみ出さない`, await noOverflow());
  await shot('case', true);
  // 銘柄の詳細の欄
  const cid = await pg.evaluate(() => { const g = window.__game; const k = g.s.th.cases.find((x) => x.t.co && g.company(x.t.co)?.status === 'listed'); return k?.t.co; });
  if (cid) { await go(`stock-${cid}`, 1000); check(`${t} 銘柄の詳細に経済テーマの欄`, await pg.locator('text=経済テーマ・市場の制度').count() > 0); await shot('stock', true); }
  // ニュースから案件へ
  await go('news');
  check(`${t} ニュースに経済テーマのリンク`, await pg.locator('a.news-ind:has-text("経済テーマ")').count() > 0);
  await go('hub-world');
  check(`${t} 世界ハブから開ける`, await pg.locator('a[href="#themes"]').count() > 0);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
