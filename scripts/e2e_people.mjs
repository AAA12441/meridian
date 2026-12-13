// v30.1 政治家・指導者のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_people.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/pp_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();

  // 国の見出しに指導者（似顔絵・プロフィールへのリンク）
  await go('politics-c-JP');
  check(`${t} 日本の見出しに首相のリンク`, await pg.locator('.pl-head a.pl-kpi-p:has-text("高市早苗")').count() === 1);
  await go('politics-c-JP-people');
  check(`${t} 人物タブが開く`, await pg.locator('button[role=tab][aria-selected=true]:has-text("人物")').count() === 1);
  check(`${t} 主な役職に似顔絵`, await pg.locator('.pl-row svg.pl-av').count() >= 5, String(await pg.locator('.pl-row svg.pl-av').count()));
  check(`${t} 実在の人物の表示`, await pg.locator('.pl-chip:has-text("実在の人物")').count() >= 3);
  check(`${t} 人物タブは横にはみ出さない`, await noOverflow());
  await shot('jp_people', true);
  // プロフィール
  await pg.locator('a.pl-row:has-text("高市早苗")').first().click(); await pg.waitForTimeout(600);
  check(`${t} 実在の人物のプロフィール`, await pg.locator('.pl-name:has-text("高市早苗")').count() === 1);
  check(`${t} 実在の人物に能力値を出さない`, await pg.locator('text=指導力').count() === 0);
  check(`${t} 基準日の資料の注記`, await pg.locator('text=能力・性格・個人の政策方針は付けていません').count() === 1);
  await shot('real', true);
  // 架空の人物（候補）のプロフィール
  await go('politics-c-JP-people');
  const cand = pg.locator('section:has(h2:has-text("将来の指導者の候補")) a.pl-row').first();
  check(`${t} 候補がいる`, await cand.count() === 1);
  await cand.click(); await pg.waitForTimeout(600);
  check(`${t} 架空の人物の表示`, await pg.locator('.pl-chip:has-text("架空の人物")').count() === 1);
  check(`${t} 架空の人物の似顔絵`, await pg.locator('.pl-head svg.pl-av path').count() > 3);
  check(`${t} 能力値と方針`, await pg.locator('text=指導力').count() === 1 && await pg.locator('.pl-axis').count() === 5);
  check(`${t} 経歴`, await pg.locator('section:has(h2:has-text("経歴")) .pl-ev').count() >= 2);
  check(`${t} プロフィールは横にはみ出さない`, await noOverflow());
  await shot('gen', true);
  // 一党制の国（中国）：党の最高職
  await go('politics-c-CN-people');
  check(`${t} 中国の総書記`, await pg.locator('a.pl-row:has-text("習近平")').count() >= 1);
  check(`${t} 指導者の選び方（制度とゲームの設定を分ける）`, await pg.locator('text=ゲームの調整用の設定').count() === 1);
  await shot('cn_people', true);
  // 10年進めて交代・歴代の指導者
  await pg.evaluate(() => { const g = window.__game; for (let i = 0; i < 8 * 240 * 3; i++) g.step(); });
  await go('politics-c-US-history', 900);
  check(`${t} 歴代の指導者`, await pg.locator('section:has(h2:has-text("歴代の指導者")) .pl-ev').count() >= 2, String(await pg.locator('section:has(h2:has-text("歴代の指導者")) .pl-ev').count()));
  check(`${t} 指標は個人の成果ではないという注記`, await pg.locator('text=指導者個人の成果や責任を示すものではありません').count() === 1);
  check(`${t} 履歴は横にはみ出さない`, await noOverflow());
  await shot('us_history', true);
  // 検索で政治家が見つかる
  const pid = await pg.evaluate(() => window.__game.wx.pol().pp.o.US.hos.p);
  await go(`politics-p-${pid}`);
  check(`${t} 3年後の米国大統領のプロフィール`, await pg.locator('.pl-name').count() === 1);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `FAIL ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
