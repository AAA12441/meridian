// 使い方: npx vite preview --port 4173 & （改善前のビルドを 4180 で配信）; node scripts/ux_measure.mjs 393 852
// 出力は /tmp/ux_measure_<幅>.json
// 改善前後で「目的の機能に着くまでのタップ数・画面遷移数・スクロール量」を測る（iPhone 15 相当 393×852）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [OLD, NEW] = ['http://localhost:4180/', 'http://localhost:4173/'];
const W = +(process.argv[2] ?? 393), H = +(process.argv[3] ?? 852);
const bn = (t) => ({ c: `.bottom-nav a:has-text("${t}")` });
const pill = (t) => ({ c: `.sub-nav a:has-text("${t}")` });
const tile = (t) => ({ c: `main .tile:has(.tile-lbl:text-is("${t}"))` });
const cell = (t) => ({ c: `main .fcell:has(.fcell-lbl:text-is("${t}"))` });
const tab = (t) => ({ c: `main a:text-is("${t}"), main button:text-is("${t}")` });
const srch = (q, hit) => [{ c: '.tb-search' }, { type: q }, { c: `.gs-hit:has-text("${hit}")` }];
const T = [
  ['保有資産の確認', '/portfolio', [bn('投資'), pill('保有資産')], [cell('保有資産')], '（ホームのショートカット）'],
  ['銀行を開く', '/bank', [bn('投資'), pill('銀行')], [cell('銀行')], '（ホームのショートカット）'],
  ['信用スコアを見る', '/bank/score', [bn('投資'), pill('銀行'), tab('信用スコア')], [...srch('信用', '信用スコア')], '（検索）'],
  ['積立を設定する', '/funds/plans', [bn('投資'), pill('積立投資')], [cell('積立投資')], '（ホームのショートカット）'],
  ['銘柄を探して買う', '/stocks/search', [bn('投資'), tile('銘柄検索')], [bn('投資'), cell('銘柄検索')], ''],
  ['国債・金', '/bonds', [bn('投資'), pill('国債・金')], [bn('投資'), cell('国債・金')], ''],
  ['会社経営', '/firm', [bn('ビジネス')], [cell('会社経営')], '（ホームのショートカット）'],
  ['会社を設立', '/firm/new', [bn('ビジネス'), pill('新規起業')], [bn('仕事'), cell('会社を設立')], ''],
  ['個人事業', '/solo', [bn('ビジネス'), pill('個人事業')], [bn('仕事'), cell('個人事業')], ''],
  ['仕事・キャリア', '/career', [bn('その他'), tile('仕事・キャリア')], [cell('仕事・キャリア')], '（ホームのショートカット）'],
  ['求人を探す', '/career/jobs', [bn('その他'), tile('求人検索')], [bn('仕事'), cell('求人検索')], ''],
  ['講座一覧', '/learn/courses', [bn('その他'), tile('講座一覧')], [bn('仕事'), cell('講座一覧')], ''],
  ['資格試験', '/learn/certs', [bn('その他'), tile('資格試験')], [bn('仕事'), cell('資格試験')], ''],
  ['世界経済', '/world', [bn('世界')], [bn('世界'), cell('世界経済')], ''],
  ['為替', '/world/fx', [bn('世界'), pill('為替')], [bn('世界'), cell('為替')], ''],
  ['経済ニュース', '/news', [bn('世界'), pill('経済ニュース')], [cell('経済ニュース')], '（ホームのショートカット）'],
  ['経済カレンダー', '/calendar', [bn('世界'), pill('経済カレンダー')], [bn('世界'), cell('経済カレンダー')], ''],
  ['アドバイザー', '/advisor', [pill('アドバイザー')], [cell('アドバイザー')], '（ホームのショートカット）'],
  ['宝くじ', '/lottery', [bn('その他'), tile('宝くじ')], [bn('メニュー'), cell('宝くじ')], ''],
  ['設定', '/settings', [bn('その他'), tile('設定・セーブデータ')], [bn('メニュー'), cell('設定・セーブデータ')], ''],
  ['機能を検索（「配当」）', '/dividend', [bn('その他'), { c: '.more-search input', fill: '配当' }, tile('配当金管理')], [...srch('配当', '配当金管理')], ''],
];
async function setup(b, url) {
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ speed:0, realNotice:true, pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  const pg = await c.newPage();
  await pg.goto(url); await pg.waitForTimeout(1500);
  return { c, pg };
}
async function run(pg, base, steps) {
  // 毎回読み込み直す（前回の画面の続きから開く動作の影響をなくし、ホームの最初の状態から測る）
  await pg.goto(base + '#home'); await pg.reload(); await pg.waitForTimeout(1300);
  await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(100);
  let taps = 0, screens = 0, vs = 0, hs = 0, typed = 0;
  for (const st of steps) {
    if (st.type !== undefined) { await pg.keyboard.type(st.type); typed += st.type.length; await pg.waitForTimeout(350); continue; }
    const el = pg.locator(st.c).first();
    await el.waitFor({ state: 'attached', timeout: 4000 });
    // 画面外なら見えるまでスクロールし、その量を数える
    const info = await el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const bottom = Math.min(...[...document.querySelectorAll('.bottom-nav, .sub-nav')].map((x) => x.getBoundingClientRect().top).filter((y) => y > 0), innerHeight);
      const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      let h = 0; let p = e.parentElement;
      while (p) { const cs = getComputedStyle(p); if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth) { const pr = p.getBoundingClientRect(); if (r.right > pr.right) h = r.right - pr.right + 8; else if (r.left < pr.left) h = pr.left - r.left + 8; break; } p = p.parentElement; }
      let fixed = false; for (let q = e; q; q = q.parentElement) if (getComputedStyle(q).position === 'fixed' || getComputedStyle(q).position === 'sticky') { fixed = true; break; }
      let v = 0; if (fixed) v = 0; else if (r.bottom > bottom) v = r.bottom - bottom + 8; else if (r.top < top) v = top - r.top + 8;
      return { v, h };
    });
    vs += info.v; hs += info.h;
    await el.scrollIntoViewIfNeeded();
    const h0 = await pg.evaluate(() => location.hash);
    if (st.fill !== undefined) { await el.click(); await el.fill(st.fill); taps++; typed += st.fill.length; await pg.waitForTimeout(350); continue; }
    await el.click(); taps++;
    await pg.waitForTimeout(450);
    if (await pg.evaluate(() => location.hash) !== h0) screens++;
  }
  const path = await pg.evaluate(() => location.hash);
  return { taps, screens, vs: Math.round(vs), hs: Math.round(hs), typed, path };
}
const b = await chromium.launch();
const A = await setup(b, OLD), B = await setup(b, NEW);
const rows = [];
for (const [name, target, before, after, note] of T) {
  let r0, r1;
  try { r0 = await run(A.pg, OLD, before); } catch (e) { r0 = { err: String(e).slice(0, 80) }; }
  try { r1 = await run(B.pg, NEW, after); } catch (e) { r1 = { err: String(e).slice(0, 80) }; }
  const want = target === '/settings' ? '#options' : '#' + target.replace(/^\//, '').replace(/\//g, '-');
  rows.push({ name, note, before: r0, after: r1, okB: r0.path === want, okA: r1.path === want });
  console.log(name, JSON.stringify(r0), JSON.stringify(r1), r0.path === want, r1.path === want);
}
const sum = (k, w) => rows.reduce((a, r) => a + (r[w][k] ?? 0), 0);
console.log('TOTAL taps', sum('taps', 'before'), '→', sum('taps', 'after'), ' vscroll', sum('vs', 'before'), '→', sum('vs', 'after'), ' hscroll', sum('hs', 'before'), '→', sum('hs', 'after'));
(await import('node:fs')).writeFileSync(`/tmp/ux_measure_${W}.json`, JSON.stringify(rows, null, 1));
await b.close();
