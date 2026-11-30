# docs/sim/career_long.json から docs/CAREER_SIM_REPORT.md の表を作る
import json
d = json.load(open('docs/sim/career_long.json'))
L = []
L.append('# 仕事・キャリアの長期シミュレーション結果\n')
L.append(f"`CAREER_LONG=1 npx vitest run tests/career_long.test.ts` の結果（シード{d['seed']}・{d['years']}年・難易度ふつう・初期資金100万円）。"
         '各プレイスタイルを自動操作の方針で30年間プレイさせ、1・5・10・20・30年目のキャリアと資産を記録した。'
         '「実質」はキャリア開始時の物価に換算した値（ゲーム内の物価は30年で約2.9倍）。生活費は月15万円（物価連動）を給与から差し引いている。\n')
L.append('## 30年後の比較\n')
L.append('| プレイスタイル | 10年目の職業 | 10年目の実質月給 | 30年目の職業・役職 | 30年目の実質月給 | 実質純資産 | 資格 | 学歴 | 経済的自立 |')
L.append('|---|---|---:|---|---:|---:|---:|---|---:|')
for k, v in d['styles'].items():
    m10 = v['marks'][2]; m = v['marks'][-1]
    L.append(f"| {v['name']} | {m10['job']} | {m10['monthly']/1e4/m10['wageIdx']:.1f}万 | {m['job']}（{m['rank']}） | {m['monthly']/1e4/m['wageIdx']:.1f}万 | {m['assets']/1e4/m['wageIdx']:,.0f}万 | {len(m['certs'])} | {m['degree']} | {m['fi']:.2f} |")
L.append('\n## 年ごとの推移（名目）\n')
for k, v in d['styles'].items():
    L.append(f"### {v['name']}（`{k}`）\n")
    L.append('| 年 | 職業 | 役職 | 月給 | 生涯給与（額面） | 副業累計 | 教育費累計 | 純資産 | 物価指数 | 主なスキル |')
    L.append('|---:|---|---|---:|---:|---:|---:|---:|---:|---|')
    for m in v['marks']:
        L.append(f"| {m['year']} | {m['job']} | {m['rank']} | {m['monthly']/1e4:.1f}万 | {m['lifeGross']/1e4:,.0f}万 | {m['sideTotal']/1e4:,.0f}万 | {m['edu']/1e4:,.0f}万 | {m['assets']/1e4:,.0f}万 | {m['wageIdx']} | {' '.join(m['top'])} |")
    L.append('')
open('docs/sim/career_tables.md', 'w').write('\n'.join(L) + '\n')
print('\n'.join(L[:16]))
