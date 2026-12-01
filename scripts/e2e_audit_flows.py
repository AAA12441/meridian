# 監査で直した画面まわりの不具合のブラウザ確認
# 1) 同じゲームを2つのタブで開くと、古いタブは停止して「別のタブで開かれています」を表示する
# 2) スロットのオート中に画面を離れても、画面外で賭け続けない
# 使い方: npx vite preview --port 4186 & python3 scripts/e2e_audit_flows.py http://localhost:4186/
import sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/'
fails = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 800})
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    a = ctx.new_page(); errs = []
    a.on('pageerror', lambda e: errs.append(str(e)))
    a.goto(BASE + '?debug'); a.wait_for_timeout(1500)
    a.evaluate("() => { window.__game.s.cash = 3_000_000; window.__game.afterChange(); }")
    a.wait_for_timeout(5500)  # 自動保存を待つ
    tick_a = a.evaluate("() => window.__game.s.tick")
    # 2つ目のタブ
    bpg = ctx.new_page(); bpg.goto(BASE + '?debug'); bpg.wait_for_timeout(2500)
    check(a.locator('text=別のタブで開かれています').count() > 0, '古いタブに「別のタブで開かれています」を表示')
    t1 = a.evaluate("() => window.__game.s.tick"); u1 = bpg.evaluate("() => window.__game.s.tick")
    a.wait_for_timeout(4000)
    t2 = a.evaluate("() => window.__game.s.tick"); u2 = bpg.evaluate("() => window.__game.s.tick")
    check(t1 == t2 and u2 > u1, f'古いタブは時間を進めず（{t1}→{t2}）、新しいタブは進む（{u1}→{u2}）')
    check(bpg.evaluate("() => window.__game.s.cash") >= 2_900_000, '新しいタブは古いタブの最新の保存を読み込む')
    check(bpg.locator('text=別のタブで開かれています').count() == 0, '新しいタブは通常どおり')
    a.close()

    # スロット：オート中に離れる
    pg = bpg
    pg.evaluate("location.hash='casino-slots'"); pg.wait_for_timeout(1500)
    auto = pg.locator('button', has_text='オート10')
    if auto.count():
        auto.first.click(); pg.wait_for_timeout(700)
        pg.evaluate("location.hash='market'"); pg.wait_for_timeout(500)
        c1 = pg.evaluate("() => window.__game.s.cash"); r1 = pg.evaluate("() => window.__game.s.stats.casinoRounds")
        pg.wait_for_timeout(4000)
        c2 = pg.evaluate("() => window.__game.s.cash"); r2 = pg.evaluate("() => window.__game.s.stats.casinoRounds")
        check(r1 == r2, f'画面を離れたあとスロットのラウンドが増えない（{r1}→{r2}）')
        check(pg.evaluate("() => window.__game.s.pendingCasino.length") == 0, '保留中のスロットは画面を離れた時点で精算')
    else:
        check(False, 'オートボタンが見つからない')
    check(not errs, f'ページエラーなし {errs[:2]}')
    b.close()
print(json.dumps({'ok': not fails, 'fails': fails}, ensure_ascii=False))
sys.exit(1 if fails else 0)
