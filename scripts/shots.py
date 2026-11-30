import sys, json, time
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
pages = sys.argv[2].split(',') if len(sys.argv) > 2 else ['/', '/market', '/stock/c0', '/sectors', '/portfolio', '/news', '/casino', '/casino/roulette', '/casino/slots/golden', '/casino/blackjack', '/casino/baccarat', '/casino/dice', '/achievements', '/history', '/settings']
mobile = '--mobile' in sys.argv
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
    pg = ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.goto(URL)
    pg.wait_for_timeout(1500)
    for path in pages:
        pg.evaluate(f"location.hash = '{path}'")
        pg.wait_for_timeout(1300)
        name = ('m_' if mobile else 'd_') + (path.strip('/').replace('/', '_') or 'home')
        pg.screenshot(path=f'shots/{name}.png', full_page='--full' in sys.argv)
    print('\n'.join(errs[:30]) or 'no console errors')
    b.close()
