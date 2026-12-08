// v26.1 拠点の建設の見積もり・確認のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_unitbuild.mjs http://localhost:4173/ [/tmp/shots]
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
  // 判断カードで時間を止めない設定（ほかのブラウザ確認と同じ）。建設の確認画面の停止は設定に関係なく働く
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
    for (let i = 0; i < 8 * 40; i++) g.step();
    g.afterChange(); return r.data.firm.id;
  });
  await closeOverlays();
  await go(`firm-${fid}-biz`, 800);
  await closeOverlays();
  const btn = pg.locator('[data-build-unit]').first();
  check(`${t} 建設ボタンに金額が出る`, /駐車場を建設（.+円）/.test(await btn.textContent()), await btn.textContent());
  check(`${t} 施設に投資のボタンは出ない`, await pg.locator('text=施設に投資').count() === 0);
  await pg.locator('.speed button').last().click();
  const cash0 = await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid);
  await btn.click(); await pg.waitForTimeout(400);
  check(`${t} 見積もりの画面が開く（建設はまだ）`, await pg.locator('[data-ub]').isVisible() && await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid) === cash0);
  check(`${t} 内訳が4項目`, await pg.locator('.ub-parts li').count() === 4);
  for (const k of ['建設期間', '必要な従業員', '売上の増加', '営業利益の増加', '建設費の回収', 'いまの会社の現金', '建設後の会社の現金', 'リスク']) if (await pg.locator(`.ub-t th:text-is("${k}")`).count() !== 1) check(`${t} 項目 ${k}`, false);
  check(`${t} 楽観・標準・悲観`, await pg.locator('.ub-scen tbody tr').count() === 3);
  check(`${t} 横にはみ出さない`, await noOverflow());
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/ub_${W}.png` });
  const d0 = await pg.evaluate(() => window.__game.day); await pg.waitForTimeout(2000);
  check(`${t} 確認中は時間が止まる`, d0 === await pg.evaluate(() => window.__game.day));
  await pg.locator('[data-ub-cancel]').click(); await pg.waitForTimeout(300);
  check(`${t} キャンセルで何も起きない`, await pg.locator('[data-ub]').count() === 0 && await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid) === cash0);
  await pg.locator('.speed button').first().click();
  await pg.locator('[data-build-unit]').first().click(); await pg.waitForTimeout(300);
  const total = await pg.evaluate((id) => { const g = window.__game; const f = g.firm.firm(id); return g.firm.unitCost(f.segs[0]); }, fid);
  const c1 = await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid);
  await pg.locator('[data-ub-go]').click(); await pg.waitForTimeout(400);
  const c2 = await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid);
  check(`${t} 建設すると見積もりの額だけ現金が減る`, Math.round(c1 - c2) === total, `${c1 - c2} / ${total}`);
  check(`${t} 建設中に表示`, await pg.locator('.fm-build-row').count() >= 1);
  await pg.evaluate((id) => { const g = window.__game; g.firm.firm(id).cash = 1; g.afterChange(); }, fid); await pg.waitForTimeout(300);
  await pg.locator('[data-build-unit]').first().click(); await pg.waitForTimeout(300);
  check(`${t} 資金不足は押せず理由が出る`, await pg.locator('[data-ub-go]').isDisabled() && await pg.locator('.ub-block').count() === 1);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
