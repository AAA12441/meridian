# 投資信託の通常売買（積立なし）・高配当株の購入・配当の受け取りをブラウザで確認する（PC・スマホ）
# 使い方：npm run build && npx vite preview --port 4186 & python3 scripts/e2e_dividend.py http://localhost:4186/ /tmp/div_shots
import os, sys
from playwright.sync_api import sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/') + '?debug'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/div_shots'
os.makedirs(OUT, exist_ok=True)
ok = True

def check(cond, msg):
    global ok
    print(('PASS ' if cond else 'FAIL ') + msg)
    ok = ok and bool(cond)

def run(mobile):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.goto(URL); pg.wait_for_timeout(1500)
        tag = 'スマホ' if mobile else 'PC'
        sfx = 'm' if mobile else 'pc'
        pg.locator('button[aria-label="一時停止"]').first.click()
        pg.evaluate("() => { const g = window.__game; g.s.cash = 5e7; g.s.rankIndex = 9; g.afterChange(); }"); pg.wait_for_timeout(300)
        pg.wait_for_timeout(500)
        if pg.locator(".overlay button", has_text="続ける").count(): pg.locator(".overlay button", has_text="続ける").click(); pg.wait_for_timeout(300)
        g = lambda js: pg.evaluate(f"() => {{ const g = window.__game; return {js}; }}")

        # ===== インデックス・ETF（積立なしで買う・売る）=====
        if mobile:
            pg.evaluate("location.hash = '/funds'")
        else:
            pg.locator('.side a', has_text='インデックス・ETF').click()
        pg.wait_for_timeout(600)
        check(pg.locator('h1', has_text='インデックス・ETF').count() == 1, f'{tag}: メニューからインデックス・ETFを開ける')
        pg.evaluate("location.hash = '/fund/gac'"); pg.wait_for_timeout(600)
        plans0 = g('g.funds.st.plans.length')
        cash0 = g('g.s.cash')
        pg.locator('.fd-head-a button', has_text='買う').click(); pg.wait_for_timeout(300)
        pg.locator('#fd-amt').fill('50000'); pg.wait_for_timeout(200)
        prev = pg.locator('.fd-preview').inner_text()
        check('購入後の保有口数' in prev and '購入後の平均取得単価' in prev and '購入後の現金残高' in prev and '購入時手数料' in prev, f'{tag}: 購入画面に口数・手数料・購入後の保有／平均単価／現金を表示')
        pg.screenshot(path=f'{OUT}/{sfx}_fund_buy.png')
        pg.locator('.modal button.btn.buy').click(); pg.wait_for_timeout(400)
        u1 = g("g.funds.st.hold.gac?.u ?? 0")
        check(u1 > 0 and abs(g('g.s.cash') - (cash0 - 50000)) < 1, f'{tag}: 金額指定で5万円購入（{u1:.4f}口、現金 −50,000円）')
        led = g("(g.s.ledger||[]).find(l => l.cat === 'fund')")
        check(led and led['amount'] == -50000, f'{tag}: 共通ウォレットの取引履歴に購入額を記録')
        # 口数指定の追加購入
        pg.locator('.fd-head-a button', has_text='買う').click(); pg.wait_for_timeout(300)
        pg.locator('.modal .seg button', has_text='口数で指定').click()
        pg.locator('#fd-units').fill('3'); pg.wait_for_timeout(200)
        pg.locator('.modal button.btn.buy').click(); pg.wait_for_timeout(400)
        u2 = g("g.funds.st.hold.gac.u")
        check(u2 - u1 >= 3 - 1e-6 and u2 - u1 < 3.01, f'{tag}: 口数指定で3口を追加購入（{u2 - u1:.4f}口増）')
        # 割合で一部売却（25%）
        pg.locator('.fd-head-a button', has_text='売る').click(); pg.wait_for_timeout(300)
        pg.locator('.modal .pct-row button', has_text='25%').click(); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{OUT}/{sfx}_fund_sell.png')
        c1 = g('g.s.cash')
        pg.locator('.modal button.btn.sell').click(); pg.wait_for_timeout(400)
        u3 = g("g.funds.st.hold.gac.u")
        check(abs(u3 - u2 * 0.75) < 1e-6 and g('g.s.cash') > c1, f'{tag}: 保有口数の25%を売却（残り {u3:.4f}口、売却代金が現金に入る）')
        # 金額指定で売却
        pg.locator('.fd-head-a button', has_text='売る').click(); pg.wait_for_timeout(300)
        pg.locator('.modal .seg button', has_text='金額で指定').click()
        pg.locator('#fd-samt').fill('10000'); pg.wait_for_timeout(200)
        pg.locator('.modal button.btn.sell').click(); pg.wait_for_timeout(400)
        u4 = g("g.funds.st.hold.gac.u")
        nav = g("g.funds.navNow('gac')")
        check(abs((u3 - u4) * nav - 10000) < nav * 0.001 + 1, f'{tag}: 金額指定で約1万円分を売却')
        check(g('g.funds.st.plans.length') == plans0, f'{tag}: 積立を設定せずに売買できる（積立の件数は変わらない）')
        # 全部売却
        pg.locator('.fd-head-a button', has_text='売る').click(); pg.wait_for_timeout(300)
        pg.locator('.modal .pct-row button', has_text='すべて').click(); pg.wait_for_timeout(200)
        pg.locator('.modal button.btn.sell').click(); pg.wait_for_timeout(400)
        check(g("!g.funds.st.hold.gac"), f'{tag}: すべて売却すると保有がなくなる')
        check(g("(g.funds.st.realized||{}).gac !== undefined"), f'{tag}: 実現損益が記録される')
        # お気に入り
        pg.locator('.fd-head-a button.fd-fav').click(); pg.wait_for_timeout(200)
        check(g("g.funds.isFav('gac')"), f'{tag}: お気に入りに登録できる')
        # 分配型ファンドを買っておく（配当金管理に表示される）
        pg.evaluate("location.hash = '/fund/mreit'"); pg.wait_for_timeout(500)
        pg.locator('.fd-head-a button', has_text='買う').click(); pg.wait_for_timeout(300)
        pg.locator('#fd-amt').fill('300000'); pg.locator('.modal button.btn.buy').click(); pg.wait_for_timeout(400)
        check(g("(g.funds.st.hold.mreit?.u ?? 0) > 0"), f'{tag}: 毎月分配リートを購入')

        # ===== 高配当株式（スクリーナー → 銘柄 → 購入）=====
        pg.evaluate("location.hash = '/dividend/stocks'"); pg.wait_for_timeout(700)
        pg.locator('.chips button', has_text='高配当（4%以上）').click(); pg.wait_for_timeout(400)
        n = pg.locator('table.dv-screen tbody tr').count()
        check(n >= 10, f'{tag}: 高配当（4%以上）で{n}銘柄が表示される')
        pg.screenshot(path=f'{OUT}/{sfx}_screener.png', full_page=not mobile)
        # 次の権利落ち日が近い配当銘柄を選ぶ（国内・100株単位）
        cid = g("""(() => { const d = g.day; let best = null;
          for (const c of g.s.companies) { if (c.status !== 'listed' || !c.dv || c.dv.dps <= 0 || (c.cty && c.cty !== 'mizuho')) continue;
            const months = [];
            const step = 12 / c.dv.freq; for (let k = 0; k < c.dv.freq; k++) months.push((c.dv.m0 + k * step) % 12);
            for (let mm = Math.floor(d / 20); mm < Math.floor(d / 20) + 12; mm++) { const ex = mm * 20 + 9; if (ex > d + 1 && months.includes(mm % 12)) { if (!best || ex < best.ex) best = { id: c.id, ex }; break; } } }
          return best.id; })()""")
        ex = g(f"(() => {{ const c = g.company('{cid}'); const d = g.day; const step = 12 / c.dv.freq; const ms = []; for (let k = 0; k < c.dv.freq; k++) ms.push((c.dv.m0 + k * step) % 12); for (let mm = Math.floor(d/20); ; mm++) {{ const e = mm*20+9; if (e > d+1 && ms.includes(mm%12)) return e; }} }})()")
        pg.evaluate(f"location.hash = '/stock/{cid}'"); pg.wait_for_timeout(700)
        check(pg.locator('section[aria-label="配当"]').count() == 1, f'{tag}: 銘柄詳細に配当パネル')
        pg.locator('#ord-qty').fill('300'); pg.wait_for_timeout(150)
        pg.locator('button', has_text='成行で買う').first.click(); pg.wait_for_timeout(600)
        sh = g(f"g.s.holdings['{cid}']?.shares ?? 0")
        check(sh >= 300, f'{tag}: 高配当株を{sh}株購入（権利落ち日 {ex}日目）')
        pg.screenshot(path=f'{OUT}/{sfx}_stock_div.png', full_page=False)

        # ===== 配当の受け取り：時間を進める =====
        ledDiv0 = g("(g.s.ledger||[]).filter(l => l.cat === 'dividend').reduce((a, l) => a + l.amount, 0)")
        pg.evaluate(f"() => {{ const g = window.__game; while (g.day < {ex}) g.step(); g.afterChange(); }}"); pg.wait_for_timeout(300)
        ent = g(f"(g.s.divEnt||[]).find(e => e.cid === '{cid}')")
        check(ent is not None and ent['sh'] == sh, f'{tag}: 権利落ち日に権利が確定（{ent and ent["sh"]}株・1株{ent and round(ent["per"], 2)}円）')
        # 権利落ち日に売っても受け取れる
        pg.evaluate(f"location.hash = '/stock/{cid}'"); pg.wait_for_timeout(500)
        pg.locator('.seg.buy-sell button', has_text='売る').first.click(); pg.wait_for_timeout(150)
        pg.locator('#ord-qty').fill(str(sh)); pg.wait_for_timeout(150)
        pg.locator('button', has_text='成行で売る').first.click(); pg.wait_for_timeout(600)
        check(g(f"g.s.holdings['{cid}']?.shares ?? 0") == 0, f'{tag}: 権利落ち日に全株売却')
        pay = ent['pay'] if ent else ex + 8
        pg.evaluate(f"() => {{ const g = window.__game; while (g.day < {pay}) g.step(); g.afterChange(); }}"); pg.wait_for_timeout(400)
        got = g("(g.s.ledger||[]).filter(l => l.cat === 'dividend').reduce((a, l) => a + l.amount, 0)") - ledDiv0
        check(ent and got >= ent['amt'], f'{tag}: 支払日に配当金 {got:,}円を受け取り（確定額 {ent and ent["amt"]:,}円）')
        logged = g(f"(g.s.divLog||[]).some(r => r.cid === '{cid}' && r.src === 'stock')")
        check(logged, f'{tag}: 配当の受取記録（配当金管理の実績）に残る')

        # ===== 配当金管理・カレンダー =====
        if mobile:
            pg.evaluate("location.hash = '/dividend'")
        else:
            pg.locator('.side a', has_text='配当金管理').click()
        pg.wait_for_timeout(700)
        check(pg.locator('h1', has_text='配当金管理').count() == 1, f'{tag}: 配当金管理を開ける')
        kp = pg.locator('.wx-kpis').inner_text()
        check('今年の累計（実績）' in kp and '前年同期比' in kp and 'ポートフォリオ利回り' in kp, f'{tag}: 予想と実績を分けた指標を表示')
        life = g('g.s.divBook.life')
        check(life > 0, f'{tag}: 累計の受取実績 {life:,.0f}円')
        pg.screenshot(path=f'{OUT}/{sfx}_dividend.png', full_page=True)
        pg.evaluate("location.hash = '/dividend/calendar'"); pg.wait_for_timeout(700)
        cells = pg.locator('.dv-day').count()
        check(cells == 20, f'{tag}: カレンダーに1か月20日の日付')
        pg.locator('.dv-bar-col').nth(3).click(); pg.wait_for_timeout(300)
        pg.locator('.dv-day.has').first.click() if pg.locator('.dv-day.has').count() else None
        pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/{sfx}_calendar.png', full_page=True)
        # 横方向にはみ出していない
        over = pg.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(over <= 1, f'{tag}: 横スクロールなし（{over}px）')
        check(not errs, f'{tag}: コンソールエラーなし {errs[:3]}')
        b.close()

run(False)
run(True)
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
