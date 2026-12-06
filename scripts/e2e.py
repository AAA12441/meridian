import re, sys
from playwright.sync_api import sync_playwright
URL='http://localhost:4173/'
def num(s): return float(re.sub(r'[^\d.\-]', '', s.replace('−','-')) or 0)
ok = True
def check(cond, msg):
    global ok
    print(('PASS ' if cond else 'FAIL ') + msg)
    ok = ok and cond
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width':1440,'height':900})
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    # v16：この確認では重要な出来事で時間を止めない（判断の画面は scripts/e2e_decide.py で確認する）
    ctx.add_init_script("(() => { const k='kabu-casino:settings'; let s={}; try { s=JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){} s.pause={level:'major',cats:{firm:false,invest:false,world:false,career:false}}; localStorage.setItem(k, JSON.stringify(s)); })()")
    pg = ctx.new_page()
    errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(1200)
    # 一時停止して状態を固定
    pg.click('button[aria-label="一時停止"]')
    cash0 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    check(cash0 == 1_000_000, f'初期現金 {cash0}')
    # 株式購入
    pg.evaluate("location.hash='/stock/c0'"); pg.wait_for_timeout(800)
    pg.fill('#ord-qty', '100')
    pg.wait_for_timeout(200)
    total_txt = pg.locator('.order-preview .total .num').inner_text()
    expected = num(total_txt)
    btn = pg.locator('button:has-text("成行で買う")')
    # 連打
    for _ in range(5): btn.click(force=True, no_wait_after=True)
    pg.wait_for_timeout(500)
    cash1 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    check(abs((cash0 - cash1) - expected) < 2, f'購入後の現金減少 {cash0-cash1} ≈ 支払総額 {expected}（連打しても1回分）')
    held = pg.locator('.dl dd').first.inner_text()
    check('100' in held, f'保有株数 {held}')
    # 売却
    pg.click('button:has-text("売る")')
    pg.click('.pct-row button:has-text("100%")')
    pg.wait_for_timeout(200)
    recv = num(pg.locator('.order-preview .total .num').inner_text())
    pg.click('button:has-text("成行で売る")'); pg.wait_for_timeout(500)
    cash2 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    check(abs((cash2 - cash1) - recv) < 2, f'売却後の現金増加 {cash2-cash1} ≈ 受取総額 {recv}')
    check(cash2 < cash0, '即時売買では損失（スプレッド・手数料）')
    # 指値注文と取消
    pg.click('button:has-text("買う")'); pg.click('.seg button:has-text("指値")')
    pg.fill('#ord-price', '1000'); pg.fill('#ord-qty', '100'); pg.wait_for_timeout(100)
    pg.click('button:has-text("指値で買い注文を出す")'); pg.wait_for_timeout(400)
    cash3 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    check(cash3 < cash2, f'指値で現金が拘束される {cash2-cash3}')
    pg.click('button:has-text("取消")'); pg.wait_for_timeout(300)
    cash4 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    check(abs(cash4 - cash2) < 1, '取消で拘束が解除される')
    # ルーレット（演出スキップON）
    pg.evaluate("location.hash='/settings'"); pg.wait_for_timeout(500)
    pg.click('input[aria-label="演出をスキップ"]', force=True); pg.wait_for_timeout(200)
    # ルーレットの検証は scripts/e2e_roulette.py に移動
    # スロット30回
    pg.evaluate("location.hash='/casino/slots/cyber'"); pg.wait_for_timeout(800)
    b0 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    for i in range(30):
        pg.click('button.spin-btn'); pg.wait_for_timeout(120)
    pg.wait_for_timeout(1500)
    state = pg.evaluate("JSON.stringify(window.__game ? 1 : 0)")
    b1 = num(pg.locator('.tb-stat').nth(0).locator('.value').inner_text())
    hist_rows = pg.locator('.panel table.t tbody tr').count()
    check(b1 >= 0, f'スロット後の現金 {b0} → {b1}（履歴 {hist_rows}行）')
    # 保存して再読み込み
    pg.evaluate("location.hash='/'"); pg.wait_for_timeout(9000)
    total_before = pg.locator('.tb-total .value').inner_text()
    pg.reload(); pg.wait_for_timeout(1500)
    total_after = pg.locator('.tb-total .value').inner_text()
    check(total_before == total_after, f'リロード後の総資産 {total_before} == {total_after}')
    check(not errs, 'コンソールエラーなし ' + ' | '.join(errs[:5]))
    b.close()
print('ALL OK' if ok else 'SOME FAILED')
