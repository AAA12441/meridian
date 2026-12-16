// v32 世界情勢のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_geo.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/geo_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();
  // 時間を進める（約1年）
  const info = await pg.evaluate(() => {
    const g = window.__game; const t0 = performance.now();
    for (let i = 0; i < 240 * 8; i++) g.step();
    const geo = g.wx.w.geo;
    return { ms: Math.round(performance.now() - t0), ev: geo.ev.length, act: geo.ev.filter((e) => e.d1 === null).length, ids: geo.ev.map((e) => e.id), isoD: geo.ev.find((e) => e.t === 'd')?.iso };
  });
  check(`${t} 1年進めると出来事がある`, info.ev > 0, JSON.stringify({ ms: info.ms, ev: info.ev, act: info.act }));
  await go('hub-world');
  check(`${t} 世界ハブに世界情勢がある`, await pg.locator('a[href="#world-geo"]').count() > 0);
  check(`${t} 世界ハブに世界緊張度`, (await pg.locator('main').innerText()).includes('世界緊張度'));
  const pages = [['world-geo', 'トップ'], ['world-geo-unrest', '社会不安'], ['world-geo-demo', 'デモ'], ['world-geo-diplo', '外交'], ['world-geo-sanc', '制裁'], ['world-geo-conflict', '紛争'], ['world-geo-peace', '和平'], ['world-geo-market', '市場'], ['world-geo-history', '年表'], ['world-geo-settings', '設定']];
  for (const [h, n] of pages) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator('.geo h1').count() === 1);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    check(`${t} ${n} に架空の注記`, (await pg.locator('.geo').innerText()).includes('架空'));
    await shot(n, true);
  }
  // 出来事の詳細・国の詳細
  if (info.ids.length) {
    await go(`world-geo-e-${info.ids[info.ids.length - 1]}`);
    check(`${t} 出来事の詳細`, await pg.locator('.geo h1').count() === 1 && (await pg.locator('.geo').innerText()).includes('主な出来事'));
    check(`${t} 出来事の詳細は横にはみ出さない`, await noOverflow());
    await shot('event', true);
  }
  await go(`world-geo-c-${info.isoD ?? 'JP'}`);
  check(`${t} 国の情勢`, (await pg.locator('.geo').innerText()).includes('不満の内訳'));
  check(`${t} 国の情勢は横にはみ出さない`, await noOverflow());
  await shot('country', true);
  // 外交：国を選ぶ
  await go('world-geo-diplo');
  await pg.selectOption('.geo select', 'US'); await pg.waitForTimeout(300);
  check(`${t} 外交：米国の関係表`, (await pg.locator('.geo').innerText()).includes('米国') || (await pg.locator('.geo').innerText()).includes('アメリカ'));
  // 設定：頻度を変えるとセーブの状態に入る
  await go('world-geo-settings');
  await pg.locator('.geo .seg button:has-text("不安定")').first().click(); await pg.waitForTimeout(200);
  const f = await pg.evaluate(() => window.__game.wx.w.geo.set?.freq);
  check(`${t} 発生頻度を変えられる`, f !== undefined && f > 1, String(f));
  // 世界地図：世界情勢の表示
  await go('world-geo');
  await pg.locator('.geo-tabs a:has-text("世界地図")').click(); await pg.waitForTimeout(900);
  check(`${t} 地図が世界情勢の表示で開く`, await pg.locator('.chips-row [role=tab][aria-selected=true]:has-text("世界情勢")').count() === 1);
  check(`${t} 地図の凡例に記号と文字`, (await pg.locator('.geo-legend').innerText()).includes('戦争状態'));
  check(`${t} 地図は横にはみ出さない`, await noOverflow());
  await shot('map');
  for (const m of ['国民不満度', '政府支持率', '日本との関係', '経済制裁']) {
    await pg.locator(`.chips-row [role=tab]:has-text("${m}")`).click(); await pg.waitForTimeout(300);
    check(`${t} 地図：${m}`, await pg.locator('.rm-c').count() > 100);
  }
  // ニュースから出来事へ
  const gn = await pg.evaluate(() => { const ns = window.__game.s.news.filter((n) => n.geo !== undefined); return { n: ns.length, t: ns[0]?.title }; });
  check(`${t} 世界情勢のニュースがある`, gn.n > 0, String(gn.n));
  await go('news');
  if (gn.t) { await pg.fill('.nw-search input', gn.t); await pg.waitForTimeout(400); }
  const nl = pg.locator('a.news-ind:has-text("世界情勢")');
  check(`${t} ニュースから世界情勢へのリンク`, await nl.count() > 0, String(await nl.count()));
  // 検索
  await go('world-geo');
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
