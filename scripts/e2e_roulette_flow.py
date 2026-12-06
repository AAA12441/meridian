# ルーレットのブラウザ総合テスト（資金の整合・二重スピン・スキップ・ボールと結果の一致・画面移動・再読み込み）
# 使い方: npx vite preview --port 4186 & python3 scripts/e2e_roulette_flow.py http://localhost:4186/
import sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/'
ROUNDS = int(__import__('os').environ.get('ROUNDS', '10'))
fails = []

def check(cond, msg):
    if not cond:
        fails.append(msg)
        print('NG', msg)

def g(pg, expr):
    return pg.evaluate(f"() => {{ const G = window.__game; return {expr}; }}")

def place(pg, pts):
    svg = pg.locator('svg.rl-table').first
    svg.evaluate("e => e.scrollIntoView({block: 'center'})")
    pg.wait_for_timeout(150)
    bb = svg.bounding_box()
    for fx, fy in pts:
        pg.mouse.click(bb['x'] + bb['width'] * fx, bb['y'] + bb['height'] * fy)
        pg.wait_for_timeout(60)

def wait_idle(pg, ms=15000):
    pg.wait_for_function("() => window.__rlPerf && !window.__rlPerf().spinning && !!document.querySelector('.rl-res') && ['配当処理完了', 'ベット受付中'].includes(document.querySelector('.rl-phase li.now')?.textContent)", timeout=ms)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + '?debug'); pg.wait_for_timeout(1200)
    pg.evaluate("() => { window.__game.s.cash = 4.9e6; window.__game.afterChange(); }")
    pg.evaluate("location.hash='/casino/roulette'"); pg.wait_for_timeout(1200)
    spin = pg.locator('button.rl-spin')
    layouts = [[(0.3, 0.2), (0.5, 0.5)], [(0.9, 0.85), (0.15, 0.1)], [(0.45, 0.17), (0.62, 0.33)], [(0.08, 0.35), (0.97, 0.2), (0.7, 0.68)]]
    for i in range(ROUNDS):
        place(pg, layouts[i % len(layouts)])
        c0 = g(pg, 'G.s.cash'); r0 = g(pg, 'G.s.stats.casinoRounds')
        total = int(pg.locator('.rl-total').inner_text().replace('¥', '').replace('円', '').replace(',', ''))
        check(total > 0, f'round {i}: bet placed')
        # 二重スピン：ダブルクリック＋連打
        spin.dblclick(); pg.mouse.click(0, 0)
        spin.click(force=True) if spin.is_enabled() else None
        pg.wait_for_timeout(250)
        check(abs(g(pg, 'G.s.cash') - (c0 - total)) < 1e-6, f'round {i}: debited once ({c0}->{g(pg, "G.s.cash")}, bet {total})')
        check(g(pg, 'G.s.pendingCasino.length') == 1, f'round {i}: one pending round')
        if i % 2 == 1:
            pg.wait_for_timeout(900)
            sk = pg.locator('button', has_text='演出をスキップ')
            if sk.count(): sk.first.click()
        wait_idle(pg)
        pg.wait_for_timeout(900)
        n = g(pg, 'G.s.rouletteHistory[0]')
        pocket = pg.evaluate("() => window.__rlPerf().pocket")
        payout = g(pg, 'G.s.rouletteRounds[0].payout')
        check(pocket == n, f'round {i}: ball pocket {pocket} == result {n}')
        check(g(pg, 'G.s.pendingCasino.length') == 0, f'round {i}: settled')
        check(g(pg, 'G.s.stats.casinoRounds') == r0 + 1, f'round {i}: one settlement')
        check(abs(g(pg, 'G.s.cash') - (c0 - total + payout)) < 1e-6, f'round {i}: cash = c0 - bet + payout')
        shown = pg.locator('.rl-res-n').inner_text() if pg.locator('.rl-res-n').count() else None
        check(shown == str(n), f'round {i}: shown number {shown} == {n}')
        print(f'round {i}: n={n} pocket={pocket} bet={total} payout={payout}')
        pg.wait_for_timeout(1500)

    # 画面移動（回転中に離れる）：精算は1回だけ
    place(pg, [(0.3, 0.2)])
    c0 = g(pg, 'G.s.cash'); r0 = g(pg, 'G.s.stats.casinoRounds')
    total = int(pg.locator('.rl-total').inner_text().replace('¥', '').replace('円', '').replace(',', ''))
    try:
        spin.click(timeout=5000)
    except Exception:
        pg.screenshot(path='/tmp/rl/e2e_fail.png'); raise
    pg.wait_for_timeout(1200)
    pay = g(pg, 'G.s.pendingCasino[0].payout')
    pg.evaluate("location.hash='/casino'"); pg.wait_for_timeout(800)
    check(g(pg, 'G.s.pendingCasino.length') == 0, 'navigate: settled on leave')
    check(g(pg, 'G.s.stats.casinoRounds') == r0 + 1, 'navigate: one settlement')
    check(abs(g(pg, 'G.s.cash') - (c0 - total + pay)) < 1e-6, 'navigate: cash consistent')
    pg.evaluate("location.hash='/casino/roulette'"); pg.wait_for_timeout(1200)

    # 再読み込み（回転中）：保存されていた保留分が読み込み時に1回だけ精算される
    place(pg, [(0.5, 0.5), (0.2, 0.9)])
    c0 = g(pg, 'G.s.cash'); r0 = g(pg, 'G.s.stats.casinoRounds')
    total = int(pg.locator('.rl-total').inner_text().replace('¥', '').replace('円', '').replace(',', ''))
    spin.click(); pg.wait_for_timeout(1200)
    pay = g(pg, 'G.s.pendingCasino[0].payout')
    pg.reload(); pg.wait_for_timeout(2500)
    check(g(pg, 'G.s.pendingCasino.length') == 0, 'reload: settled on load')
    check(g(pg, 'G.s.stats.casinoRounds') == r0 + 1, f'reload: one settlement ({g(pg, "G.s.stats.casinoRounds")} vs {r0 + 1})')
    check(abs(g(pg, 'G.s.cash') - (c0 - total + pay)) < 1e-6, f'reload: cash consistent ({g(pg, "G.s.cash")} vs {c0 - total + pay})')

    # 現金不足：置けない
    pg.evaluate("location.hash='/casino/roulette'"); pg.wait_for_timeout(1200)
    pg.evaluate("() => { window.__game.s.cash = 1500; window.__game.afterChange(); }"); pg.wait_for_timeout(300)
    try:
        pg.locator('.rl-chip-btn').nth(2).click(timeout=5000)
    except Exception:
        pg.screenshot(path='/tmp/rl/e2e_fail2.png'); print(pg.locator('.rl-chip-btn').nth(0).evaluate('e => e.outerHTML.slice(0,200)')); raise
    place(pg, [(0.3, 0.2), (0.4, 0.2), (0.5, 0.2), (0.6, 0.2), (0.7, 0.2), (0.8, 0.2)])
    total = int(pg.locator('.rl-total').inner_text().replace('¥', '').replace('円', '').replace(',', ''))
    check(total == 1000, f'insufficient: total {total} == 1000 (cash 1500, 1000 chips)')
    check(not errs, f'page errors: {errs}')
    b.close()

print(json.dumps({'ok': not fails, 'fails': fails}, ensure_ascii=False))
sys.exit(1 if fails else 0)
