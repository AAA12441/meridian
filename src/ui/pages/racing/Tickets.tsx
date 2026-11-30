// 競馬：馬券履歴と収支
import { useState } from 'preact/hooks';
import { hrefOf } from '../../store';
import { Empty } from '../../components/common';
import { cls, signedYen, yen } from '../../format';
import { expand, expandW5 } from '../../../engine/racing/bets';
import type { Ticket } from '../../../engine/racing';
import { keyText } from './BetPanel';
import { dayShort, rs } from './parts';

function combos(t: Ticket): string[] {
  const R = rs();
  if (t.w5) {
    const w = R.win5(t.r);
    if (!w) return [];
    return expandW5(t.spec.sel, w.rs.map((id, i) => { const r = R.race(id); return r ? { ...R.fieldOf(r), out: (t.xo as number[][] | undefined)?.[i] ?? R.fieldOf(r).out } : { nums: [], frame: {}, out: [] }; })).keys;
  }
  const r = R.race(t.r);
  if (!r) return [];
  return expand(t.spec, { ...R.fieldOf(r), out: (t.xo as number[] | undefined) ?? (t.st === 1 ? [] : R.fieldOf(r).out) }).keys;
}

export function TicketsPage() {
  const R = rs();
  const s = R.stats();
  const [f, setF] = useState<'all' | 'open' | 'hit'>('all');
  const [open, setOpen] = useState<number | null>(null);
  let list = R.st.tickets;
  if (f === 'open') list = list.filter((t) => t.st === 0);
  if (f === 'hit') list = list.filter((t) => t.hit.length);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>馬券履歴</h1><p>購入した馬券と払戻・返還。払戻は確定と同時に共通ウォレットへ自動で入金されます。</p></div></div>
      <div class="kpis">
        <div class="kpi"><div class="label">購入総額</div><div class="value">{yen(s.bought)}</div></div>
        <div class="kpi"><div class="label">払戻総額（返還含む）</div><div class="value">{yen(s.paid)}</div></div>
        <div class="kpi"><div class="label">純損益（確定分）</div><div class={cls('value', s.net > 0 ? 'up' : s.net < 0 ? 'down' : '')}>{signedYen(s.net)}</div></div>
        <div class="kpi"><div class="label">的中率</div><div class="value">{s.settled ? `${(s.hitRate * 100).toFixed(1)}%` : '—'}</div><div class="delta sub">{s.hits}/{s.settled}件</div></div>
        <div class="kpi"><div class="label">回収率</div><div class="value">{s.bought - s.open > 0 ? `${((s.paid / (s.bought - s.open)) * 100).toFixed(1)}%` : '—'}</div></div>
        <div class="kpi"><div class="label">最高払戻</div><div class="value">{yen(s.best)}</div></div>
      </div>
      <div class="seg" style={{ alignSelf: 'flex-start' }}>
        <button class={cls(f === 'all' && 'on')} onClick={() => setF('all')}>すべて</button>
        <button class={cls(f === 'open' && 'on')} onClick={() => setF('open')}>未確定</button>
        <button class={cls(f === 'hit' && 'on')} onClick={() => setF('hit')}>的中</button>
      </div>
      {!list.length ? <Empty>馬券の履歴はありません。<br /><a class="btn gold" href={hrefOf('/racing/bet')}>馬券を買う</a></Empty> : (
        <div class="panel">
          <div class="rc-tickets">
            {list.map((t) => {
              const st = t.st === 0 ? '未確定' : t.hit.length ? '的中' : t.rf && t.rf === t.tot ? '返還' : '不的中';
              const pl = t.st ? t.ret - t.tot : 0;
              const isOpen = open === t.id;
              const href = t.w5 ? hrefOf('/racing/win5') : hrefOf(`/racing/${R.race(t.r)?.st === 3 ? 'result' : 'race'}/${t.r}`);
              return (
                <div class={cls('rc-ticket', t.st === 0 && 'open', t.hit.length > 0 && 'hit')}>
                  <button class="rc-ticket-main" onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                    <span class="d mono">{dayShort(t.day)}</span>
                    <span class="l">{t.lbl}<span class="sub small mono"> {t.n}点×{yen(t.u)}</span></span>
                    <span class={cls('tag', st === '的中' ? 'gold' : st === '未確定' ? '' : st === '返還' ? '' : 'neg')}>{st}</span>
                    <span class="mono amt">{yen(t.tot)}</span>
                    <span class={cls('mono amt', pl > 0 ? 'up' : pl < 0 ? 'down' : '')}>{t.st ? signedYen(pl) : '—'}</span>
                  </button>
                  {isOpen && (
                    <div class="rc-ticket-more">
                      {t.hit.length > 0 && <p class="small">的中：{t.hit.map((h) => `${t.w5 ? h.k.replace(/-/g, '/') : keyText(t.spec.t, h.k)}（${yen(h.y)}）`).join('、')}</p>}
                      {t.rf > 0 && <p class="small">返還：{yen(t.rf)}（出走取消・競走除外）</p>}
                      <div class="rc-cf-keys">{combos(t).map((k) => <span class={cls('mono', t.hit.some((h) => h.k === k) && 'hit')}>{t.w5 ? k.replace(/-/g, '/') : keyText(t.spec.t, k)}</span>)}</div>
                      <a class="link" href={href}>レースを見る</a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p class="tiny mute">馬券は控除率（単勝・複勝20%〜WIN5 30%）が差し引かれるため、長期的な期待値はマイナスです。損失を取り戻すための賭け金の増額はおすすめしません。</p>
    </div>
  );
}
