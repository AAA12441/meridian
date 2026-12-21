// v42 戦争（遠隔参戦・占領・講和）のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_war.mjs http://localhost:4173/ [/tmp/shots]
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
  const go = async (h, w = 700) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/war_${n}_${W}.png`, fullPage: full }); };
  const text = () => pg.locator('.geo').innerText();
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; g.wx.w.geo.set = { ...(g.wx.w.geo.set ?? {}), freq: 3 }; });
  await closeOverlays();
  // 戦争（進行中）と講和条約ができるまで進める（最大8年）
  const info = await pg.evaluate(() => {
    const g = window.__game; const t0 = performance.now();
    let d = 0, occ = null;
    for (; d < 240 * 8; d++) {
      for (let i = 0; i < 8; i++) g.step();
      const geo = g.wx.w.geo, ws = geo.war;
      if (!ws) continue;
      if (!occ) occ = Object.values(ws.r).find((x) => x.c !== x.o && x.ew) ? Object.values(ws.r).find((x) => x.c !== x.o && x.ew).ew : null;
      const act = geo.ev.find((e) => e.t === 'i' && e.d1 === null && ws.w[e.id]);
      if (act && ws.tr.length && (occ || d > 240 * 4)) break;
    }
    const geo = g.wx.w.geo, ws = geo.war;
    const act = geo.ev.find((e) => e.t === 'i' && e.d1 === null && ws.w[e.id]);
    const tr = [...ws.tr].reverse().find((x) => x.ced.length || x.frz.length || x.ret.length) ?? ws.tr[ws.tr.length - 1];
    return { ms: Math.round(performance.now() - t0), days: d, act: act?.id ?? null, occ, tr: tr?.ev ?? null, regions: Object.keys(ws.r).length };
  });
  check(`${t} 進めると戦争と講和条約がある`, info.act !== null && info.tr !== null, JSON.stringify(info));
  const ev = info.occ ?? info.act;
  if (ev !== null) {
    await go(`world-geo-e-${ev}`, 900);
    const tx = await text();
    check(`${t} 「何が変わったか」が先頭にある`, tx.indexOf('何が変わったか') >= 0 && tx.indexOf('何が変わったか') < tx.indexOf('当事国の比較'));
    check(`${t} 戦況バー`, (await pg.locator('.war-bar').count()) === 1);
    check(`${t} 目的と終結条件`, tx.includes('目的') && tx.includes('終結条件'));
    check(`${t} 差分図`, (await pg.locator('.war-map svg path').count()) > 100);
    check(`${t} 参加国の一覧`, (await pg.locator('.war-plist li').count()) >= 2);
    check(`${t} 仮想区画の注記`, tx.includes('仮想区画'));
    check(`${t} 戦争の詳細ははみ出さない`, await noOverflow());
    await shot('event', true);
  }
  if (info.tr !== null) {
    await go(`world-geo-e-${info.tr}`, 900);
    const tx = await text();
    check(`${t} 講和条約の戦前→戦後`, tx.includes('講和条約') && tx.includes('戦前→戦後'));
    check(`${t} 講和ははみ出さない`, await noOverflow());
    await shot('treaty', true);
  }
  await go('world-geo-terr');
  const tx = await text();
  check(`${t} 領土と講和の画面`, tx.includes('領土台帳') && tx.includes('講和条約'));
  check(`${t} 領土の画面ははみ出さない`, await noOverflow());
  await shot('terr', true);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length}件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
