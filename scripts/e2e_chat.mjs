// v25 常駐のAIチャットアドバイザーのブラウザ確認（iPhone幅・パソコン幅）
// 使い方: npx vite preview --port 4173 & node scripts/e2e_chat.mjs http://localhost:4173/ [/tmp/shots]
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
  const c = await b.newContext({ viewport: { width: W, height: H }, isMobile: mob, hasTouch: mob, deviceScaleFactor: 1 });
  await c.addInitScript("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))");
  const pg = await c.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const go = async (h, w = 500) => { await pg.evaluate((x) => { location.hash = x; }, h); await pg.waitForTimeout(w); };
  const noOverflow = () => pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1');
  const ask = async (q) => { await pg.fill('.ac-input textarea', q); await pg.click('.ac-send'); await pg.waitForFunction(() => !document.querySelector('.ac-wait'), null, { timeout: 8000 }); await pg.waitForTimeout(120); };
  const lastAi = () => pg.locator('.ac-msg.ac-ai').last();
  await pg.goto(BASE + '?debug&startpick'); await pg.waitForTimeout(1500);
  await pg.click('.start-pick .dq-choice:has-text("5,000万円")'); await pg.click('.start-pick .btn.gold'); await pg.waitForTimeout(600);
  await pg.locator('.speed button').first().click();
  const ids = await pg.evaluate(() => { const g = window.__game; g.guardMs = 0; g.decisionsOn = false; for (let i = 0; i < 8 * 25; i++) g.step(); const cs = g.s.companies.filter((x) => x.status === 'listed' && !x.action).slice(0, 3); for (const x of cs) g.marketOrder(x.id, 'buy', Math.floor(2e6 / x.price)); g.afterChange(); return cs.map((x) => ({ id: x.id, name: x.name })); });

  // ---- 常駐ハンドル：どの画面にも出る・開閉できる・既存のボタンに重ならない
  const screens = ['home', 'market', 'portfolio', `stock-${ids[0].id}`, 'funds', 'firm', 'world', 'news', 'career', 'estate', 'casino', 'casino-roulette', 'lottery', 'racing', 'more', 'options', 'advisor', 'history', 'stocks', 'bonds', 'dividend', 'inbox', 'help', 'calendar', 'sectors'];
  let allOk = true, bad = [];
  for (const s of screens) {
    await go(s, 260);
    const h = pg.locator('.ac-handle');
    if (await h.count() !== 1 || !(await h.isVisible())) { allOk = false; bad.push(`${s}:handle`); continue; }
    await h.click(); await pg.waitForTimeout(330);
    if (await pg.locator('.ac-root.open .ac-panel').count() !== 1) { allOk = false; bad.push(`${s}:open`); }
    await pg.locator('.ac-handle').click(); await pg.waitForTimeout(330);
    if (await pg.locator('.ac-root.open').count() !== 0) { allOk = false; bad.push(`${s}:close`); }
    if (!(await noOverflow())) { allOk = false; bad.push(`${s}:overflow`); }
  }
  check(`${t} ${screens.length}画面でハンドルが出て、開閉できる`, allOk, bad.join(','));
  await go('home');
  const hb = await pg.locator('.ac-handle').boundingBox();
  check(`${t} ハンドルは右端の細いタブ（幅36px以下）`, hb.width <= 36 && hb.x + hb.width >= W - 1, JSON.stringify(hb));
  if (mob) {
    const nb = await pg.locator('.bottom-nav').boundingBox(), tb = await pg.locator('.topbar').boundingBox();
    check(`${t} ハンドルが上部バー・下部ナビに重ならない`, hb.y > tb.y + tb.height && hb.y + hb.height < nb.y, `${hb.y}-${hb.y + hb.height} nav ${nb.y}`);
  }
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/chat_closed_${W}.png` });

  // ---- 開く：幅・入力欄・あいさつ
  await pg.locator('.ac-handle').click(); await pg.waitForTimeout(350);
  const pb = await pg.locator('.ac-panel').boundingBox();
  if (mob) check(`${t} パネルは画面幅の85〜95%`, pb.width / W >= 0.85 && pb.width / W <= 0.95, (pb.width / W).toFixed(2));
  else check(`${t} パネルは右側に約390px`, Math.abs(pb.width - 392) < 4 && Math.abs(pb.x + pb.width - W) < 2, pb.width);
  check(`${t} 入力欄の文字は16px（iPhoneで拡大されない）`, await pg.evaluate(() => getComputedStyle(document.querySelector('.ac-input textarea')).fontSize) === '16px');
  const ib = await pg.locator('.ac-input').boundingBox();
  check(`${t} 入力欄が画面内にある`, ib.y + ib.height <= H + 1, ib.y + ib.height);

  // ---- 質問と文脈
  await ask('今おすすめの株は？');
  let tx = await lastAi().innerText();
  check(`${t} おすすめ：候補のカードと理由と注意書き`, (await lastAi().locator('.ac-card').count()) >= 2 && tx.includes('選んだ理由') && tx.includes('保証'), tx.slice(0, 40));
  const names = await lastAi().locator('.ac-card-h b').allInnerTexts();
  await ask('その中でリスクが低いのは？');
  tx = await lastAi().innerText();
  check(`${t} 文脈：「その中で」が直前の候補を指す`, tx.includes('リスクが低い') && names.some((n) => tx.includes(n.split('（')[0])), tx.slice(0, 60));
  await ask('100万円買ったらどうなる？');
  tx = await lastAi().innerText();
  check(`${t} 文脈：「100万円買ったら」が直前の銘柄の試算になる`, tx.includes('100万円') && tx.includes('試算') && (await lastAi().locator('table').count()) >= 1, tx.slice(0, 60));
  check(`${t} 試算の回答に購入ボタンがある`, (await lastAi().locator('.ac-act.buy').count()) === 1);

  // ---- 確認ダイアログと実行（二重に実行されない）
  const before = await pg.evaluate(() => ({ cash: window.__game.s.cash, trades: window.__game.s.trades.length }));
  await lastAi().locator('.ac-act.buy').click(); await pg.waitForTimeout(300);
  const mt = await pg.locator('.modal').innerText();
  check(`${t} 購入の前に確認ダイアログ（数量・手数料・実行後の現金）`, mt.includes('購入の確認') && mt.includes('手数料') && mt.includes('実行後の現金'));
  const mid = await pg.evaluate(() => ({ cash: window.__game.s.cash, trades: window.__game.s.trades.length }));
  check(`${t} 確認を出しただけでは何も実行されない`, mid.cash === before.cash && mid.trades === before.trades);
  const mb = await pg.locator('.modal').boundingBox();
  check(`${t} 確認ダイアログが画面内に収まる`, mb.x >= -1 && mb.x + mb.width <= W + 1 && mb.y >= -1 && mb.y + mb.height <= H + 1, JSON.stringify(mb));
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/chat_confirm_${W}.png` });
  const okBtn = pg.locator('.modal .ac-cf-btns .btn.buy');
  await okBtn.dblclick({ delay: 20 }).catch(() => okBtn.click()); await pg.waitForTimeout(400);
  const after = await pg.evaluate(() => ({ cash: window.__game.s.cash, trades: window.__game.s.trades.length, led: window.__game.s.ledger?.length }));
  check(`${t} 確定で1回だけ約定する（連打しても1回）`, after.trades === before.trades + 1 && after.cash < before.cash, `${before.trades}→${after.trades}`);
  check(`${t} 実行後はボタンが「済み」になり、もう押せない`, (await pg.locator('.ac-done').count()) === 1 && (await lastAi().locator('.ac-act.buy').count()) === 0);

  // ---- やめる → 何も起きない
  await ask('損切りしたほうがいい？');
  const sellBtn = lastAi().locator('.ac-act.sell');
  if (await sellBtn.count()) {
    const b0 = await pg.evaluate(() => window.__game.s.trades.length);
    await sellBtn.first().click(); await pg.waitForTimeout(250);
    await pg.locator('.modal .ac-cf-btns .btn').first().click(); await pg.waitForTimeout(250);
    check(`${t} 「やめる」で売却は実行されない`, (await pg.evaluate(() => window.__game.s.trades.length)) === b0 && (await pg.locator('.modal').count()) === 0);
  }

  // ---- 画面の文脈：銘柄の画面で「これ」
  if (mob) { await pg.locator('.ac-handle').click(); await pg.waitForTimeout(300); }
  await go(`stock-${ids[1].id}`, 500);
  if (mob) { await pg.locator('.ac-handle').click(); await pg.waitForTimeout(350); }
  const kept = await pg.locator('.ac-msg').count();
  check(`${t} 画面を移動しても会話が残る`, kept >= 8, kept);
  if (!mob) check(`${t} チャットを開いたまま画面を移動できる`, (await pg.locator('.ac-root.open').count()) === 1 && (await pg.evaluate(() => location.hash)).includes('stock-'));
  await ask('これ買ったほうがいい？');
  tx = await lastAi().innerText();
  check(`${t} 画面の文脈：「これ」が表示中の銘柄になる`, tx.includes(ids[1].name), tx.slice(0, 50));
  check(`${t} 銘柄の回答に株価のグラフと良い点・気になる点`, (await lastAi().locator('.ac-line').count()) === 1 && (await lastAi().locator('.ac-pc').count()) === 1);
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/chat_stock_${W}.png` });
  await ask('ポートフォリオを評価して');
  check(`${t} ポートフォリオ：構成比・表・リスク評価`, (await lastAi().locator('.ac-pie').count()) === 1 && (await lastAi().locator('table').count()) >= 1 && (await lastAi().locator('.ac-risk').count()) === 1);
  check(`${t} 回答の中で横にはみ出さない`, await pg.evaluate(() => { const p = document.querySelector('.ac-body'); return p.scrollWidth <= p.clientWidth + 1; }));
  if (SHOTS) await pg.screenshot({ path: `${SHOTS}/chat_pf_${W}.png` });
  await ask('今の世界経済はどんな状況？');
  check(`${t} 世界経済：国の表`, (await lastAi().locator('table').count()) >= 2);
  await ask('PERとは？');
  check(`${t} 用語の説明`, (await lastAi().innerText()).includes('株価'));
  await ask('明日の株価を教えて');
  check(`${t} 将来の株価は「分からない」と答える`, (await lastAi().innerText()).includes('分かりません'));
  await ask('ルーレットで勝つ方法は？');
  check(`${t} カジノの必勝法は示さない`, (await lastAi().innerText()).includes('必ず勝てる方法はありません'));
  await ask('今日の夕飯は何がいい？');
  check(`${t} 範囲外の質問には「答えられない」と返す`, (await lastAi().innerText()).includes('お答えできません'));
  await ask('この画面の見方を教えて');
  check(`${t} いまの画面の説明`, (await lastAi().innerText()).includes('いま開いているのは'));

  // ---- 移動ボタン
  await ask('今の世界経済はどんな状況？');
  await lastAi().locator('.ac-act.link', { hasText: '世界経済を見る' }).click(); await pg.waitForTimeout(500);
  check(`${t} 移動ボタンで画面が変わる`, (await pg.evaluate(() => location.hash)) === '#world');
  if (mob) check(`${t} スマホでは移動するとパネルを閉じる（画面が見える）`, (await pg.locator('.ac-root.open').count()) === 0);
  else check(`${t} パソコンでは移動してもパネルは開いたまま`, (await pg.locator('.ac-root.open').count()) === 1);

  // ---- 自動アドバイスと未読バッジ（閉じているとき）
  if ((await pg.locator('.ac-root.open').count()) === 1) { await pg.locator('.ac-handle').click(); await pg.waitForTimeout(320); }
  const n0 = await pg.evaluate(() => { const g = window.__game; g.advisor.push('holdfall', 3, '保有株が1日で大きく下げました', '確認用のお知らせです。', '/portfolio', 'e2e:fall', 5, true); g.advisor.push('holdfall', 3, '保有株が1日で大きく下げました', '確認用のお知らせです。', '/portfolio', 'e2e:fall', 5); g.afterChange(); return g.advisor.st.notices.length; });
  await pg.waitForTimeout(400);
  const badge = await pg.locator('.ac-badge').count();
  check(`${t} 重要な助言があると、ハンドルに未読のバッジ（同じ内容は1件だけ）`, badge === 1 && n0 >= 1 && (await pg.locator('.ac-badge').innerText()) === '1', `notices=${n0}`);
  await pg.locator('.ac-handle').click(); await pg.waitForTimeout(350);
  check(`${t} 開くとバッジが消え、お知らせが会話に入る`, (await pg.locator('.ac-badge').count()) === 0 && (await pg.locator('.ac-pro').count()) === 1);
  const pros = await pg.locator('.ac-pro').count();
  await pg.evaluate(() => { const g = window.__game; for (let i = 0; i < 16; i++) g.step(); g.afterChange(); });
  await pg.waitForTimeout(300);
  check(`${t} 同じお知らせを続けて出さない`, (await pg.locator('.ac-pro').count()) <= pros + 3, `${pros}→${await pg.locator('.ac-pro').count()}`);

  // ---- 再読み込みしても履歴が残る
  const cnt = await pg.locator('.ac-msg').count();
  await pg.locator('.ac-handle').click(); await pg.waitForTimeout(320);
  await pg.evaluate(() => window.__saveNow?.()); await pg.waitForTimeout(700);
  await pg.reload(); await pg.waitForTimeout(1800);
  const afterReload = await pg.evaluate(() => JSON.parse(localStorage.getItem('meridian.chat.v1.1') || '{}').msgs?.length ?? 0);
  check(`${t} 会話の履歴が端末に保存されている`, afterReload >= Math.min(cnt, 20), `${cnt} → ${afterReload}`);

  // ---- 設定
  await go('options', 600);
  check(`${t} 設定に「AIアドバイザー（チャット）」がある`, (await pg.locator('#chat-settings').count()) === 1);
  check(`${t} 設定画面が横にはみ出さない`, await noOverflow());
  if (SHOTS) { await pg.locator('#chat-settings').scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${SHOTS}/chat_settings_${W}.png` }); }
  await pg.locator('#chat-settings .set-row', { hasText: '常駐アイコンを表示' }).locator('input').click({ force: true }); await pg.waitForTimeout(250);
  check(`${t} 常駐アイコンをオフにするとハンドルが消える`, (await pg.locator('.ac-handle').count()) === 0);
  await pg.locator('#chat-settings .set-row', { hasText: '常駐アイコンを表示' }).locator('input').click({ force: true }); await pg.waitForTimeout(250);
  check(`${t} オンに戻すとハンドルが出る`, (await pg.locator('.ac-handle').count()) === 1);
  // 外部AI：許可の確認が出る。許可しなければ内蔵型のまま
  await pg.locator('#chat-settings .seg[aria-label="AIエンジン"] button', { hasText: '外部AI' }).click(); await pg.waitForTimeout(250);
  check(`${t} 外部AIを選ぶと、データ送信の許可を確かめる`, (await pg.locator('.modal').innerText()).includes('許可しますか'));
  await pg.locator('.modal .ac-cf-btns .btn').first().click(); await pg.waitForTimeout(200);
  check(`${t} 許可しなければ内蔵型のまま`, (await pg.evaluate(() => JSON.parse(localStorage.getItem('kabu-casino:settings') || '{}').chat?.engine ?? 'builtin')) === 'builtin');
  // 外部AIを許可してもキーがなければ内蔵型が答える（通信しない）
  await pg.locator('#chat-settings .seg[aria-label="AIエンジン"] button', { hasText: '外部AI' }).click(); await pg.waitForTimeout(200);
  await pg.locator('.modal .ac-cf-btns .btn.gold').click(); await pg.waitForTimeout(250);
  const reqs = []; pg.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) reqs.push(r.url()); });
  await pg.locator('.ac-handle').click(); await pg.waitForTimeout(350);
  await ask('PERとは？');
  tx = await lastAi().innerText();
  check(`${t} キーがない外部AIは内蔵型に切り替えて答える（外部へ通信しない）`, tx.includes('内蔵型で答えました') && tx.includes('株価') && reqs.length === 0, reqs.join(','));
  await pg.locator('.ac-handle').click(); await pg.waitForTimeout(320);
  // v26.3 MCPサーバー：外部AIの設定の中に出る。オンにするときに許可を確かめる。https だけ。トークンは設定に入らない
  check(`${t} MCPサーバーの設定が出る`, (await pg.locator('[data-mcp]').count()) === 1);
  const mcpBox = pg.locator('[data-mcp]');
  await mcpBox.locator('.row', { hasText: 'MCPサーバーを使う' }).locator('input').click({ force: true }); await pg.waitForTimeout(250);
  check(`${t} MCPをオンにすると許可を確かめる`, (await pg.locator('.modal').innerText()).includes('MCPサーバーを使いますか'));
  await pg.locator('[data-mcp-ok]').click(); await pg.waitForTimeout(250);
  await mcpBox.locator('[data-mcp-url]').fill('http://example.com/mcp'); await pg.waitForTimeout(150);
  check(`${t} http のURLは登録できない`, (await mcpBox.locator('[data-mcp-err]').count()) === 1 && await mcpBox.locator('[data-mcp-add]').isDisabled());
  await mcpBox.locator('input[aria-label="MCPサーバーの名前"]').fill('ニュース検索');
  await mcpBox.locator('[data-mcp-url]').fill('https://mcp.example.com/mcp');
  await mcpBox.locator('input[aria-label="認証トークン"]').fill('secret-token-123');
  await mcpBox.locator('[data-mcp-add]').click(); await pg.waitForTimeout(250);
  const st = await pg.evaluate(() => localStorage.getItem('kabu-casino:settings') || '');
  check(`${t} MCPサーバーを登録できる`, (await mcpBox.locator('[data-mcp-item]').count()) === 1 && JSON.parse(st).chat?.mcpOk === true);
  check(`${t} 認証トークンは設定・セーブに入らない`, !st.includes('secret-token-123') && !(await pg.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('meridian.chat.mcpTok')).some((k) => (localStorage.getItem(k) || '').includes('secret-token-123')))));
  check(`${t} MCPの設定が横にはみ出さない`, await noOverflow());
  if (SHOTS) { await mcpBox.scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${SHOTS}/chat_mcp_${W}.png` }); }
  await mcpBox.locator('[data-mcp-del]').click(); await pg.waitForTimeout(200);
  check(`${t} MCPサーバーを削除できる（トークンも消える）`, (await mcpBox.locator('[data-mcp-item]').count()) === 0 && !(await pg.evaluate(() => (localStorage.getItem('meridian.chat.mcpTok') || '').includes('secret'))));
  // アドバイザーをオフ
  await pg.locator('#chat-settings .set-row', { hasText: 'AIアドバイザーを使う' }).locator('input').click({ force: true }); await pg.waitForTimeout(250);
  check(`${t} アドバイザーをオフにするとハンドルもパネルも出ない`, (await pg.locator('.ac-handle').count()) === 0 && (await pg.locator('.ac-panel').count()) === 0);
  check(`${t} コンソールにエラーがない`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fails.length ? `\nFAILED ${fails.length}: ${fails.join(' / ')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
