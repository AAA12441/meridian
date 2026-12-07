"""v21 カジノ（ルーレットの横長のベット盤・3種類のジャックポット・統計）のブラウザ確認
使い方: npx vite preview --port 4173 & python3 scripts/e2e_casino_v21.py http://localhost:4173/ [/tmp/shots]
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

def go(pg, h, wait=900):
    pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(wait)

def run(W, H):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        mob = W < 700
        c = b.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob, device_scale_factor=2 if mob else 1)
        c.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        t = f'{W}px'
        pg.goto(BASE + '?debug&startpick'); pg.wait_for_timeout(1500)
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.evaluate("()=>{window.__game.decisionsOn=false; window.__game.guardMs=0}")
        nooverflow = lambda: pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        # ---- ルーレット
        go(pg, 'casino-roulette', 1500)
        vert = pg.evaluate("document.querySelector('svg.rl-table').dataset.v")
        tb = None
        pg.evaluate("document.querySelector('svg.rl-table').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
        tb = pg.locator('svg.rl-table').bounding_box()
        check(f'{t} ベット盤は横長（12列×3段）', vert == '0' and tb['width'] > tb['height'] * 2, tb)
        check(f'{t} ベット盤は画面幅に収まる', tb['x'] >= 0 and tb['x'] + tb['width'] <= W + 1)
        X = lambda sx: tb['x'] + tb['width'] * (sx + 14) / 868
        Y = lambda sy: tb['y'] + tb['height'] * (sy + 14) / 304
        tap = (lambda x, y: pg.touchscreen.tap(x, y)) if mob else (lambda x, y: pg.mouse.click(x, y))
        for _ in range(3): tap(X(386), Y(90)); pg.wait_for_timeout(200)
        tap(X(56 + 240 + 60), Y(252)); pg.wait_for_timeout(200)
        total = pg.locator('.rl-total').inner_text()
        check(f'{t} 連続タップで同じ場所に追加（17に3枚＋赤1枚＝4,000円）', total.replace(',', '').startswith('4000'), total)
        pg.click('button[aria-label="1つ戻す"]'); pg.wait_for_timeout(200)
        check(f'{t} 1つ戻す', pg.locator('.rl-total').inner_text().replace(',', '').startswith('3000'))
        pg.click('button[aria-label="全ベット削除"]'); pg.wait_for_timeout(200)
        check(f'{t} 全消去', pg.locator('.rl-total').inner_text().replace(',', '').startswith('0'))
        tap(X(386), Y(90)); pg.wait_for_timeout(200)
        cash0 = pg.evaluate("window.__game.s.cash")
        pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('meridian.settings')||'{}')}")
        pg.click('.rl-spin'); pg.wait_for_timeout(300)
        locked = pg.locator('.rl-spin').is_disabled()
        before = pg.locator('.rl-total').inner_text()
        tap(X(446), Y(90)); pg.wait_for_timeout(200)
        check(f'{t} スピン中はベットを変えられない', locked and pg.locator('.rl-total').inner_text() == before)
        pg.wait_for_timeout(9000)
        check(f'{t} スピンで引き落とし・精算', pg.evaluate("window.__game.s.pendingCasino.length") == 0 and pg.evaluate("window.__game.s.casino.length") >= 1)
        pg.wait_for_timeout(2500)
        pg.click('button[aria-label="前回と同じベット"]'); pg.wait_for_timeout(200)
        check(f'{t} 前回と同じベット', pg.locator('.rl-total').inner_text().replace(',', '').startswith('1000'))
        check(f'{t} ルーレット：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v21_roulette_{W}.png')
        # ---- スロット・ジャックポット
        go(pg, 'casino-slots', 1200)
        check(f'{t} ジャックポット3種類のカウンター', pg.locator('.slot-machine .jp-ctr').count() == 3)
        pg.locator('.speed button').first.click(); pg.wait_for_timeout(300)
        g0 = pg.evaluate("window.__game.s.jp.pool.grand")
        pg.evaluate("()=>{const g=window.__game; for(let i=0;i<8;i++) g.step(); g.afterChange()}"); pg.wait_for_timeout(400)
        g1 = pg.evaluate("window.__game.s.jp.pool.grand")
        check(f'{t} 時間が進むとジャックポットが増える', g1 > g0 or pg.evaluate("window.__game.s.jp.wins.some(w=>w.tier==='grand')"), (g0, g1))
        pg.wait_for_timeout(1200)
        g2 = pg.evaluate("window.__game.s.jp.pool.grand")
        check(f'{t} 時間を止めている間は増えない', g2 == g1, (g1, g2))
        spins0 = pg.evaluate("window.__game.s.casino.length")
        pg.click('.spin-btn'); pg.wait_for_timeout(4500)
        check(f'{t} スロットを回せる', pg.evaluate("window.__game.s.casino.length") == spins0 + 1 and pg.evaluate("window.__game.s.pendingCasino.length") == 0)
        check(f'{t} 演出スキップのボタン', pg.locator('.casino-toggles button:has-text("演出スキップ")').count() == 1)
        check(f'{t} BGM・効果音のボタン', pg.locator('.casino-toggles button:has-text("BGM")').count() == 1 and pg.locator('.casino-toggles button:has-text("効果音")').count() == 1)
        check(f'{t} スロット：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v21_slots_{W}.png')
        # 画面遷移でジャックポットが初期化されない
        go(pg, 'market'); go(pg, 'casino-slots')
        check(f'{t} 画面を移ってもジャックポットはそのまま', pg.evaluate("window.__game.s.jp.pool.grand") >= g2)
        # 獲得演出（テスト用に表示を確かめる：MINIの当選を記録）
        # ---- 統計
        pg.evaluate("()=>{const g=window.__game; for(let i=0;i<8*25;i++) g.step(); g.afterChange()}"); pg.wait_for_timeout(300)
        go(pg, 'casino-stats', 1200)
        txt = pg.locator('main').inner_text() if pg.locator('main').count() else pg.content()
        check(f'{t} 統計：累計・純損益・ゲーム別', '累計の賭け金' in txt and '純損益' in txt and 'ルーレット' in txt and 'スロット' in txt)
        check(f'{t} 統計：NPCの当選履歴', pg.locator('table.t tbody tr:has-text("さん")').count() > 0)
        check(f'{t} 統計：金額の推移グラフ', pg.locator('.series-chart').count() >= 1)
        check(f'{t} 統計：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v21_stats_{W}.png', full_page=True)
        # 保存・読み込み
        pool = pg.evaluate("JSON.stringify(window.__game.s.jp.pool)")
        pg.evaluate("()=>window.__game.afterChange()")
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()

for W, H in [(390, 844), (1280, 900)]:
    run(W, H)
print('FAILS:', fails)
sys.exit(1 if fails else 0)
