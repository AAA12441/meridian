"""セーブの3枠と開始資金のブラウザ確認（v17）
使い方: npx vite preview --port 4173 & python3 scripts/e2e_slots.py http://localhost:4173/
- はじめての起動で開始資金を選ぶ画面が出る（100万・5,000万・3億円）
- 選んだ額で始まる。枠ごとに別々に保存され、切り替えると元の進行に戻る
- 旧セーブ（枠の仕組みがない頃の保存）は枠1として読める
- 空の枠・削除・再読み込み後も選んだ枠のまま
"""
import sys, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name, info)
    if not ok: fails.append(name)

def cash(pg): return pg.evaluate('()=>window.__game.s.cash')
def start_cash(pg): return pg.evaluate('()=>window.__game.s.startCash')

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
        check(f'{t} はじめての起動で開始資金を選ぶ画面', pg.locator('.start-pick').count() == 1)
        opts = pg.locator('.start-pick .dq-choice').all_inner_texts()
        check(f'{t} 選択肢は100万・5,000万・3億円', len(opts) == 3 and '100万円' in opts[0] and '5,000万円' in opts[1] and '3億円' in opts[2], opts)
        box = pg.evaluate("()=>{const r=document.querySelector('.start-pick').getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth+0.5&&r.bottom<=innerHeight+0.5}")
        check(f'{t} 開始資金の画面が画面内に収まる', box)
        tick0 = pg.evaluate('()=>window.__game.s.tick'); pg.wait_for_timeout(1700)
        check(f'{t} 選ぶ前は時間が進まない', pg.evaluate('()=>window.__game.s.tick') == tick0)
        pg.click('.start-pick .dq-choice:has-text("5,000万円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(800)
        check(f'{t} 5,000万円で始まる（セーブ1）', cash(pg) == 50_000_000 and start_cash(pg) == 50_000_000 and pg.evaluate("localStorage.getItem('kabu-casino:slot')") in (None, '1'))
        pg.evaluate("()=>{window.__game.s.cash -= 1234567; window.__game.afterChange();}")
        c1 = cash(pg)
        # 設定 → セーブ2で3億円
        pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(800)
        check(f'{t} 設定に3つの枠', pg.locator('.slots .slot').count() == 3)
        pg.click('.slots .slot >> nth=1 >> text=ここで始める'); pg.wait_for_timeout(500)
        pg.click('.start-pick .dq-choice:has-text("3億円")'); pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(1200)
        check(f'{t} セーブ2は3億円で始まる', cash(pg) == 300_000_000 and pg.evaluate("localStorage.getItem('kabu-casino:slot')") == '2')
        # セーブ1に戻る
        pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(1000)
        pg.click('.slots .slot >> nth=0 >> text=このデータで遊ぶ'); pg.wait_for_timeout(1500)
        check(f'{t} セーブ1に切り替えると元の進行（5,000万円−123万円）', abs(cash(pg) - c1) < 1 and start_cash(pg) == 50_000_000, (cash(pg), c1))
        # 再読み込み後も枠1
        pg.reload(); pg.wait_for_timeout(2000)
        check(f'{t} 再読み込み後も選んだ枠のまま', abs(cash(pg) - c1) < 1 and pg.locator('.start-pick').count() == 0)
        # 一覧の要約
        pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(1200)
        txt = pg.locator('.slots .slot >> nth=1').inner_text()
        check(f'{t} セーブ2の要約に3億円と表示', '3億' in txt, txt.replace('\n', ' ')[:80])
        check(f'{t} セーブ3は空き', '空き' in pg.locator('.slots .slot >> nth=2').inner_text())
        # 削除
        pg.click('.slots .slot >> nth=1 >> [aria-label="セーブ2を削除"]'); pg.click('.modal .btn.danger, [role=dialog] .btn.danger'); pg.wait_for_timeout(800)
        check(f'{t} セーブ2を削除すると空きになる', '空き' in pg.locator('.slots .slot >> nth=1').inner_text())
        ov = pg.evaluate('()=>document.documentElement.scrollWidth-document.documentElement.clientWidth')
        check(f'{t} 設定画面の横はみ出しなし', ov <= 0, ov)
        check(f'{t} コンソールエラーなし', not errs, errs[:3])
        b.close()

def legacy():
    """枠の仕組みがない頃のセーブ（キー main）が枠1として読めるか"""
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        c = b.new_context(viewport={'width': 390, 'height': 844})
        c.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = c.new_page()
        pg.goto(BASE + '?debug&startpick'); pg.wait_for_timeout(1500)
        pg.click('.start-pick .btn.gold'); pg.wait_for_timeout(600)
        pg.evaluate("()=>{window.__game.s.cash = 7777777; window.__game.afterChange();}")
        pg.evaluate("()=>window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
        # 枠の情報を消して旧版の状態にする（main だけが残る）
        pg.evaluate("()=>{localStorage.removeItem('kabu-casino:slot'); localStorage.removeItem('kabu-casino:meta1');}")
        pg.reload(); pg.wait_for_timeout(2000)
        check('旧セーブ（main）は枠1として読み込まれ、開始資金の画面は出ない', abs(cash(pg) - 7777777) < 1 and pg.locator('.start-pick').count() == 0 and start_cash(pg) == 1_000_000)
        pg.evaluate("location.hash='settings'"); pg.wait_for_timeout(1200)
        check('旧セーブの枠1に要約が表示される', 'プレイ中' in pg.locator('.slots .slot >> nth=0').inner_text())
        b.close()

for w, h in [(320, 568), (390, 844), (1440, 900)]:
    run(w, h)
legacy()
print('ALL OK' if not fails else f'FAILED {len(fails)}: {fails}')
sys.exit(1 if fails else 0)
