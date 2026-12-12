// v27 銀行のブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_bank.mjs http://localhost:4173/ [/tmp/shots]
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
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/bank_${n}_${W}.png`, fullPage: full }); };
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await closeOverlays();

  for (const [h, sel, n] of [['bank', '.bk-top', 'home'], ['bank-deposit', '.bk-form', 'deposit'], ['bank-loan', '.bk-form', 'loan'], ['bank-score', '.bk-gauge', 'score'], ['bank-banks', '.bk-banks', 'banks'], ['bank-b-teito', '.bk-dl', 'detail'], ['bank-cb', '.panel', 'cb'], ['bank-history', '.panel', 'history'], ['bank-corp', '.panel', 'corp']]) {
    await go(h);
    check(`${t} ${n} が出る`, await pg.locator(sel).count() > 0);
    check(`${t} ${n} は横にはみ出さない`, await noOverflow());
    await shot(n, true);
  }
  // 定期預金を作る
  await go('bank-deposit');
  const cash0 = await pg.evaluate(() => window.__game.s.cash);
  await pg.locator('.bk-form .btn.buy').click(); await pg.waitForTimeout(300);
  check(`${t} 預金の確認画面`, await pg.locator('.modal .bk-confirm').count() === 1);
  check(`${t} 確認画面ではお金が動かない`, cash0 === await pg.evaluate(() => window.__game.s.cash));
  await shot('dep_confirm');
  await pg.locator('.modal .btn.buy').click(); await pg.waitForTimeout(500);
  const d = await pg.evaluate(() => ({ cash: window.__game.s.cash, n: window.__game.s.bank.dep.length }));
  check(`${t} 預けると現金が減り預金ができる`, d.cash === cash0 - 1_000_000 && d.n === 1, JSON.stringify(d));
  check(`${t} 預金の一覧に出る`, await pg.locator('.bk-deps li').count() >= 1);
  // ローンを借りる
  await go('bank-loan');
  await pg.locator('.bk-presets .chip:has-text("上限")').click(); await pg.waitForTimeout(300);
  const q = await pg.locator('.bk-quote').getAttribute('class');
  check(`${t} 審査の見積もりが出る`, !!q);
  if (q?.includes('ok')) {
    await pg.locator('.bk-form .btn.buy').click(); await pg.waitForTimeout(300);
    await shot('loan_confirm');
    await pg.locator('.modal .btn.buy').click(); await pg.waitForTimeout(500);
    check(`${t} 借りるとローンができる`, await pg.evaluate(() => window.__game.s.bank.loans.length) === 1);
  } else check(`${t} 新規ゲームで個人ローンが承認される`, false, await pg.evaluate(() => { const g = window.__game; const q = g.bank.quote({ bank: 'lumina', kind: 'personal', amount: 1e6, months: 60, rtype: 'fixed', method: 'annuity' }); return JSON.stringify({ r: q.reasons, inc: g.bank.income(), emp: g.bank.empType(), score: g.s.bank.credit.score, max: q.max }); }));
  // 時間を進めて利息・返済
  await pg.evaluate(() => { const g = window.__game; for (let i = 0; i < 8 * 25; i++) g.step(); });
  await go('bank-loan'); await go('bank');
  check(`${t} 1か月後もエラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await shot('home_after');
  // ナビ
  await go('market');
  check(`${t} 投資の分類に銀行`, await pg.evaluate(() => [...document.querySelectorAll('a')].some((a) => a.getAttribute('href') === '#bank')));
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n${fails.length} FAIL` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
