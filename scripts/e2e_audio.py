"""音響システムの自動テスト（PC とスマートフォン相当の2環境）。
耳で聴く品質評価はできないため、ここでは状態遷移・バス音量・クロスフェード・同時発音数・
オフライン描画での音量（ピーク／RMS）・NaN の有無・負荷・当否の音の正しさを機械的に検証する。"""
import json, sys, time
from playwright.sync_api import sync_playwright

URL = 'http://localhost:4173/'
ok = True
results = {}
def check(cond, msg):
    global ok
    print(('PASS ' if cond else 'FAIL ') + msg, flush=True)
    ok = ok and bool(cond)

def st(pg): return pg.evaluate('window.__mrdAudio.state()')
def go(pg, h, wait=700):
    pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(wait)

def run(p, name, mobile):
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    opts = dict(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2) if mobile else dict(viewport={'width': 1440, 'height': 900})
    ctx = b.new_context(**opts)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.wait_for_function('!!window.__mrdAudio')
    tag = f'[{name}] '

    # 1) 初回：サウンドの確認（自動再生はしない）
    check(pg.locator('.title-screen').is_visible(), tag + '初回起動でタイトル（サウンド確認）を表示')
    s = st(pg)
    check(s['ctx'] in ('none', 'suspended'), tag + f'操作前は AudioContext を鳴らさない（{s["ctx"]}）')
    btn = pg.locator('button:has-text("サウンドをオンにして始める")')
    (btn.tap() if mobile else btn.click()); pg.wait_for_timeout(900)
    s = st(pg)
    check(s['ctx'] == 'running', tag + f'タップで AudioContext が running（{s["ctx"]}）')
    check(s['pool'] == 'title' and s['track'] and s['track']['id'].startswith('title'), tag + f'タイトル曲：{s["track"]}')
    pg.wait_for_timeout(500)
    rb = pg.locator('button:has-text("ゲームを")')
    (rb.tap() if mobile else rb.click()); pg.wait_for_timeout(900)
    s = st(pg)
    check(not pg.locator('.title-screen').is_visible(), tag + 'タイトルを閉じた')
    check(s['pool'] == 'dashboard' and s['track']['id'].startswith('dash'), tag + f'ダッシュボード曲へクロスフェード：{s["track"]}')
    pg.click('button[aria-label="一時停止"]')

    # 2) 画面ごとの BGM・環境音
    cases = [('market', 'market', 'office', 'mkt'), ('stock-c0', 'market', 'office', 'mkt'), ('conv', None, 'store', 'cv'),
             ('conv-stores', 'convHq', 'office', 'hq'), ('estate', 'estate', None, 'es'), ('casino', 'casino', 'casino', 'cl'),
             ('casino-roulette', 'roulette', 'casino', 'rl'), ('casino-slots-cyber', 'slot:synth', 'casino', 'sl-synth'),
             ('casino-blackjack', 'table', 'casino', ''), ('lottery', 'lottery', 'lottery', 'lt'), ('racing', 'racing', 'race', 'rc'),
             ('racing-watch', None, 'raceWatch', None), ('achievements', 'achievements', None, ''), ('portfolio', 'portfolio', None, 'pf'), ('home', 'dashboard', None, 'dash')]
    for h, pool, scene, pref in cases:
        go(pg, h, 600)
        s = st(pg)
        good = (pool is None or s['pool'] == pool or (h == 'conv' and s['pool'] in ('conv', 'convNight'))) and s['scene'] == scene
        if pref is None: good = good and s['track'] is None and s['pool'] == ''
        elif pref: good = good and s['track'] is not None and s['track']['id'].startswith(pref)
        check(good, tag + f'#{h} → BGM {s["track"]["name"] if s["track"] else "なし"}（{s["pool"]}）・環境音 {s["scene"]}')

    # 同じプール内の移動では曲を切り替えない
    go(pg, 'market'); t1 = st(pg)['track']['id']; go(pg, 'sectors'); t2 = st(pg)['track']['id']
    check(t1 == t2, tag + f'株式系の画面間では曲を継続（{t1}）')

    # 3) ミュート・バス音量
    go(pg, 'home')
    mute = pg.locator('.tb-sound')
    check(mute.is_visible(), tag + 'ヘッダーにミュートボタン')
    (mute.tap() if mobile else mute.click()); pg.wait_for_timeout(300)
    check(st(pg)['settings']['muteAll'] is True, tag + 'ミュートON')
    played = pg.evaluate("window.__mrdAudio.play('ui.confirm')")
    check(played is False, tag + 'ミュート中は効果音を鳴らさない')
    (mute.tap() if mobile else mute.click()); pg.wait_for_timeout(600)
    check(st(pg)['settings']['muteAll'] is False and st(pg)['track'] is not None, tag + 'ミュート解除で BGM 再開')

    # 4) 同時発音数の上限
    n = pg.evaluate("(() => { let k = 0; for (let i = 0; i < 60; i++) if (window.__mrdAudio.play('cs.chip', {})) k++; return k; })()")
    check(n <= 4, tag + f'同じ音の連打は同時発音数で制限（60回中 {n} 回発音）')
    v = st(pg)['voices']
    check(v <= 28, tag + f'全体の同時発音数 {v} ≤ 28')

    # 5) 画面が隠れたとき（タブ切替・ロック画面）
    pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'}); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(700)
    check(st(pg)['ctx'] == 'suspended', tag + f'非表示で一時停止（{st(pg)["ctx"]}）')
    pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'}); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(900)
    check(st(pg)['ctx'] == 'running' and st(pg)['track'] is not None, tag + f'再表示で再開（{st(pg)["ctx"]}）')

    # 6) 設定画面
    go(pg, 'options', 800)
    sliders = pg.locator('input[aria-label$="の音量"]').count()
    check(sliders == 7, tag + f'音量スライダー {sliders} 本（全体・BGM・操作音・効果音・環境音・通知音・実況）')
    pg.evaluate("""(() => { const el = document.querySelector('input[aria-label="BGMの音量"]'); el.value = '0.2'; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); })()""")
    pg.wait_for_timeout(400)
    saved = pg.evaluate("JSON.parse(localStorage.getItem('meridian.audio'))")
    check(abs(saved['bgm'] - 0.2) < 1e-6, tag + f'音量を自動保存（bgm={saved["bgm"]}）')
    for lbl in ['すべてミュート', 'BGMだけミュート', '音声実況', 'バックグラウンドでも再生', '起動時にタイトル画面を表示']:
        check(pg.locator(f'input[aria-label="{lbl}"]').count() == 1, tag + f'設定「{lbl}」')

    # 7) 再読み込み後：タイトル（タップで開始）・設定が残る
    pg.reload(); pg.wait_for_timeout(1500); pg.wait_for_function('!!window.__mrdAudio')
    check(pg.locator('.ts-tap').is_visible(), tag + '2回目以降は「タップしてスタート」')
    check(abs(st(pg)['settings']['bgm'] - 0.2) < 1e-6, tag + '再読み込み後も音量設定を保持')
    (pg.locator('.title-screen').tap() if mobile else pg.locator('.title-screen').click(position={'x': 30, 'y': 30})); pg.wait_for_timeout(900)
    check(st(pg)['ctx'] == 'running', tag + 'タップで再び音が鳴る状態に')
    pg.wait_for_timeout(500)
    rb = pg.locator('button:has-text("ゲームを")'); (rb.tap() if mobile else rb.click()); pg.wait_for_timeout(500)
    pg.click('button[aria-label="一時停止"]')

    # 8) 当否の音：ルーレットで純損失の回に勝利音が鳴らないこと
    if not mobile:
        go(pg, 'options', 600)
        pg.click('input[aria-label="演出をスキップ"]', force=True)
        go(pg, 'casino-roulette', 1200)
        bad = 0; rounds = 0; wins = 0
        cash = lambda: float(''.join(ch for ch in pg.locator('.casino-head .right .num').nth(1).inner_text() if ch.isdigit() or ch in '.-') or 0)
        for i in range(8):
            spot = pg.locator('svg :has(> title:text-is("赤"))').first
            if spot.count() == 0: print('   赤のエリアが見つからない'); break
            spot.click(); pg.wait_for_timeout(250)
            c0 = cash()
            before = pg.evaluate("window.__mrdAudio.playLog.length")
            spin = pg.locator('button:has-text("スピン")').first
            if spin.is_disabled(): print('   スピンできない'); break
            spin.click(); pg.wait_for_timeout(1500)
            log = pg.evaluate(f"window.__mrdAudio.playLog.slice({before}).map(x => x.id)")
            c1 = cash()
            won = any(x.startswith('cs.win') or x.startswith('cs.bigwin') for x in log)
            rounds += 1; wins += won
            if won != (c1 > c0): bad += 1
            print('   round', i, 'cash', c0, '->', c1, 'sounds', [x for x in log if x.startswith('cs.')][-3:])
            nb = pg.locator('button:has-text("次のゲーム"), button:has-text("同じベット"), button:has-text("もう一度")').first
            if nb.count(): nb.click(); pg.wait_for_timeout(200)
        check(rounds >= 4 and bad == 0, tag + f'ルーレット {rounds} 回（勝ち {wins}）：勝利音は純利益の回だけ（不一致 {bad}）')
        go(pg, 'options', 600)
        pg.click('input[aria-label="演出をスキップ"]', force=True)

    # 8.5) 実際の出力レベル（ミックス後・リミッター後）
    if not mobile:
        pg.evaluate("window.__mrdAudio.audio.setSettings({ bgm: 0.6 })")
        lv = {}
        for h in ['home', 'market', 'conv', 'casino', 'casino-roulette', 'lottery', 'racing']:
            go(pg, h, 2500)
            ms = []
            for _ in range(24):
                ms.append(pg.evaluate('window.__mrdAudio.audio.meter()')); pg.wait_for_timeout(150)
            import math
            rms = 10 * math.log10(sum(10 ** (m['rmsDb'] / 10) for m in ms) / len(ms))
            pk = max(m['peakDb'] for m in ms)
            lv[h] = (round(rms, 1), round(pk, 1))
        print('   出力レベル（RMS dBFS, ピーク dBFS）', lv)
        results['levels'] = lv
        check(all(-40 < v[0] < -12 and v[1] < -0.5 for v in lv.values()), tag + '各画面の出力レベルが適正範囲（RMS -40〜-12dBFS・クリップなし）')
        pg.evaluate("window.__mrdAudio.music.stats.ms = 0; window.__mrdAudio.music.stats.pumps = 0; window.__mrdAudio.music.stats.maxMs = 0")

    # 9) 負荷
    pg.wait_for_timeout(3000)
    stats = pg.evaluate('window.__mrdAudio.music.stats')
    avg = stats['ms'] / max(1, stats['pumps'])
    check(avg < 4, tag + f'BGM スケジューラ平均 {avg:.2f}ms／回・最大 {stats["maxMs"]:.1f}ms（{stats["pumps"]}回）')
    results[name] = {'pumpAvgMs': avg, 'pumpMaxMs': stats['maxMs']}
    errs2 = [e for e in errs if 'favicon' not in e]
    check(not errs2, tag + f'コンソールエラーなし {errs2[:3]}')
    pg.screenshot(path=f'/tmp/audio_{name}.png')
    b.close()

def offline(p):
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page()
    pg.goto(URL); pg.wait_for_function('!!window.__mrdAudio')
    ids = pg.evaluate('window.__mrdAudio.sfxIds()')
    sfx = {}
    for i in ids:
        sfx[i] = pg.evaluate(f"window.__mrdAudio.measureSfx('{i}')")
    nan = [i for i, m in sfx.items() if m['nan']]
    silent = [i for i, m in sfx.items() if m['peak'] < 0.003]
    clip = [i for i, m in sfx.items() if m['peak'] > 0.98]
    check(not nan, f'効果音 {len(ids)} 種：NaN なし {nan}')
    check(not silent, f'効果音：無音のものなし {silent}')
    check(not clip, f'効果音：クリップ（ピーク>0.98）なし {clip}')
    tracks = pg.evaluate('Object.keys(window.__mrdAudio.TRACKS)')
    tr = {}
    for t in tracks:
        tr[t] = pg.evaluate(f"window.__mrdAudio.measureTrack('{t}', 8, 0.7)")
    tnan = [t for t, m in tr.items() if m['nan']]
    check(not tnan, f'BGM {len(tracks)} 曲：NaN なし {tnan}')
    rms = sorted((m['rmsDb'], t) for t, m in tr.items())
    print('   BGM RMS(dB) 最小', rms[0], '最大', rms[-1])
    check(rms[-1][0] - rms[0][0] < 14, f'BGM のラウドネス差 {rms[-1][0]-rms[0][0]:.1f}dB（<14dB）')
    tpeak = max((m['peak'], t) for t, m in tr.items())
    print('   BGM 最大ピーク（リミッター前）', tpeak)
    rt = max((m['renderMs'] / m['seconds'], t) for t, m in tr.items())
    print('   オフライン描画の最大負荷（実時間比）', rt)
    results['sfx'] = sfx; results['tracks'] = tr
    # 試聴用 WAV（数曲）
    import base64, os
    os.makedirs('/tmp/audio_wav', exist_ok=True)
    for t in ['title-a', 'dash-a', 'mkt-a', 'cv-a', 'cl-a', 'rl-a', 'sl-synth', 'rc-a']:
        data = pg.evaluate(f"window.__mrdAudio.trackWav('{t}', 8)")
        open(f'/tmp/audio_wav/{t}.wav', 'wb').write(base64.b64decode(data))
    for s_ in ['nt.rank', 'rc.fanfare:big', 'cs.win:bell', 'ui.click']:
        data = pg.evaluate(f"window.__mrdAudio.sfxWav('{s_}')")
        open(f'/tmp/audio_wav/{s_.replace(":", "_")}.wav', 'wb').write(base64.b64decode(data))
    b.close()

with sync_playwright() as p:
    only = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if only in ('all', 'pc'): run(p, 'PC', False)
    if only in ('all', 'mobile'): run(p, 'スマホ', True)
    if only in ('all', 'offline'): offline(p)
json.dump(results, open('/tmp/audio_results.json', 'w'), ensure_ascii=False, indent=1)
print('ALL OK' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
