"""v20 株式市場の拡張（約780銘柄・ETF72本）のブラウザ確認
使い方: npx vite preview --port 4173 & python3 scripts/e2e_stocks.py http://localhost:4173/ [/tmp/shots]
- 株式投資のタイル12・銘柄検索（全銘柄）・スクリーナー・ランキング10種・業種／国から探す・上場と廃止
- 標準銘柄の詳細（赤字はPER「―」）→「売買する」で詳しい銘柄に切り替わり、買える
- ETFの一覧・詳細・購入・売却
- どの画面も横にはみ出さず、エラーが出ない（375px と 1280px）
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

def no_overflow(pg):
    return pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1")

def go(pg, h):
    pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(700)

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
        pg.evaluate("()=>{const g=window.__game; g.decisionsOn=false; for(let i=0;i<8*25;i++) g.step(); g.afterChange();}")
        go(pg, 'stocks')
        check(f'{t} 株式投資のタイル12', pg.locator('.tile').count() == 12, pg.locator('.tile').count())
        check(f'{t} 株式投資：はみ出さない', no_overflow(pg))
        if SHOTS: pg.screenshot(path=f'{SHOTS}/stocks_{W}.png', full_page=True)
        go(pg, 'stocks-search')
        head = pg.locator('.page-head p').first.inner_text()
        n = int(''.join(ch for ch in head.split('銘柄')[0] if ch.isdigit()))
        check(f'{t} 銘柄検索：全銘柄が700以上', n >= 700, head)
        check(f'{t} 60件ずつ表示', pg.locator('tbody tr').count() == 60)
        pg.click('button:has-text("さらに表示")'); pg.wait_for_timeout(300)
        check(f'{t} さらに表示で120件', pg.locator('tbody tr').count() == 120)
        pg.fill('.search input', '銀行'); pg.wait_for_timeout(400)
        check(f'{t} 業種名で検索できる', pg.locator('tbody tr').count() > 3)
        check(f'{t} 検索：はみ出さない', no_overflow(pg))
        pg.fill('.search input', '')
        go(pg, 'stocks-screen')
        pg.fill('input[aria-label="配当利回り 下限"]', '3'); pg.fill('input[aria-label="PER 上限"]', '15'); pg.wait_for_timeout(400)
        s1 = pg.locator('.page-head p').first.inner_text()
        check(f'{t} スクリーナーで絞り込める', 0 < int(s1.split('／')[0]) < 300, s1)
        check(f'{t} スクリーナー：はみ出さない', no_overflow(pg))
        if SHOTS: pg.screenshot(path=f'{SHOTS}/screen_{W}.png', full_page=True)
        pg.click('button:has-text("条件を消す")')
        go(pg, 'stocks-rank')
        chips = pg.locator('.chips .chip')
        check(f'{t} ランキング10種', chips.count() == 10, chips.count())
        bad = []
        for i in range(chips.count()):
            chips.nth(i).click(); pg.wait_for_timeout(150)
            if pg.locator('tbody tr').count() < 10 or not no_overflow(pg): bad.append(chips.nth(i).inner_text())
        check(f'{t} 10種とも表示できる', not bad, bad)
        go(pg, 'stocks-inds')
        pg.locator('.chips .chip').first.click(); pg.wait_for_timeout(300)
        check(f'{t} 業種から探す', pg.locator('tbody tr').count() > 0)
        go(pg, 'stocks-countries')
        pg.click('.chips .chip:has-text("インド")'); pg.wait_for_timeout(300)
        check(f'{t} 国から探す（インド）', pg.locator('tbody tr').count() > 20, pg.locator('tbody tr').count())
        go(pg, 'stocks-ipo')
        check(f'{t} 上場・廃止の画面', no_overflow(pg))
        # 標準銘柄の詳細：赤字の銘柄はPER「―」
        li = pg.evaluate("()=>{const B=window.__game.s.lco; const x=B.c.find(y=>y.m<-0.05); return x? x.i : B.c[0].i}")
        go(pg, f'lstock-{li}')
        txt = pg.locator('main').inner_text() if pg.locator('main').count() else pg.content()
        check(f'{t} 標準銘柄の詳細（財務）', '時価総額' in txt and 'ROE' in txt)
        per = pg.locator('dt:has-text("PER") + dd').first.inner_text()
        check(f'{t} 赤字の銘柄はPER「―」', per.strip() == '―', per)
        check(f'{t} 標準銘柄の詳細：はみ出さない', no_overflow(pg))
        if SHOTS: pg.screenshot(path=f'{SHOTS}/lstock_{W}.png', full_page=True)
        # 売買：黒字の銘柄に切り替えて買う
        li2 = pg.evaluate("()=>{const B=window.__game.s.lco; return B.c.find(y=>y.m>0.05 && y.p<20000).i}")
        go(pg, f'lstock-{li2}')
        pg.click('button:has-text("売買する")'); pg.wait_for_timeout(900)
        check(f'{t} 「売買する」で詳しい銘柄の画面へ', pg.evaluate("location.hash") == f'#stock-L{li2}', pg.evaluate("location.hash"))
        held = pg.evaluate(f"()=>{{const g=window.__game; g.marketOrder('L{li2}','buy',100); return g.s.holdings['L{li2}']?.shares||0}}")
        check(f'{t} 切り替えた銘柄を買える', held >= 100, held)
        # ETF
        go(pg, 'etf')
        rows = pg.locator('tbody tr').count()
        check(f'{t} ETF一覧72本', rows == 72, rows)
        check(f'{t} ETF一覧：はみ出さない', no_overflow(pg))
        pg.locator('tbody tr').first.click(); pg.wait_for_timeout(600)
        cash0 = pg.evaluate("window.__game.s.cash")
        pg.click('button:has-text("買う")'); pg.wait_for_timeout(300)
        cash1 = pg.evaluate("window.__game.s.cash")
        check(f'{t} ETFを買える（10万円）', round(cash0 - cash1) == 100000, cash0 - cash1)
        check(f'{t} 組入銘柄が出る', pg.locator('tbody tr').count() > 3)
        pg.click('button:has-text("すべて売る")'); pg.wait_for_timeout(300)
        check(f'{t} ETFを売れる', pg.evaluate("window.__game.s.cash") > cash1)
        check(f'{t} ETF詳細：はみ出さない', no_overflow(pg))
        if SHOTS: pg.screenshot(path=f'{SHOTS}/etf_{W}.png', full_page=True)
        # アドバイザー：標準銘柄の名前で分析
        nm = pg.evaluate(f"()=>{{const B=window.__game.s.lco; return B.c[5].i}}")
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()

for W, H in [(375, 812), (1280, 900)]:
    run(W, H)
print('FAILS:', fails)
sys.exit(1 if fails else 0)
