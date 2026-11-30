from playwright.sync_api import sync_playwright
URL = 'http://localhost:4173/?debug'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for mobile in (False, True):
        ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
        pg.goto(URL); pg.wait_for_timeout(1500)
        pre = 'm' if mobile else 'd'
        # IPOに申し込み → 上場日まで進める
        res = pg.evaluate("""() => { const g = window.__game; g.s.cash = 2e7; const i = g.s.ipos[0]; i.hype = 0.05; const r = g.applyIpo(i.id, 2000);
          while (g.day < i.listDay) g.step();
          const c = g.s.companies.find(x => x.listedDay !== undefined);
          // TOBと整理銘柄を作る
          const [a, b] = g.s.companies.filter(x => x.status === 'listed' && !x.action && x.listedDay === undefined);
          g.marketOrder(a.id, 'buy', 100);
          a.action = { kind: 'tob', announceDay: g.day, endDay: g.day + 8, price: Math.round(a.price * 1.35), acquirer: '北辰パートナーズ' };
          b.action = { kind: 'standards', announceDay: g.day, endDay: g.day + 12 };
          for (let k = 0; k < 9; k++) g.step(); g.afterChange();
          return { ok: r.ok, allotted: i.result.allotted, newId: c.id, tob: a.id, held: g.s.holdings[c.id]?.shares ?? 0 }; }""")
        print(pre, res)
        pg.evaluate("location.hash = 'market'"); pg.wait_for_timeout(700)
        if pg.locator('.overlay button').count(): pg.locator('.overlay button').last.click(); pg.wait_for_timeout(400)
        pg.screenshot(path=f'shots/{pre}_market_tags.png')
        pg.locator('.tab-corp').click(); pg.wait_for_timeout(500)
        pg.screenshot(path=f'shots/{pre}_corp2.png', full_page=True)
        pg.evaluate(f"location.hash = 'stock/{res['tob']}'"); pg.wait_for_timeout(900)
        pg.screenshot(path=f'shots/{pre}_tob.png')
        pg.evaluate(f"location.hash = 'stock/{res['newId']}'"); pg.wait_for_timeout(900)
        pg.screenshot(path=f'shots/{pre}_newipo.png')
        # 上場廃止まで進めて、廃止銘柄ページ
        pg.evaluate(f"() => {{ const g = window.__game; while (g.company('{res['tob']}')) g.step(); g.afterChange(); }}")
        pg.evaluate(f"location.hash = 'stock/{res['tob']}'"); pg.wait_for_timeout(700)
        pg.screenshot(path=f'shots/{pre}_delisted.png')
        print(pg.locator('.empty, [class*=empty]').first.inner_text()[:120] if pg.locator('.empty, [class*=empty]').count() else 'no empty')
        print('\n'.join(errs) or 'no errors'); ctx.close()
    b.close()
