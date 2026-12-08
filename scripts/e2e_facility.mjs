// v26 施設投資のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_facility.mjs http://localhost:4173/ [/tmp/shots]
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
  // 判断カードで時間を止めない設定（ほかのブラウザ確認と同じ）。施設の確認画面の停止は設定に関係なく働く
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 500) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/fac_${W}_${n}.png`, fullPage: false }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("3億円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  const fid = await pg.evaluate(() => {
    const g = window.__game; g.guardMs = 0; g.decisionsOn = false; g.pausePolicy = null; g.s.cash = 5e10;
    const r = g.firm.found({ name: '湊川ロジ', ind: 'logistics', hq: '蒼都', capital: 2e10, founderPct: 1, emp: 120, units: 2, policy: 'stable', loan: 0, angel: 0 });
    for (let i = 0; i < 8 * 40; i++) g.step();
    g.afterChange(); return r.data.firm.id;
  });
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  await closeOverlays();
  await go(`firm-${fid}-biz`, 800);
  await closeOverlays();
  check(`${t} 施設の欄が出る`, await pg.locator('.fac-sec').count() >= 1);
  await pg.evaluate(() => { const g = window.__game; g.s.firm.firms.forEach((f) => { f.approvals = []; f.decisions = []; }); });
  // 10倍速にしてから開く（開いている間は止まること・閉じると進むことを確かめる）
  await pg.locator('.speed button').last().click();
  await pg.locator('[data-fac-plan]').first().click(); await pg.waitForTimeout(500);
  check(`${t} 試算の画面が開く`, await pg.locator('[data-fac-quote]').isVisible());
  check(`${t} 施設の種類を選べる`, await pg.locator('.fac-def').count() >= 2);
  check(`${t} 費用の内訳（4項目）`, await pg.locator('.fac-legend li').count() === 4);
  check(`${t} シナリオの線が3本`, await pg.locator('.fac-svg polyline').count() === 3);
  check(`${t} 規模の比較表`, await pg.locator('text=規模の比較').count() === 1);
  check(`${t} 横にはみ出さない`, await noOverflow());
  await shot('planner');
  // 規模を大に → 費用が変わる
  const tot0 = await pg.locator('.fac-total b').textContent();
  await pg.locator('.fac-opts .seg').first().locator('button').nth(2).click(); await pg.waitForTimeout(250);
  const tot1 = await pg.locator('.fac-total b').textContent();
  check(`${t} 規模で初期投資が変わる`, tot0 !== tot1, `${tot0} → ${tot1}`);
  await pg.locator('.fac-opts .seg').first().locator('button').nth(1).click(); await pg.waitForTimeout(250);
  // シナリオの指標を切り替え
  await pg.locator('.fac-seg-s button').nth(1).click(); await pg.waitForTimeout(150);
  check(`${t} 指標の切り替え`, await pg.locator('.fac-seg-s button.on').textContent() === '施設の営業利益');
  // 時間が止まる（10倍速にしても日が進まない）
  const d0 = await pg.evaluate(() => window.__game.day);
  await pg.waitForTimeout(2200);
  const d1 = await pg.evaluate(() => window.__game.day);
  check(`${t} 確認中はゲームの時間が止まる`, d0 === d1, `${d0}→${d1}`);
  // 確認へ
  await pg.locator('[data-fac-next]').click(); await pg.waitForTimeout(300);
  check(`${t} 確認画面`, await pg.locator('[data-fac-confirm]').isVisible());
  for (const k of ['土地取得費', '建設費', '設備費', '初期投資合計', '月間維持費', '月間予想売上増加', '月間予想営業利益増加', '投資回収期間', '建設期間', '現在の会社資金', '投資後の会社資金', '投資リスク']) {
    if (await pg.locator(`.fac-conf-t th:text-is("${k}")`).count() !== 1) check(`${t} 確認の項目 ${k}`, false);
  }
  check(`${t} 投資を実行・キャンセルのボタン`, (await pg.locator('[data-fac-go]').count()) === 1 && (await pg.locator('[data-fac-cancel]').count()) === 1);
  await shot('confirm');
  const cash0 = await pg.evaluate((id) => window.__game.firm.firm(id).cash, fid);
  await pg.locator('[data-fac-go]').click(); await pg.waitForTimeout(400);
  const st = await pg.evaluate((id) => { const f = window.__game.firm.firm(id); return { cash: f.cash, n: f.segs[0].fac?.length ?? 0 }; }, fid);
  check(`${t} 投資を実行で施設ができ現金が減る`, st.n === 1 && st.cash < cash0);
  check(`${t} ダイアログが閉じる`, await pg.locator('.fac-planner').count() === 0);
  await pg.waitForTimeout(1600);
  const d2 = await pg.evaluate(() => window.__game.day);
  check(`${t} 閉じると時間が再開`, d2 > d1, `${d1}→${d2}`);
  await pg.locator('.speed button').first().click();
  await closeOverlays();
  check(`${t} 施設のカード（建設中）`, (await pg.locator('.fac-card').count()) === 1 && (await pg.locator('.fac-card .tag:has-text("建設中")').count()) === 1);
  // 完成まで進める
  await pg.evaluate(() => { const g = window.__game; g.pausePolicy = null; for (let i = 0; i < 8 * 300; i++) g.step(); g.s.firm.firms.forEach((f) => { f.approvals = []; f.decisions = []; }); if (g.s.dq) g.s.dq.q = []; g.afterChange(); });
  await pg.waitForTimeout(500);
  await closeOverlays();
  check(`${t} 完成して稼働`, await pg.locator('.fac-card .tag:has-text("建設中")').count() === 0);
  await pg.locator('.fac-card-top').first().click(); await pg.waitForTimeout(250);
  check(`${t} カードを開くと詳細と操作`, (await pg.locator('.fac-detail').count()) === 1 && (await pg.locator('.fac-acts button').count()) >= 2);
  check(`${t} 施設のカードが横にはみ出さない`, await noOverflow());
  await shot('cards');
  // 売却（確認 → 実行）
  await pg.locator('.fac-acts button:has-text("売却")').click(); await pg.waitForTimeout(250);
  await pg.locator('.modal .btn.gold:has-text("実行する")').click(); await pg.waitForTimeout(300);
  check(`${t} 売却で施設がなくなる`, await pg.evaluate((id) => window.__game.firm.firm(id).segs[0].fac.length, fid) === 0);
  // 資金不足：実行できず理由
  await pg.evaluate((id) => { const g = window.__game; g.firm.firm(id).cash = 1; g.afterChange(); }, fid);
  await pg.waitForTimeout(300);
  await closeOverlays();
  await pg.locator('[data-fac-plan]').first().click(); await pg.waitForTimeout(400);
  check(`${t} 資金不足は実行できない`, await pg.locator('[data-fac-next]').isDisabled());
  check(`${t} 資金不足の理由を表示`, await pg.locator('.fac-block').count() === 1);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  check(`${t} 閉じると時間の停止が解ける`, await pg.evaluate(() => document.querySelector('.fac-planner') === null));
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
