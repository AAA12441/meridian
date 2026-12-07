"""v22.1 保有株の経営破綻：設定に関係なくポップアップが出て、売却できる（iPhone幅・パソコン幅）
使い方: npx vite preview --port 4173 & python3 scripts/e2e_bankrupt.py http://localhost:4173/ [/tmp/shots]
"""
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
fails = []
def check(n, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + n, info)
    if not ok: fails.append(n)
for W, H in [(390, 844), (1280, 900)]:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        mob = W < 700
        c = b.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob, device_scale_factor=2 if mob else 1)
        c.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        # 投資の判断で時間を止める設定をオフにしていても出ること
        c.add_init_script("(()=>{const k='meridian.settings';let s={};try{s=JSON.parse(localStorage.getItem(k)||'{}')}catch(e){};s.pause={level:'major',cats:{firm:true,invest:false,world:true,career:true}};localStorage.setItem(k,JSON.stringify(s))})()")
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        t = f'{W}px'
        pg.goto(BASE + '?debug&startpick'); pg.wait_for_timeout(1500)
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.locator('.speed button').first.click()
        cid = pg.evaluate("""()=>{const g=window.__game; g.guardMs=0;
          const c=g.s.companies.find(x=>x.status==='listed'&&!x.action&&!x.pf&&(!x.cty||x.cty==='mizuho'));
          const r=g.marketOrder(c.id,'buy',100); if(!r.ok) throw new Error(r.error);
          c.status='distressed'; c.delistDay=g.day+5; c.action={kind:'bankrupt',announceDay:g.day,endDay:g.day+5};
          for(let i=0;i<8;i++) g.step(); g.afterChange(); return c.id}""")
        pg.wait_for_timeout(800)
        pop = pg.locator('.dq-modal')
        check(f'{t} 破綻した保有株のポップアップが出る（投資の一時停止をオフにしていても）', pop.count() == 1 and '経営破綻' in pop.inner_text())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/bankrupt_{W}.png')
        cash0 = pg.evaluate("window.__game.s.cash")
        pg.locator('.dq-choice').first.click(); pg.locator('.dq-foot .btn.gold').click(); pg.wait_for_timeout(600)
        sh = pg.evaluate(f"(window.__game.s.holdings['{cid}']||{{shares:0}}).shares")
        check(f'{t} 「売る」で全株を売却できる', sh == 0 and pg.evaluate("window.__game.s.cash") > cash0)
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()
print('FAILS:', fails)
sys.exit(1 if fails else 0)
