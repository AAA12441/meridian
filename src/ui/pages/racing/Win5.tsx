// 競馬：WIN5（指定5レースの勝ち馬をすべて当てる）
import { useState } from 'preact/hooks';
import { hrefOf } from '../../store';
import { Empty, Stepper } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { toast } from '../../store';
import { CartPanel, ConfirmModal } from './BetPanel';
import { Frame, Grade, Section, cart, dayLong, dayShort, postClock, raceHref, rs, surfDist, untilLabel, type CartItem } from './parts';

export function Win5Page() {
  const R = rs();
  const w = R.st.w5.find((x) => x.st === 1);
  const [sel, setSel] = useState<number[][]>([[], [], [], [], []]);
  const [unit, setUnit] = useState(100);
  const [confirm, setConfirm] = useState<CartItem[] | null>(null);
  const past = R.st.w5.filter((x) => x.st === 3 && x.res).sort((a, b) => b.day - a.day);
  if (!w) return (
    <div class="stack">
      <div class="page-head"><div><h1>WIN5</h1><p>日曜日の指定5レースの1着馬をすべて当てる馬券。発売は日曜の出馬表確定（木曜）から1レース目の発走まで。</p></div></div>
      <Empty>現在発売中のWIN5はありません。</Empty>
      <PastW5 list={past} />
    </div>
  );
  const races = w.rs.map((id) => R.race(id)!);
  const spec = { t: 'w5' as const, m: 'form' as const, sel };
  const q = R.quote({ raceId: w.id, w5: true, spec, unit });
  const toggle = (ri: number, n: number) => { const s = sel.map((x) => [...x]); s[ri] = s[ri].includes(n) ? s[ri].filter((x) => x !== n) : [...s[ri], n]; setSel(s); sfx.play('click'); };
  const item = (): CartItem | null => {
    if (q.error || !q.n) { toast(q.error ?? '5レースすべてで1頭以上選んでください', 'neg'); return null; }
    return { raceId: w.id, w5: true, spec: JSON.parse(JSON.stringify(spec)), unit, lbl: R.ticketLabel({ raceId: w.id, w5: true, spec, unit }, q.n), n: q.n };
  };
  return (
    <div class="stack">
      <div class="page-head"><div><h1>WIN5　<span class="sub" style={{ fontSize: 14 }}>{dayLong(w.day)}</span></h1><p>指定5レースの1着馬をすべて当てる馬券。控除率30%・払戻上限6億円。締切：1レース目（{races[0].no}R {postClock(races[0].post)}）の発走まで（{untilLabel(races[0])}）。</p></div></div>
      <div class="grid g-12">
        <div class="span-8">
          <div class="rc-w5">
            {races.map((r, ri) => {
              const odds = R.winOdds(r), pop = R.popularity(r);
              return (
                <div class="panel rc-w5-col">
                  <div class="rc-w5-head"><span class="leg">{ri + 1}レース目</span><a href={raceHref(r.id)}><Grade c={r.cls} small /> {r.no}R {r.nm}</a><span class="sub tiny">{surfDist(r)}・{r.e!.length}頭</span></div>
                  <div class="rc-w5-list">
                    {r.e!.map((x, i) => (
                      <button class={cls('rc-w5-h', sel[ri].includes(x.no) && 'on')} disabled={!!x.sc} onClick={() => toggle(ri, x.no)} aria-pressed={sel[ri].includes(x.no)}>
                        <Frame f={x.f} no={x.no} size="sm" /><span class="n">{x.n}</span><span class="o mono">{x.sc ? '取消' : `${odds[i].toFixed(1)}`}</span><span class="p tiny sub">{x.sc ? '' : `${pop[i]}人`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div class="span-4 stack">
          <div class="panel rc-panel rc-slip">
            <div class="panel-head"><h2>WIN5 購入内容</h2></div>
            <div class="panel-body stack" style={{ gap: 10 }}>
              <div class="small">{sel.map((s, i) => `${i + 1}R目 ${s.length}頭`).join('・')}</div>
              <div class="rc-slip-sum"><div><span class="l">点数</span><b class="mono">{q.n}点</b><span class="tiny sub">（{sel.map((s) => s.length).join('×')}）</span></div></div>
              <Stepper value={unit} step={100} onChange={(v) => setUnit(Math.max(100, Math.round(v / 100) * 100))} label="1点あたりの金額" />
              <div class="rc-total"><span>合計</span><b class="mono">{yen(q.total)}</b></div>
              <button class="btn gold lg block" disabled={!q.n || !!q.error} onClick={() => { const it = item(); if (it) setConfirm([it]); }}>購入内容を確認</button>
              <button class="btn block" disabled={!q.n || !!q.error} onClick={() => { const it = item(); if (it) { cart.value = [...cart.value, it]; toast('カートに追加しました', 'neu'); setSel([[], [], [], [], []]); } }}>カートに追加</button>
              <p class="tiny sub">取消・除外の馬を選んでいた場合は、そのレースの1番人気の馬を選んだものとして扱います（JRAと同じ扱い）。</p>
            </div>
          </div>
          <CartPanel />
        </div>
      </div>
      <PastW5 list={past} />
      {confirm && <ConfirmModal items={confirm} onClose={() => setConfirm(null)} onDone={() => setSel([[], [], [], [], []])} />}
      <a class="link" href={hrefOf('/racing')}>開催一覧へ戻る</a>
    </div>
  );
}

function PastW5({ list }: { list: ReturnType<typeof rs>['st']['w5'] }) {
  if (!list.length) return null;
  return (
    <Section title="過去のWIN5">
      <div class="table-wrap"><table class="t"><thead><tr><th>日付</th><th>勝ち馬</th><th class="num">払戻（100円）</th><th class="num">売上</th></tr></thead>
        <tbody>{list.map((w) => <tr><td>{dayShort(w.day)}</td><td class="mono">{w.res!.win.map((a) => a.join('=')).join(' / ')}</td><td class="num">{yen(w.res!.y)}</td><td class="num">{yen(w.res!.sales)}</td></tr>)}</tbody>
      </table></div>
    </Section>
  );
}
