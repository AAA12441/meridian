// v26.4 キャリアロードマップのブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_roadmap.mjs http://localhost:4173/ [/tmp/shots]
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
  const go = async (h, w = 600) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/rm_${n}_${W}.png`, fullPage: false }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click(); // 停止
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();

  // 目標なし
  await go('career-roadmap');
  check(`${t} 目標がないときは「目標を選ぶ」`, await pg.locator('.rm-start').count() === 1);
  check(`${t} タブにロードマップ`, await pg.locator('.cr-tabs a:has-text("ロードマップ")').count() === 1);
  await shot('empty');
  // 目標の一覧
  const t0 = Date.now();
  await pg.locator('.rm-start').click(); await pg.waitForTimeout(800);
  check(`${t} 目標の一覧が出る`, await pg.locator('.rm-goal').count() >= 25, `${await pg.locator('.rm-goal').count()} 件 ${Date.now() - t0}ms`);
  check(`${t} 一覧は横にはみ出さない`, await noOverflow());
  await shot('pick');
  await pg.locator('.rm-cats button:has-text("IT")').first().click(); await pg.waitForTimeout(300);
  const nIt = await pg.locator('.rm-goal').count();
  check(`${t} 分類で絞り込める`, nIt > 0 && nIt < 25, `${nIt}`);
  // ルートの比較
  await go('career-roadmap-goal-it_eng', 900);
  check(`${t} 6種類のルート`, await pg.locator('.rm-route').count() === 6);
  check(`${t} おすすめが1つ`, await pg.locator('.rm-route.rec').count() === 1);
  check(`${t} 比較は横にはみ出さない`, await noOverflow());
  await shot('compare');
  const cash0 = await pg.evaluate(() => window.__game.s.cash);
  await pg.locator('.rm-route.rec .btn.block').click(); await pg.waitForTimeout(400);
  check(`${t} 開始の確認画面`, await pg.locator('.modal:has-text("開始する")').count() === 1);
  check(`${t} 確認画面ではまだお金が動かない`, cash0 === await pg.evaluate(() => window.__game.s.cash));
  await shot('start');
  await pg.locator('.modal .btn.gold:has-text("開始する")').click(); await pg.waitForTimeout(800);
  const st = await pg.evaluate(() => { const g = window.__game; return { goal: g.career.road.st.goal, auto: g.career.road.st.auto, n: g.career.st.courses.length, cash: g.s.cash }; });
  check(`${t} 開始すると目標が決まり、自動受講で講座が始まる`, st.goal === 'it_eng' && st.auto && st.n > 0, JSON.stringify(st));
  check(`${t} ロードマップの画面に移る`, await pg.locator('.rm-hero').count() === 1);
  check(`${t} 達成率のバー`, await pg.locator('.rm-bar').count() === 1);
  check(`${t} 工程の一覧`, await pg.locator('.rm-steps li').count() >= 3);
  check(`${t} ロードマップは横にはみ出さない`, await noOverflow());
  await shot('main');
  // 工程の詳細
  await pg.locator('.rm-step-btn').first().click(); await pg.waitForTimeout(300);
  check(`${t} 工程をタップすると詳細`, await pg.locator('.modal .rm-dl').count() === 1);
  await shot('detail');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  // 時間を進めても二重受講・二重払いがない
  const r = await pg.evaluate(() => {
    const g = window.__game; const L = () => (g.s.ledger ?? []).reduce((a, e) => Math.max(a, e.id), 0);
    let last = L(), cash = g.s.cash, bad = 0, dup = 0;
    for (let d = 0; d < 120; d++) {
      for (let i = 0; i < 8; i++) g.step();
      const fresh = (g.s.ledger ?? []).filter((e) => e.id > last);
      const sum = fresh.reduce((a, e) => a + e.amount, 0);
      if (Math.abs(g.s.cash - cash - sum) > 1) bad++;
      const ids = g.career.st.courses.map((e) => e.id); if (new Set(ids).size !== ids.length) dup++;
      last = L(); cash = g.s.cash;
    }
    g.afterChange();
    return { bad, dup, done: g.career.road.st.hist.length, pct: g.career.road.progress().pct };
  });
  check(`${t} 120日進めても現金と履歴が一致・二重受講なし`, r.bad === 0 && r.dup === 0, JSON.stringify(r));
  check(`${t} 工程が完了していく`, r.done > 0 && r.pct > 0, JSON.stringify(r));
  await pg.waitForTimeout(500);
  await shot('progress');
  // 一時停止・再開・手動
  await pg.locator('.rm-auto-btns .btn:has-text("一時停止")').click(); await pg.waitForTimeout(300);
  check(`${t} 一時停止`, await pg.evaluate(() => window.__game.career.road.st.paused));
  await pg.locator('.rm-auto-btns .btn:has-text("再開")').click(); await pg.waitForTimeout(300);
  check(`${t} 再開`, !(await pg.evaluate(() => window.__game.career.road.st.paused)));
  // 資金不足で止まる
  const hold = await pg.evaluate(() => { const g = window.__game; for (const e of [...g.career.st.courses]) g.career.dropCourse(e.id); g.s.cash = 0; for (let i = 0; i < 8; i++) g.step(); g.afterChange(); return g.career.road.st.hold; });
  await pg.waitForTimeout(400);
  check(`${t} 資金不足で止まり理由が出る（有料の講座が残っているとき）`, !hold || await pg.locator('.rm-alert.neg').count() === 1, String(hold));
  await pg.evaluate(() => { const g = window.__game; g.s.cash = 5e7; for (let i = 0; i < 8; i++) g.step(); g.afterChange(); });
  // 求人から
  await go('career-jobs-sre', 700);
  check(`${t} 求人の職業からロードマップへ`, await pg.locator('a:has-text("この職業までのロードマップ")').count() === 1);
  await pg.locator('a:has-text("この職業までのロードマップ")').click(); await pg.waitForTimeout(900);
  check(`${t} 職業を目標にしたルートの比較`, await pg.locator('.rm-route').count() === 6);
  // 目標の変更（記録は消えない）
  const hist0 = await pg.evaluate(() => window.__game.career.road.st.hist.length);
  await pg.locator('.rm-route .btn.block').first().click(); await pg.waitForTimeout(300);
  await pg.locator('.modal .btn.gold:has-text("開始する")').click(); await pg.waitForTimeout(700);
  check(`${t} 目標を変えても記録は残る`, await pg.evaluate(() => window.__game.career.road.st.goal) === 'job:sre' && hist0 === await pg.evaluate(() => window.__game.career.road.st.hist.length));
  // 中止
  await pg.locator('.rm-auto-btns .btn:has-text("中止")').click(); await pg.waitForTimeout(300);
  await pg.locator('.modal .btn.danger:has-text("中止する")').click(); await pg.waitForTimeout(500);
  check(`${t} 中止すると目標がなくなる`, await pg.evaluate(() => window.__game.career.road.st.goal) === null && await pg.locator('.rm-start').count() === 1);
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
