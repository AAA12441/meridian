// v30 政治・選挙のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_politics.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/pl_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();

  // 世界の分類から入れる（下部ナビは増やさない）
  await go('hub-world');
  check(`${t} 世界ハブに政治・選挙がある`, await pg.locator('a[href="#politics"]').count() > 0);
  if (mob) check(`${t} 下部ナビは5つのまま`, await pg.locator('.bottom-nav a, .bottom-nav button').count() <= 5, String(await pg.locator('.bottom-nav a, .bottom-nav button').count()));
  for (const [h, sel, n] of [['politics', '.pl-row', 'home'], ['politics-elections', '.pl-row', 'elections'], ['politics-list', '.pl-row', 'list'], ['politics-settings', 'input[type=radio]', 'settings']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // 検索・絞り込み
  await go('politics-list');
  await pg.locator('.pl-filters input').fill('日本'); await pg.waitForTimeout(300);
  check(`${t} 国名で探せる`, await pg.locator('.pl-list .pl-row').count() === 1);
  await pg.locator('.pl-filters input').fill(''); await pg.selectOption('.pl-filters select[aria-label="体制"]', 'one'); await pg.waitForTimeout(300);
  const one = await pg.locator('.pl-list .pl-row').count();
  check(`${t} 体制で絞り込める（一党制）`, one >= 4 && one <= 8, String(one));
  await pg.selectOption('.pl-filters select[aria-label="体制"]', '');
  // 国の詳細：日本・米国（二院制）・中国（一党制）
  for (const iso of ['JP', 'US', 'CN', 'DE']) {
    await go(`politics-c-${iso}`);
    check(`${t} ${iso} の詳細が出る`, await pg.locator('.pl-head').count() === 1);
    check(`${t} ${iso} 半円グラフ`, await pg.locator('.pl-hemi svg circle').count() > 20);
    check(`${t} ${iso} は横にはみ出さない`, await noOverflow());
    await shot(`c_${iso}`, true);
  }
  await go('politics-c-JP');
  const dots = await pg.locator('.pl-hemi svg circle').count();
  check(`${t} 衆議院の点は定数と同じ465`, dots === 465 + 1 || dots === 465, String(dots));
  await pg.locator('.seg[aria-label="議院"] button:has-text("参議院")').click(); await pg.waitForTimeout(300);
  check(`${t} 参議院に切り替えられる`, await pg.locator('.pl-hemi svg circle').count() === 248, String(await pg.locator('.pl-hemi svg circle').count()));
  await pg.locator('.pl-legend button').first().click(); await pg.waitForTimeout(400);
  check(`${t} 政党を押すと詳細が出る`, await pg.locator('.modal').count() === 1);
  check(`${t} 政党の詳細に公表値の有無が出る`, (await pg.locator('.modal').innerText()).includes('公表された支持率'));
  await shot('party');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  for (const tab of ['支持率', '政策・法案', '履歴']) {
    await pg.locator(`.seg[role=tablist] button:has-text("${tab}")`).first().click(); await pg.waitForTimeout(300);
    check(`${t} タブ ${tab}`, await pg.locator('.panel').count() > 1);
    check(`${t} タブ ${tab} は横にはみ出さない`, await noOverflow());
    await shot(`tab_${tab}`, true);
  }
  // 時間を進めて選挙を起こす：開票速報（設定でオン）
  await go('politics-settings');
  await pg.locator('label:has-text("開票速報") input').check(); await pg.waitForTimeout(200);
  const r = await pg.evaluate(() => {
    const g = window.__game; const st = g.wx.pol();
    const lo = st.c.US.ch.find((c) => c.k === 'lo');
    const n = (lo.next - g.day + 1) * 8; for (let i = 0; i < n; i++) g.step();
    return { live: st.live, els: st.c.US.els.length };
  });
  await pg.waitForTimeout(800);
  check(`${t} 米国の選挙が行われた`, r.els > 0, JSON.stringify(r));
  check(`${t} 開票速報の知らせが出る`, await pg.locator('.pl-live-banner').count() === 1);
  await shot('banner');
  if (await pg.locator('.pl-live-banner').count()) {
    await pg.locator('.pl-live-banner .btn').click(); await pg.waitForTimeout(800);
    check(`${t} 開票速報の画面`, await pg.locator('.pl-live').count() === 1);
    await shot('live');
    await pg.locator('.pl-live .btn:has-text("飛ばす")').click(); await pg.waitForTimeout(300);
    check(`${t} 飛ばすと結果が出る`, (await pg.locator('.pl-live').innerText()).includes('開票率 100%'));
    await shot('live_done');
    await pg.locator('.pl-live .btn.primary').click(); await pg.waitForTimeout(300);
    check(`${t} 閉じると消える`, await pg.locator('.pl-live-banner, .pl-live').count() === 0);
  }
  // 横断検索
  check(`${t} 画面のエラーがない`, errs.length === 0, errs.slice(0, 3).join(' / '));
  await b.close();
}
console.log(fails.length ? `\n失敗 ${fails.length}件` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
