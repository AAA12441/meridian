// 人生モードの画面写真（60年の通し試遊で作った合成のセーブを読み込む）
// 使い方: LIFE_LONG=1 PLANS=social SAVE_DIR=/tmp/lt npx vitest run tests/lifetime.test.ts -t 60年
//         node scripts/shots_lifetime.mjs http://localhost:4173/ /tmp/lt/life_social.json /tmp/shots
// 新しいブラウザ・新しい保存領域だけを使う
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [BASE = 'http://localhost:4173/', SAVE, OUT = '/tmp/shots'] = process.argv.slice(2);
const tag = SAVE.split('/').pop().replace(/\.json$/, '');
for (const [W, H] of [[390, 844], [1280, 900]]) {
  const b = await chromium.launch();
  const mob = W < 700;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 2 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  const pg = await c.newPage();
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(800);
  await pg.evaluate(() => { location.hash = 'settings'; }); await pg.waitForTimeout(700);
  await pg.locator('input[type=file]').setInputFiles(SAVE); await pg.waitForTimeout(3000);
  for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); }
  console.log(await pg.evaluate(() => ({ mode: window.__game.s.mode, age: window.__game.life.age(), done: !!window.__game.s.lt.done })));
  for (const h of ['life-result', 'life-timeline', 'life-people', '']) {
    await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(900);
    await pg.screenshot({ path: `${OUT}/${tag}_${h || 'home'}_${W}.png`, fullPage: h !== '' });
  }
  await b.close();
}
