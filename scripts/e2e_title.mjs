// タイトル画面（初回のサウンド確認・メニュー）のブラウザ確認：画面サイズ・テーマ・文字のコントラスト・スクロール
// 使い方: npx vite preview --port 4173 & node scripts/e2e_title.mjs http://localhost:4173/ [画像の出力先]
// 各ケースは新しいブラウザコンテキスト（＝クリーンな初回起動）で試す。利用者の保存データには触れない。
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, webkit } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.argv[3] ?? '';
if (OUT) mkdirSync(OUT, { recursive: true });
const fails = [];
const rows = [];
const check = (n, ok, info = '') => { if (!ok) { console.log('FAIL ' + n, info); fails.push(n); } return ok; };

const SIZES = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [568, 320], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1920, 1080], [2560, 1440]];
// テーマ：light（標準）・dark・auto（端末がダーク／ライト）
const THEMES = [['light', 'light'], ['dark', 'dark'], ['auto', 'dark'], ['auto', 'light']];

// ページ内で測る：タイトルの高さ・ボタンの位置・文字のコントラスト（実効背景色＝パネルを背景のいちばん明るい色に重ねた色）
const MEASURE = () => {
  const ts = document.querySelector('.title-screen');
  if (!ts) return null;
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // 背景のグラデーションのいちばん明るい色（#18202c）。明るい文字には最悪の条件
  const base = { r: 0x18, g: 0x20, b: 0x2c, a: 1 };
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e && e !== ts; e = e.parentElement) {
      const cs = getComputedStyle(e); let c = cs.backgroundColor;
      // グラデーションの背景（押せるボタンのホバーなど）は最初の色で測る
      if ((!c || c.startsWith('rgba(0, 0, 0, 0)') || c === 'transparent') && /rgba?\(/.test(cs.backgroundImage)) c = cs.backgroundImage.match(/rgba?\([^)]*\)/)[0];
      if (c && !c.startsWith('rgba(0, 0, 0, 0)') && c !== 'transparent') stack.push(parse(c));
    }
    let bg = base; for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg); return bg;
  };
  const texts = [];
  for (const el of ts.querySelectorAll('p, label, h1, button')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    const fg = over(parse(cs.color), bgOf(el));
    const fs = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const need = fs >= 24 || (bold && fs >= 18.66) ? 3 : 4.5;
    texts.push({ text: el.textContent.trim().slice(0, 24), ratio: +ratio(fg, bgOf(el)).toFixed(2), need, opacity: +cs.opacity });
  }
  const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
  return {
    clientH: ts.clientHeight, scrollH: ts.scrollHeight, vh: innerHeight, vw: innerWidth,
    docW: document.documentElement.scrollWidth,
    buttons: [...ts.querySelectorAll('button')].map((b) => ({ text: b.textContent.trim(), ...r(b) })),
    toggle: ts.querySelector('input[role=switch]') ? r(ts.querySelector('input[role=switch]')) : null,
    label: ts.querySelector('label') ? r(ts.querySelector('label')) : null,
    logo: r(ts.querySelector('.ts-logo')),
    texts,
  };
};

async function open(browser, w, h, theme, scheme) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: w < 1000, isMobile: browser.browserType().name() === 'chromium' && w < 1000 });
  await ctx.addInitScript(`if (!sessionStorage.getItem('__t')) { sessionStorage.setItem('__t', '1'); localStorage.setItem('kabu-casino:settings', JSON.stringify({ theme: ${JSON.stringify(theme)} })); }`);
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto(BASE + '?debug');
  await pg.waitForSelector('.title-screen .ts-panel', { timeout: 30_000 });
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(150);
  return { ctx, pg, errs };
}

// 画面内に全体が入っている（上端0以上・下端が表示の高さ以下）
const inView = (r, vh, vw) => r && r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw;

for (const [bname, btype] of [['chromium', chromium], ['webkit', webkit]]) {
  let browser;
  try { browser = await btype.launch(); } catch (e) { console.log(`SKIP ${bname}：起動できない（${String(e).split('\n')[0]}）`); continue; }
  for (const [w, h] of SIZES) {
    for (const [theme, scheme] of (bname === 'chromium' ? THEMES : [['light', 'light']])) {
      const tag = `${bname} ${w}×${h} ${theme}${theme === 'auto' ? '/' + scheme : ''}`;
      const { ctx, pg, errs } = await open(browser, w, h, theme, scheme);
      // 1) 初回のサウンド確認
      let m = await pg.evaluate(MEASURE);
      const short = h <= 568 || (h <= 640 && w <= 360); // とても低い画面ではスクロールで届けばよい
      for (const b of m.buttons) check(`${tag} 音声確認：「${b.text}」が初期表示内`, short ? true : inView(b, m.vh, m.vw), JSON.stringify(b));
      for (const t of m.texts) check(`${tag} 音声確認：「${t.text}」のコントラスト ${t.ratio}`, t.ratio >= t.need, `必要 ${t.need}`);
      check(`${tag} 音声確認：横にはみ出さない`, m.docW <= m.vw, `${m.docW}>${m.vw}`);
      const ask = m;
      if (OUT && bname === 'chromium' && theme === 'light') await pg.screenshot({ path: `${OUT}/ask_${w}x${h}.png` });
      // 最後のボタンまでスクロールして押せる（低い画面）
      // キーボード：Tab を押してもフォーカスが背後のページへ抜けない
      for (let i = 0; i < 6; i++) await pg.keyboard.press('Tab');
      const focusIn = await pg.evaluate(() => { const a = document.activeElement; return !a || a === document.body || !!a.closest('.title-screen'); });
      check(`${tag} 音声確認：フォーカスが背後へ抜けない`, focusIn, await pg.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
      const last = pg.locator('.title-screen .ts-panel button').last();
      await last.scrollIntoViewIfNeeded();
      const okTop = await last.evaluate((el) => { const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; return el.contains(document.elementFromPoint(x, y)); });
      check(`${tag} 音声確認：最後のボタンにクリックが届く`, okTop);
      // 2) サウンドをオンにしてメニューへ
      try { await pg.locator('.title-screen .ts-panel button').first().click({ timeout: 3000 }); }
      catch { check(`${tag} 音声確認：「サウンドをオンにして始める」を押せる`, false); await ctx.close(); continue; }
      await pg.waitForSelector('.title-screen input[role=switch]');
      await pg.evaluate(() => document.querySelector('.title-screen').scrollTop = 0);
      await pg.waitForTimeout(450);
      m = await pg.evaluate(MEASURE);
      if (!short) {
        for (const b of m.buttons) check(`${tag} メニュー：「${b.text}」が初期表示内`, inView(b, m.vh, m.vw), JSON.stringify(b));
        check(`${tag} メニュー：チェック欄が初期表示内`, inView(m.toggle, m.vh, m.vw) && inView(m.label, m.vh, m.vw), JSON.stringify(m.label));
      }
      for (const t of m.texts) check(`${tag} メニュー：「${t.text}」のコントラスト ${t.ratio}`, t.ratio >= t.need, `必要 ${t.need}`);
      check(`${tag} メニュー：ロゴの上端が見切れない`, m.logo.top >= 0, JSON.stringify(m.logo));
      if (OUT && bname === 'chromium' && theme === 'light') await pg.screenshot({ path: `${OUT}/menu_${w}x${h}.png` });
      // 背後のホームが動かない：タイトルの上でホイール・スクロールしても window はスクロールしない
      const y0 = await pg.evaluate(() => scrollY);
      await pg.mouse.move(w / 2, h / 2); await pg.mouse.wheel(0, 2000); await pg.waitForTimeout(250);
      const y1 = await pg.evaluate(() => scrollY);
      check(`${tag} メニュー：背後のページがスクロールしない`, y0 === y1, `${y0}→${y1}`);
      // チェック欄まで届いて切り替えられる
      const sw = pg.locator('.title-screen input[role=switch]');
      await sw.scrollIntoViewIfNeeded();
      const before = await sw.isChecked();
      try { await sw.click({ timeout: 3000 }); } catch { /* 届かない */ }
      const after = await sw.isChecked();
      await pg.waitForTimeout(250); // 音響設定の保存は150ms後
      const saved = await pg.evaluate(() => JSON.parse(localStorage.getItem('meridian.audio') || '{}').titleScreen);
      check(`${tag} メニュー：チェック欄を切り替えられる`, before !== after && saved === !after, `${before}→${after} 保存 ${saved}`);
      check(`${tag} エラーなし`, errs.length === 0, errs.join(' | '));
      rows.push({ tag, ask: { clientH: ask.clientH, scrollH: ask.scrollH, btnBottom: Math.max(...ask.buttons.map((b) => b.bottom)) }, menu: { clientH: m.clientH, scrollH: m.scrollH, labelBottom: m.label?.bottom }, minContrast: Math.min(...ask.texts.map((t) => t.ratio), ...m.texts.map((t) => t.ratio)) });
      await ctx.close();
    }
  }
  // 375×667 → 844×390 → 375×667 の往復（同じページで画面を回す）
  const { ctx, pg, errs } = await open(browser, 375, 667, 'light', 'light');
  for (const [w, h] of [[844, 390], [375, 667], [844, 390]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(200);
    const m = await pg.evaluate(MEASURE);
    for (const b of m.buttons) check(`${bname} 回転後 ${w}×${h}：「${b.text}」が表示内`, inView(b, m.vh, m.vw), JSON.stringify(b));
  }
  check(`${bname} 回転：エラーなし`, errs.length === 0, errs.join(' | '));
  await ctx.close();
  await browser.close();
}
if (OUT) writeFileSync(`${OUT}/title_metrics.json`, JSON.stringify(rows, null, 1));
for (const r of rows.filter((r) => /844×390 light|375×667 light/.test(r.tag))) console.log(r.tag, JSON.stringify(r));
console.log(`${rows.length}ケース`);
console.log(fails.length ? `FAIL ${fails.length}件` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
