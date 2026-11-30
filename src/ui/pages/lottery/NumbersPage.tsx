// ナンバーズ（3桁・4桁）の購入画面
import { useState } from 'preact/hooks';
import { ChevronDown, ChevronUp, Plus, Shuffle, ShoppingCart, Trash2 } from 'lucide-preact';
import { LOTTERY_MAP, PARI_RATE, drawDay, type LotteryId, type NumPick } from '../../../engine/lottery';
import { NUM_NPC } from '../../../engine/lottery/pari';
import { NUM_BET_NAME, allSame, numbersProb, perms, type NumBet } from '../../../engine/lottery/math';
import { game, hrefOf, rev, toast } from '../../store';
import { Stepper } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { GamePicker, Note, closeWhen, drawWhen, jpYen, odds, untilLabel } from './parts';

const BET_DESC: Record<NumBet, string> = {
  S: '数字と並び順が完全に一致',
  B: '並び順は問わず、数字の組合せが一致',
  SET: '半分をストレート、半分をボックスに申し込み（ストレート一致で両方の半額ずつ）',
  M: '下2桁の数字と並び順が一致（デジット3のみ）',
};

/** 理論平均払戻（売上×45%÷平均当選口数の目安） */
function avgPay(n: 3 | 4, t: NumBet, digits: number[], price: number): { s?: number; b?: number } {
  const N = 10 ** n;
  const S = (PARI_RATE * price * N);
  const B = (PARI_RATE * price * (N - 10)) / Math.max(1, perms(digits));
  if (t === 'S') return { s: S };
  if (t === 'B') return { b: B };
  if (t === 'SET') return { s: S / 2 + B / 2, b: B / 2 };
  return { s: PARI_RATE * price * 100 };
}

export function NumbersPage({ id }: { id?: string }) {
  const gid = (id === 'n4' ? 'n4' : 'n3') as LotteryId;
  return <NumbersInner key={gid} gid={gid} />;
}

function NumbersInner({ gid }: { gid: LotteryId }) {
  rev.value;
  const d = LOTTERY_MAP[gid];
  const n = d.digits!;
  const lt = game.lottery;
  const s = lt.sale(gid);
  const [digits, setDigits] = useState<number[]>(() => lt.quickDigits(n));
  const [bet, setBet] = useState<NumBet>('S');
  const [q, setQ] = useState(1);
  const [cart, setCart] = useState<NumPick[]>([]);
  const same = allSame(digits);
  const betOk = !((bet === 'B' || bet === 'SET') && same) && !(bet === 'M' && n !== 3);
  const setDigit = (i: number, v: number) => { sfx.play('tick'); setDigits(digits.map((x, k) => (k === i ? (v + 10) % 10 : x))); };
  const add = () => {
    if (!betOk) return;
    if (cart.length >= 50) { toast('買い目は50件までです', 'neg'); return; }
    setCart([...cart, { d: [...digits], t: bet, q }]);
  };
  const buy = () => {
    if (!game.guard('lt-num', 400)) return;
    const r = lt.buyNumbers(gid, cart);
    if (!r.ok) { sfx.play('error'); toast(r.msg, 'neg'); return; }
    playSfx('lt.buy');
    const qty = cart.reduce((a, p) => a + p.q, 0);
    toast(`${d.name} 第${s.n + 1}回を${qty}口購入しました`, 'neu', `${yen(qty * d.price)}・抽選 ${drawWhen(drawDay(d, s.n))}`);
    setCart([]);
  };
  const p = numbersProb(n as 3 | 4, bet, digits);
  const ap = avgPay(n as 3 | 4, bet, digits, d.price);
  const qty = cart.reduce((a, x) => a + x.q, 0);
  const recent = lt.history(gid).slice(0, 7);
  const bets: NumBet[] = n === 3 ? ['S', 'B', 'SET', 'M'] : ['S', 'B', 'SET'];
  return (
    <div class="stack">
      <GamePicker ids={['n3', 'n4']} cur={gid} base="/lottery/numbers" />
      <div class="grid g-12">
        <section class="lt-panel span-7" style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
          <div class="lt-panel-head">
            <div><div class="lt-kicker">{d.type}・1口{d.price}円・毎日抽選</div><h2 class="lt-title">{d.name} <span>第{s.n + 1}回</span></h2></div>
            <span class={cls('lt-pill', s.onSale ? 'on' : 'off')}>{s.onSale ? '販売中' : '販売期間外'}</span>
          </div>
          <div class="lt-loto-info"><span>抽選 {drawWhen(drawDay(d, s.n))}（{untilLabel(s.draw)}）</span><span>締切 {closeWhen(drawDay(d, s.n))}</span></div>
          <div class="lt-digits" role="group" aria-label={`${n}桁の数字`}>
            {digits.map((v, i) => (
              <div class={cls('lt-digit', bet === 'M' && i === 0 && 'dim')}>
                <button aria-label={`${i + 1}桁目を増やす`} onClick={() => setDigit(i, v + 1)}><ChevronUp /></button>
                <span class="num">{v}</span>
                <button aria-label={`${i + 1}桁目を減らす`} onClick={() => setDigit(i, v - 1)}><ChevronDown /></button>
              </div>
            ))}
            <button class="lt-btn" onClick={() => setDigits(lt.quickDigits(n))}><Shuffle size={15} />ランダム</button>
          </div>
          <div class="lt-seg four" role="radiogroup" aria-label="申込方法">
            {bets.map((b) => <button role="radio" aria-checked={bet === b} class={cls(bet === b && 'on')} onClick={() => setBet(b)}><b>{NUM_BET_NAME[b]}</b><span>{BET_DESC[b]}</span></button>)}
          </div>
          <div class="lt-buy-row" style={{ padding: '10px 14px' }}>
            <div class="field"><label>口数</label><Stepper value={q} max={1000} onChange={(v) => setQ(Math.max(1, v))} label="口数" /></div>
            <div class="lt-cost small">
              <span>当選確率</span>
              <b class="num">{bet === 'SET' ? `ストレート ${odds(p.straight)}／ボックス ${odds(p.box)}` : odds(p.straight || p.box)}</b>
              <span class="tiny">理論平均払戻 {ap.s ? `約${jpYen(Math.round(ap.s / 100) * 100)}` : ''}{ap.b && ap.s ? '／' : ''}{ap.b ? `約${jpYen(Math.round(ap.b / 100) * 100)}` : ''}（1口）</span>
            </div>
            <button class="lt-btn red" disabled={!betOk} onClick={add}><Plus size={15} />買い目に追加</button>
          </div>
          {!betOk && <p class="small down" style={{ padding: '0 14px' }}>すべて同じ数字はボックス・セットで申し込めません。</p>}
          <div class="lt-cart">
            <b class="small">買い目（{cart.length}件・{qty}口）</b>
            {cart.length ? (
              <ol class="lt-lines">
                {cart.map((c, i) => (
                  <li><span class="lt-numbox num">{c.d.join('')}</span><span class="small">{NUM_BET_NAME[c.t]}</span><span class="small sub">{c.q}口・{yen(c.q * d.price)}</span>
                    <button class="icon-btn" aria-label="この買い目を削除" onClick={() => setCart(cart.filter((_, k) => k !== i))}><Trash2 size={14} /></button></li>
                ))}
              </ol>
            ) : <p class="small sub" style={{ padding: '8px 0' }}>数字と申込方法を選んで「買い目に追加」してください。</p>}
            <div class="lt-buy-row">
              <div class="lt-cost"><span>代金</span><b class="num">{yen(qty * d.price)}</b></div>
              <button class="lt-btn red lg" disabled={!s.onSale || !cart.length || qty * d.price > game.s.cash} onClick={buy}><ShoppingCart size={18} />{s.onSale ? '購入する' : '販売期間外'}</button>
            </div>
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2>申込方法と確率</h2></div>
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>申込方法</th><th class="num">確率</th><th class="num">理論平均払戻</th></tr></thead>
              <tbody>
                <tr><td>ストレート</td><td class="num">{odds(1 / 10 ** n)}</td><td class="num">約{jpYen(PARI_RATE * d.price * 10 ** n)}</td></tr>
                {(n === 3 ? [6, 3] : [24, 12, 6, 4]).map((k) => <tr><td>ボックス（{k}通りの数字）</td><td class="num">{odds(k / 10 ** n)}</td><td class="num">約{jpYen(Math.round((PARI_RATE * d.price * (10 ** n - 10)) / k / 100) * 100)}</td></tr>)}
                {n === 3 && <tr><td>ミニ（下2桁）</td><td class="num">1/100</td><td class="num">約{jpYen(PARI_RATE * d.price * 100)}</td></tr>}
              </tbody>
            </table>
          </div>
          <div class="panel-body small stack" style={{ gap: 8 }}>
            <p><b>払戻（パリミュチュエル方式）：</b>申込方法ごとに売上の45%を当選口数で等分します。全国の販売口数（毎回およそ{Math.round(Object.values(NUM_NPC[n as 3 | 4]).reduce((a, b) => a + b, 0) / 1e4)}万口）と当選口数で毎回の払戻金が決まり、理論平均払戻はその目安です。該当者がいない場合はその申込方法の次回へ繰り越します。</p>
            <p>セットはストレートとボックスに半分ずつ申し込む方式で、ストレート一致なら「ストレートの半額＋ボックスの半額」、並び順違いなら「ボックスの半額」になります。</p>
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>最近の当選番号</h2><a class="link small" href={hrefOf(`/lottery/results/${gid}`)}>すべての結果へ</a></div>
        {recent.length ? (
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>回</th><th>当選番号</th><th class="num">ストレート</th><th class="num">ボックス</th><th class="num">セット（ス/ボ）</th>{n === 3 && <th class="num">ミニ</th>}</tr></thead>
              <tbody>
                {recent.map((r) => (
                  <tr><td class="num">第{r.n + 1}回</td><td><span class="lt-numbox num">{r.num!.digits.join('')}</span></td>
                    <td class="num">{r.num!.pay.S ? yen(r.num!.pay.S) : '該当なし'}</td><td class="num">{r.num!.pay.B ? yen(r.num!.pay.B) : '該当なし'}</td>
                    <td class="num">{r.num!.pay.SETS ? `${yen(r.num!.pay.SETS)}/${yen(r.num!.pay.SETB)}` : '—'}</td>{n === 3 && <td class="num">{r.num!.pay.M ? yen(r.num!.pay.M) : '該当なし'}</td>}</tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div class="empty">まだ抽選がありません。</div>}
      </section>
      <Note>各数字の出現は毎回独立です。過去の当選番号から次回の数字を予測することはできません。</Note>
    </div>
  );
}
