// v31 ライバル・資産家ランキング・人間関係のブラウザ確認（iPhone幅・パソコン幅、ライト・ダーク）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_rivals.mjs http://localhost:4173/ [/tmp/shots]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H, theme] of [[390, 844, 'light'], [1280, 900, 'dark'], [360, 740, 'dark']]) {
  const b = await chromium.launch();
  const mob = W < 700, t = `${W}px/${theme}`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ theme: '${theme}', pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 600) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/rv_${n}_${W}_${theme}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("100万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();
  check(`${t} 新しいゲームではライバルが有効`, await pg.evaluate(() => window.__game.rivals.st.on && window.__game.rivals.st.list.length >= 30));
  check(`${t} ダーク/ライトの設定が効く`, await pg.evaluate(() => document.documentElement.dataset.theme) === theme);
  // 1か月進めて、順位と推移を作る
  await pg.evaluate(() => { const g = window.__game; for (let i = 0; i < 8 * 25; i++) g.step(); });
  await go('', 800);
  check(`${t} ホームに資産家ランキングのカード`, await pg.locator('.rv-home-rank').count() === 1);
  await shot('home', true);

  for (const [h, sel, n] of [['rivals', '.rv-rank-li', 'rank'], ['rivals-near', '.rv-row', 'near'], ['rivals-list', '.rv-card', 'list'], ['rivals-rel', '.panel', 'rel'], ['rivals-news', '.panel', 'news'], ['rivals-chart', '.panel', 'chart'], ['rivals-duel', '.panel', 'duel'], ['rivals-retired', '.panel', 'retired'], ['rivals-fallen', '.panel', 'fallen'], ['rivals-mine', '.panel', 'mine'], ['rivals-settings', '.panel', 'settings']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // ランキング：自分の行が強調され、並べ替えが効く
  await go('rivals');
  check(`${t} 自分の行が強調される`, await pg.locator('.rv-rank-li.me').count() >= 1);
  const firstByNw = await pg.locator('.rv-list .rv-rank-li').first().innerText();
  const sel = pg.locator('.rv-filters select');
  const opts = await sel.locator('option').count();
  check(`${t} 並べ替えは9種類`, opts === 9, String(opts));
  for (let i = 1; i < opts; i++) { await sel.selectOption({ index: i }); await pg.waitForTimeout(150); check(`${t} 並べ替え${i}で一覧が出る`, await pg.locator('.rv-list .rv-rank-li').count() > 0); }
  await sel.selectOption({ index: 0 }); await pg.waitForTimeout(150);
  check(`${t} 純資産順に戻せる`, (await pg.locator('.rv-list .rv-rank-li').first().innerText()) === firstByNw);
  await pg.locator('.rv-filters .seg button:has-text("海外")').click(); await pg.waitForTimeout(200);
  check(`${t} 海外の絞り込み`, await pg.locator('.rv-list .rv-rank-li').count() > 0);
  // 人物の画面と交流（面会）
  await go('rivals-list');
  await pg.locator('.rv-card').first().click(); await pg.waitForTimeout(600);
  check(`${t} 人物の画面`, await pg.locator('.rv-head').count() === 1);
  check(`${t} 人物の画面は横にはみ出さない`, await noOverflow());
  check(`${t} 交流のボタンが13種`, await pg.locator('.rv-act').count() === 13);
  await shot('detail', true);
  const rid = await pg.evaluate(() => location.hash.split('-')[2]);
  const n0 = await pg.evaluate((id) => window.__game.rivals.rival(id).rel.n, rid);
  const meet = pg.locator('[aria-describedby="rv-act-meet"]');
  if (await meet.isEnabled()) { await meet.click(); await pg.waitForTimeout(400); check(`${t} 面会の結果が出る`, await pg.locator('.rv-say').count() === 1); }
  const n1 = await pg.evaluate((id) => window.__game.rivals.rival(id).rel.n, rid);
  check(`${t} 面会で交流の回数が増える`, n1 === n0 + 1, `${n0}→${n1}`);
  // 食事は現金と取引履歴が同じ額だけ動く
  const before = await pg.evaluate(() => ({ cash: window.__game.s.cash, id: window.__game.s.ledger?.[0]?.id ?? -1 }));
  const din = pg.locator('[aria-describedby="rv-act-dinner"]');
  if (await din.isEnabled()) {
    await din.click(); await pg.waitForTimeout(400);
    const after = await pg.evaluate((id0) => { const g = window.__game; const ls = (g.s.ledger ?? []).filter((x) => x.id > id0); return { cash: g.s.cash, ls }; }, before.id);
    const sum = after.ls.reduce((a, x) => a + x.amount, 0);
    check(`${t} 食事の費用が取引履歴に記録される`, after.ls.length >= 1 && after.ls.every((x) => x.cat === 'rival') && Math.abs(after.cash - before.cash - sum) < 1, JSON.stringify(after.ls));
  }
  // 対決の申し込み画面（モーダル）
  const duel = pg.locator('[aria-describedby="rv-act-duel"]');
  if (await duel.isEnabled()) { await duel.click(); await pg.waitForTimeout(300); check(`${t} 対決の申し込み画面`, await pg.locator('.modal select').count() === 2); await shot('duelmodal'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); }
  // 再読み込みで残る（自動保存を待つ）
  await pg.locator('.rv-head .rv-watch').click(); await pg.waitForTimeout(200);
  const snap = await pg.evaluate((id) => { const g = window.__game; return { n: g.rivals.rival(id).rel.n, watch: g.rivals.st.watch.includes(id), tick: g.s.tick }; }, rid);
  await pg.waitForTimeout(16_500);
  await pg.reload(); await pg.waitForFunction(() => window.__ready, null, { timeout: 30_000 }); await pg.waitForTimeout(500);
  const back = await pg.evaluate((id) => { const g = window.__game; const r = g.rivals.rival(id); return { n: r?.rel.n, watch: g.rivals.st.watch.includes(id), tick: g.s.tick }; }, rid);
  check(`${t} 再読み込みで関係と注目の人物が残る`, back.n === snap.n && back.watch === snap.watch && back.tick === snap.tick, JSON.stringify({ snap, back }));
  check(`${t} 再読み込み後も人物の画面が出る`, await pg.locator('.rv-head').count() === 1);
  check(`${t} 画面のエラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length}件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
