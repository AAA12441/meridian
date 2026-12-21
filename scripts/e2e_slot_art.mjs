// v43.1：スロットの空白表示のブラウザ確認（全8機種とカジノロビー）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_slot_art.mjs http://localhost:4173/ [画像の出力先]
// ・絵柄の画像がすべて読み込めている（幅0の画像＝読み込みの失敗による空白がない）
// ・絵のないマスはクラシックの「空白」(X) だけで、その印（線と◇）が見える大きさ・濃さで描かれている
// ・数回まわした後も同じ。読み込みに失敗させた絵柄は、空白にならずに従来の図（SVG）に切り替わる
// ・ロビー：8機種の筐体の窓に絵柄が入り、看板に機種名。テーブルゲームの印が6つ
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = process.argv[3] ?? '';
if (OUT) mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (n, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${info ? ` ${info}` : ''}`); if (!ok) fails.push(n); return ok; };

const VIDEO = ['golden', 'cyber', 'galaxy', 'dragon', 'wallst'];
const CLASSIC = ['classic7', 'fruit', 'goldrush'];

// 画面のリールの各マスを調べる：画像の読み込み・空白の印・中身のないマス
const scan = (p, cell) => p.evaluate((cell) => {
  const out = { cells: 0, img: 0, broken: [], blank: 0, blankFaint: 0, empty: 0, svg: 0 };
  for (const c of document.querySelectorAll(cell)) {
    const r = c.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    out.cells++;
    const im = c.querySelector('.symbol-img img');
    if (im) {
      out.img++;
      if (!(im.complete && im.naturalWidth > 0)) out.broken.push(c.querySelector('.symbol-img')?.dataset.art);
      continue;
    }
    const svg = c.querySelector('svg.symbol');
    if (!svg) { out.empty++; continue; }
    if (svg.dataset.sym === 'X') {
      out.blank++;
      const col = getComputedStyle(svg).color.match(/[\d.]+/g).map(Number);
      const mark = svg.querySelector('.cs-blank-mark')?.getBoundingClientRect();
      if ((col[3] ?? 1) < 0.25 || !mark || mark.width < r.width * 0.35) out.blankFaint++;
    } else out.svg++;
  }
  return out;
}, cell);

const b = await chromium.launch();
try {
  for (const [W, H] of [[390, 844], [1366, 900]]) {
    const c = await b.newContext({ viewport: { width: W, height: H } });
    await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
    await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ theme: 'light', speed: 0, realNotice: true, reduceMotion: true, pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
    const p = await c.newPage();
    const errs = [];
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}?debug`);
    await p.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
    const go = async (r) => { await p.evaluate((r) => { location.hash = r.slice(1).replace(/\//g, '-'); }, r); await p.waitForTimeout(900); };
    const t = `${W}px`;

    // ロビー
    await go('/casino');
    await p.evaluate(async () => { for (const im of document.querySelectorAll('.lb-grid img')) { im.loading = 'eager'; if (!im.complete) await new Promise((r) => { im.onload = im.onerror = r; }); } });
    const lb = await p.evaluate(() => {
      const cabs = [...document.querySelectorAll('.lb-cab')].map((el) => {
        const im = el.querySelector('.lb-cab-img');
        const wins = [...el.querySelectorAll('.lb-cab-win')];
        return {
          id: el.dataset.cab, ok: !!im && im.complete && im.naturalWidth > 0,
          wins: wins.length, filled: wins.every((w) => w.querySelector('.symbol') && w.getBoundingClientRect().height > 4),
          syms: wins.reduce((n, w) => n + w.querySelectorAll('.symbol').length, 0),
          marq: el.querySelector('.lb-cab-marq span')?.textContent ?? null,
          symImgs: [...el.querySelectorAll('.symbol-img img')].every((i) => i.complete && i.naturalWidth > 0),
        };
      });
      const icos = [...document.querySelectorAll('.lb-ico')].map((i) => i.complete && i.naturalWidth > 0);
      return { cabs, icos };
    });
    check(`${t} ロビー：8機種の筐体`, lb.cabs.length === 8 && lb.cabs.every((x) => x.ok), JSON.stringify(lb.cabs.map((x) => x.id)));
    check(`${t} ロビー：筐体の窓がすべて絵柄で埋まる（各3つ）`, lb.cabs.every((x) => x.filled && x.syms === 3 && x.symImgs));
    check(`${t} ロビー：看板のある筐体に機種名`, lb.cabs.filter((x) => x.marq !== null).every((x) => x.marq.length > 0) && lb.cabs.filter((x) => x.marq).length === 4);
    check(`${t} ロビー：テーブルゲームの印が6つ読み込み済み`, lb.icos.length === 6 && lb.icos.every(Boolean));
    if (OUT) await p.screenshot({ path: `${OUT}/lobby_${W}.png`, fullPage: true });

    // 各機種
    for (const id of [...VIDEO, ...CLASSIC]) {
      const video = VIDEO.includes(id);
      await go(video ? `/casino/slots/${id}` : `/casino/classic/${id}`);
      const cell = video ? '.reel-cell' : '.cm-cell';
      let worst = null;
      for (let k = 0; k < 4; k++) {
        if (k > 0) {
          await p.evaluate(() => { window.__game.s.cash = Math.max(window.__game.s.cash, 1e6); });
          await p.click(video ? '.spin-btn' : '.cm-spin');
          await p.waitForTimeout(300);
          if (video && await p.locator('.spin-btn').count()) await p.click('.spin-btn').catch(() => {}); // 停止までスキップ
          await p.waitForFunction((v) => !document.querySelector(v ? '.reel-strip.spinning' : '.cm-spin[disabled]'), video, { timeout: 15000 }).catch(() => {});
          await p.waitForTimeout(2600);
        }
        const r = await scan(p, cell);
        if (!worst || r.broken.length + r.empty + r.blankFaint > worst.broken.length + worst.empty + worst.blankFaint) worst = r;
        if (k === 0 && OUT) await p.locator(video ? '.reels' : '.cm-reels').first().screenshot({ path: `${OUT}/${id}_${W}.png` }).catch(() => {});
      }
      check(`${t} ${id}：画像の読み込み失敗による空白なし`, worst.broken.length === 0 && worst.empty === 0, JSON.stringify(worst));
      if (video) check(`${t} ${id}：全マスが絵柄の画像`, worst.img === worst.cells && worst.cells > 0, `${worst.img}/${worst.cells}`);
      else check(`${t} ${id}：絵のないマスは「空白」だけで、印が見える`, worst.img + worst.blank === worst.cells && worst.blankFaint === 0, JSON.stringify(worst));
    }

    // 読み込みに失敗させる → 空白にならず従来の図に
    await go('/casino/slots/golden');
    const before = await p.evaluate(() => document.querySelectorAll('.reel-cell svg.symbol').length);
    const target = await p.evaluate(() => {
      const el = document.querySelector('.reel-cell .symbol-img[data-art$="_A"], .reel-cell .symbol-img[data-art$="_K"], .reel-cell .symbol-img');
      const name = el.dataset.art;
      el.querySelector('img').src = 'data:image/webp;base64,AAAA';
      return name;
    });
    await p.waitForTimeout(500);
    const after = await p.evaluate((n) => ({ left: document.querySelectorAll(`.reel-cell .symbol-img[data-art="${n}"]`).length, svg: document.querySelectorAll('.reel-cell svg.symbol').length }), target);
    const sc = await scan(p, '.reel-cell');
    check(`${t} 読み込みに失敗した絵柄（${target}）は従来の図に切り替わり、空白のマスが出ない`, after.left === 0 && after.svg > before && sc.empty === 0 && sc.broken.length === 0, JSON.stringify({ before, after, sc }));
    await go('/casino/classic/classic7');
    const tc = await p.evaluate(() => { const el = document.querySelector('.cm-cell .symbol-img'); const n = el.dataset.art; el.querySelector('img').src = 'data:image/webp;base64,AAAA'; return n; });
    await p.waitForTimeout(500);
    const sc2 = await scan(p, '.cm-cell');
    const left2 = await p.evaluate((n) => document.querySelectorAll(`.cm-cell .symbol-img[data-art="${n}"]`).length, tc);
    check(`${t} クラシック：読み込みに失敗した絵柄（${tc}）も従来の図に`, left2 === 0 && sc2.empty === 0 && sc2.broken.length === 0, JSON.stringify(sc2));

    check(`${t} コンソールのエラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
    await c.close();
  }
} finally {
  await b.close();
}
console.log(fails.length ? `\n${fails.length} 件の失敗` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
