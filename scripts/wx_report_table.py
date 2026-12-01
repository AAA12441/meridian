"""docs/sim/wx_long.json から docs/ECONOMY_SIM_REPORT.md の「結果の一覧」の表を作り直す。
使い方: python3 scripts/wx_report_table.py  （表の行を標準出力に出す。--write で報告書の表を置き換える）"""
import json, statistics, sys, re

d = json.load(open('docs/sim/wx_long.json'))
def label(y):
    return '1か月' if y < 1 else f'{int(y)}年'
rows = []
for x in d:
    cs = x['countries']
    infs = [c['infMin'] for c in cs.values()] + [c['infMax'] for c in cs.values()]
    stk = statistics.median(c['stkCagr'] for c in cs.values())
    full = '（ゲーム全体）' if x.get('full') else ''
    rows.append(f"| {label(x['years'])}{full} | {x['seed']} | {x['ms']/1000:.1f}秒 | {x['world']['g']:.2f}% | {x['world']['inf']:.2f}% | {x['world']['stkCagr']:.1f}% | {x['world']['crises']} | {x['world']['synch']:.2f} | {min(infs):.1f}〜{max(infs):.1f}% | {max(c['debt'] for c in cs.values()):.0f}% | {stk:.1f}% |")
out = '\n'.join(rows)
if '--write' in sys.argv:
    p = 'docs/ECONOMY_SIM_REPORT.md'
    s = open(p).read()
    head = '| 期間 | シード | 処理 | 世界成長 | 世界物価 | 世界株(年率) | 危機 | 同調性 | 物価の最小〜最大 | 債務/GDP 最大 | 各国株価 中央値(年率) |\n|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|\n'
    a = s.index(head) + len(head)
    b = s.index('\n\n', a)
    s = s[:a] + out + s[b:]
    open(p, 'w').write(s)
print(out)
