# 投資信託・積立のブラウザ総合テスト（PC・スマホ）：購入→積立作成→日付を進める→保存して再読み込み→二重積立がない
import sys
from playwright.sync_api import sync_playwright
URL = 'http://localhost:4173/'
ok = True
def check(c, msg):
    global ok
    print(('PASS ' if c else 'FAIL ') + msg)
    ok = ok and c

def run(p, mobile):
    tag = '[スマホ] ' if mobile else '[PC] '
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}));localStorage.setItem('kabu-casino:settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('kabu-casino:settings')||'{}'),{speed:0})));")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text else None)
    pg.goto(URL + '?debug#funds'); pg.wait_for_function('!!window.__game && window.__ready'); pg.wait_for_timeout(800)
    pg.evaluate("window.__game.s.cash = 5_000_000")
    # 購入
    pg.locator('tr', has_text='メリディアン全世界株式インデックス').get_by_role('button', name='買う').click()
    pg.wait_for_timeout(300)
    pg.get_by_role('button', name='100,000円購入する').click()
    pg.wait_for_timeout(300)
    u = pg.evaluate("window.__game.funds.st.hold.gac?.u ?? 0")
    check(u > 0, tag + f'画面からファンドを購入（{u:.2f}口）')
    nav_ok = pg.evaluate("(() => { const t = window.__game.funds.st.trades[0]; return t.amt === 100000 && Math.abs(t.q * t.px - t.amt) < 0.01; })()")
    check(nav_ok, tag + '購入額＝口数×約定時の基準価額')
    # 積立を作る
    pg.evaluate("location.hash = 'funds-plans'"); pg.wait_for_timeout(500)
    # 資金を増やしたことによるランクアップ表示などを閉じる
    for _ in range(3):
        if not pg.locator('.overlay').count(): break
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        if pg.locator('.overlay').count(): pg.locator('.overlay').first.click(position={'x': 5, 'y': 5}); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='積立を新しく作る').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button', name='毎日', exact=True).click()
    pg.get_by_role('button', name='保存して積立を開始').click(); pg.wait_for_timeout(300)
    n = pg.evaluate("window.__game.funds.st.plans.filter(p => p.enabled).length")
    check(n == 1, tag + '積立を作成して有効化')
    # 日付を進める（10日）
    pg.evaluate("for (let i = 0; i < 80; i++) window.__game.step()")
    runs = pg.evaluate("window.__game.funds.st.runs.length")
    check(runs >= 9, tag + f'毎日積立が実行される（{runs}回）')
    keys = pg.evaluate("window.__game.funds.st.runs.map(r => r.key)")
    check(len(keys) == len(set(keys)), tag + '実行IDの重複なし')
    pg.wait_for_timeout(300)
    pg.wait_for_timeout(1500)
    total = pg.evaluate("Math.round(window.__game.totalAssets())")
    day = pg.evaluate("window.__game.day")
    pg.reload(); pg.wait_for_function('!!window.__game && window.__ready'); pg.wait_for_timeout(1500)
    total2 = pg.evaluate("Math.round(window.__game.totalAssets())")
    day2 = pg.evaluate("window.__game.day")
    runs2 = pg.evaluate("window.__game.funds.st.runs.length")
    check(day2 == day, tag + f'再読み込み後の日付 {day2} == {day}')
    check(abs(total2 - total) <= 2, tag + f'再読み込み後の総資産 ¥{total2:,} == ¥{total:,}')
    check(runs2 == runs, tag + f'再読み込みで積立が二重に実行されない（{runs2}回）')
    for h in ['funds', 'fund-gac', 'funds-plans', 'funds-compare', 'funds-analysis', 'funds-sim', 'funds-income']:
        pg.evaluate(f"location.hash = '{h}'"); pg.wait_for_timeout(400)
    sw = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    check(sw, tag + '横方向にはみ出さない（ページ全体）')
    check(not errs, tag + f'コンソールエラーなし {errs[:3]}')
    b.close()

with sync_playwright() as p:
    run(p, False)
    run(p, True)
print('ALL OK' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
