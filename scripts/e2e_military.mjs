// v35 軍事力・武力紛争のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_military.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/mil_${n}_${W}.png`, fullPage: full }); };
  const text = () => pg.locator('.geo').innerText();
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();
  // 武力紛争と年の境目を越えるまで進める（最大6年）
  const info = await pg.evaluate(() => {
    const g = window.__game; const t0 = performance.now();
    let d = 0;
    for (; d < 240 * 6; d++) {
      for (let i = 0; i < 8; i++) g.step();
      const geo = g.wx.w.geo;
      if (d > 300 && geo.arm && Object.values(geo.arm).some((a) => a.a1 === null) && geo.hist.some((h) => h.sum)) break;
    }
    const geo = g.wx.w.geo;
    const act = Object.values(geo.arm ?? {}).find((a) => a.a1 === null);
    return { ms: Math.round(performance.now() - t0), days: d, arm: act?.id ?? Object.keys(geo.arm ?? {})[0] ?? null, rep: geo.hist.find((h) => h.sum && !geo.ev.some((e) => e.id === h.id))?.id ?? geo.hist.find((h) => h.sum)?.id ?? null, y: geo.mil?.y };
  });
  check(`${t} 進めると武力紛争の台帳がある`, info.arm !== null, JSON.stringify(info));
  await go('world-geo-mil');
  check(`${t} 軍事力の一覧が出る`, (await pg.locator('.mil-tbl tbody tr').count()) > 100);
  check(`${t} 架空・資料の注記`, (await text()).includes('シミュレーション') || (await text()).includes('架空'));
  check(`${t} 一覧は横にはみ出さない`, await noOverflow());
  await shot('rank_total', true);
  for (const k of ['軍事費', '現役', '予備役', '戦車', '戦闘機', '艦艇', '核弾頭']) {
    await pg.click(`.mil-seg button:has-text("${k}")`); await pg.waitForTimeout(250);
    check(`${t} 並べ替え ${k}`, (await pg.locator('.mil-tbl tbody tr').count()) > 5);
    if (k === '核弾頭') { const first = await pg.locator('.mil-tbl tbody tr').first().innerText(); check(`${t} 核弾頭の1位は米国かロシア`, /アメリカ|ロシア/.test(first), first.slice(0, 40)); await shot('rank_nuc'); }
  }
  check(`${t} 並べ替え後もはみ出さない`, await noOverflow());
  for (const iso of ['US', 'JP', 'MC', 'CR', 'PA']) {
    await go(`world-geo-mil-${iso}`);
    const tx = await text();
    check(`${t} 国別 ${iso}`, tx.includes('兵員・装備') && tx.includes('出典と状態'));
    check(`${t} 国別 ${iso} はみ出さない`, await noOverflow());
    if (iso === 'JP') { check(`${t} 日本の出典に防衛省`, tx.includes('防衛省')); await shot('country_jp', true); }
    if (iso === 'MC') check(`${t} モナコは現役が不明（—）`, tx.includes('王宮'));
  }
  if (info.arm) {
    await go(`world-geo-e-${info.arm}`);
    check(`${t} 紛争の詳細に武力紛争の状況`, (await text()).includes('武力紛争の状況'));
    for (const tab of ['概況', '人的被害', '経済', '軍事力', '経過']) {
      await pg.click(`.panel.arm [role=tab]:has-text("${tab}")`); await pg.waitForTimeout(250);
      const tx = await pg.locator('.panel.arm').innerText();
      check(`${t} タブ ${tab}`, tx.length > 50);
      check(`${t} タブ ${tab} はみ出さない`, await noOverflow());
      if (tab === '人的被害') check(`${t} 直接死者計の行`, tx.includes('直接死者計'));
      if (tab === '経済') check(`${t} 累計生産損失`, tx.includes('累計生産損失'));
      await shot(`arm_${tab}`, true);
    }
    await go('world-geo-conflict');
    check(`${t} 紛争の一覧に推定死者`, (await text()).includes('推定死者'));
    await shot('conflicts', true);
  }
  if (info.rep) {
    await go(`world-geo-e-${info.rep}`);
    check(`${t} 終戦報告`, (await text()).includes('終戦報告'));
    check(`${t} 終戦報告はみ出さない`, await noOverflow());
    await shot('report', true);
    await go('world-geo-history');
    check(`${t} 年表から終戦報告へのリンク`, (await text()).includes('終戦報告'));
  }
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length}件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
