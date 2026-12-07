# 全画面のブラウザ監査：全ルート×複数の画面サイズで、コンソールエラー・ページエラー・横はみ出し・画面外にはみ出す要素・DOM数・ヒープを記録する
# 使い方: npx vite preview --port 4186 & python3 scripts/e2e_audit.py http://localhost:4186/ out_dir [tag]
# 隔離されたテスト用データ：毎回新しいブラウザコンテキスト（ローカルストレージは空）で起動し、既存のセーブには触れない
import sys, json, os, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/audit'
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)

ROUTES = ['/', '/market', '/sectors', '/portfolio', '/bonds', '/news', '/calendar', '/history', '/achievements', '/settings',
          '/stock/c1', '/funds', '/funds/plans', '/funds/compare', '/funds/analysis', '/funds/income', '/funds/sim',
          '/conv', '/conv/products', '/conv/inventory', '/conv/staff', '/conv/equipment', '/conv/stores', '/conv/analytics',
          '/estate', '/estate/search', '/estate/owned', '/estate/loans', '/estate/income', '/estate/portfolio', '/estate/area',
          '/career', '/career/jobs', '/career/apps', '/career/work', '/career/pay', '/career/gigs', '/career/life', '/career/fi', '/career/perks', '/career/history',
          '/learn', '/learn/courses', '/learn/my', '/learn/certs', '/learn/schools', '/learn/tree', '/learn/history',
          '/casino', '/casino/roulette', '/casino/blackjack', '/casino/baccarat', '/casino/dice', '/casino/poker', '/casino/hilo', '/casino/slots',
          '/lottery', '/lottery/draw', '/lottery/loto', '/lottery/numbers', '/lottery/scratch', '/lottery/tickets', '/lottery/results',
          '/racing', '/racing/bet', '/racing/race', '/racing/watch', '/racing/results', '/racing/tickets', '/racing/horses', '/racing/win5',
          '/world', '/world/map', '/world/countries', '/world/n/VN', '/world/n/US', '/world/n/TV', '/world/rank', '/world/trade', '/world/orgs', '/world/country/armelia', '/world/fx', '/world/commodities', '/world/industries', '/world/history', '/world/report',
          '/more', '/inbox', '/help', '/advisor', '/firm', '/firm/new', '/dividend', '/dividend/stocks',
          # v20〜v23 で増えた画面
          '/stocks', '/stocks/search', '/stocks/rank', '/stocks/screen', '/stocks/logos', '/etf',
          '/casino/stats', '/casino/classic/classic7', '/casino/classic/fruit', '/casino/classic/goldrush', '/casino/slots/cyber',
          '/firm/{FID}', '/firm/{FID}/fin', '/firm/{FID}/biz', '/firm/{FID}/hr', '/firm/{FID}/fund', '/firm/{FID}/holders', '/firm/{FID}/ipo', '/firm/{FID}/policy']
SIZES = [(320, 568), (375, 667), (390, 844), (393, 852), (430, 932), (768, 1024), (1024, 768), (1280, 720), (1440, 900), (1920, 1080), (2560, 1440)]
if os.environ.get('SIZES'):
    SIZES = [tuple(map(int, s.split('x'))) for s in os.environ['SIZES'].split(',')]
SHOT_SIZES = {(390, 844), (1440, 900)}

# 画面の右端からはみ出している要素（横スクロールの領域の中は除く）
PROBE = """() => {
  const vw = document.documentElement.clientWidth;
  const out = [];
  const scrollable = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // v24：SVG の中の図形は、SVG 自体が画面内なら切り取られて見えないので数えない（誤検出だった）
    const svg = el.ownerSVGElement;
    if (svg && svg.getBoundingClientRect().right <= vw + 2) continue;
    if (r.right > vw + 2 && !scrollable(el)) {
      out.push((el.className && typeof el.className === 'string' ? el.tagName.toLowerCase() + '.' + el.className.split(' ')[0] : el.tagName.toLowerCase()) + ' ' + Math.round(r.right - vw) + 'px');
      if (out.length > 4) break;
    }
  }
  // 文字が要素の幅に収まらず切れている見出し・ボタン（省略記号なし）
  const clipped = [];
  for (const el of document.querySelectorAll('main button, main h1, main h2, main .num')) {
    const s = getComputedStyle(el);
    if (s.overflow === 'hidden' && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) { clipped.push(el.textContent.trim().slice(0, 20)); if (clipped.length > 4) break; }
  }
  return { overflowX: document.documentElement.scrollWidth - vw, offenders: out, clipped, dom: document.getElementsByTagName('*').length,
           heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null };
}"""

res = {}
t0 = time.time()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-precise-memory-info'])
    for w, h in SIZES:
        mob = w < 900
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob and w < 700, has_touch=mob, device_scale_factor=2 if w < 700 else 1)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        # v16：この確認では重要な出来事で時間を止めない（判断の画面は scripts/e2e_decide.py で確認する）
        ctx.add_init_script("(() => { const k='kabu-casino:settings'; let s={}; try { s=JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){} s.pause={level:'major',cats:{firm:false,invest:false,world:false,career:false}}; localStorage.setItem(k, JSON.stringify(s)); })()")
        if os.environ.get('THEME'):  # light / dark を指定して確認
            ctx.add_init_script("(() => { const k='kabu-casino:settings'; let s={}; try { s=JSON.parse(localStorage.getItem(k)||'{}'); } catch(e){} s.theme='%s'; localStorage.setItem(k, JSON.stringify(s)); })()" % os.environ['THEME'])
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:200]))
        pg.on('console', lambda m: errs.append('console: ' + m.text[:200]) if m.type == 'error' else None)
        t1 = time.time()
        pg.goto(BASE + '?debug'); pg.wait_for_timeout(1500)
        load_ms = round((time.time() - t1) * 1000)
        # 店舗・物件などがある状態も見るため、少し資金を入れる（隔離されたテスト用データ）
        pg.evaluate("() => { const g = window.__game; if (g) { g.s.cash = 4.9e6; g.afterChange(); } }")
        # v24：会社の画面も見るため、テスト用の会社を1つ作る（隔離されたテスト用データ）
        fid = pg.evaluate("() => { const g = window.__game; g.s.cash = 6e7; const r = g.firm.found({ name: '監査テスト食堂', ind: 'restaurant', hq: '蒼都', capital: 3e7, founderPct: 1, emp: 4, units: 1, policy: 'stable', loan: 0, angel: 0 }); g.s.cash = 4.9e6; g.afterChange(); return r.ok ? r.data.firm.id : 'none'; }")
        size = f'{w}x{h}'
        res[size] = {'load_ms': load_ms, 'routes': {}}
        for r0 in ROUTES:
            r = r0.replace('{FID}', fid)
            errs.clear()
            pg.evaluate(f"location.hash = '{r}'")
            pg.wait_for_timeout(450)
            try:
                m = pg.evaluate(PROBE)
            except Exception as e:
                m = {'error': str(e)[:200]}
            m['errors'] = list(errs)
            res[size]['routes'][r] = m
            if (w, h) in SHOT_SIZES and r in ('/', '/market', '/portfolio', '/funds', '/conv', '/estate', '/career', '/learn', '/casino/roulette', '/casino/slots', '/lottery', '/racing', '/world', '/settings'):
                pg.screenshot(path=f"{OUT}/{TAG}_{w}x{h}_{r.strip('/').replace('/', '-') or 'home'}.png")
        ctx.close()
    b.close()

json.dump(res, open(f'{OUT}/{TAG}_audit.json', 'w'), ensure_ascii=False, indent=1)
# 要約
issues = []
for size, d in res.items():
    for r, m in d['routes'].items():
        if m.get('errors'): issues.append(f'{size} {r} ERR {m["errors"][:2]}')
        if m.get('overflowX', 0) > 1: issues.append(f'{size} {r} 横はみ出し {m["overflowX"]}px {m.get("offenders")}')
        elif m.get('offenders'): issues.append(f'{size} {r} 画面外の要素 {m["offenders"][:3]}')
        if m.get('clipped'): issues.append(f'{size} {r} 文字の切れ {m["clipped"][:3]}')
print(json.dumps({'sizes': len(res), 'routes': len(ROUTES), 'issues': len(issues), 'secs': round(time.time() - t0)}, ensure_ascii=False))
print('\n'.join(issues[:200]))
