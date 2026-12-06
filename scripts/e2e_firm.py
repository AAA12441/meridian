import sys, json
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/firm_shots'
import os; os.makedirs(OUT, exist_ok=True)
ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m); ok = ok and c
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for (w, h, tag) in [(390, 844, 'm'), (1440, 900, 'd')]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if tag == 'm' else 1)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        # v16：この確認では重要な出来事で時間を止めない（判断の画面は scripts/e2e_decide.py で確認する）
        ctx.add_init_script("(() => { const k='kabu-casino:settings'; let s={}; try { s=JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){} s.pause={level:'major',cats:{firm:false,invest:false,world:false,career:false}}; localStorage.setItem(k, JSON.stringify(s)); })()")
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(URL + '?debug'); pg.wait_for_timeout(1200)
        pg.click('button[aria-label="一時停止"]')
        pg.evaluate("location.hash='/firm'"); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}/{tag}_home_empty.png', full_page=False)
        # 設立画面
        pg.evaluate("location.hash='/firm/new'"); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}/{tag}_new.png', full_page=True)
        # UI から設立：資金を増やしてフォームに入力
        pg.evaluate("window.__game.s.cash = 3e9; window.__game.afterChange()"); pg.wait_for_timeout(500)
        for _ in range(3):
            if pg.locator('.rankup button').count(): pg.locator('.rankup button').first.click(); pg.wait_for_timeout(300)
        pg.click('button.chip:has-text("SaaS")'); pg.wait_for_timeout(200)
        pg.click('button:has-text("次へ")'); pg.wait_for_timeout(200)
        pg.fill('input[placeholder^="例：みなと"]', 'あおぞらソフト株式会社')
        pg.wait_for_timeout(200)
        pg.click('button:has-text("次へ")'); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{OUT}/{tag}_new_step3.png', full_page=True)
        pg.click('button:has-text("次へ")'); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{OUT}/{tag}_new_step4.png', full_page=True)
        pg.click('button:has-text("この内容で設立する")'); pg.wait_for_timeout(600)
        h = pg.evaluate('location.hash')
        check(h.startswith('#firm-f'), f'設立後に会社の画面へ移動 {h}')
        # 1年進める
        pg.evaluate("(() => { const g = window.__game; for (let i = 0; i < 240*8; i++) g.step(); g.afterChange(); })()")
        pg.wait_for_timeout(500)
        for _ in range(3):
            if pg.locator('.rankup button').count(): pg.locator('.rankup button').first.click(); pg.wait_for_timeout(300)
        fid = h.split('-')[1]
        for tab in ['', 'fin', 'biz', 'hr', 'fund', 'holders', 'ipo', 'policy', 'news']:
            pg.evaluate(f"location.hash='/firm/{fid}{('/' + tab) if tab else ''}'"); pg.wait_for_timeout(350)
            # 横はみ出しの確認
            over = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(over <= 1, f'{tag} {tab or "ov"} 横はみ出しなし ({over})')
            pg.screenshot(path=f'{OUT}/{tag}_{tab or "ov"}.png', full_page=True)
        # 一覧
        pg.evaluate("location.hash='/firm'"); pg.wait_for_timeout(400)
        pg.screenshot(path=f'{OUT}/{tag}_home.png', full_page=True)
        # 確認ダイアログ（アプリ内）：撤退ではなく清算ボタンは延滞時のみ。人員削減で確認
        pg.evaluate(f"location.hash='/firm/{fid}/hr'"); pg.wait_for_timeout(300)
        btn = pg.locator('button:has-text("人員削減")')
        if btn.count() and btn.first.is_enabled():
            btn.first.click(); pg.wait_for_timeout(300)
            check(pg.locator('.modal:has-text("確認")').count() == 1, f'{tag} 確認ダイアログが表示される')
            pg.screenshot(path=f'{OUT}/{tag}_confirm.png')
            pg.click('.modal button:has-text("やめる")'); pg.wait_for_timeout(200)
        check(not errs, f'{tag} コンソールエラーなし {errs[:3]}')
        ctx.close()
    b.close()
print('ALL OK' if ok else 'SOME FAILED')
