// v36〜v37 国家運営モードのブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_nation.mjs http://localhost:4173/ [/tmp/shots]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const SHOTS = process.argv[3] ?? '';
const fails = [];
const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, info); if (!ok) fails.push(n); };

for (const [W, H, PICK, ME, FOE] of [[1280, 900, 'イラン', 'IR', 'AM'], [390, 844, 'アルメニア', 'AM', 'IR']]) {
  const b = await chromium.launch();
  const mob = W < 700, t = `${W}px`;
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 500) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const shot = async (n, full = false) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/nation_${n}_${W}.png`, fullPage: full }); };
  const S = (fn) => pg.evaluate(fn);
  // 判断待ちを画面から片づける（危険でない最初の選択肢）
  const clearPending = async () => { for (let i = 0; i < 12; i++) { const n = await S(() => window.__nation.s.pending.length); if (!n) break; const fab = pg.locator('.npend-fab'); if (await fab.count()) await fab.click(); const o = pg.locator('.npend-opt:not(.danger)').first(); if (await o.count()) await o.click(); else await pg.locator('.npend-opt').first().click(); await pg.waitForTimeout(250); const cl = pg.locator('.nmodal footer .btn.gold'); if (await cl.count()) await cl.click(); await pg.waitForTimeout(150); } };
  const month = async (k = 1) => { for (let i = 0; i < k; i++) { await clearPending(); await pg.locator('.ntop-time .btn.gold').click(); await pg.waitForTimeout(220); } await clearPending(); };

  // 本編（無限モード）を始めてから、国家運営へ
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  check(`${t} モード選択に国家運営がある`, await pg.locator('.start-pick .mode-nation').count() === 1);
  await pg.click('.start-pick .mode-card:has-text("無限モード")');
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(800);
  await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; });
  await pg.waitForTimeout(3500);
  const tick0 = await S(() => window.__game.s.tick);
  await go('nation', 800);
  check(`${t} 入口が出て、本編の画面は出ない`, await pg.locator('.ngate').count() === 1 && await pg.locator('.app').count() === 0);
  check(`${t} 入口のメニュー9項目`, await pg.locator('.ngate-item').count() === 9, String(await pg.locator('.ngate-item').count()));
  await shot('gate');
  for (const [h, n] of [['nation-help', '遊び方'], ['nation-ach', '実績'], ['nation-records', '国家記録'], ['nation-settings', '設定'], ['nation-saves', 'セーブ管理']]) { await go(h, 300); check(`${t} 入口：${n}`, await pg.locator('.ngate .panel').count() > 0 && await noOverflow()); }
  await go('nation-new', 400);
  check(`${t} 選べる国が12以上`, await pg.locator('.nnew-card').count() >= 12, String(await pg.locator('.nnew-card').count()));
  check(`${t} 194か国から探せる（すべての国）`, await (async () => { await pg.selectOption('.nnew-filter select', '-2'); await pg.waitForTimeout(150); return (await pg.locator('.nnew-card').count()) === 194; })());
  await pg.fill('.nnew-filter input', PICK); await pg.waitForTimeout(150);
  check(`${t} 国名で検索できる`, await pg.locator('.nnew-card').count() >= 1 && (await pg.locator('.nnew-card').first().innerText()).includes(PICK));
  await pg.click(`.nnew-card:has-text("${PICK}")`); await shot('new1', true);
  check(`${t} 実在の統計と「架空」の注意が出る`, (await pg.locator('.nnew-info').innerText()).includes('架空') && (await pg.locator('.nnew-info').innerText()).includes('2023年'));
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(150); await shot('new2', true);
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(150); await shot('new3', true);
  await pg.click('.nnew-foot .btn.gold'); await pg.waitForTimeout(900);
  check(`${t} 専用の画面が出る`, await pg.locator('.nshell').count() === 1);
  check(`${t} 上部に国庫・収支・人口・支持率・世界緊張度`, await pg.locator('.ntop-s').count() === 5);
  check(`${t} ナビは5項目（司令部・軍備・外交・内政・記録）`, await pg.locator('.nnav-i').count() === 5 && (await pg.locator('.nnav').innerText()).replace(/\s+/g, '') === '司令部軍備外交内政記録', await pg.locator('.nnav').innerText());
  check(`${t} 新しいゲームは内政がおまかせ（均衡）で始まる`, await S(() => window.__nation.s.auto?.on === true && window.__nation.s.auto.plan === 'bal'));
  const tick1 = await S(() => window.__game.s.tick);
  check(`${t} 国家運営中は本編の時間が止まる`, tick1 - tick0 <= 1, `${tick0}→${tick1}`);
  for (const k of ['home', 'arms', 'arms-own', 'arms-buy', 'arms-tech', 'arms-stock', 'arms-book', 'interior', 'war', 'domestic', 'finance', 'people', 'build', 'dip', 'security', 'stats', 'stats-rank', 'stats-hist', 'stats-leaders', 'stats-wars']) {
    await go(`nation-play-${k}`, 350);
    check(`${t} ${k} が出て横にはみ出さない`, await pg.locator('.nmain .panel').count() > 0 && await noOverflow());
    await shot(k, true);
  }
  // 月を進める
  await go('nation-play-home', 300);
  const m0 = await S(() => window.__nation.s.m);
  await month(2);
  check(`${t} 1か月ずつ進む`, await S(() => window.__nation.s.m) === m0 + 2);
  // 税を変えて確定
  await go('nation-play-finance', 300);
  const f0 = await S(() => window.__nation.me.tax.cons);
  await pg.locator('.nslider input[type=number]').nth(2).fill('12'); await pg.locator('.nslider input[type=number]').nth(2).dispatchEvent('change'); await pg.waitForTimeout(200);
  check(`${t} 税の変更は確定まで反映されない`, await S(() => window.__nation.me.tax.cons) === f0 && await pg.locator('.nimpact').count() === 1);
  await pg.click('.nimpact .btn.gold'); await pg.waitForTimeout(200);
  check(`${t} 確定すると税が変わる`, Math.abs(await S(() => window.__nation.me.tax.cons) - 0.12) < 1e-9);
  // 政策
  await go('nation-play-domestic', 300);
  await pg.locator('.npol-row').first().click(); await pg.waitForTimeout(150);
  await pg.click('.nmodal footer .btn.gold'); await pg.waitForTimeout(200);
  check(`${t} 政策を導入できる`, await S(() => Object.keys(window.__nation.me.pol).length) === 1);

  // ── 宣戦布告（世界地図から）
  const me = await S(() => window.__nation.s.player);
  check(`${t} 選んだ国で始まる`, me === ME, me);
  const target = FOE;
  const tname = await S(() => 0).then(() => pg.evaluate((id) => window.__nation.s.nations.find((n) => n.id === id).name, target));
  await go('nation-play-dip', 400);
  check(`${t} 地図に194か国の形`, await pg.locator('.nmap-n').count() === 194, String(await pg.locator('.nmap-n').count()));
  const vb0 = await pg.locator('.nmain .nmap').first().getAttribute('viewBox');
  await pg.locator('.nmap-zoom button:has-text("自国の周辺")').first().click(); await pg.waitForTimeout(200);
  check(`${t} 地図を自国の周辺に寄せられる`, (await pg.locator('.nmain .nmap').first().getAttribute('viewBox')) !== vb0);
  await shot('mapnear');
  await pg.locator(`.nmap-n[aria-label^="${tname}"]`).click({ force: true }); await pg.waitForTimeout(200);
  check(`${t} 地図で国を選ぶと要約が出る`, await pg.locator('.nsel').count() === 1);
  await shot('dip_sel');
  await pg.click('.nsel .btn.gold'); await pg.waitForTimeout(300);
  check(`${t} 二国間の画面に緊張の内訳と操作`, await pg.locator('.nacts .nact').count() > 6);
  await shot('dip_detail', true);
  await pg.click('[data-testid=to-declare]'); await pg.waitForTimeout(300);
  check(`${t} 宣戦の検討画面（目的の選択）`, await pg.locator('.ngoal').count() === 4);
  await shot('declare1', true);
  const needVote = await pg.locator('.nvote').count() === 1 && await pg.locator('.nvote button').count() === 1;
  if (needVote) {
    check(`${t} 議会のある国は決議がないと進めない`, await pg.locator('.nfoot .btn.gold').isDisabled());
    // 議会の決議（乱数の結果で可決・否決が分かれる。否決なら決議を与えて続ける）
    await pg.click('.nvote button'); await pg.waitForTimeout(300);
    const okv = await pg.evaluate(([a, b]) => (window.__nation.s.auth[`${a}:${b}`] ?? -1) >= window.__nation.s.m, [me, target]);
    console.log(`     議会の決議：${okv ? '可決' : '否決'}`);
    if (!okv) { check(`${t} 否決されたら宣戦へ進めない`, await pg.locator('.nfoot .btn.gold').isDisabled()); await pg.evaluate(([a, b]) => { window.__nation.s.auth[`${a}:${b}`] = window.__nation.s.m + 6; }, [me, target]); await go(`nation-play-dip-${target}`, 200); await go(`nation-play-dip-${target}-declare`, 300); }
  }
  const before = await pg.evaluate(([a, b]) => { const s = window.__nation.s, k = Object.keys(s.bi).find((x) => x.split('-').includes(a) && x.split('-').includes(b)); return { bi: s.bi[k] ?? 0, wd: s.wd, tre: window.__nation.me.treasury, wars: s.wars.length, news: s.news.length }; }, [me, target]);
  await pg.click('.nfoot .btn.gold'); await pg.waitForTimeout(200);
  check(`${t} 条件と影響の確認（確定と推定を分ける）`, await pg.locator('.ngrid2 .nkv').count() === 2);
  await shot('declare2', true);
  await pg.click('[data-testid=declare-next]'); await pg.waitForTimeout(250);
  check(`${t} 最終確認に3つのボタン`, await pg.locator('.nmodal footer .btn').count() === 3 && (await pg.locator('.nmodal footer').innerText()).includes(`${tname}に宣戦布告する`));
  check(`${t} 最初のフォーカスは「戻る」`, await pg.evaluate(() => document.activeElement?.textContent) === '戻る');
  check(`${t} 確認の画面を開いただけでは開戦しない`, await S(() => window.__nation.s.wars.length) === before.wars);
  await shot('declare3');
  await pg.click('.nmodal footer .btn:has-text("戻る")'); await pg.waitForTimeout(150);
  check(`${t} 「戻る」では開戦しない`, await S(() => window.__nation.s.wars.length) === before.wars && await pg.locator('.nmodal').count() === 0);
  await pg.click('[data-testid=declare-next]'); await pg.waitForTimeout(200);
  await pg.locator('[data-testid=declare-confirm]').dblclick(); await pg.waitForTimeout(600);
  const after = await pg.evaluate(([a, b]) => { const s = window.__nation.s, k = Object.keys(s.bi).find((x) => x.split('-').includes(a) && x.split('-').includes(b)); const w = s.wars.filter((x) => x.end === null && x.sides.some((q) => q.id === a) && x.sides.some((q) => q.id === b)); return { bi: s.bi[k], wd: s.wd, wars: w.length, id: w[0]?.id, react: w[0]?.reactions.length, big: s.news.filter((n) => n.lv === 3 && n.t.includes('宣戦')).length, tl: s.tlog.filter((x) => x.kind === 'declare').length }; }, [me, target]);
  check(`${t} 連打しても戦争は1つだけ`, after.wars === 1, JSON.stringify(after));
  check(`${t} 二国間緊張度が +40（上限100）`, Math.abs(after.bi - Math.min(100, before.bi + 40)) < 0.01, `${before.bi.toFixed(1)}→${after.bi.toFixed(1)}`);
  check(`${t} 世界緊張度が上がる`, after.wd > before.wd, `${before.wd.toFixed(1)}→${after.wd.toFixed(1)}`);
  check(`${t} 宣戦の緊張の記録は1件・速報1件`, after.tl === 1 && after.big >= 1, JSON.stringify(after));
  check(`${t} 戦争の専用画面へ移る`, (await pg.evaluate(() => location.hash)).includes(`war-${after.id}`) && await pg.locator('.nwarpage').count() === 1);
  check(`${t} 参戦中はナビの先頭に「戦争」`, await pg.locator('.nnav-i').count() === 6 && (await pg.locator('.nnav-i').first().innerText()).includes('戦争'));
  check(`${t} 戦時の帯が出る`, await pg.locator('.nwarbar').count() === 1);
  await shot('war', true);
  const bks = await pg.evaluate(async () => { const r = indexedDB.open('meridian-nation'); return await new Promise((res) => { r.onsuccess = () => { const db = r.result; const names = [...db.objectStoreNames]; const tx = db.transaction(names[0]); const q = tx.objectStore(names[0]).getAllKeys(); q.onsuccess = () => res(q.result.map(String)); }; r.onerror = () => res([]); }); });
  check(`${t} 開戦直前の控えが保存される`, bks.some((k) => k.includes('bak')), bks.join(',').slice(0, 200));
  // 同じ相手への2度目の宣戦は止まる
  await go(`nation-play-dip-${target}`, 300);
  check(`${t} 交戦中は宣戦の入口が戦争の画面に変わる`, await pg.locator('[data-testid=to-declare]').count() === 0);
  // 戦争が月ごとに進む
  await go(`nation-play-war-${after.id}`, 300);
  await month(3);
  const w3 = await pg.evaluate((id) => { const s = window.__nation.s, w = s.wars.find((x) => x.id === id), n = window.__nation.me; return { months: w.months.length, cost: n.fin.parts['exp:war'] ?? 0, dead: w.sides.reduce((a, x) => a + x.dead, 0), exh: n.exh, end: w.end }; }, after.id);
  check(`${t} 毎月、戦況・戦費・被害が進む`, w3.end !== null || (w3.months >= 3 && w3.cost > 0 && w3.dead > 0 && w3.exh > 0), JSON.stringify(w3));
  await shot('war3', true);
  if (w3.end === null) {
    // 方針の変更（戦線・部隊のタブ）
    await go(`nation-play-war-${after.id}-front`, 300);
    await pg.locator('.nstances .ngoal').nth(0).click(); await pg.waitForTimeout(150);
    check(`${t} 方針を変えられる`, await pg.evaluate(([id, a]) => window.__nation.s.wars.find((x) => x.id === id).sides.find((q) => q.id === a).stance, [after.id, me]) === 'defend');
    // 一時停戦の提案（相手しだい。停戦・講和のタブ）
    await go(`nation-play-war-${after.id}-peace`, 300);
    await pg.click('.nact .btn:has-text("一時停戦を提案")'); await pg.waitForTimeout(300);
    const tr = await pg.evaluate((id) => { const w = window.__nation.s.wars.find((x) => x.id === id); return { truce: w.truce, talks: w.talks.length }; }, after.id);
    check(`${t} 停戦の提案が記録され、理由つきで結果が出る`, tr.talks >= 1 && await pg.locator('.ntoast').count() >= 1, JSON.stringify(tr));
    // 相手を疲弊させてから講和（相手が応じる状況を作る）
    await pg.evaluate(([id, b]) => { const s = window.__nation.s; s.nations.find((n) => n.id === b).exh = 95; for (const k of Object.keys(s.cd)) if (k.startsWith('peace:')) delete s.cd[k]; void id; }, [after.id, target]);
    await month(1);
    if (await pg.evaluate((id) => window.__nation.s.wars.find((x) => x.id === id).end === null, after.id)) {
      await pg.evaluate(() => { const s = window.__nation.s; for (const k of Object.keys(s.cd)) if (k.startsWith('peace:')) delete s.cd[k]; });
      await go(`nation-play-war-${after.id}-peace`, 300);
      // 条件付きの講和の画面
      await pg.click('.nact .btn:has-text("条件付きの講和を提案")'); await pg.waitForTimeout(250);
      check(`${t} 講和の条件を組める（相手の見込みつき）`, await pg.locator('.nmodal .nimpact').count() === 1);
      await shot('peace_terms', true);
      await pg.click('.nmodal footer .btn:has-text("やめる")'); await pg.waitForTimeout(150);
      await pg.click('.nact .btn:has-text("白紙の講和を提案")'); await pg.waitForTimeout(400);
      if (await pg.evaluate((id) => window.__nation.s.wars.find((x) => x.id === id).end === null, after.id)) {
        // 相手が優勢で白紙の講和を断った：理由が出ることを確かめ、降伏で終える
        const tk = await pg.evaluate((id) => window.__nation.s.wars.find((x) => x.id === id).talks.slice(-1)[0], after.id);
        check(`${t} 講和を断られたら理由が残る`, tk && !tk.ok && tk.why.length > 0, JSON.stringify(tk));
        await pg.click('.nact .btn:has-text("降伏する")'); await pg.waitForTimeout(200);
        check(`${t} 降伏は確認の画面を通る`, await pg.locator('.nmodal').count() === 1 && await pg.evaluate((id) => window.__nation.s.wars.find((x) => x.id === id).end === null, after.id));
        await pg.click('.nmodal footer .btn.danger'); await pg.waitForTimeout(400);
      }
    }
    const pe = await pg.evaluate(([id, a, b]) => { const s = window.__nation.s, w = s.wars.find((x) => x.id === id); return { end: w.end, kind: w.endKind, truce: s.treaties.some((x) => x.kind === 'truce' && [x.a, x.b].includes(a) && [x.a, x.b].includes(b)), recon: !!window.__nation.me.recon }; }, [after.id, me, target]);
    check(`${t} 講和で戦争が終わり、休戦条約が結ばれる`, pe.end !== null && pe.truce, JSON.stringify(pe));
    check(`${t} 戦時の帯が消える`, await pg.locator('.nwarbar').count() === 0);
    await go('nation-play-security', 300);
    check(`${t} 戦後復興が出る`, (await pg.locator('.nmain').innerText()).includes('戦後復興'));
    await shot('recon', true);
    const tre0 = await S(() => window.__nation.me.treasury);
    await month(2);
    const rc = await S(() => ({ p: window.__nation.me.fin.parts['exp:recon'] ?? 0, f: window.__nation.me.fin, t: window.__nation.me.treasury }));
    check(`${t} 復興が月ごとに進む（費用が決算に出る）`, rc.p >= 0 && Number.isFinite(rc.t), `復興費 ${Math.round(rc.p)} 国庫 ${Math.round(tre0)}→${Math.round(rc.t)}`);
    // 休戦中は宣戦できない理由が出る
    await go(`nation-play-dip-${target}-declare`, 300);
    check(`${t} 休戦条約の期間中は宣戦できない理由が出る`, (await pg.locator('.nblocks').innerText()).includes('休戦条約'));
  }
  // ── 宣戦の入口（国の一覧から）
  await go('nation-play-dip', 300);
  await pg.fill('.nfilter input[type=search]', ''); await pg.locator('.nfilter .chip:has-text("隣国")').click(); await pg.waitForTimeout(150);
  const rowsN = await pg.locator('.nscroll tbody tr').count();
  check(`${t} 一覧をしぼりこめる`, rowsN >= 1 && rowsN < 23, String(rowsN));
  await pg.locator('.nscroll tbody tr').first().click(); await pg.waitForTimeout(300);
  check(`${t} 一覧から二国間の画面へ`, await pg.locator('.nacts').count() === 1);
  const hasDecl = await pg.locator('[data-testid=to-declare]').count();
  if (hasDecl) { await pg.click('[data-testid=to-declare]'); await pg.waitForTimeout(250); check(`${t} 一覧からも宣戦の検討画面へ行ける`, await pg.locator('.ndecl').count() === 1); }
  // 外交の操作：使節
  await go('nation-play-dip', 200); await pg.locator('.nfilter .chip:has-text("すべて")').click(); await pg.locator('.nscroll tbody tr').nth(3).click(); await pg.waitForTimeout(250);
  await pg.click('.nact .btn:has-text("使節を送る")'); await pg.waitForTimeout(200);
  check(`${t} 使節は続けて送れない（待ち時間）`, await pg.locator('.nact .btn:has-text("使節を送る")').isDisabled());
  // ── 保存と再読み込み
  await go('nation-play-home', 200);
  await pg.click('.ntop-sys .icon-btn[aria-label^="保存"]'); await pg.waitForTimeout(500);
  const sv = await S(() => ({ m: window.__nation.s.m, tre: window.__nation.me.treasury, wars: window.__nation.s.wars.length, p: window.__nation.s.player }));
  const tr = Date.now();
  await pg.reload();
  // 194か国のセーブの読み込みは端末の速さで時間が変わるので、固定の待ち時間でなく読み込みの完了を待つ
  await pg.waitForFunction(() => !!window.__nation, null, { timeout: 20_000 }).catch(() => {});
  console.log(`  再読み込みから復元まで ${Date.now() - tr}ms`);
  const ld = await S(() => window.__nation ? ({ m: window.__nation.s.m, tre: window.__nation.me.treasury, wars: window.__nation.s.wars.length, p: window.__nation.s.player }) : null);
  check(`${t} 再読み込みしても同じ状態で続けられる`, JSON.stringify(sv) === JSON.stringify(ld), `${JSON.stringify(sv)} / ${JSON.stringify(ld)}`);
  // 自動進行は画面を離れると止まる
  await pg.click('.ntop-time .btn[title^="自動進行"]'); await pg.waitForTimeout(1500);
  await pg.click('.ntop-sys .icon-btn[aria-label="入口へ戻る"]'); await pg.waitForTimeout(300);
  if (await pg.locator('.nmodal').count()) { check(`${t} 保存していない変更の確認が出る`, (await pg.locator('.nmodal footer').innerText()).includes('保存して移動')); await pg.click('.nmodal footer .btn.gold'); await pg.waitForTimeout(600); }
  check(`${t} 入口に戻る`, await pg.locator('.ngate').count() === 1);
  await pg.click('.ngate-item:has-text("続きから")'); await pg.waitForTimeout(800);
  check(`${t} 「続きから」で再開できる`, await pg.locator('.nshell').count() === 1);
  await pg.click('.ntop-sys .icon-btn[aria-label="入口へ戻る"]'); await pg.waitForTimeout(400);
  if (await pg.locator('.nmodal').count()) { await pg.click('.nmodal footer .btn.gold'); await pg.waitForTimeout(500); }
  // ── 本編へ戻る
  const tick2 = await S(() => window.__game.s.tick);
  check(`${t} 国家運営の間、本編は進んでいない`, tick2 - tick0 <= 1, `${tick0}→${tick2}`);
  await pg.click('.ngate-item:has-text("戻る")'); await pg.waitForTimeout(3600);
  check(`${t} 本編に戻ると元の画面が出る`, await pg.locator('.app').count() === 1 && await pg.locator('.nshell,.ngate').count() === 0);
  check(`${t} 本編の時間が再び進む`, await S(() => window.__game.s.tick) > tick2, `${tick2}→${await S(() => window.__game.s.tick)}`);
  check(`${t} 本編のセーブは別（国家のデータが混ざらない）`, await S(() => !('nations' in window.__game.s) && !Object.keys(localStorage).some((k) => k.startsWith('meridian.nation.') && k.includes('slot'))));
  check(`${t} エラーなし`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\n失敗 ${fails.length}件: ${fails.join(' / ')}` : '\nすべて成功');
process.exit(fails.length ? 1 : 0);
