// v37 国家運営：戦争の画面・軍備・内政の簡略化のブラウザ確認（320×568・375×667・844×390・1366×768）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_nation_war.mjs http://localhost:4173/ [/tmp/shots]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const ONLY = process.argv[4] ? Number(process.argv[4]) : 0;
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H] of [[320, 568], [375, 667], [844, 390], [1366, 768]]) {
  if (ONLY && ONLY !== W) continue;
  const b = await chromium.launch();
  const mob = W < 900, t = `${W}×${H}`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 450) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/v37_${n}_${W}x${H}.png`, fullPage: full }); };
  const S = (fn, a) => pg.evaluate(fn, a);
  const clearPending = async () => { for (let i = 0; i < 12; i++) { const n = await S(() => window.__nation.s.pending.length); if (!n) break; const fab = pg.locator('.npend-fab'); if (await fab.count()) await fab.click(); const o = pg.locator('.npend-opt:not(.danger)').first(); if (await o.count()) await o.click(); else await pg.locator('.npend-opt').first().click(); await pg.waitForTimeout(150); const cl = pg.locator('.nmodal footer .btn.gold'); if (await cl.count()) await cl.click(); await pg.waitForTimeout(120); } };
  const month = async (k = 1) => { for (let i = 0; i < k; i++) { await clearPending(); await pg.locator('.ntop-time .btn.gold').click(); await pg.waitForTimeout(260); } await clearPending(); };
  const page = async (k, name) => { await go(`nation-play-${k}`); check(`${t} ${name}：表示され、横にはみ出さない`, await pg.locator('.nmain .panel').count() > 0 && await noOverflow()); await shot(k, true); };

  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .mode-card:has-text("無限モード")');
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(800);
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await pg.waitForTimeout(2500);
  await go('nation-new', 500);
  await pg.fill('.nnew-filter input', 'イラン'); await pg.waitForTimeout(150);
  await pg.click('.nnew-card:has-text("イラン")');
  check(`${t} 開始画面：国の装備の要約が出る`, (await pg.locator('.nnew-info').innerText()).includes('装備（収録候補）'));
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(150);
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(500);
  check(`${t} 開始画面：内政の方針が3つ、均衡が選ばれている`, await pg.locator('.nplan').count() === 3 && (await pg.locator('.nplan.on').getAttribute('data-plan')) === 'bal');
  check(`${t} 開始画面：選ぶ前に収支・軍備に使える額・支持率の見通し`, /月の収支の見通し[\s\S]*軍備に使える額[\s\S]*支持率への影響/.test(await pg.locator('.nplan').first().innerText()));
  check(`${t} 開始画面：横にはみ出さない`, await noOverflow());
  await shot('new3', true);
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(1200);
  check(`${t} ナビは5項目`, await pg.locator('.nnav-i').count() === 5);
  check(`${t} 内政はおまかせ（均衡）で始まる`, await S(() => window.__nation.s.auto?.on && window.__nation.s.auto.plan === 'bal'));

  // ── 司令部
  await page('home', '司令部');
  check(`${t} 司令部：補給できる月数と3つの入口`, await pg.locator('[data-testid=hq-supply]').count() === 1 && await pg.locator('.nhq-acts .btn').count() >= 3);

  // ── 内政
  await page('interior', '内政');
  check(`${t} 内政：最初の画面は4つの数字`, await pg.locator('.nkpi .nstat').count() === 4);
  check(`${t} 内政：問題は最大3件`, await pg.locator('.nissue').count() <= 3);
  await pg.click('[data-testid=auto-off]'); await pg.waitForTimeout(200);
  check(`${t} 内政：手動に戻せる`, await S(() => window.__nation.s.auto.on === false));
  await pg.click('.nplan[data-plan=mil]'); await pg.click('[data-testid=auto-on]'); await pg.waitForTimeout(200);
  check(`${t} 内政：方針を選んでワンタップで任せられる`, await S(() => window.__nation.s.auto.on && window.__nation.s.auto.plan === 'mil'));
  for (const k of ['finance', 'domestic', 'people', 'build']) { await go(`nation-play-${k}`, 300); check(`${t} 詳細設定 ${k}：以前の画面がそのまま開く`, await pg.locator('.nmain .panel').count() > 0 && await pg.locator('.ncrumb').count() === 1 && await noOverflow()); }

  // ── 軍備
  await page('arms', '軍備（概況）');
  await page('arms-own', '軍備（保有・編成）');
  const cards = await pg.locator('.narm').count();
  check(`${t} 保有：兵器のカードが出る`, cards > 3, String(cards));
  const first = await pg.locator('.narm').first().getAttribute('data-arm');
  const dep0 = await S((id) => window.__nation.me.arm.inv[id].dep, first);
  await pg.locator('.narm').first().locator('.btn:has-text("すべて予備へ")').click(); await pg.waitForTimeout(200);
  const dep1 = await S((id) => window.__nation.me.arm.inv[id].dep, first);
  await pg.locator('.narm').first().locator('.btn:has-text("すべて配備")').click(); await pg.waitForTimeout(200);
  const dep2 = await S((id) => { const h = window.__nation.me.arm.inv[id]; return [h.dep, h.n, h.rep]; }, first);
  check(`${t} 保有：予備へ回す・配備する（配備は保有を超えない）`, dep1 === 0 && dep2[0] > 0 && dep2[0] <= dep2[1] - dep2[2] && dep2[0] <= dep0 + 1e-9, `${dep0}→${dep1}→${dep2[0]}／${dep2[1]}`);
  await page('arms-buy', '軍備（調達・生産）');
  const boxes = pg.locator('.ncands input[type=checkbox]');
  const nb = await boxes.count();
  if (nb >= 2) {
    await boxes.nth(0).check(); await boxes.nth(1).check(); await pg.waitForTimeout(250);
    check(`${t} 調達：2機種を同じ予算で比べられる`, await pg.locator('[data-testid=arms-compare] tbody tr').count() === 2 && (await pg.locator('[data-testid=arms-compare]').innerText()).includes('この予算で買える数'));
    await shot('arms-compare', true);
    await boxes.nth(1).uncheck(); await pg.waitForTimeout(200);
  } else { await boxes.nth(0).check(); await pg.waitForTimeout(200); }
  const o0 = await S(() => window.__nation.me.arm.orders.length);
  const tre0 = await S(() => window.__nation.me.treasury);
  await pg.locator('.norder-new input[type=number]').fill('3'); await pg.waitForTimeout(120);
  await pg.locator('.norder-new .btn.gold').click(); await pg.waitForTimeout(250);
  check(`${t} 調達：発注できる（国庫からは引かれない＝防衛予算の枠から）`, await S(() => window.__nation.me.arm.orders.length) === o0 + 1 && await S(() => window.__nation.me.treasury) === tre0);
  check(`${t} 調達：発注の後も横にはみ出さない`, await noOverflow());
  await page('arms-tech', '軍備（研究・設計）');
  await page('arms-stock', '軍備（備蓄・動員）');
  await page('arms-book', '軍備（図鑑）');
  await pg.fill('.nbook-f input[type=search]', 'F-16'); await pg.waitForTimeout(200);
  const hits = await pg.locator('.nbook-list li').count();
  check(`${t} 図鑑：名称で探せる`, hits >= 1 && (await pg.locator('.nbook-list li').first().innerText()).includes('F-16'), String(hits));
  await pg.locator('.nbook-list li a').first().click(); await pg.waitForTimeout(250);
  check(`${t} 図鑑：機種から収録している国を引ける・ゲーム内評価の注意`, (await pg.locator('.nbook-d').innerText()).includes('収録している国') && (await pg.locator('.nbook-d').innerText()).includes('ゲーム内評価'));
  await go('nation-play-arms-book', 250);
  await pg.fill('.nbook-f input[type=search]', '');
  await pg.locator('.nbook-f select').nth(1).selectOption('IS'); await pg.waitForTimeout(250);
  check(`${t} 図鑑：国から引ける（警備中心は別の表示・数量は出さない）`, (await pg.locator('.nbook-nat').innerText()).includes('警備中心') && (await pg.locator('.nbook-nat').innerText()).includes('数量は表示しません'));
  check(`${t} 図鑑：横にはみ出さない`, await noOverflow());

  // ── 相手から宣戦される（自国は防衛側）
  await go('nation-play-home', 300);
  const me = await S(() => window.__nation.s.player);
  let foe = '';
  for (const id of ['IQ', 'TR', 'AZ', 'AM', 'PK', 'AF', 'TM']) { const r = await S(([a, bb]) => window.__nationDbg.war(a, bb, 'demand'), [id, me]); if (r.ok) { foe = id; break; } }
  check(`${t} 相手から宣戦される状況を作れる`, !!foe, foe);
  await pg.waitForTimeout(600); await clearPending(); await pg.waitForTimeout(600);
  const wid = await S((a) => window.__nation.s.wars.find((w) => w.end === null && w.sides.some((x) => x.id === a)).id, me);
  check(`${t} 参戦が決まると戦争の画面が開く`, (await S(() => location.hash)).includes(`war-${wid}`) && await pg.locator('.nwarpage').count() === 1, await S(() => location.hash));
  check(`${t} ナビの先頭に「戦争」が出る（6項目）`, await pg.locator('.nnav-i').count() === 6 && (await pg.locator('.nnav-i').first().getAttribute('data-nav')) === 'war');
  // 戦況の向き：攻撃側 +25 → +40 のとき、防衛側の自国には −40・前月との差 −15
  await S((id) => { const s = window.__nation.s, w = s.wars.find((x) => x.id === id); w.months = [{ m: s.m - 1, score: 25, why: [] }, { m: s.m, score: 40, why: [] }]; w.score = 40; window.__nationDbg.bump(); }, wid);
  await pg.waitForTimeout(250);
  const sc = (await pg.locator('[data-testid=war-score]').innerText()).trim(), dl = (await pg.locator('[data-testid=war-delta]').innerText()).trim(), sd = (await pg.locator('[data-testid=war-stand]').innerText()).trim();
  check(`${t} 防衛側は符号を反転して表示（−40・前月との差 −15・劣勢）`, sc === '−40' && dl.includes('−15') && dl.includes('▼') && sd.includes('劣勢') && !sd.includes('やや'), `${sc} / ${dl} / ${sd}`);
  check(`${t} 勝率ではないと明記`, (await pg.locator('.nwar-score').innerText()).includes('勝つ確率ではありません'));
  await S((id) => { const s = window.__nation.s, w = s.wars.find((x) => x.id === id); w.months = [{ m: s.m, score: 40, why: [] }]; delete w.months[0].d; window.__nationDbg.bump(); }, wid);
  await pg.waitForTimeout(200);
  check(`${t} 前月の記録がないときは「比較なし」`, (await pg.locator('[data-testid=war-delta]').innerText()).includes('比較なし'));
  await S((id) => { const s = window.__nation.s, w = s.wars.find((x) => x.id === id); w.months = []; w.score = 0; window.__nationDbg.bump(); }, wid);
  check(`${t} 戦争（概要）：横にはみ出さない`, await noOverflow());
  await shot('war-ov', false); await shot('war-ov-full', true);
  // 地図：凡例・拡大・表示の切り替え・戦線の選択
  check(`${t} 地図：凡例（占領の斜線・係争地・戦線）と3つの表示`, (await pg.locator('.nwmap-leg').innerText()).includes('斜線＝占領') && (await pg.locator('.nwmap-leg').innerText()).includes('係争地') && await pg.locator('.nwar-map .seg button').count() === 3);
  await go(`nation-play-war-${wid}-front`, 400);
  const vb0 = await pg.locator('.nwmap').getAttribute('viewBox');
  await pg.locator('.nwmap-ctl .icon-btn').first().click(); await pg.waitForTimeout(150);
  const vb1 = await pg.locator('.nwmap').getAttribute('viewBox');
  check(`${t} 地図：拡大できる`, vb0 !== vb1);
  await pg.locator('.nfront-chips .chip').first().click(); await pg.waitForTimeout(300);
  check(`${t} 戦線を選ぶと、同じ画面に担当部隊・補給・方針が出る`, await pg.locator('[data-testid=front-panel]').isVisible() && (await pg.locator('[data-testid=front-panel]').innerText()).includes('担当する部隊') && (await pg.locator('[data-testid=front-panel]').innerText()).includes('兵力と装備の配分'));
  check(`${t} 戦線のパネル：横にはみ出さない`, await noOverflow());
  await shot('war-front', false);
  // 方針の変更（通知が選択肢を隠さない）
  await pg.locator('[data-testid=front-panel] .seg button').first().click(); await pg.waitForTimeout(250);
  const fr = await S(([id, a, e]) => window.__nation.s.wars.find((x) => x.id === id).sides.find((q) => q.id === a).fr?.[e], [wid, me, foe]);
  check(`${t} 戦線ごとに方針を変えられる`, fr && fr.st === 'defend' && fr.ai === false, JSON.stringify(fr));
  if (W < 980) {
    check(`${t} スマホ：下から開くパネル`, await pg.locator('.nwar-side.open').count() === 1);
    await pg.locator('.nwar-side-x').click(); await pg.waitForTimeout(200);
    check(`${t} パネルを閉じても地図の位置・倍率・選んだ戦線が残る`, await pg.locator('.nwar-side.open').count() === 0 && (await pg.locator('.nwmap').getAttribute('viewBox')) === vb1 && await pg.locator('.nfront-chips .chip.on').count() === 1);
  }
  await go(`nation-play-war-${wid}-supply`, 300);
  check(`${t} 補給・生産：来月の見通しと備蓄`, (await pg.locator('.nmain').innerText()).includes('来月の燃料') && await noOverflow());
  await shot('war-supply', true);
  await go(`nation-play-war-${wid}-front`, 300);
  check(`${t} 別のタブから戻っても地図の位置と選択が残る`, (await pg.locator('.nwmap').getAttribute('viewBox')) === vb1 && await pg.locator('.nfront-chips .chip.on').count() === 1);
  await go(`nation-play-war-${wid}-peace`, 300);
  check(`${t} 停戦・講和：横にはみ出さない`, await pg.locator('.nact').count() >= 3 && await noOverflow());
  // 月を進める（戦闘の計算・損耗・補充）。そのあとも強制的に戦争の画面へ戻さない
  await go('nation-play-arms-own', 300);
  await month(3);
  check(`${t} 一度開いた後は、月を進めても戦争の画面へ戻されない`, (await S(() => location.hash)).includes('arms-own'));
  const bad = await S(() => { const out = []; for (const n of window.__nation.s.nations) { if (!n.arm) continue; for (const id in n.arm.inv) { const h = n.arm.inv[id]; if (![h.n, h.dep, h.rep].every(Number.isFinite) || h.n < 0 || h.dep < 0 || h.rep < 0 || h.dep > h.n + 1e-6) out.push(`${n.id}:${id}`); } if (!Number.isFinite(n.mil.equip) || !Number.isFinite(n.treasury) || !Number.isFinite(n.arm.fund) || n.arm.fund < 0) out.push(n.id); for (const k of ['fuel', 'arms', 'food', 'med']) if (!(n.stock[k] >= 0)) out.push(`${n.id}:${k}`); } return out; });
  check(`${t} 3か月進めても、NaN・負の在庫・保有を超える配備がない`, bad.length === 0, bad.slice(0, 5).join(','));
  const stillWar = await S((id) => window.__nation.s.wars.find((x) => x.id === id).end === null, wid);
  if (stillWar) {
    await go(`nation-play-war-${wid}-log`, 300);
    check(`${t} 戦闘報告：月ごとの戦況と前月との差`, await pg.locator('.nlog li').count() >= 1 && await noOverflow());
    await shot('war-log', true);
  }
  // ── ほかの国の戦争は見るだけ（操作できない）
  let other = null;
  for (const [a, bb] of [['IN', 'PK'], ['GR', 'TR'], ['ET', 'ER'], ['TH', 'KH'], ['CO', 'VE'], ['DZ', 'MA']]) { if (a === me || bb === me || a === foe || bb === foe) continue; const r = await S(([x, y]) => window.__nationDbg.war(x, y, 'demand'), [a, bb]); if (r.ok) { other = await S(([x, y]) => window.__nation.s.wars.find((w) => w.end === null && w.sides.some((q) => q.id === x) && w.sides.some((q) => q.id === y)).id, [a, bb]); break; } }
  if (other !== null) {
    await go(`nation-play-war-${other}`, 400);
    check(`${t} ほかの国の戦争：見るだけで、方針・戦線の操作がない`, (await pg.locator('.nmain').innerText()).includes('当事国ではありません') && await pg.locator('.nfront-chips').count() === 0 && await pg.locator('.nstances').count() === 0);
    const r = await S((id) => { const x = window.__nation.setFront(id, 'XX', { sh: 1 }), y = window.__nation.setStance(id, 'push'); return [x.ok, y.ok]; }, other);
    check(`${t} ほかの国の戦争：エンジン側でも操作を断る`, r[0] === false && r[1] === false, JSON.stringify(r));
    check(`${t} ほかの国の戦争：攻撃側から見た値と表示`, (await pg.locator('.nwar-score').innerText()).includes('攻撃側から見た値') && await noOverflow());
  } else check(`${t} ほかの国どうしの戦争を作れる`, false);
  // ── 古いリンク・不正なID
  await go('nation-play-war-999999', 300);
  check(`${t} 存在しない戦争のリンク：落ちずに案内が出る`, (await pg.locator('.nmain').innerText()).includes('見つかりませんでした') && await pg.locator('.nwarpage, .ngrid').count() > 0);
  await go('nation-play-war-abc', 300);
  check(`${t} 不正なID：落ちない`, await pg.locator('.nmain .panel').count() > 0);
  // ── 終戦：結果の画面と復興の委任
  if (stillWar) {
    await S((id) => { const s = window.__nation.s; for (const k of Object.keys(s.cd)) if (k.startsWith('peace:')) delete s.cd[k]; void id; }, wid);
    await go(`nation-play-war-${wid}-peace`, 300);
    await pg.click('.nact .btn:has-text("降伏する")'); await pg.waitForTimeout(200);
    await pg.click('.nmodal footer .btn.danger'); await pg.waitForTimeout(500); await clearPending();
    await go(`nation-play-war-${wid}`, 400);
    const txt = await pg.locator('.nmain').innerText();
    check(`${t} 終戦：結果（地域・戦費・機種ごとの損耗・復興）`, txt.includes('結果') && txt.includes('戦費の合計') && txt.includes('機種ごとの損耗') && txt.includes('復興') && await noOverflow());
    await shot('war-result', true);
    const rb = pg.locator('.btn:has-text("復興を任せる")');
    if (await rb.count()) { await rb.first().click(); await pg.waitForTimeout(200); check(`${t} 終戦：復興をワンタップで任せられる`, await S(() => window.__nation.s.auto.recon === true)); }
    check(`${t} 終戦：ナビの「戦争」が消える`, await pg.locator('.nnav-i[data-nav=war]').count() === 0);
  }
  // ── 保存して読み直す（装備が増えない）
  const snap = () => S(() => { const a = window.__nation.me.arm; return JSON.stringify(Object.entries(a.inv).map(([k, h]) => [k, h.n, h.dep, h.rep]).sort()) + a.orders.length; });
  await go('nation-play-home', 200);
  await pg.click('.ntop-sys .icon-btn[aria-label^="保存"]'); await pg.waitForTimeout(700);
  const a0 = await snap();
  await pg.reload(); await pg.waitForFunction(() => !!window.__nation, null, { timeout: 20_000 }).catch(() => {});
  await pg.waitForTimeout(400);
  check(`${t} 保存して読み直しても装備と発注が同じ`, a0 === await snap());
  check(`${t} 読み直した後：戦争の画面へ勝手に移らない`, !(await S(() => location.hash)).includes('war-'));
  check(`${t} コンソールにエラーがない`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n失敗 ${fails.length}件\n${fails.join('\n')}` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
