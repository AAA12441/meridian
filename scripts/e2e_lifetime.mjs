// v33 人生モード・無限モードのブラウザ確認（320・390・430px・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_lifetime.mjs http://localhost:4173/ [/tmp/shots]
// 実際のユーザーの保存領域には触れない（毎回新しいブラウザ・新しい保存領域で動かす）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H] of [[320, 640], [390, 844], [430, 932], [1280, 900]]) {
  const b = await chromium.launch();
  const mob = W < 700, t = `${W}px`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 2 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const go = async (h, w = 600) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const closeOverlays = async () => { for (let i = 0; i < 6 && await pg.locator('.overlay').count(); i++) { const ru = pg.locator('.modal.rankup .btn.gold'); if (await ru.count()) await ru.click(); else await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/life_${n}_${W}.png`, fullPage: full }); };

  // 開始画面：2つの遊び方
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  check(`${t} 遊び方のカードが2つ`, await pg.locator('.start-pick .mode-card').count() === 2);
  check(`${t} 人生モードの説明文`, await pg.locator('.start-pick .mode-card:has-text("20歳から80歳まで。仕事、資産、人とのつながりに、限られた時間をどう使うか選びます。")').count() === 1);
  check(`${t} 無限モードの説明文`, await pg.locator('.start-pick .mode-card:has-text("今までのMERIDIAN。期間の制限なく、投資や経営を自由に続けられます。")').count() === 1);
  await pg.locator('.start-pick .mode-card:has-text("人生モード")').click(); await pg.waitForTimeout(200);
  check(`${t} 人生モードで目標が選べる`, await pg.locator('.start-pick .goal-chips .chip').count() === 6);
  check(`${t} 開始画面は横にはみ出さない`, await noOverflow());
  await shot('start');
  await pg.click('.start-pick .dq-choice:has-text("100万円")');
  await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(800);
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; });
  await closeOverlays();
  const st = await pg.evaluate(() => { const g = window.__game; return { mode: g.s.mode, age: g.life.age(), cash: g.s.cash }; });
  check(`${t} 人生モードで始まる（20歳）`, st.mode === 'lifetime' && st.age === 20, JSON.stringify(st));
  check(`${t} 日付の横に年齢が出る`, await pg.evaluate(() => [...document.querySelectorAll('.tb-age')].some((e) => e.getBoundingClientRect().width > 0 && e.textContent.includes('20歳'))));

  // ホーム
  await go('');
  check(`${t} ホームに人生のカード`, await pg.locator('.life-card').count() === 1);
  check(`${t} ホームは横にはみ出さない`, await noOverflow());
  await shot('home');

  // 人生の画面
  for (const [h, n] of [['life', 'overview'], ['life-goal', 'goal'], ['life-money', 'money'], ['life-time', 'time'], ['life-people', 'people'], ['life-timeline', 'timeline']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator('.life-app').count() === 1);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // 顔のピクセル画（32〜40px）
  await go('life-people');
  const face = await pg.evaluate(() => { const e = document.querySelector('.life-people svg'); if (!e) return 0; return e.getBoundingClientRect().width; });
  check(`${t} 顔は32〜40px`, face >= 32 && face <= 40, String(face));

  // 時間配分：方針を変える
  await go('life-time');
  const pol = pg.locator('.life-app button:has-text("交流重視")').first();
  if (await pol.count()) { await pol.click(); await pg.waitForTimeout(200); await pg.locator('.life-app button:has-text("この方針にする")').click(); await pg.waitForTimeout(300); }
  check(`${t} 方針を交流重視に`, await pg.evaluate(() => window.__game.s.lt.alloc.policy) === 'social');

  // 早送り：翌月まで
  await go('life');
  const d0 = await pg.evaluate(() => window.__game.day);
  await pg.locator('.life-skip button').first().click();
  await pg.waitForFunction((d) => window.__game.day > d && document.querySelectorAll('.life-skip').length > 0, d0, { timeout: 60000 }).catch(() => {});
  await pg.waitForTimeout(500);
  const mon = await pg.evaluate(() => { const g = window.__game; return { day: g.day, months: g.s.lt.months, last: g.s.ledger.slice(-40).filter((x) => x.cat === 'living').length }; });
  check(`${t} 翌月まで進み、生活費を月に1回払う`, mon.day % 20 >= 0 && mon.months >= 1 && mon.last >= 1, JSON.stringify(mon));
  await closeOverlays();

  // 80歳まで（試験用に開始日を前へずらす合成の状態）
  await pg.evaluate(() => { const g = window.__game; g.decisionsOn = false; g.s.lt.day0 = g.day - 14400 + 3; g.s.lt.last = g.day; for (let i = 0; i < 8 * 5; i++) g.step(); });
  await pg.waitForTimeout(800);
  const fin = await pg.evaluate(() => { const g = window.__game; return { done: !!g.s.lt.done, frozen: g.frozen(), day: g.day }; });
  check(`${t} 80歳で完結し、読み取り専用になる`, fin.done && fin.frozen, JSON.stringify(fin));
  const day1 = await pg.evaluate(() => { const g = window.__game; g.step(); g.step(); return g.day; });
  check(`${t} 完結後は時間が進まない`, day1 === fin.day);
  const buy = await pg.evaluate(() => { const g = window.__game; const c = g.s.companies[0]; const r = g.marketOrder ? g.marketOrder(c.id, 'buy', 100) : null; return r && r.ok; });
  check(`${t} 完結後は売買できない`, !buy);
  await closeOverlays();
  await go('life-result', 900);
  check(`${t} 結果の画面`, await pg.locator('.life-result').count() === 1);
  check(`${t} 結果は横にはみ出さない`, await noOverflow());
  await shot('result', true);
  await go('stocks', 600);
  check(`${t} 完結後のほかの画面は閲覧専用の案内`, await pg.locator('.life-frozen-note').count() >= 1);

  // 別の空き枠で無限モードを続ける
  await go('life-result', 700);
  await pg.locator('button:has-text("別の空き枠で無限モードを続ける")').click(); await pg.waitForTimeout(800);
  await shot('carry');
  const nw0 = await pg.evaluate(() => window.__game.totalAssets());
  const btn = pg.locator('button:has-text("に写して続ける")').first();
  check(`${t} 空き枠の候補が出る`, await btn.count() === 1);
  if (await btn.count()) {
    await btn.click(); await pg.waitForTimeout(1500);
    const cp = await pg.evaluate(() => { const g = window.__game; return { mode: g.s.mode, frozen: g.frozen(), nw: g.totalAssets(), carried: !!g.s.lt?.carried }; });
    check(`${t} 写しは無限モードで純資産が同じ`, cp.mode === 'endless' && !cp.frozen && Math.abs(cp.nw - nw0) <= 1 && cp.carried, JSON.stringify(cp));
    const metas = await pg.evaluate(async () => { const r = []; for (const k of ['main', 'main2']) r.push(!!localStorage.getItem('kabu-casino:' + k) || !!localStorage.getItem(k)); return r; });
    check(`${t} 元の人生のセーブは残る`, metas[0] !== false, JSON.stringify(metas));
    await go('', 500);
    check(`${t} 無限モードのホームに人生のカードは出ない`, await pg.locator('.life-card').count() === 0);
  }
  await go('settings', 700);
  const labels = await pg.locator('.slot-mode').allTextContents();
  check(`${t} 枠に遊び方が出る`, labels.some((x) => x.includes('人生') && x.includes('完結')) && labels.some((x) => x.includes('無限')), JSON.stringify(labels));
  await shot('slots', true);

  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}

// 無限モードで始めると人生の画面は出ない
{
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  const pg = await c.newPage();
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.locator('.start-pick .mode-card:has-text("無限モード")').click();
  await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(800);
  const s = await pg.evaluate(() => ({ mode: window.__game.s.mode ?? 'endless', lt: !!window.__game.s.lt }));
  check('無限モードで始まる（人生の状態なし）', s.mode === 'endless' && !s.lt, JSON.stringify(s));
  check('無限モードでは年齢を出さない', await pg.locator('.tb-age').count() === 0);
  await b.close();
}

console.log(fails.length ? `\n${fails.length} FAIL: ${fails.join(', ')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
