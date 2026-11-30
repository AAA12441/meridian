// 競馬：馬券の購入（通常・ボックス・フォーメーション・流し・マルチ・複数レース）
import { useEffect, useMemo, useState } from 'preact/hooks';
import { game, toast } from '../../store';
import { Modal, Stepper } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { BET_NAME, ORDERED, PICKS, TAKEOUT, type BetType } from '../../../engine/racing/data';
import { isSold, nCr, nPr } from '../../../engine/racing/bets';
import type { BetSpec, Method, Race } from '../../../engine/racing';
import { Frame, cart, raceTitle, rs, untilLabel, type CartItem } from './parts';

const TYPES: BetType[] = ['win', 'plc', 'wak', 'qui', 'exa', 'wid', 'trio', 'tri'];
const METHOD_NAME: Record<Method, string> = { norm: '通常', box: 'ボックス', form: 'フォーメーション', nag: '流し' };
const methodsFor = (t: BetType): Method[] => (PICKS[t] === 1 ? ['norm'] : ['norm', 'box', 'form', 'nag']);
const sep = (t: BetType) => (ORDERED[t] ? '→' : '-');
export const keyText = (t: BetType, k: string) => (t === 'wak' ? `枠${k.replace('-', '-')}` : k.replace(/-/g, sep(t)));

/** 方式ごとの列（見出し・複数選択できるか） */
function columnsOf(t: BetType, m: Method, axisN: number): { h: string; multi: boolean; max?: number }[] {
  const k = PICKS[t];
  const pos = (i: number) => (ORDERED[t] ? `${i + 1}着` : t === 'wak' ? `枠${i + 1}` : `${i + 1}頭目`);
  if (k === 1) return [{ h: '選択', multi: true }];
  if (m === 'norm') return Array.from({ length: k }, (_, i) => ({ h: pos(i), multi: false }));
  if (m === 'box') return [{ h: 'ボックス', multi: true }];
  if (m === 'form') return Array.from({ length: k }, (_, i) => ({ h: pos(i), multi: true }));
  return [{ h: axisN === 2 ? '軸（2頭）' : '軸', multi: axisN > 1, max: axisN }, { h: '相手', multi: true }];
}

/** 点数の公式（表示用：無効・重複を除く前） */
function formula(t: BetType, m: Method, sel: number[][], axisN: number, multi: boolean): string {
  const k = PICKS[t];
  if (m === 'box') { const n = sel[0]?.length ?? 0; return ORDERED[t] ? `${n}P${k} = ${nPr(n, k)}` : `${n}C${k} = ${nCr(n, k)}`; }
  if (m === 'nag') {
    const n = sel[1]?.length ?? 0;
    if (k === 2) return multi ? `${n}×2 = ${2 * n}` : `${n}点`;
    if (axisN === 1) return ORDERED[t] ? (multi ? `${n}P2×3 = ${3 * nPr(n, 2)}` : `${n}P2 = ${nPr(n, 2)}`) : `${n}C2 = ${nCr(n, 2)}`;
    return ORDERED[t] && multi ? `${n}×6 = ${6 * n}` : `${n}点`;
  }
  return '';
}

export function BetPanel({ r }: { r: Race }) {
  const R = rs();
  const [t, setT] = useState<BetType>('win');
  const [m, setM] = useState<Method>('norm');
  const [axisN, setAxisN] = useState(1);
  const [pos, setPos] = useState<number[]>([1]);
  const [multi, setMulti] = useState(false);
  const [sel, setSel] = useState<number[][]>([[], [], []]);
  const [unit, setUnit] = useState(100);
  const [confirm, setConfirm] = useState<CartItem[] | null>(null);
  const starters = R.starters(r);
  const cols = columnsOf(t, m, axisN);
  const odds = R.winOdds(r), pop = R.popularity(r);
  useEffect(() => { setSel([[], [], []]); }, [t, m, axisN, r.id]);
  useEffect(() => { if (!methodsFor(t).includes(m)) setM('norm'); setPos(axisN === 2 ? [1, 2] : [1]); }, [t, axisN]);

  const spec: BetSpec = useMemo(() => {
    const s = sel.slice(0, cols.length);
    if (PICKS[t] === 1) return { t, m: 'norm', sel: s[0].map((n) => [n]) };
    if (m === 'norm') return { t, m, sel: s.every((c) => c.length === 1) ? [s.map((c) => c[0])] : [] };
    if (m === 'nag') return { t, m, sel: s, pos: ORDERED[t] ? pos : undefined, multi: ORDERED[t] ? multi : undefined };
    return { t, m, sel: s };
  }, [t, m, sel, pos, multi, cols.length]);
  const q = R.quote({ raceId: r.id, spec, unit });

  const rows = t === 'wak'
    ? [...new Set(r.e!.map((x) => x.f))].map((f) => ({ v: f, f, label: r.e!.filter((x) => x.f === f).map((x) => x.n).join('・'), dis: r.e!.filter((x) => x.f === f).every((x) => x.sc), sub: '' }))
    : r.e!.map((x, i) => ({ v: x.no, f: x.f, label: x.n, dis: !!x.sc, sub: x.sc ? (x.sc === 1 ? '取消' : '除外') : `${odds[i].toFixed(1)}倍・${pop[i]}人気` }));

  const toggle = (ci: number, v: number) => {
    const c = cols[ci];
    const next = sel.map((s) => [...s]);
    const has = next[ci].includes(v);
    if (!c.multi) next[ci] = has ? [] : [v];
    else if (has) next[ci] = next[ci].filter((x) => x !== v);
    else { if (c.max && next[ci].length >= c.max) next[ci].shift(); next[ci].push(v); }
    setSel(next);
    sfx.play('click');
  };
  const allCol = (ci: number) => { const next = sel.map((s) => [...s]); const live = rows.filter((x) => !x.dis).map((x) => x.v); next[ci] = next[ci].length === live.length ? [] : live; setSel(next); };

  const item = (): CartItem | null => {
    if (q.error || !q.n) { toast(q.error ?? '組み合わせを選んでください', 'neg'); sfx.play('error'); return null; }
    return { raceId: r.id, spec: JSON.parse(JSON.stringify(spec)), unit, lbl: R.ticketLabel({ raceId: r.id, spec, unit }, q.n), n: q.n };
  };
  const addCart = () => { const it = item(); if (!it) return; cart.value = [...cart.value, it]; toast(`カートに追加：${it.lbl}`, 'neu'); sfx.play('chip'); setSel([[], [], []]); };
  const buyNow = () => { const it = item(); if (it) setConfirm([it]); };
  const sold = isSold(t, starters);
  const posOpts: number[][] = !ORDERED[t] ? [] : PICKS[t] === 2 ? [[1], [2]] : axisN === 1 ? [[1], [2], [3]] : [[1, 2], [1, 3], [2, 3]];

  return (
    <div class="grid g-12 rc-bet">
      <div class="span-8 stack">
        <div class="panel rc-panel">
          <div class="panel-body stack" style={{ gap: 10 }}>
            <div class="rc-bet-types" role="tablist" aria-label="券種">
              {TYPES.map((k) => <button class={cls(t === k && 'on', !isSold(k, starters) && 'off')} onClick={() => setT(k)} aria-pressed={t === k}>{BET_NAME[k]}<small>{(TAKEOUT[k] * 100).toFixed(1).replace('.0', '')}%</small></button>)}
            </div>
            {!sold && <p class="form-err">出走{starters}頭のため{BET_NAME[t]}は発売していません（複勝は5頭以上、枠連は9頭以上で発売）。</p>}
            <div class="row wrap" style={{ gap: 8 }}>
              <div class="seg" role="group" aria-label="購入方式">{methodsFor(t).map((k) => <button class={cls(m === k && 'on')} onClick={() => setM(k)}>{METHOD_NAME[k]}</button>)}</div>
              {m === 'nag' && PICKS[t] === 3 && <div class="seg" aria-label="軸の頭数"><button class={cls(axisN === 1 && 'on')} onClick={() => setAxisN(1)}>軸1頭</button><button class={cls(axisN === 2 && 'on')} onClick={() => setAxisN(2)}>軸2頭</button></div>}
              {m === 'nag' && ORDERED[t] && !multi && <div class="seg" aria-label="軸の着順">{posOpts.map((p) => <button class={cls(p.join() === pos.join() && 'on')} onClick={() => setPos(p)}>{p.map((x) => `${x}着`).join('・')}固定</button>)}</div>}
              {m === 'nag' && ORDERED[t] && <label class="rc-check"><input type="checkbox" checked={multi} onChange={(e) => setMulti((e.target as HTMLInputElement).checked)} />マルチ</label>}
            </div>
            <p class="tiny sub">{t === 'plc' ? '複勝：8頭以上は3着以内、5〜7頭は2着以内に入れば的中。' : t === 'wak' ? '枠連：1着・2着の枠番の組み合わせ（順不同）。同じ枠に2頭以上いればゾロ目も購入可。' : t === 'wid' ? 'ワイド：3着以内に入る2頭の組み合わせ（順不同）。' : t === 'win' ? '単勝：1着の馬を当てる。複数選ぶと1頭ずつ1点。' : `${BET_NAME[t]}：${t === 'qui' ? '1・2着を順不同' : t === 'exa' ? '1・2着を着順通り' : t === 'trio' ? '1〜3着を順不同' : '1〜3着を着順通り'}で当てる。`}</p>
          </div>
          <div class="table-wrap rc-pick-wrap">
            <table class="rc-pick">
              <thead><tr><th>{t === 'wak' ? '枠' : '馬番'}</th><th class="nm">{t === 'wak' ? '出走馬' : '馬名'}</th>{cols.map((c, ci) => <th class="col">{c.h}{c.multi && <button class="link tiny" onClick={() => allCol(ci)}>全</button>}</th>)}</tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr class={cls(x.dis && 'dis')}>
                    <td><Frame f={x.f} no={t === 'wak' ? undefined : x.v} /></td>
                    <td class="nm"><div class="nmw"><span class="n">{x.label}</span><span class="s">{x.sub}</span></div></td>
                    {cols.map((_, ci) => {
                      const on = sel[ci]?.includes(x.v);
                      return <td class="col"><button class={cls('rc-pickbtn', on && 'on')} disabled={x.dis} aria-pressed={on} aria-label={`${cols[ci].h} ${x.label}`} onClick={() => toggle(ci, x.v)}>{on ? '●' : ''}</button></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="span-4 stack">
        <div class="panel rc-panel rc-slip">
          <div class="panel-head"><h2>購入内容</h2><span class="sub small">{raceTitle(r)}・{untilLabel(r)}</span></div>
          <div class="panel-body stack" style={{ gap: 10 }}>
            <div class="rc-slip-sum">
              <div><span class="l">券種・方式</span><b>{BET_NAME[t]} {METHOD_NAME[PICKS[t] === 1 ? 'norm' : m]}{m === 'nag' && multi ? 'マルチ' : ''}</b></div>
              <div><span class="l">点数</span><b class="mono">{q.n}点</b>{formula(t, m, sel, axisN, multi) && <span class="tiny sub">（{formula(t, m, sel, axisN, multi)}）</span>}</div>
              {(q.invalid > 0 || q.dup > 0) && <div class="tiny" style={{ color: 'var(--gold)' }}>無効{q.invalid}・重複{q.dup}点を除外</div>}
            </div>
            <label class="small sub">1点あたりの金額（100円単位）</label>
            <Stepper value={unit} step={100} onChange={(v) => setUnit(Math.max(100, Math.round(v / 100) * 100))} label="1点あたりの金額" />
            <div class="row wrap" style={{ gap: 6 }}>{[100, 500, 1000, 10000].map((v) => <button class={cls('btn sm', unit === v && 'gold')} onClick={() => setUnit(v)}>{yen(v)}</button>)}</div>
            <div class="rc-total"><span>合計</span><b class="mono">{yen(q.total)}</b></div>
            {q.error && q.n === 0 && (sel.some((s) => s.length) ? <p class="form-err">{q.error}</p> : null)}
            <button class="btn gold lg block" disabled={!q.n || !!q.error} onClick={buyNow}>購入内容を確認</button>
            <button class="btn block" disabled={!q.n || !!q.error} onClick={addCart}>カートに追加（複数レースまとめ買い）</button>
          </div>
        </div>
        <CartPanel />
      </div>
      {confirm && <ConfirmModal items={confirm} onClose={() => setConfirm(null)} onDone={() => { setSel([[], [], []]); }} />}
    </div>
  );
}

export function CartPanel() {
  const items = cart.value;
  const [confirm, setConfirm] = useState(false);
  if (!items.length) return null;
  const total = items.reduce((a, it) => a + it.n * it.unit, 0);
  return (
    <div class="panel rc-panel">
      <div class="panel-head"><h2>カート（{items.length}件）</h2><button class="link" onClick={() => (cart.value = [])}>空にする</button></div>
      <div class="panel-body stack" style={{ gap: 6 }}>
        {items.map((it, i) => (
          <div class="rc-cart-item">
            <span class="grow small">{it.lbl}<br /><span class="sub mono">{it.n}点 × {yen(it.unit)}</span></span>
            <b class="mono small">{yen(it.n * it.unit)}</b>
            <button class="icon-btn" aria-label="削除" onClick={() => (cart.value = cart.value.filter((_, k) => k !== i))}>×</button>
          </div>
        ))}
        <div class="rc-total"><span>合計</span><b class="mono">{yen(total)}</b></div>
        <button class="btn gold block" onClick={() => setConfirm(true)}>まとめて購入（確認）</button>
      </div>
      {confirm && <ConfirmModal items={items} fromCart onClose={() => setConfirm(false)} />}
    </div>
  );
}

/** 購入前の確認：すべての組み合わせ・点数・合計額 */
export function ConfirmModal({ items, onClose, onDone, fromCart }: { items: CartItem[]; onClose: () => void; onDone?: () => void; fromCart?: boolean }) {
  const R = rs();
  const [busy, setBusy] = useState(false);
  const quotes = items.map((it) => R.quote(it));
  const total = quotes.reduce((a, q) => a + q.total, 0);
  const err = quotes.find((q) => q.error)?.error;
  const cash = game.s.cash;
  const doBuy = () => {
    if (busy || !game.guard('racing-buy', 600)) return;
    setBusy(true);
    const res = R.buy(items);
    setBusy(false);
    if (!res.ok) { toast(res.error ?? '購入できませんでした', 'neg'); sfx.play('error'); return; }
    playSfx('rc.bet');
    toast(`馬券を購入しました（${res.tickets.length}件・${yen(total)}）`, 'pos');
    if (fromCart) cart.value = [];
    onDone?.();
    onClose();
  };
  return (
    <Modal title="購入内容の確認" onClose={onClose} wide>
      <div class="stack rc-confirm">
        {items.map((it, i) => {
          const q = quotes[i];
          const race = it.w5 ? null : R.race(it.raceId);
          return (
            <div class="rc-cf-item">
              <div class="row between wrap"><b>{it.lbl}</b><span class="mono">{q.n}点 × {yen(it.unit)} = <b>{yen(q.total)}</b></span></div>
              {(q.invalid > 0 || q.dup > 0) && <div class="tiny" style={{ color: 'var(--gold)' }}>無効な組み合わせ{q.invalid}点・重複{q.dup}点は除外しました</div>}
              {q.error && <div class="form-err">{q.error}</div>}
              <div class="rc-cf-keys">
                {q.keys.map((k) => <span class="mono">{it.w5 ? k.replace(/-/g, '/') : keyText(it.spec.t, k)}{race && <em>{R.odds(race, it.spec.t, k).toFixed(1)}</em>}</span>)}
              </div>
            </div>
          );
        })}
        <div class="rc-total big"><span>合計</span><b class="mono">{yen(total)}</b></div>
        <div class="row between small"><span class="sub">現金残高</span><span class="mono">{yen(cash)} → {yen(Math.max(0, cash - total))}</span></div>
        <p class="tiny sub">オッズは参考値です。確定オッズ・払戻金は締め切り後の売上で決まります（パリミュチュエル方式）。出走取消・競走除外の馬を含む組み合わせは返還されます。</p>
        {total > cash && <p class="form-err">現金が足りません。</p>}
        <div class="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button class="btn" onClick={onClose}>戻る</button>
          <button class="btn gold lg" disabled={busy || !!err || total > cash || !total} onClick={doBuy}>{yen(total)} で購入する</button>
        </div>
      </div>
    </Modal>
  );
}
