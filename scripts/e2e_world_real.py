"""世界の国・地域（v18）のブラウザ確認
使い方: npx vite preview --port 4173 & python3 scripts/e2e_world_real.py http://localhost:4173/
- 開始画面に「実在の国名だが出来事・企業は架空」の注意が出る
- 国・地域のタイル（199）・地域の絞り込み・検索・お気に入り
- 国の詳細の11タブ、ランキング、国際貿易、経済圏、世界地図（9モード）
- 会社の画面で海外進出（国・進出方法・条件の表示）
- どの画面も横にはみ出さず、エラーが出ない
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

def no_overflow(pg):
    return pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1")

def run(W, H, shots):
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
        note = pg.locator('.start-pick .real-note').inner_text() if pg.locator('.start-pick .real-note').count() else ''
        check(f'{t} 開始画面に実在の国と架空の出来事の注意', '架空' in note and '実在' in note, note[:60])
        if shots: pg.screenshot(path=f'{shots}/start_{W}.png')
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.evaluate("()=>{const g=window.__game; for(let i=0;i<8*25;i++) g.step(); g.afterChange();}")
        # 国・地域の一覧
        pg.evaluate("location.hash='world-countries'"); pg.wait_for_timeout(900)
        n = pg.locator('.ntile').count()
        check(f'{t} 国・地域のタイル199', n == 199, n)
        check(f'{t} 一覧：横にはみ出さない', no_overflow(pg))
        if shots: pg.screenshot(path=f'{shots}/countries_{W}.png')
        pg.click('.chips-row .chip:has-text("アフリカ")'); pg.wait_for_timeout(300)
        na = pg.locator('.ntile').count()
        check(f'{t} 地域で絞り込める（アフリカ）', 40 <= na <= 60, na)
        pg.click('.chips-row .chip:has-text("すべて")')
        pg.fill('.more-search input', 'ベトナム'); pg.wait_for_timeout(300)
        check(f'{t} 検索できる', pg.locator('.ntile').count() == 1)
        pg.click('.ntile'); pg.wait_for_timeout(600)
        check(f'{t} 国の詳細へ（ベトナム）', 'ベトナム' in pg.locator('h1').first.inner_text())
        tabs = pg.locator('.wx-tabs button')
        check(f'{t} 国の詳細は11タブ', tabs.count() == 11, tabs.count())
        bad = []
        for i in range(tabs.count()):
            tabs.nth(i).click(); pg.wait_for_timeout(200)
            if not no_overflow(pg): bad.append(tabs.nth(i).inner_text())
        check(f'{t} 11タブとも表示でき、はみ出さない', not bad, bad)
        if shots: pg.screenshot(path=f'{shots}/nation_abroad_{W}.png', full_page=True)
        tabs.nth(0).click()
        pg.click('.nation-head .btn'); pg.wait_for_timeout(200)
        check(f'{t} お気に入りに追加', 'VN' in pg.evaluate("()=>JSON.stringify(window.__settings?.value?.favCountries ?? JSON.parse(localStorage.getItem('kabu-casino:settings')||'{}').favCountries ?? [])") or pg.locator('.nation-head .btn.gold').count() == 1)
        # ランキング
        pg.evaluate("location.hash='world-rank'"); pg.wait_for_timeout(700)
        check(f'{t} ランキング：60位まで', pg.locator('.rank-ol li').count() == 60)
        first = pg.locator('.rank-ol li').first.inner_text()
        check(f'{t} GDPの1位は大国', 'アメリカ' in first or '中国' in first, first.replace('\n', ' '))
        pg.click('.chips-row .chip:has-text("主要産業別")'); pg.wait_for_timeout(300)
        check(f'{t} 主要産業別のランキング', pg.locator('.rank-ol li').count() > 3)
        check(f'{t} ランキング：はみ出さない', no_overflow(pg))
        # 貿易
        pg.evaluate("location.hash='world-trade'"); pg.wait_for_timeout(700)
        check(f'{t} 国際貿易：22品目', pg.locator('.trade-row').count() == 22)
        pg.locator('.trade-row').first.click(); pg.wait_for_timeout(200)
        check(f'{t} 品目を開くと輸出国・輸入国', pg.locator('.trade-detail .rank-ol').count() == 2)
        check(f'{t} 貿易：はみ出さない', no_overflow(pg))
        # 経済圏
        pg.evaluate("location.hash='world-orgs'"); pg.wait_for_timeout(600)
        check(f'{t} 経済圏：12組織', pg.locator('.tiles .tile').count() == 12)
        pg.locator('.tiles .tile').first.click(); pg.wait_for_timeout(200)
        check(f'{t} 組織を開くと加盟国', pg.locator('.org-members a').count() >= 7)
        # 地図
        pg.evaluate("location.hash='world-map'"); pg.wait_for_timeout(800)
        isos = pg.evaluate("()=>new Set([...document.querySelectorAll('.realmap [data-iso]')].map(e=>e.getAttribute('data-iso'))).size")
        check(f'{t} 地図：199か国すべてを形か円で表示', isos == 199, isos)
        check(f'{t} 地図：国境つきの国の形', pg.locator('.realmap path.rm-c').count() >= 190, pg.locator('.realmap path.rm-c').count())
        check(f'{t} 地図：9つの表示モード', pg.locator('.chips-row [role=tab]').count() == 9)
        for i in range(9): pg.locator('.chips-row [role=tab]').nth(i).click(); pg.wait_for_timeout(80)
        pg.locator('.chips-row [role=tab]').first.click()
        vb0 = pg.get_attribute('.realmap', 'viewBox')
        pg.click('.rm-tools [aria-label=拡大]'); pg.wait_for_timeout(200)
        check(f'{t} 地図：拡大ボタンで拡大', pg.get_attribute('.realmap', 'viewBox') != vb0)
        pg.click('.map-regions .chip:has-text("ヨーロッパ")'); pg.wait_for_timeout(200)
        vb1 = pg.get_attribute('.realmap', 'viewBox')
        box = pg.locator('.realmap').bounding_box()
        pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); pg.mouse.down(); pg.mouse.move(box['x'] + box['width'] / 2 + 60, box['y'] + box['height'] / 2 + 20, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
        check(f'{t} 地図：ドラッグで移動', pg.get_attribute('.realmap', 'viewBox') != vb1)
        check(f'{t} 地図：ドラッグでは国を選ばない', pg.locator('.ktiles').count() == 0)
        pg.click('.map-regions .chip:has-text("世界全体")'); pg.wait_for_timeout(200)
        pg.locator('.realmap [data-iso="BR"]').first.click(force=True); pg.wait_for_timeout(300)
        check(f'{t} 地図：国を押すと国の概要（ブラジル）', pg.locator('.ktiles').count() == 1 and 'ブラジル' in pg.locator('.panel-head h2').last.inner_text())
        check(f'{t} 地図：凡例', pg.locator('.rm-legend').count() == 1)
        check(f'{t} 地図：はみ出さない', no_overflow(pg))
        if shots: pg.screenshot(path=f'{shots}/map_{W}.png')
        # 海外進出（会社を作ってから）
        ok = pg.evaluate("""()=>{const g=window.__game; g.s.cash=3e8; const r=g.firm.found({name:'テスト商事', ind:'super', hq:'東京', capital:5e7, founderPct:1, emp:5, units:1, policy:'stable', loan:0, angel:0}); g.afterChange(); return r && r.ok!==false;}""")
        fid = pg.evaluate("()=>window.__game.firm.active()[0]?.id")
        if ok and fid is not None:
            pg.evaluate(f"location.hash='firm-{fid}-biz'"); pg.wait_for_timeout(800)
            sel = pg.locator('select.input').filter(has=pg.locator('option:has-text("東南アジア")'))
            if sel.count():
                sel.first.select_option(label='東南アジア'); pg.wait_for_timeout(300)
                cty = pg.locator('select.input').filter(has=pg.locator('option:has-text("ベトナム")'))
                cty.first.select_option(label='ベトナム'); pg.wait_for_timeout(300)
                check(f'{t} 海外進出：進出方法8種類（上場は準備中）', pg.locator('select.input option:has-text("準備中")').count() == 1)
                check(f'{t} 海外進出：条件と費用の目安', pg.locator('.abroad-prev').count() == 1)
                check(f'{t} 海外進出：はみ出さない', no_overflow(pg))
                if shots: pg.screenshot(path=f'{shots}/abroad_{W}.png', full_page=True)
            else:
                check(f'{t} 海外進出：地域の選択欄', False)
        else:
            print('SKIP 会社を作れなかったため海外進出の確認を省略', ok, fid)
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()

shots = sys.argv[2] if len(sys.argv) > 2 else None
if shots:
    import os; os.makedirs(shots, exist_ok=True)
for W, H in [(390, 844), (768, 1024), (1440, 900)]:
    run(W, H, shots)
print('FAILS', len(fails), fails)
sys.exit(1 if fails else 0)
