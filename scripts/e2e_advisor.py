#!/usr/bin/env python3
"""アドバイザーのブラウザ確認：契約・担当変更・相談・目標・通知・試算・保存（PC とスマホ）。
使い方: python3 scripts/e2e_advisor.py http://localhost:4186/"""
import json, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/'
fails = []
def check(ok, msg):
    if not ok: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tag, w, h, mob in [('pc', 1366, 900, False), ('sp', 390, 844, True)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
        pg.evaluate("() => { const g = window.__game; g.s.cash = 3e6; g.afterChange(); }")
        go = lambda path: (pg.evaluate(f"location.hash='{path}'"), pg.wait_for_timeout(500))
        # 契約：確認の窓 → 現金が契約料だけ減り、履歴に同額
        go('/advisor/contract')
        cash0 = pg.evaluate("window.__game.s.cash"); fee = pg.evaluate("window.__game.advisor.monthlyFee('standard')")
        pg.locator('.av-tier', has_text='一般アドバイザー').locator('button').click(); pg.wait_for_timeout(300)
        check(pg.evaluate("window.__game.s.advisor.tier") == 'free', f'{tag}: 確認の前に契約された')
        pg.locator('.overlay button', has_text='契約する').click(); pg.wait_for_timeout(400)
        st = pg.evaluate("({ t: window.__game.s.advisor.tier, c: window.__game.s.cash, l: window.__game.s.ledger[0] })")
        check(st['t'] == 'standard' and round(cash0 - st['c']) == fee and st['l']['cat'] == 'advisor' and st['l']['amount'] == -fee, f'{tag}: 契約料の支払いが合わない {st}')
        # 担当の変更
        pg.locator('.av-person', has_text='高配当重視型').click(); pg.wait_for_timeout(300)
        check(pg.evaluate("window.__game.s.advisor.persona") == 'income', f'{tag}: 担当が変わらない')
        # 相談：候補ボタン・入力・答えられない質問・関連画面への移動（売買はしない）
        go('/advisor/chat')
        hold0 = pg.evaluate("JSON.stringify(window.__game.s.holdings)")
        pg.locator('.av-sug .chip', has_text='おすすめの株は').click(); pg.wait_for_timeout(500)
        check(pg.locator('.av-ans .av-tbl tr.go').count() >= 2, f'{tag}: 銘柄の表が出ない')
        pg.locator('.av-form input').fill('配当金だけで暮らせますか'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
        check('配当' in pg.locator('.av-ans .head').last.inner_text(), f'{tag}: 言い換えた質問に答えない')
        pg.locator('.av-form input').fill('好きな食べ物は？'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
        check('お答えできません' in pg.locator('.av-ans .head').last.inner_text(), f'{tag}: 答えられない質問に無理に答えた')
        check(pg.evaluate("JSON.stringify(window.__game.s.holdings)") == hold0, f'{tag}: 相談で保有が変わった')
        check(pg.evaluate("document.documentElement.scrollWidth") <= w, f'{tag}: 相談画面が横にはみ出す')
        pg.locator('.av-ans .av-tbl tr.go').first.click(); pg.wait_for_timeout(500)
        check(pg.evaluate("location.hash").startswith('#stock-') or pg.evaluate("location.hash").startswith('#fund-'), f'{tag}: 銘柄へ移動しない')
        check(pg.evaluate("JSON.stringify(window.__game.s.holdings)") == hold0, f'{tag}: 移動で売買が起きた')
        # 目標
        go('/advisor/goals')
        pg.locator('.av-newgoal .chip').first.click(); pg.locator('.av-newgoal button.gold').click(); pg.wait_for_timeout(400)
        check(pg.locator('.av-goal [role=progressbar]').count() == 1, f'{tag}: 目標が追加されない')
        # 通知の設定
        go('/advisor/notices')
        pg.locator('.av-set', has_text='株式市場の急落').locator('input').click(); pg.wait_for_timeout(200)
        check(pg.evaluate("window.__game.s.advisor.mute.crash") is True, f'{tag}: 通知の設定が保存されない')
        # 試算（一般では利用できない表示）
        go('/advisor/plan')
        check(pg.locator('.av-lock').count() == 1 and pg.locator('.av-chart').count() == 0, f'{tag}: 試算の出し分けが違う')
        pg.evaluate("() => { const g = window.__game; g.s.cash = 5e6; g.advisor.hire('senior'); }"); pg.wait_for_timeout(400)
        check(pg.locator('.av-chart svg path').count() == 3, f'{tag}: 試算のグラフが出ない')
        v0 = pg.locator('.av-tbl tbody tr').last.inner_text()
        pg.locator('.av-inputs input').first.fill('900000'); pg.wait_for_timeout(300)
        check(pg.locator('.av-tbl tbody tr').last.inner_text() != v0, f'{tag}: 前提を変えても試算が変わらない')
        # 担当者の名前が押しつぶされて縦書きにならないこと（売買提案のボタンが並んだとき）
        pg.evaluate("() => { const g = window.__game; g.s.cash = 9e6; for (let i = 0; i < 8 * 3; i++) g.step(); g.afterChange(); }"); go('/advisor')
        box = pg.evaluate("(() => { const r = document.querySelector('.av-id .name').getBoundingClientRect(); return [r.width, r.height]; })()")
        check(box[0] >= 120 and box[1] <= 70, f'{tag}: 担当者名の欄がつぶれている {box}')
        for sub in ['', '/trade', '/done', '/perf', '/props', '/chat', '/notices', '/goals', '/plan', '/contract', '/log']:
            go('/advisor' + sub)
            check(pg.evaluate("document.documentElement.scrollWidth") <= w, f'{tag}: {sub or "/"} が横にはみ出す')
            small = pg.evaluate("[...document.querySelectorAll('.av-app button')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 24); }).length")
            check(small == 0, f'{tag}: {sub or "/"} に小さすぎるボタンが {small} 個')
        # 保存して読み直す
        pg.evaluate("() => { document.dispatchEvent(new Event('visibilitychange')); }")
        pg.evaluate("window.dispatchEvent(new Event('beforeunload'))"); pg.wait_for_timeout(5500)
        before = pg.evaluate("JSON.stringify({ t: window.__game.s.advisor.tier, p: window.__game.s.advisor.persona, g: window.__game.s.advisor.goals.length, l: window.__game.s.advisor.log.length })")
        pg.reload(); pg.wait_for_function("() => window.__game && window.__game.s.tick > 0", timeout=15000)
        after = pg.evaluate("JSON.stringify({ t: window.__game.s.advisor.tier, p: window.__game.s.advisor.persona, g: window.__game.s.advisor.goals.length, l: window.__game.s.advisor.log.length })")
        check(before == after, f'{tag}: 読み直しで契約・目標・履歴が変わった {before} → {after}')
        check(not errs, f'{tag}: エラー {errs[:3]}')
        ctx.close()
print(json.dumps({'ok': not fails, 'fails': fails}, ensure_ascii=False))
sys.exit(1 if fails else 0)
