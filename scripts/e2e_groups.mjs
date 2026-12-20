// v40 企業グループ・SNS「Z」のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_groups.mjs http://localhost:4173/ [/tmp/shots]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const DAYS = Number(process.env.DAYS ?? 300);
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
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/cg_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();
  // ゲームを進める（企業グループ・SNS の材料を作る）
  for (let i = 0; i < DAYS; i += 20) { await pg.evaluate(() => { const g = window.__game; for (let k = 0; k < 160; k++) g.step(); g.afterChange(); }); }
  await pg.waitForTimeout(500);
  await closeOverlays();
  const info = await pg.evaluate(() => { const g = window.__game; return { groups: g.corp.groups().length, deals: g.s.corp.past.length + g.s.corp.deals.length, posts: g.s.sns.posts.length, root: g.corp.groups()[0]?.root, deal: (g.s.corp.past.find((d) => d.k === 'tob') ?? g.s.corp.past[0])?.id, acc: g.s.sns.acc.find((a) => a.k === 'analyst')?.id }; });
  check(`${t} 1年ほどで企業グループと案件と投稿ができる`, info.groups > 0 && info.deals > 0 && info.posts > 0, JSON.stringify(info));
  const pages = [['groups', '.table', 'groups'], ['groups-deals', '.th-case', 'deals'], ['groups-products', '.panel', 'products'], ['groups-tech', '.panel', 'tech'], ['groups-nations', '.panel', 'nations'],
    [`groups-g-${info.root}`, '.cg-tree li', 'group'], [`groups-deal-${info.deal}`, '.th-steps li', 'deal'], ['z', '.zz-post', 'z'], [`z-a-${info.acc}`, '.zz-post', 'zacc'], ['world-map', 'svg.realmap', 'map']];
  for (const [h, sel, n] of pages) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, n !== 'map');
  }
  // 組織図から会社の詳細へ
  await go(`groups-g-${info.root}`);
  await pg.locator('.cg-tree li a').nth(1).click(); await pg.waitForTimeout(700);
  check(`${t} 会社の詳細（沿革）が出る`, await pg.locator('.th-steps').count() > 0);
  await shot('ent', true);
  // 地図の新しい表示モード
  await go('world-map');
  for (const lab of ['国の興亡', '技術の普及', '企業グループの本拠地', '経済連合・通貨統合', '国債の格付け', '通貨の強さ']) {
    const btn = pg.locator(`button[role="tab"]:has-text("${lab}")`);
    check(`${t} 地図「${lab}」がある`, await btn.count() > 0);
    if (await btn.count()) { await btn.first().click(); await pg.waitForTimeout(400); await shot(`map_${lab}`); }
  }
  // SNS に投稿する（意見）
  await go('z');
  await pg.locator('.zz textarea').fill('長期で見ています');
  await pg.waitForTimeout(200);
  await pg.locator('.zz .btn.primary').first().click(); await pg.waitForTimeout(600);
  await pg.locator('.zz .chip:has-text("自分")').click(); await pg.waitForTimeout(400);
  check(`${t} 投稿がタイムラインに出る`, await pg.locator('.zz-post:has-text("長期で見ています")').count() > 0);
  await shot('z_post');
  // 横断検索から開ける
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて合格');
process.exit(fails.length ? 1 : 0);
