"""重要な判断と自動一時停止のブラウザ確認（v16）
使い方: npx vite preview --port 4173 & python3 scripts/e2e_decide.py http://localhost:4173/
- 10倍速で進行中に会社の資金不足が起きると、その日のうちに止まり、判断の画面が中央に出る
- 止まっている間は日時・株価・会社の現金が動かない
- 判断の画面を出したままセーブ・再読み込みしても、同じ判断が表示される
- 選択肢の決定を連打しても一度だけ処理される。決定後は元の速さで再開する
- 手動で停止していた場合は、判断のあとも停止のまま
- 「その他」のタイルを押すと正しい画面へ移動する（ホームはタイルにしない）
- 判断の画面が画面外にはみ出さない（320・390・1440px）
"""
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

def run(W, H):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        mob = W < 700
        c = b.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob, device_scale_factor=2 if mob else 1)
        c.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(BASE + '?debug'); pg.wait_for_timeout(1500)
        t = f'{W}px'
        fid = pg.evaluate("""()=>{const g=window.__game; g.s.cash=3e8; const r=g.firm.found({name:'判断商事',ind:'saas',hq:'蒼都',capital:1e8,founderPct:1,emp:12,units:1,policy:'stable',loan:0,angel:0}); g.afterChange(); return r.data.firm.id}""")
        pg.wait_for_timeout(500)
        if pg.locator('.overlay button.btn.gold').count(): pg.click('.overlay button.btn.gold'); pg.wait_for_timeout(300)
        # 「その他」のタイル（ホーム・投資・会社の画面は従来どおり）
        pg.evaluate("location.hash='home'"); pg.wait_for_timeout(500)
        check(f'{t} ホームに古いタイルのメニューを出さない', pg.locator('main .tiles').count() == 0)
        pg.evaluate("location.hash='more'"); pg.wait_for_timeout(500)
        check(f'{t} メニューは機能のグリッドで表示', pg.locator('main .fgrid .fcell').count() >= 10)
        pg.click('main .fcell:has-text("カジノ")'); pg.wait_for_timeout(400)
        check(f'{t} 「カジノ」のタイルでカジノへ', pg.evaluate('location.hash') == '#casino')
        pg.evaluate("location.hash='hub-biz'"); pg.wait_for_timeout(400)
        pg.click('main .fcell:has-text("仕事・キャリア")'); pg.wait_for_timeout(400)
        check(f'{t} 「仕事・キャリア」のタイルでキャリアへ', pg.evaluate('location.hash') == '#career')
        pg.evaluate("location.hash='more'"); pg.wait_for_timeout(400)
        pg.click('main .ux-searchbar'); pg.wait_for_timeout(200)
        pg.fill('.gs-input input', '配当'); pg.wait_for_timeout(300)
        check(f'{t} 横断検索で機能が見つかる', pg.locator('.gs-hit:has-text("配当")').count() >= 1)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        # 10倍速で進行中に資金不足を起こす
        pg.evaluate("location.hash='home'"); pg.wait_for_timeout(300)
        if mob:  # v28：スマホは速さをシートから選ぶ
            pg.click('.speed-pick'); pg.wait_for_timeout(200); pg.click('.speed-sheet button[aria-label="10倍速"]')
        else:
            pg.click('.speed button[aria-label="10倍速"]')
        pg.evaluate(f"()=>{{const f=window.__game.firm.firm('{fid}'); f.cash=-2e6; f.ap=3e6;}}")
        pg.wait_for_function("()=>!!document.querySelector('.dq-modal')", timeout=8000)
        snap = pg.evaluate(f"()=>{{const g=window.__game; return JSON.stringify([g.s.tick, g.s.companies.slice(0,30).map(c=>c.price), g.firm.firm('{fid}').cash, g.s.cash])}}")
        pg.wait_for_timeout(2500)
        snap2 = pg.evaluate(f"()=>{{const g=window.__game; return JSON.stringify([g.s.tick, g.s.companies.slice(0,30).map(c=>c.price), g.firm.firm('{fid}').cash, g.s.cash])}}")
        check(f'{t} 10倍速でも重大な出来事で止まり、日時・株価・会社の現金が動かない', snap == snap2)
        box = pg.evaluate("()=>{const r=document.querySelector('.dq-modal').getBoundingClientRect();return [r.left>=0, r.top>=0, r.right<=innerWidth+0.5, r.bottom<=innerHeight+0.5]}")
        check(f'{t} 判断の画面が画面内に収まる', all(box), box)
        check(f'{t} 速さの表示が「判断待ち」', pg.locator('text=判断待ち').count() > 0)
        # セーブ → 再読み込みで復元
        pg.evaluate("()=>window.__game && window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
        pg.reload(); pg.wait_for_timeout(2000)
        if pg.locator('.overlay button.btn.gold').count(): pg.click('.overlay button.btn.gold'); pg.wait_for_timeout(300)
        check(f'{t} 再読み込み後も未対応の判断が表示される', pg.locator('.dq-modal:has-text("判断商事")').count() > 0)
        # 「様子を見る」以外：銀行から借りる（使えなければ様子を見る）を連打
        pg.locator('.dq-choice:has-text("人員を15%削減する")').click()
        loans0 = pg.evaluate(f"()=>window.__game.firm.firm('{fid}').emp")
        pg.locator('.dq-foot .btn.gold').dblclick(); pg.wait_for_timeout(200)
        try: pg.locator('.dq-foot .btn.gold').click(timeout=500)
        except Exception: pass
        pg.wait_for_timeout(400)
        loans1 = pg.evaluate(f"()=>window.__game.firm.firm('{fid}').emp")
        check(f'{t} 決定を連打しても1回だけ処理される（人員 12→11）', loans0 - loans1 == 1, (loans0, loans1))
        check(f'{t} 決定後に結果を表示', pg.locator('.dq-result').count() > 0)
        pg.click('.dq-result .btn'); pg.wait_for_timeout(300)
        t0 = pg.evaluate('()=>window.__game.s.tick'); pg.wait_for_timeout(1200)
        check(f'{t} 決定後は元の速さ（10倍速）で再開', pg.evaluate('()=>window.__game.s.tick') - t0 >= 3 and (pg.locator('.gb-st:has-text("10倍速")').count() > 0 if mob else pg.locator('.speed button[aria-label="10倍速"][aria-pressed="true"]').count() > 0))
        # 手動停止中に出来事 → 決定後も停止のまま
        pg.click('.speed-m button[aria-label="一時停止"]' if mob else '.speed button[aria-label="一時停止"]')
        pg.evaluate("""()=>{const g=window.__game; g.s.dq.q.push({key:'cr:9999',kind:'layoff',cat:'career',sev:'major',icon:'briefcase',title:'テストの通知',day:g.day,why:'テスト',now:'テスト',impact:'テスト',choices:[],advice:'',data:{company:'テスト'},until:g.day+10,dflt:'search'}); g.afterChange();}""")
        pg.wait_for_timeout(400)
        pg.click('.dq-choice:has-text("しばらく休む")'); pg.click('.dq-foot .btn.gold'); pg.wait_for_timeout(300); pg.click('.dq-result .btn')
        t0 = pg.evaluate('()=>window.__game.s.tick'); pg.wait_for_timeout(1500)
        check(f'{t} 手動で停止していた場合は判断のあとも停止のまま', pg.evaluate('()=>window.__game.s.tick') == t0)
        ov = pg.evaluate('()=>document.documentElement.scrollWidth-document.documentElement.clientWidth')
        check(f'{t} 横はみ出しなし', ov <= 0, ov)
        check(f'{t} コンソールエラーなし', not errs, errs[:3])
        b.close()

for w, h in [(320, 568), (390, 844), (1440, 900)]:
    run(w, h)
print('ALL OK' if not fails else f'FAILED {len(fails)}: {fails}')
sys.exit(1 if fails else 0)
