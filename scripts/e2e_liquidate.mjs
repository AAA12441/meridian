// v26.2 会社の清算の見積もり・確認のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_liquidate.mjs http://localhost:4173/ [/tmp/shots]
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
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 500) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  const fid = await pg.evaluate(() => {
    const g = window.__game; g.guardMs = 0; g.decisionsOn = false;
    const r = g.firm.found({ name: '白鷺パーキング', ind: 'parking', hq: '蒼都', capital: 3000e4, founderPct: 1, emp: 1, units: 1, policy: 'stable', loan: 0, angel: 0 });
    for (let i = 0; i < 8 * 30; i++) g.step();
    g.afterChange(); return r.data.firm.id;
  });
  await closeOverlays();
  await go(`firm-${fid}-fund`, 800);
  await closeOverlays();
  await pg.locator('.speed button').last().click();
  const btn = pg.locator('[data-liquidate]');
  check(`${t} 清算のボタンが1つ出る`, await btn.count() === 1);
  const cash0 = await pg.evaluate(() => window.__game.s.cash);
  await btn.click(); await pg.waitForTimeout(400);
  check(`${t} 見積もりの画面が開く（清算はまだ）`, await pg.locator('[data-lq]').isVisible() && await pg.evaluate((id) => window.__game.firm.firm(id).state, fid) === 'active');
  for (const k of ['回収額の合計', '取引先への未払金', '借入の返済', '株主に分配する額（残余財産）', 'あなたの受け取り', 'いまの企業価値（あなたの持分）']) if (await pg.locator(`.lq th:text-is("${k}")`).count() !== 1) check(`${t} 項目 ${k}`, false);
  check(`${t} 同意するまで押せない`, await pg.locator('[data-lq-go]').isDisabled());
  check(`${t} 横にはみ出さない`, await noOverflow());
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/lq_${W}.png`, fullPage: false });
  const d0 = await pg.evaluate(() => window.__game.day); await pg.waitForTimeout(2000);
  check(`${t} 確認中は時間が止まる`, d0 === await pg.evaluate(() => window.__game.day));
  await pg.locator('[data-lq-cancel]').click(); await pg.waitForTimeout(300);
  check(`${t} キャンセルで何も起きない`, await pg.locator('[data-lq]').count() === 0 && await pg.evaluate((id) => window.__game.firm.firm(id).state, fid) === 'active' && await pg.evaluate(() => window.__game.s.cash) === cash0);
  await btn.click(); await pg.waitForTimeout(300);
  const est = await pg.evaluate(async () => Number((document.querySelector('[data-lq-net]').textContent || '').replace(/[^0-9.-]/g, '')));
  const net = await pg.evaluate((id) => { const g = window.__game; return g.s.cash; }, fid);
  await pg.locator('[data-lq-agree]').check();
  await pg.locator('[data-lq-go]').click(); await pg.waitForTimeout(500);
  const after = await pg.evaluate(() => window.__game.s.cash);
  check(`${t} 清算すると会社は「清算」になり、現金が増える`, await pg.evaluate((id) => window.__game.firm.firm(id).state, fid) === 'liquidated' && after > net, `${after - net}`);
  check(`${t} 画面に清算の記録が出る`, await pg.locator('.fm-warn:has-text("清算")').count() >= 1);
  // 借入を返しきれない会社：個人保証の支払いが見積もりに出る
  const fid2 = await pg.evaluate(() => {
    const g = window.__game;
    const r = g.firm.found({ name: '借入テスト運輸', ind: 'parking', hq: '蒼都', capital: 3000e4, founderPct: 1, emp: 1, units: 1, policy: 'stable', loan: 0, angel: 0 });
    const f = r.data.firm; g.firm.borrow(f, 2000e4, true); f.cash = 50e4; f.ap = 800e4; g.afterChange(); return f.id;
  });
  await go(`firm-${fid2}-fund`, 800); await closeOverlays();
  await pg.locator('[data-liquidate]').click(); await pg.waitForTimeout(400);
  check(`${t} 個人保証の支払いが出る`, await pg.locator('.lq th:text-is("個人保証の支払い")').count() === 1);
  check(`${t} 個人保証のときも横にはみ出さない`, await noOverflow());
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/lq2_${W}.png` });
  await pg.locator('[data-lq-cancel]').click(); await pg.waitForTimeout(300);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  void est;
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
