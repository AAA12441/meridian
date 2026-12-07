# 仕事・キャリア／学習・スキルのブラウザ操作テスト（PC・スマホ）
# 使い方：npx vite build --outDir /tmp/build-cr && npx vite preview --outDir /tmp/build-cr --port 4185 & python3 scripts/e2e_career.py
import sys
from playwright.sync_api import sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4185/') + '?debug'
ok = True

def check(cond, msg):
    global ok
    print(('PASS ' if cond else 'FAIL ') + msg)
    ok = ok and cond

def run(mobile):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        # ほかのブラウザ確認と同じく、判断カードで時間を止めない設定で動かす（止める動作は e2e_decide.py で確認）
        ctx.add_init_script("(() => { const k='kabu-casino:settings'; let s={}; try { s=JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){} s.pause={level:'major',cats:{firm:false,invest:false,world:false,career:false}}; localStorage.setItem(k, JSON.stringify(s)); })()")
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'accounts.google' not in m.text and 'Failed to load resource' not in m.text else None)
        pg.goto(URL); pg.wait_for_timeout(1500)
        tag = 'スマホ' if mobile else 'PC'
        pg.evaluate("() => { window.__game.s.cash = 3e6; window.__game.s.rankIndex = 9; window.__game.career.st.xp.comm = 12000; }")
        pg.locator('button[aria-label="一時停止"]').first.click()  # 実時間の進行を止めて、時間はテストから進める
        # メニューから仕事・キャリアへ
        if mobile:
            # v16から下部ナビは分類（ホーム／投資／ビジネス／世界／その他）。キャリアは「その他」のタイルから開く
            pg.locator('.bottom-nav a', has_text='その他').click(); pg.wait_for_timeout(400)
            pg.locator('main a', has_text='仕事・キャリア').first.click()
        else:
            pg.locator('.side a', has_text='仕事・キャリア').click()
        pg.wait_for_timeout(600)
        check(pg.locator('h1', has_text='キャリアダッシュボード').count() == 1, f'{tag}: ナビゲーションからキャリアダッシュボードを開ける')
        # 求人検索 → 応募できる求人だけ → 詳細 → 応募
        pg.evaluate("location.hash = '/career/jobs'"); pg.wait_for_timeout(600)
        pg.locator('label.cr-check input').check(); pg.wait_for_timeout(300)
        n = pg.locator('a.cr-job').count()
        check(n > 0, f'{tag}: 応募できる求人が表示される（{n}件）')
        pg.locator('a.cr-job').first.click(); pg.wait_for_timeout(500)
        btn = pg.locator('button', has_text='この求人に応募する')
        check(btn.count() == 1 and btn.is_enabled(), f'{tag}: 求人詳細に応募ボタン')
        box = btn.bounding_box()
        check(box is not None and box['height'] >= 40, f'{tag}: 応募ボタンのタップ領域 {box and round(box["height"])}px')
        btn.click(); pg.wait_for_timeout(600)
        check(pg.locator('h1', has_text='転職活動').count() == 1 and pg.locator('.cr-app-row').count() >= 1, f'{tag}: 応募すると転職活動画面に選考中として表示')
        # 時間を進めて内定 → 承諾
        pg.evaluate("() => { const g = window.__game; for (let i=0;i<8*9;i++) g.step(); g.afterChange(); }"); pg.wait_for_timeout(700)
        acc = pg.locator('button', has_text='内定を承諾')
        if acc.count():
            acc.first.click(); pg.wait_for_timeout(500)
            check(pg.evaluate("() => !!window.__game.career.st.job"), f'{tag}: 内定を承諾すると就職する')
        else:
            print(f'INFO {tag}: 内定なし（不合格）', pg.evaluate("() => window.__game.career.st.apps.map(a => a.stage + ':' + (a.note||''))"))
        # 講座：無料講座の受講開始
        pg.evaluate("location.hash = '/learn/courses'"); pg.wait_for_timeout(600)
        pg.locator('label.cr-check input').check(); pg.wait_for_timeout(300)
        pg.locator('a.cr-course').first.click(); pg.wait_for_timeout(500)
        name = pg.locator('h1').first.inner_text()
        pg.locator('button', has_text='受講を始める').click(); pg.wait_for_timeout(600)
        check(pg.locator('h1', has_text='受講中の講座').count() == 1 and pg.locator('.cr-mycourse').count() >= 1, f'{tag}: 「{name}」の受講を開始できる')
        xp0 = pg.evaluate("() => JSON.stringify(window.__game.career.st.xp)")
        pg.evaluate("() => { const g = window.__game; for (let i=0;i<8*5;i++) g.step(); g.afterChange(); }"); pg.wait_for_timeout(300)
        check(pg.evaluate("() => JSON.stringify(window.__game.career.st.xp)") != xp0, f'{tag}: 時間の経過で経験値が増える')
        # 時間・生活のテンプレート
        pg.evaluate("location.hash = '/career/life'"); pg.wait_for_timeout(500)
        pg.locator('button.cr-tpl', has_text='学習集中').click(); pg.wait_for_timeout(300)
        check(pg.evaluate("() => window.__game.career.st.sched.template") == 'study', f'{tag}: 時間配分のテンプレートを適用できる')
        # スキルツリー → ノード選択
        pg.evaluate("location.hash = '/learn/tree'"); pg.wait_for_timeout(600)
        pg.locator('a.cr-node').first.click(); pg.wait_for_timeout(500)
        check(pg.locator('.cr-skill-detail').count() == 1, f'{tag}: スキルツリーのノードを選ぶと詳細が出る')
        # 資格の申込
        pg.evaluate("location.hash = '/learn/certs'"); pg.wait_for_timeout(500)
        pg.locator('.cr-certcard', has_text='IT基礎認定').locator('button', has_text='受験を申し込む').click(); pg.wait_for_timeout(400)
        check(pg.evaluate("() => window.__game.career.st.exams.some(e => e.id === 'itp')"), f'{tag}: 資格試験に申し込める')
        # 横スクロールで崩れていないか
        for path in ['/career', '/career/jobs', '/career/pay', '/learn', '/learn/schools', '/career/fi', '/career/perks']:
            pg.evaluate(f"location.hash = '{path}'"); pg.wait_for_timeout(400)
            w = pg.evaluate("() => document.documentElement.scrollWidth")
            vw = pg.evaluate("() => window.innerWidth")
            check(w <= vw + 1, f'{tag}: {path} が横にはみ出さない（{w}/{vw}）')
        check(not errs, f'{tag}: コンソールエラーなし {errs[:3]}')
        b.close()

run(False)
run(True)
print('ALL OK' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
