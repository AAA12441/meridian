import sys
from playwright.sync_api import sync_playwright
URL = 'http://localhost:4173/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for mobile in (False, True):
        ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.evaluate("location.hash = 'market'"); pg.wait_for_timeout(800)
        pg.get_by_role('tab', name='IPO・上場廃止').first.click() if pg.get_by_role('tab', name='IPO・上場廃止').count() else pg.locator('.tab-corp').click()
        pg.wait_for_timeout(600)
        n = pg.locator('.ipo-card').count()
        print('mobile' if mobile else 'desktop', 'ipo cards', n)
        pre = 'm' if mobile else 'd'
        pg.screenshot(path=f'shots/{pre}_corp.png', full_page=True)
        pg.locator('.ipo-card button.btn.buy').first.click(); pg.wait_for_timeout(500)
        print('applied:', pg.locator('.ipo-applied').count(), pg.locator('.ipo-applied').first.inner_text()[:60])
        pg.screenshot(path=f'shots/{pre}_corp_applied.png')
        # 銘柄詳細のバナー（TOBを強制）
        pg.evaluate("""() => {}""")
        print('\n'.join(errs) or 'no errors')
        ctx.close()
    b.close()
