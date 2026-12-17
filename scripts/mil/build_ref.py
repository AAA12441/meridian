#!/usr/bin/env python3
"""軍事統計の参照表（指示書 B 節）を検証して src/engine/wx/geopolitics/military/ref.ts を作る。

使い方: python3 -I scripts/mil/build_ref.py <指示書.md> [出力.ts]
・B 節の ~~~text ブロックを1行ずつ読む（見出し＋199行・14列・ISO重複なし）
・src/engine/wx/world/data.ts の WORLD_ROWS と ISO を突き合わせ、差分を表示する
・D 節の件数（数値の件数）を数えて表示する
・「?」「-」は文字のまま残す（0に変換しない）
"""
import re, sys, pathlib

COLS = ['iso','名前','種別','現役','予備','戦車G','主力戦車','戦闘機','艦艇G等','艦艇参考','核軍用','核総数','資料群','注記']

def main():
    src = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig')
    out = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'src/engine/wx/geopolitics/military/ref.ts')
    m = re.search(r'## B.*?~~~text\n(.*?)\n~~~', src, re.S)
    if not m: sys.exit('B 節の表が見つかりません')
    lines = [l for l in m.group(1).split('\n') if l.strip()]
    head = lines[0].split('|')
    assert head == COLS, f'見出しが違います: {head}'
    rows = [l.split('|') for l in lines[1:]]
    bad = [r for r in rows if len(r) != 14]
    assert not bad, f'列数が14でない行: {bad[:3]}'
    isos = [r[0] for r in rows]
    assert len(isos) == len(set(isos)), '重複したISO'
    world = pathlib.Path('src/engine/wx/world/data.ts').read_text(encoding='utf-8')
    wm = re.search(r'export const WORLD_ROWS = `\n(.*?)`', world, re.S)
    wiso = [l.split('|')[0] for l in wm.group(1).split('\n') if l.strip()]
    print(f'行数 {len(rows)}（WORLD_ROWS {len(wiso)}）')
    print('表にあり WORLD_ROWS にない:', sorted(set(isos) - set(wiso)) or 'なし')
    print('WORLD_ROWS にあり表にない:', sorted(set(wiso) - set(isos)) or 'なし')
    print('並び順が同じ:', isos == wiso)
    num = lambda s: re.fullmatch(r'\d+', s) is not None
    ind = [r for r in rows if r[0] not in ('HK', 'MO')]
    for i, c in enumerate(COLS):
        if 3 <= i <= 11:
            print(f'{c}: 数値 {sum(num(r[i]) for r in ind)} / {len(ind)}' + (f'（文字 {sum(r[i] not in ("-", "?") for r in ind)}）' if c == '艦艇参考' else ''))
    mil = sum(int(r[10]) for r in rows if num(r[10])); tot = sum(int(r[11]) for r in rows if num(r[11]))
    print(f'核：軍用備蓄 {mil}・総在庫 {tot}・正の行 {sum(num(r[10]) and int(r[10]) > 0 for r in rows)}')
    body = '\n'.join('|'.join(r) for r in rows)
    out.write_text(
        '// 軍事統計の参照表（自動生成：scripts/mil/build_ref.py。手で直さない）。\n'
        '// 出典・定義・欠測の扱いは data.ts の MIL_SOURCES と docs/MILITARY_CONFLICT.md。\n'
        '// 列：iso|名前|種別|現役|予備|戦車G|主力戦車|戦闘機|艦艇G等|艦艇参考|核軍用|核総数|資料群|注記\n'
        '// 「?」は総数未確認・欠測・矛盾保留、「-」は対象外。どちらも0にしない。\n'
        '/** 資料の版（保存済みのプレイはこの版で始めた値を持ち続ける） */\n'
        "export const MIL_REF_VER = '2026-12-17';\n"
        f'export const MIL_REF_ROWS = `\n{body}\n`;\n', encoding='utf-8')
    print('書き出し:', out)

main()
