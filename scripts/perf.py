from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width':1440,'height':900})
    errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:4173/'); pg.wait_for_timeout(1000)
    pg.click('button[aria-label="4倍速"]')
    pg.evaluate("""() => { window.__long = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push(e.duration))).observe({type:'longtask', buffered:true}); }""")
    for path in ['/market', '/stock/c5', '/', '/casino/slots/wallst', '/sectors']:
        pg.evaluate(f"location.hash='{path}'"); pg.wait_for_timeout(5000)
    # blackjack round
    pg.evaluate("location.hash='/casino/blackjack'"); pg.wait_for_timeout(700)
    pg.click('button:has-text("を賭けて配る")'); pg.wait_for_timeout(400)
    for _ in range(3):
        if pg.locator('button:has-text("スタンド")').count(): pg.click('button:has-text("スタンド")'); pg.wait_for_timeout(300)
    pg.wait_for_timeout(500)
    pg.screenshot(path='shots/d_bj_round.png')
    pg.evaluate("location.hash='/'"); pg.wait_for_timeout(1500)
    pg.screenshot(path='shots/d_home_later.png')
    pg.evaluate("location.hash='/news'"); pg.wait_for_timeout(1000)
    pg.screenshot(path='shots/d_news.png')
    longs = pg.evaluate("window.__long")
    mem = pg.evaluate("performance.memory ? performance.memory.usedJSHeapSize/1e6 : -1")
    print('longtasks', len(longs), 'max', max(longs) if longs else 0, 'heapMB', round(mem,1), 'errors', errs[:3])
    b.close()
