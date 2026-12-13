// v29 ベンチャー投資のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_venture.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/vx_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();

  for (const [h, sel, n] of [['venture', '.vx-top', 'home'], ['venture-deals', '.vx-row', 'deals'], ['venture-rank', '.vx-rank li', 'rank'], ['venture-pf', '.panel', 'pf'], ['venture-ipo', '.panel', 'ipo'], ['venture-history', '.panel', 'history'], ['venture-vc', '.panel', 'vc']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // 投資ハブから入れる
  await go('hub-invest');
  check(`${t} 投資ハブにベンチャー投資がある`, await pg.locator('a[href="#venture"]').count() > 0);
  // 案件に出資する
  await go('venture-deals');
  await pg.locator('.vx-row').first().click(); await pg.waitForTimeout(700);
  check(`${t} 企業の詳細が出る`, await pg.locator('.vx-head').count() === 1);
  check(`${t} 詳細は横にはみ出さない`, await noOverflow());
  await shot('detail', true);
  const vid = await pg.evaluate(() => location.hash.split('-')[2]);
  const cash0 = await pg.evaluate(() => window.__game.s.cash);
  const min = await pg.evaluate((id) => { const g = window.__game; const v = g.vc.co(id); return g.vc.allocation(v).min; }, vid);
  await pg.locator('.vx-round input').fill(String(min)); await pg.waitForTimeout(300);
  check(`${t} 持株比率の見込みが出る`, await pg.locator('.vx-quote').count() === 1);
  await pg.locator('.vx-round .btn.buy').click(); await pg.waitForTimeout(300);
  check(`${t} 出資の確認画面`, await pg.locator('.modal').count() === 1);
  check(`${t} 確認画面ではお金が動かない`, cash0 === await pg.evaluate(() => window.__game.s.cash));
  await shot('confirm');
  await pg.locator('.modal .btn.buy').click(); await pg.waitForTimeout(500);
  const after = await pg.evaluate((id) => ({ cash: window.__game.s.cash, mine: window.__game.vc.co(id).r?.mine }), vid);
  check(`${t} 申し込むと現金が減り申込額が記録される`, after.cash === cash0 - min && after.mine === min, JSON.stringify({ after, min }));
  // 締切まで進めると株に変わる
  await pg.evaluate((id) => { const g = window.__game; const v = g.vc.co(id); const n = (v.r.close - g.day + 1) * 8; for (let i = 0; i < n; i++) g.step(); }, vid);
  await go('venture-pf');
  const pos = await pg.evaluate(() => window.__game.vc.positions('me').length);
  check(`${t} 締切で持分になる`, pos >= 1, String(pos));
  await shot('pf2', true);
  // 調査
  await go(`venture-c-${vid}`);
  const r1 = pg.locator('.vx-research .btn').first();
  if (await r1.count()) { await r1.click(); await pg.waitForTimeout(300); await pg.locator('.modal .btn.buy').click(); await pg.waitForTimeout(400); check(`${t} 調査を始められる`, await pg.evaluate((id) => !!window.__game.vc.research(id), vid)); }
  // チャット
  check(`${t} 画面のエラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length}件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
