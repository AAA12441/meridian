"""v23 会社経営の経営アシストのブラウザ確認（iPhone幅・パソコン幅）
使い方: npx vite preview --port 4173 & python3 scripts/e2e_firm_assist.py http://localhost:4173/ [/tmp/shots]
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
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        t = f'{W}px'
        def go(h, w=900): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(w)
        nooverflow = lambda: pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        pg.goto(BASE + '?debug&startpick'); pg.wait_for_timeout(1500)
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.locator('.speed button').first.click()
        fid = pg.evaluate("""()=>{const g=window.__game; g.guardMs=0; g.decisionsOn=false;
          const r=g.firm.found({name:'アシスト食堂',ind:'restaurant',hq:'蒼都',capital:3e7,founderPct:1,emp:6,units:1,policy:'stable',loan:0,angel:0});
          if(!r.ok) throw new Error(r.error); for(let i=0;i<8*30;i++) g.step(); g.afterChange(); return r.data.firm.id}""")
        # ---- 創業直後（1か月）
        go(f'firm-{fid}', 1200)
        panel = pg.locator('.as-panel')
        check(f'{t} 経営アシストが概要の上部に出る', panel.count() == 1 and '次のおすすめ行動' in panel.inner_text())
        n = pg.locator('.as-card').count()
        check(f'{t} 提案は1〜4件', 1 <= n <= 4, n)
        txt = panel.inner_text()
        check(f'{t} 成長段階と総合評価', any(k in txt for k in ['創業期', '成長期', '拡大期', '成熟期', '経営危機']) and '点' in txt)
        check(f'{t} 1件目は詳細（効果・資金・リスク）を表示', all(k in pg.locator('.as-card').first.inner_text() for k in ['期待できる効果', '必要な資金', '想定されるリスク']))
        pg.locator('.as-tabs button:has-text("経営診断")').click(); pg.wait_for_timeout(200)
        check(f'{t} 経営診断7項目', pg.locator('.as-diag li').count() == 7)
        pg.locator('.as-diag-h').first.click(timeout=5000); pg.wait_for_timeout(150)
        check(f'{t} 診断の根拠と改善方法', '根拠' in pg.locator('.as-diag').inner_text() and '改善の方法' in pg.locator('.as-diag').inner_text())
        pg.locator('.as-tabs button:has-text("ヒント")').click(); pg.wait_for_timeout(150)
        check(f'{t} 段階ごとのヒント5つ', pg.locator('.as-hints li').count() == 5)
        pg.locator('.as-tabs button:has-text("目標")').click(); pg.wait_for_timeout(150)
        check(f'{t} 目標と進捗バー', pg.locator('.as-goal').count() >= 1 and pg.locator('.as-goal .as-bar').count() >= 1)
        # 用語の「？」
        pg.locator('.as-q').first.click(timeout=5000); pg.wait_for_timeout(300)
        mt = pg.locator('.modal').inner_text() if pg.locator('.modal').count() else ''
        check(f'{t} 用語の解説（ゲームでの使い方つき）', 'とは' in mt and 'ゲームでの使い方' in mt)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        if pg.locator('.modal').count(): pg.locator('.modal button[aria-label="閉じる"]').first.click(); pg.wait_for_timeout(200)
        check(f'{t} 概要：横にはみ出さない', nooverflow())
        if SHOTS: pg.screenshot(path=f'{SHOTS}/assist_start_{W}.png', full_page=True)
        # 「後で」で消える
        first = pg.locator('.as-card .as-t b').first.inner_text()
        pg.locator('.as-card').first.locator('button:has-text("後で")').click(); pg.wait_for_timeout(300)
        check(f'{t} 「後で」でその提案を隠す', first not in pg.locator('.as-panel').inner_text())
        # 移動ボタン
        pg.evaluate(f"()=>{{const s=window.__game.firm.st.assist; s.hide={{}}; window.__game.afterChange()}}"); pg.wait_for_timeout(300)
        h0 = pg.evaluate("location.hash")
        btn = pg.locator('.as-card').first.locator('.btn.gold')
        label = btn.inner_text()
        btn.click(); pg.wait_for_timeout(600)
        check(f'{t} 提案から操作画面へ移動できる（{label.strip()}）', pg.evaluate("location.hash") != h0 or pg.evaluate("window.scrollY") > 0)
        # ---- 資金不足（危機）
        pg.evaluate(f"""()=>{{const g=window.__game; const f=g.firm.firm('{fid}'); f.cash=1e5; f.ap=5e6; f.stress=6; f.lossMonths=8; g.afterChange()}}""")
        go(f'firm-{fid}', 900)
        top = pg.locator('.as-card').first.inner_text()
        check(f'{t} 資金不足：最優先で運転資金の確保', '最優先' in top and '運転資金' in top, top[:40])
        check(f'{t} 資金不足：拡大の提案を出さない', not any(k in pg.locator('.as-panel').inner_text() for k in ['拠点を増やし', '新規事業への進出', '広告への投資']))
        go(f'firm-{fid}-hr', 900)
        check(f'{t} ほかのタブにも最優先の1行', pg.locator('.as-mini').count() == 1)
        ov = []
        for tb in ['fin', 'biz', 'hr', 'fund', 'holders', 'ipo', 'policy']:
            go(f'firm-{fid}-{tb}', 500)
            if not nooverflow(): ov.append(tb)
        check(f'{t} 全タブ：横にはみ出さない', not ov, ov)
        go(f'firm-{fid}-hr', 500)
        if SHOTS: pg.screenshot(path=f'{SHOTS}/assist_crisis_{W}.png')
        # ---- 設定：簡易・オフ
        go(f'firm-{fid}', 900)
        pg.locator('.as-level button:has-text("簡易")').click(); pg.wait_for_timeout(300)
        check(f'{t} 簡易アシスト：2件まで・用語の？を出さない', pg.locator('.as-card').count() <= 2 and pg.locator('.as-q').count() == 0 and pg.evaluate("window.__game.firm.st.assist.level") == 'lite', (pg.locator('.as-card').count(), pg.locator('.as-q').count()))
        pg.locator('.as-level button:has-text("オフ")').click(); pg.wait_for_timeout(300)
        check(f'{t} オフ：提案を出さない（切り替えの1行だけ）', pg.locator('.as-card').count() == 0 and pg.locator('.as-off').count() == 1)
        go(f'firm-{fid}-hr', 700)
        check(f'{t} オフ：ほかのタブの1行も出さない', pg.locator('.as-mini').count() == 0)
        go('settings', 900)
        row = pg.locator('text=経営アシスト（会社経営）')
        check(f'{t} 設定画面から変更できる', row.count() >= 1)
        pg.locator('.as-level button:has-text("詳細アシスト")').first.click(); pg.wait_for_timeout(200)
        check(f'{t} 設定画面で詳細に戻す', pg.evaluate("window.__game.firm.st.assist.level") == 'full')
        check(f'{t} 設定：横にはみ出さない', nooverflow())
        check(f'{t} エラーなし', not errs, errs[:3])
        b.close()
print('FAILS:', fails)
sys.exit(1 if fails else 0)
