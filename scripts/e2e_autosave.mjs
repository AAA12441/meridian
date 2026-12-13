// v30.1.1 オートセーブのブラウザ確認（iPhone の Safari に近い localStorage の上限で、時間を進めて自動保存→再読み込み）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_autosave.mjs http://localhost:4173/
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };
// Safari の localStorage は1サイトあたり約5MB（UTF-16 で約250万文字）。それを超える書き込みは QuotaExceededError
const CAP = 2_500_000;
const quota = `(() => {
  const CAP = ${CAP};
  const used = (s) => { let n = 0; for (let i = 0; i < s.length; i++) { const k = s.key(i); n += k.length + (s.getItem(k) || '').length; } return n; };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    const old = this.getItem(k);
    if (used(this) - (old ? k.length + old.length : 0) + k.length + String(v).length > CAP) throw new DOMException('quota', 'QuotaExceededError');
    return set.call(this, k, v);
  };
})()`;

// claude.ai のアーティファクト上のクラウド保存が応答しない場合（保存が終わらない）
const hungCloud = `window.claude = { use: async (k) => k === 'user' ? { id: async () => 'u1' } : { doc: () => ({ get: () => new Promise(() => {}), set: () => new Promise(() => {}), delete: async () => {}, collection: () => ({ doc: () => ({ get: () => new Promise(() => {}), set: () => new Promise(() => {}), delete: async () => {} }) }) }) } }`;
for (const [name, junk, cloud] of [['空きが十分', 0, false], ['ほかのデータで空きが少ない', 900_000, false], ['クラウド保存が応答しない', 0, true]]) {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await c.addInitScript(quota);
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  await c.addInitScript(`if (!localStorage.getItem('kabu-casino:settings')) localStorage.setItem('kabu-casino:settings', JSON.stringify({ pause: { level: 'major', cats: { firm: false, invest: false, world: false, career: false } } }))`);
  if (cloud) await c.addInitScript(hungCloud);
  if (junk) await c.addInitScript(`if (!localStorage.getItem('other-app')) localStorage.setItem('other-app', 'x'.repeat(${junk}))`);
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto(BASE + '?debug'); await pg.waitForFunction(() => window.__ready, null, { timeout: 30_000 });
  await pg.locator('.speed button').first().click(); // 止める
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  const advance = (days) => pg.evaluate((d) => { const g = window.__game; for (let i = 0; i < d * 8; i++) g.step(); return g.s.tick; }, days);
  // 長く遊んだ状態（セーブが大きくなる）まで進めて、自動保存（15秒ごと）を2回待つ
  let tick = await advance(150); await pg.waitForTimeout(16_500);
  tick = await advance(400); await pg.waitForTimeout(16_500);
  const size = await pg.evaluate(() => (localStorage.getItem('kabu-casino:main') || '').length);
  await pg.reload(); await pg.waitForFunction(() => window.__ready, null, { timeout: 30_000 });
  const after = await pg.evaluate(() => window.__game.s.tick);
  check(`${name}：再読み込みで最後の自動保存の続きから`, after === tick, `保存時 ${tick / 8}日目 → 読み込み ${after / 8}日目（localStorage の本体 ${(size / 1e6).toFixed(2)}M文字）`);
  check(`${name}：エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `FAIL ${fails.length}件` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
