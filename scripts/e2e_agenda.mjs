// v41 公約比較・公約追跡・指導部・世界政治カレンダー・開票と組閣のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_agenda.mjs http://localhost:4173/ [/tmp/shots]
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
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 2 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 900) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/ag_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();
  // 日本で選挙と組閣が終わるまで進める（最大5年）
  let ok = false;
  for (let i = 0; i < 150 && !ok; i++) {
    ok = await pg.evaluate(() => { const g = window.__game; for (let k = 0; k < 8 * 8; k++) g.step(); const ag = g.wx.pol().ag; return !!ag && ag.deals.some((d) => d.iso === 'JP') && ag.ms.some((m) => m.iso === 'JP' && m.law !== undefined); });
  }
  check(`${t} 日本で連立合意と施策ができる`, ok);
  await pg.evaluate(() => window.__game.afterChange());
  for (const [h, sel, n] of [['politics-cal', '.pl-row', 'calendar'], ['politics-c-JP-pledge', '.ag-card', 'jp_pledge'], ['politics-c-JP-track', '.ag-tr', 'jp_track'], ['politics-c-DE-pledge', '.ag-card', 'de_pledge'], ['politics-c-CN-track', '.ag-axis', 'cn_leader'], ['politics-c-US-track', '.panel', 'us_track']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0, String(await pg.locator(sel).count()));
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // 争点で絞り込む
  await go('politics-c-JP-pledge');
  const tabs = pg.locator('.seg[aria-label="争点"] button');
  if (await tabs.count() > 1) { await tabs.nth(1).click(); await pg.waitForTimeout(300); check(`${t} 争点で絞り込める`, await pg.locator('.ag-card').count() > 0); await shot('jp_pledge_issue'); }
  // 公約追跡の経過を開く
  await go('politics-c-JP-track');
  const head = pg.locator('.ag-tr-head').first();
  if (await head.count()) { await head.click(); await pg.waitForTimeout(300); check(`${t} 経過が開く`, await pg.locator('.ag-ev li').count() > 0); await shot('jp_track_open'); }
  // 開票速報の組閣（直近の日本の選挙を表示）
  const has = await pg.evaluate(() => { const g = window.__game; const st = g.wx.pol(); const el = [...st.c.JP.els].reverse().find((e) => e.ch === 'lo'); if (!el) return false; st.set = { ...(st.set ?? {}), live: true, pause: false }; st.live = { iso: 'JP', el: el.id, d: g.day, seen: false }; g.afterChange(); return true; });
  if (has) {
    await go('home', 900);
    const btn = pg.locator('.pl-live-banner .btn');
    if (await btn.count()) { await btn.click(); await pg.waitForTimeout(600); const sk = pg.locator('.pl-live button:has-text("結果まで飛ばす")'); if (await sk.count()) await sk.click(); await pg.waitForTimeout(500); check(`${t} 開票速報が出る`, await pg.locator('.pl-live').count() > 0); await shot('live'); await pg.keyboard.press('Escape'); }
  }
  check(`${t} エラーがない`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
