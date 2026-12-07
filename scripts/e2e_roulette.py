"""ルーレット改修のブラウザ検証（境界線・交差点へのチップ配置、ドラッグ＆ドロップ、精算額の一致、スマホ操作）"""
import re, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4174/'
ZW, W, H, DOZ = 56, 60, 60, 180
RED = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}
ok = True


def check(cond, msg):
    global ok
    print(('PASS ' if cond else 'FAIL ') + msg)
    ok = ok and bool(cond)


def num(s):
    return float(re.sub(r'[^\d.\-]', '', s) or 0)


def client(pg, x, y):
    return pg.evaluate("""([x, y]) => { const s = document.querySelector('svg.rl-table'); s.scrollIntoView({block:'center'});
      const v = s.dataset.v === '1'; const m = s.getScreenCTM(); const p = s.createSVGPoint(); p.x = v ? -y : x; p.y = v ? x : y; const r = p.matrixTransform(m); return [r.x, r.y]; }""", [x, y])


SPOTS = [
    ('スプリット 17・20', (ZW + 6 * W, 90), {17, 20}, 17),
    ('コーナー 25・26・28・29', (ZW + 9 * W, 120), {25, 26, 28, 29}, 8),
    ('ストリート 7・8・9', (ZW + 2 * W + 30, DOZ), {7, 8, 9}, 11),
    ('シックスライン 31・32・33・34・35・36', (ZW + 11 * W, DOZ), set(range(31, 37)), 5),
    ('ファーストフォー 0・1・2・3', (ZW, DOZ), {0, 1, 2, 3}, 8),
    ('赤', (ZW + 4 * W + 60, DOZ + 48 + 24), RED, 1),
]


def cash_of(pg):
    t = pg.locator('.casino-head .right .num').nth(1).inner_text()
    return num(t)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # ===== PC =====
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL + '#options'); pg.wait_for_timeout(1200)
    pg.click('button[aria-label="一時停止"]')
    pg.click('input[aria-label="演出をスキップ"]', force=True)
    pg.evaluate("location.hash='casino-roulette'"); pg.wait_for_timeout(900)
    pg.screenshot(path='shots/rl_desktop_empty.png')
    for label, (x, y), _, _ in SPOTS:
        cx, cy = client(pg, x, y)
        pg.mouse.move(cx, cy); pg.wait_for_timeout(80)
        if label.startswith('スプリット'):
            prev = pg.locator('.rl-preview').inner_text()
            check('スプリット' in prev and '17' in prev and '17倍' in prev, 'ホバーでプレビュー表示（スプリット・17倍）')
            pg.screenshot(path='shots/rl_desktop_hover.png')
        pg.mouse.click(cx, cy); pg.wait_for_timeout(120)
    # ドラッグ＆ドロップ：100円チップをストレート5へ
    chip = pg.locator('button[aria-label^="100円チップ"]')
    bb = chip.bounding_box()
    tx, ty = client(pg, ZW + W + 30, 90)
    pg.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2)
    pg.mouse.down(); pg.mouse.move(bb['x'] + 30, bb['y'] - 40, steps=4); pg.mouse.move(tx, ty, steps=10); pg.mouse.up()
    pg.wait_for_timeout(200)
    listing = pg.locator('.rl-betlist').inner_text()
    for label, *_ in SPOTS:
        check(label in listing, f'ベット内訳に「{label}」')
    check('ストレート 5' in listing, 'ドラッグ＆ドロップでストレート5に配置')
    # 同一箇所への追加（ドロップしたチップが選択されるので1,000円に戻す）
    pg.click('button[aria-label^="1,000円チップ"]')
    cx, cy = client(pg, ZW + 6 * W, 90); pg.mouse.click(cx, cy); pg.wait_for_timeout(100)
    amt = pg.locator('input[aria-label="スプリット 17・20の金額"]').input_value()
    check(amt == '2000', f'同じ位置に2枚で2,000円（{amt}）')
    total_txt = pg.locator('.casino-head .right .num').nth(0).inner_text()
    check(num(total_txt) == 7100, f'ベット合計 {total_txt}')
    pg.screenshot(path='shots/rl_desktop_bets.png', full_page=True)
    before = cash_of(pg)
    pg.click('button:has-text("スピン")'); pg.wait_for_timeout(1500)
    pg.wait_for_selector('.rl-res-n', timeout=8000); n = int(pg.locator('.rl-res-n').first.inner_text())
    after = cash_of(pg)
    stakes = {'スプリット 17・20': 2000}
    payout = 0
    for label, _, nums, odds in SPOTS:
        st = stakes.get(label, 1000)
        if n in nums:
            payout += st * (odds + 1)
    if n == 5:
        payout += 100 * 36
    exp = payout - 7100
    check(abs((after - before) - exp) < 1, f'出目{n}：現金の増減 {after - before} = 計算上の純損益 {exp}')
    pg.screenshot(path='shots/rl_desktop_result.png')
    pg.wait_for_timeout(600)
    # 前回と同じ・2倍・半額・取消
    pg.click('button:has-text("前回と同じ")'); pg.wait_for_timeout(150)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 7100, "前回と同じベットを再現")
    pg.click('button[aria-label="2倍"]'); pg.wait_for_timeout(150)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 14200, "2倍")
    pg.click('button[aria-label="半額"]'); pg.wait_for_timeout(150)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 7100, "半額")
    pg.click('button[aria-label="赤を取り消す"]'); pg.wait_for_timeout(150)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 6100, "個別取消")
    pg.click('button:has-text("1つ戻す")'); pg.wait_for_timeout(150)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 7100, "1つ戻す")
    # レーストラック：ヴォワザン
    pg.click('button[role=tab]:has-text("レーストラック")'); pg.wait_for_timeout(300)
    pg.click('button[aria-label="全ベット削除"]'); pg.wait_for_timeout(100)
    pg.locator('.rl-zone').nth(2).click(); pg.wait_for_timeout(200)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 9000, 'ヴォワザン（9枚）を展開して配置')
    pg.screenshot(path='shots/rl_desktop_track.png')
    check(not errs, 'コンソールエラーなし ' + ' | '.join(errs[:3]))
    ctx.close()

    # ===== スマホ =====
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    ctx.add_init_script("localStorage.setItem('rl.confirm','1')")  # v21から既定は即配置。2回タップの確認は設定をオンにして試す
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    pg = ctx.new_page()
    pg.goto(URL + '#options'); pg.wait_for_timeout(1200)
    pg.click('button[aria-label="一時停止"]')
    pg.tap('input[aria-label="演出をスキップ"]', force=True)
    pg.evaluate("location.hash='casino-roulette'"); pg.wait_for_timeout(900)
    pg.screenshot(path='shots/rl_mobile_top.png')
    cx, cy = client(pg, ZW + 6 * W, 90)
    pg.touchscreen.tap(cx, cy); pg.wait_for_timeout(200)
    check(pg.locator('.rl-armedbar').is_visible() and 'スプリット' in pg.locator('.rl-armedbar').inner_text(), 'スマホ：1回目のタップは確認のみ（確認バーに対象を表示）')
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 0, 'スマホ：1回目ではベットされない')
    cx, cy = client(pg, ZW + 6 * W, 90)
    pg.touchscreen.tap(cx, cy); pg.wait_for_timeout(200)
    check(num(pg.locator('.casino-head .right .num').nth(0).inner_text()) == 1000, 'スマホ：2回目のタップで配置')
    pg.screenshot(path='shots/rl_mobile_zoom.png')
    pg.evaluate("document.querySelector('.rl2-main').scrollIntoView()")
    pg.screenshot(path='shots/rl_mobile_table.png', full_page=False)
    before = cash_of(pg)
    pg.tap('button:has-text("スピン")'); pg.wait_for_timeout(1500)
    pg.wait_for_selector('.rl-res-n', timeout=8000); n = int(pg.locator('.rl-res-n').first.inner_text())
    after = cash_of(pg)
    exp = (18000 if n in (17, 20) else 0) - 1000
    check(abs((after - before) - exp) < 1, f'スマホ：出目{n} 純損益 {after - before} = {exp}')
    pg.screenshot(path='shots/rl_mobile_full.png', full_page=True)
    ctx.close()
    b.close()
print('ALL OK' if ok else 'SOME FAILED')
