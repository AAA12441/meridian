#!/usr/bin/env python3
"""アドバイザーの売買提案のブラウザ確認：提案カード→数量変更→最終確認→約定、見送り・拒否、実行済み・成績・履歴・詳細（PC とスマホ）。
使い方: python3 scripts/e2e_advisor_trade.py http://localhost:4186/ [スクリーンショットの出力先]"""
import json, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4186/'
OUT = sys.argv[2] if len(sys.argv) > 2 else None
fails = []
def check(ok, msg):
    if not ok: fails.append(msg)
SETUP = """() => { const g = window.__game; g.guardMs = 0; g.s.cash = 12e6; g.s.advisor.tier = 'private'; g.s.advisor.paidUntil = g.day + 99999;
  const cs = g.s.companies.filter(c => !c.cty && c.status === 'listed' && !c.action);
  g.marketOrder(cs[0].id, 'buy', Math.floor(3.5e6 / cs[0].price)); g.marketOrder(cs[3].id, 'buy', Math.floor(8e5 / cs[3].price));
  g.s.holdings[cs[3].id].cost *= 1.35; cs[3].growth = -0.12; cs[3].health = 2;
  for (let i = 0; i < 8 * 26; i++) g.step(); g.afterChange(); return g.advisor.proposals().length; }"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for tag, w, h, mob in [('pc', 1366, 900, False), ('sp', 390, 844, True)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, device_scale_factor=2 if mob else 1)
        ctx.add_init_script("localStorage.setItem('meridian.audio', JSON.stringify({asked:true,titleScreen:false,muteAll:true}))")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(URL + '?debug'); pg.wait_for_timeout(1500)
        n = pg.evaluate(SETUP); pg.wait_for_timeout(400)
        for _ in range(3):
            if pg.locator('.overlay button', has_text='続ける').count(): pg.locator('.overlay button', has_text='続ける').first.click(); pg.wait_for_timeout(300)
        pg.locator('.speed button[aria-label="一時停止"]').click()
        go = lambda path: (pg.evaluate(f"location.hash='{path}'"), pg.wait_for_timeout(500))
        shot = lambda name: OUT and pg.screenshot(path=f'{OUT}/{tag}_{name}.png', full_page=True)
        check(n > 0, f'{tag}: 提案が出ていない')
        go('/advisor/trade'); shot('trade')
        check(pg.locator('.av-prop').count() == n, f'{tag}: 提案カードの数が合わない')
        check(pg.evaluate("document.documentElement.scrollWidth") <= w, f'{tag}: 売買提案が横にはみ出す')
        # 売りの提案：数量を半分に → 見積もりが変わる → 最終確認 → 確定
        info = pg.evaluate("(() => { const g = window.__game; const p = g.advisor.proposals().find(x => x.side === 'sell' && x.t === 'stock'); return p ? { id: p.id, cid: p.cid, qty: p.qty, held: g.s.holdings[p.cid].shares, name: p.name } : null; })()")
        check(info is not None, f'{tag}: 売りの提案がない')
        if info:
            card = pg.locator('.av-prop', has_text=info['name']).first
            card.scroll_into_view_if_needed()
            t0 = card.locator('.av-pv').first.inner_text()
            card.locator('.av-qty button', has_text='半分').click(); pg.wait_for_timeout(200)
            check(card.locator('.av-pv').first.inner_text() != t0, f'{tag}: 株数を変えても見積もりが変わらない')
            half = int(card.locator('.av-qty input').input_value())
            cash0 = pg.evaluate("window.__game.s.cash"); lid = pg.evaluate("window.__game.s.ledger[0].id"); tr0 = pg.evaluate("window.__game.s.trades.length")
            card.locator('.av-acts2 button', has_text='内容を確認').click(); pg.wait_for_timeout(300)
            check(pg.evaluate("window.__game.s.trades.length") == tr0, f'{tag}: 確認の前に約定した')
            shot('confirm')
            pg.locator('.overlay button', has_text='注文を確定する').click(); pg.wait_for_timeout(500)
            st = pg.evaluate(f"(() => {{ const g = window.__game; const p = g.advisor.prop({info['id']}); return {{ st: p.status, ex: p.exec.length, held: g.s.holdings['{info['cid']}']?.shares ?? 0, cash: g.s.cash, tr: g.s.trades.length, t: g.s.trades[0], l: g.s.ledger.filter(e => e.id > {lid}).reduce((a, e) => a + e.amount, 0) }}; }})()")
            check(st['tr'] == tr0 + 1 and st['held'] == info['held'] - half and st['ex'] == 1, f'{tag}: 売却の結果が合わない {st}')
            check(st['st'] == ('adopted' if half >= info['qty'] else 'partial'), f"{tag}: 対応状況が違う {st['st']}")
            check(abs((st['cash'] - cash0) - st['l']) < 1.01, f'{tag}: 現金の増加と取引履歴が合わない')
        # 買いの提案を拒否 → カードが消え、履歴に残る
        buy = pg.evaluate("(() => { const p = window.__game.advisor.proposals().find(x => x.side === 'buy' && (x.status === 'new' || x.status === 'seen')); return p ? { id: p.id, name: p.name } : null; })()")
        if buy:
            c2 = pg.locator('.av-prop', has_text=buy['name']).first; c2.scroll_into_view_if_needed()
            c2.locator('button', has_text='拒否する').click(); pg.wait_for_timeout(300)
            check(pg.evaluate(f"window.__game.advisor.prop({buy['id']}).status") == 'rejected', f'{tag}: 拒否が記録されない')
        go('/advisor/done'); shot('done')
        check(pg.locator('.av-tbl tbody tr').count() >= 1, f'{tag}: 実行済みの取引が出ない')
        go('/advisor/perf'); shot('perf')
        check(pg.locator('.av-stats').count() >= 1 and pg.locator('.av-tbl tbody tr').count() >= 11, f'{tag}: 成績の表が出ない')
        pg.locator('.seg button', has_text='1か月').first.click(); pg.wait_for_timeout(300)
        check(pg.evaluate("document.documentElement.scrollWidth") <= w, f'{tag}: 投資成績が横にはみ出す')
        go('/advisor/props'); shot('props')
        pg.locator('.av-tbl tr.go').first.click(); pg.wait_for_timeout(500)
        check(pg.evaluate("location.hash").startswith('#advisor-prop-'), f'{tag}: 提案の詳細に移動しない')
        check(pg.locator('.av-chart svg circle').count() >= 1, f'{tag}: 提案日の印がない')
        shot('detail')
        check(pg.evaluate("document.documentElement.scrollWidth") <= w, f'{tag}: 提案の詳細が横にはみ出す')
        check(not errs, f'{tag}: エラー {errs[:3]}')
        ctx.close()
print(json.dumps({'ok': not fails, 'fails': fails}, ensure_ascii=False))
sys.exit(1 if fails else 0)
