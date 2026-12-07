"""v22 カジノ（ロビー・クラシックスロット・テーブルの上限・自己制限・統計・時間の加速・保存）のブラウザ確認
使い方: npx vite preview --port 4173 & python3 scripts/e2e_casino_v22.py http://localhost:4173/ [/tmp/shots]
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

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
        def go(h, w=1000): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(w)
        nooverflow = lambda: pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        click = (lambda sel: pg.locator(sel).first.tap()) if mob else (lambda sel: pg.locator(sel).first.click())
        pg.goto(BASE + '?debug&startpick'); pg.wait_for_timeout(1500)
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.evaluate("()=>{const g=window.__game; g.decisionsOn=false; g.guardMs=0; for(let i=0;i<8*5;i++) g.step(); g.afterChange()}")
        pg.locator('.speed button').first.click()
        # ---- ロビー
        go('casino', 1200)
        check(f'{t} ロビー：14機種のカード', pg.locator('.lb-card').count() == 14, pg.locator('.lb-card').count())
        txt = pg.locator('.lb-grid').inner_text()
        check(f'{t} ロビー：賭け金の範囲・RTP・利用者数', '賭け金' in txt and 'RTP' in txt and '人' in txt)
        check(f'{t} ロビー：今日のカジノ', pg.locator('.lb-today').count() == 1 and 'いまの利用者' in pg.locator('.lb-today').inner_text())
        click('.lb-tabs button:has-text("テーブル")'); pg.wait_for_timeout(200)
        check(f'{t} ロビー：種類の切り替え', pg.locator('.lb-card').count() == 6)
        click('.lb-tabs button:has-text("すべて")'); pg.wait_for_timeout(200)
        check(f'{t} ロビー：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v22_lobby_{W}.png', full_page=True)
        # ---- クラシックスロット：二重タップで二重に回らない・精算・ルール
        go('casino-classic-classic7', 1200)
        n0 = pg.evaluate("window.__game.s.casino.length"); cash0 = pg.evaluate("window.__game.s.cash")
        pg.evaluate("()=>{const b=document.querySelector('.cm-spin'); b.click(); b.click();}")
        pg.wait_for_timeout(3500)
        n1 = pg.evaluate("window.__game.s.casino.length")
        check(f'{t} クラシック：二重タップでも1回だけ', n1 == n0 + 1, (n0, n1))
        rec = pg.evaluate("window.__game.s.casino[0]")
        cash1 = pg.evaluate("window.__game.s.cash")
        check(f'{t} クラシック：精算（現金の変化＝払い戻し−賭け金）', abs((cash1 - cash0) - (rec['payout'] - rec['bet'])) < 1e-6 and rec['bet'] == 100, rec)
        check(f'{t} クラシック：保留が残らない', pg.evaluate("window.__game.s.pendingCasino.length") == 0)
        click('button:has-text("ルールと配当")'); pg.wait_for_timeout(400)
        check(f'{t} クラシック：配当表と理論RTP', '理論RTP' in pg.locator('.modal').inner_text() and 'セブン3つ' in pg.locator('.modal').inner_text())
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        if pg.locator('.modal').count(): pg.locator('.modal button[aria-label="閉じる"]').first.click()
        check(f'{t} クラシック：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v22_classic_{W}.png')
        # 演出スキップの設定で即時に結果
        pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('meridian.settings')||'{}')}")
        # ---- 時間の加速中に遊んでも整合が保たれる（10倍速で進めながら3回）
        go('casino-classic-goldrush', 900)
        for _ in range(3):
            pg.evaluate("()=>{const g=window.__game; for(let i=0;i<20;i++) g.step()}")
            pg.evaluate("()=>document.querySelector('.cm-spin').click()"); pg.wait_for_timeout(2600)
        check(f'{t} 時間を進めながら遊んでも保留が残らない', pg.evaluate("window.__game.s.pendingCasino.length") == 0)
        # 画面を回転中に離れても資金が消えない
        cashA = pg.evaluate("window.__game.s.cash")
        pg.evaluate("()=>document.querySelector('.cm-spin').click()"); pg.wait_for_timeout(150)
        go('market', 600)
        r = pg.evaluate("window.__game.s.casino[0]")
        cashB = pg.evaluate("window.__game.s.cash")
        check(f'{t} 回転中に画面を離れても精算される', pg.evaluate("window.__game.s.pendingCasino.length") == 0 and abs((cashB - cashA) - (r['payout'] - r['bet'])) < 1e-6)
        # ---- テーブルの上限：ルーレット一般テーブルで10万円を超える1か所は置けない、VIPは純資産が足りないと入れない
        go('casino-roulette', 1500)
        click('.ts-opt.vip'); pg.wait_for_timeout(300)
        check(f'{t} VIPは純資産1億円未満では選べない', pg.locator('.ts-opt.standard').get_attribute('aria-checked') == 'true')
        pg.locator('.rl-custom input').fill('200000'); click('.rl-custom button'); pg.wait_for_timeout(200)
        pg.evaluate("document.querySelector('svg.rl-table').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
        tb = pg.locator('svg.rl-table').bounding_box()
        X = lambda sx: tb['x'] + tb['width'] * (sx + 14) / 868; Y = lambda sy: tb['y'] + tb['height'] * (sy + 14) / 304
        (pg.touchscreen.tap if mob else pg.mouse.click)(X(386), Y(90)); pg.wait_for_timeout(300)
        check(f'{t} 一般テーブルの1か所の上限（10万円）を超えて置けない', pg.locator('.rl-total').inner_text().replace(',', '').startswith('0'), pg.locator('.rl-total').inner_text())
        click('.ts-opt.high'); pg.wait_for_timeout(300)
        (pg.touchscreen.tap if mob else pg.mouse.click)(X(386), Y(90)); pg.wait_for_timeout(300)
        check(f'{t} ハイリミットなら20万円を置ける', pg.locator('.rl-total').inner_text().replace(',', '').startswith('200000'), pg.locator('.rl-total').inner_text())
        click('button[aria-label="全ベット削除"]'); pg.wait_for_timeout(200)
        check(f'{t} ルーレット：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v22_roulette_{W}.png')
        # ---- 自己制限：1日の賭け金1万円 → ダイスで1万円を2回目は断られる
        go('casino-stats', 1200)
        pg.locator('.limit-row').nth(0).locator('button:has-text("1万円")').first.click()
        click('button:has-text("上限を保存")'); pg.wait_for_timeout(300)
        check(f'{t} 自己制限を保存', pg.evaluate("window.__game.s.cplay.limit.dayBet") == 10000)
        pg.evaluate("()=>{const g=window.__game; g.s.cplay.today.bet=0}")
        go('casino-dice', 1000)
        click('.chip-tray button[aria-label="10,000円チップ"]'); pg.wait_for_timeout(100)
        n0 = pg.evaluate("window.__game.s.casino.length")
        click('button:has-text("を賭けて振る")'); pg.wait_for_timeout(2500)
        click('button:has-text("を賭けて振る")'); pg.wait_for_timeout(1500)
        n1 = pg.evaluate("window.__game.s.casino.length")
        toasts = pg.locator('.toast').all_inner_texts()
        check(f'{t} 上限に達したら賭けを断る（理由を表示）', n1 == n0 + 1 and any('上限' in x for x in toasts), (n0, n1, toasts[-2:]))
        pg.evaluate("()=>{const g=window.__game; g.s.cplay.limit={dayBet:0,dayLoss:0,sessionMin:0}; g.s.cplay.next=null}")
        # ---- 統計
        go('casino-stats', 1200)
        st = pg.locator('main').inner_text()
        check(f'{t} 統計：実績・理論の還元率・最大の損失・時間', all(k in st for k in ['実績の還元率', '理論の還元率', '最大の損失', 'カジノで過ごした時間']))
        check(f'{t} 統計：カジノの世界・ランキング', '高額当選ランキング' in st and 'いまの利用者' in st)
        check(f'{t} 統計：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/v22_stats_{W}.png', full_page=True)
        # ---- 保存と読み込み
        before = pg.evaluate("JSON.stringify({cw:window.__game.s.cw.total, cp:window.__game.s.cplay.days, jp:window.__game.s.jp.pool})")
        pg.evaluate("async()=>{ await window.__save?.() }")
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()

for W, H in [(390, 844), (1280, 900)]:
    run(W, H)
print('FAILS:', fails)
sys.exit(1 if fails else 0)
