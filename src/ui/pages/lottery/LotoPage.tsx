// ロト（数字選択式）の購入画面
import { useState } from 'preact/hooks';
import { Shuffle, ShoppingCart, Trash2, Plus } from 'lucide-preact';
import { LOTTERY_MAP, MAX_LINES_PER_PURCHASE, drawDay, type LotteryId } from '../../../engine/lottery';
import { comb, lotoExpected, lotoTierProbs } from '../../../engine/lottery/math';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { Ball, GamePicker, Note, closeWhen, drawWhen, jpYen, odds, pct1, untilLabel } from './parts';

function tierCond(t: { main: number; bonusMin?: number; bonusMax?: number }, bonusN: number): string {
  if (t.bonusMin) return `本数字${t.main}個${bonusN > 1 ? '＋ボーナス数字1個以上' : '＋ボーナス数字'}`;
  if (t.bonusMax === 0) return `本数字${t.main}個（ボーナス数字なし）`;
  return `本数字${t.main}個`;
}

export function LotoPage({ id }: { id?: string }) {
  const gid = (id === 'loto7' ? 'loto7' : 'loto6') as LotteryId;
  return <LotoInner key={gid} gid={gid} />;
}

function LotoInner({ gid }: { gid: LotteryId }) {
  rev.value;
  const d = LOTTERY_MAP[gid];
  const L = d.loto!;
  const lt = game.lottery;
  const s = lt.sale(gid);
  const [sel, setSel] = useState<number[]>([]);
  const [lines, setLines] = useState<number[][]>([]);
  const carry = game.s.lottery!.carry[gid as 'loto6' | 'loto7'];
  const probs = lotoTierProbs(L);
  const exp = lotoExpected(d, L.npcLines, carry);
  const toggle = (n: number) => {
    sfx.play('click');
    setSel((x) => (x.includes(n) ? x.filter((y) => y !== n) : x.length >= L.pick ? x : [...x, n]));
  };
  const fillQuick = () => {
    const rest = lt.quickLoto(gid, 1)[0].filter((x) => !sel.includes(x));
    const out = [...sel];
    for (const x of rest) if (out.length < L.pick) out.push(x);
    // 足りない場合（重複で除外された分）
    while (out.length < L.pick) { const q = lt.quickLoto(gid, 1)[0].find((x) => !out.includes(x)); if (q) out.push(q); }
    setSel(out);
  };
  const addLine = () => {
    if (sel.length !== L.pick) return;
    if (lines.length >= MAX_LINES_PER_PURCHASE) { toast(`1回の購入は${MAX_LINES_PER_PURCHASE}口までです`, 'neg'); return; }
    setLines([...lines, [...sel].sort((a, b) => a - b)]);
    setSel([]);
  };
  const addQuick = (n: number) => setLines([...lines, ...lt.quickLoto(gid, Math.min(n, MAX_LINES_PER_PURCHASE - lines.length))]);
  const buy = () => {
    if (!game.guard('lt-loto', 400)) return;
    const r = lt.buyLoto(gid, lines, 'manual');
    if (!r.ok) { sfx.play('error'); toast(r.msg, 'neg'); return; }
    playSfx('lt.buy');
    toast(`${d.name} 第${s.n + 1}回を${lines.length}口購入しました`, 'neu', `${yen(lines.length * d.price)}・抽選 ${drawWhen(drawDay(d, s.n))}`);
    setLines([]);
  };
  const recent = lt.history(gid).slice(0, 5);
  const cost = lines.length * d.price;
  return (
    <div class="stack">
      <GamePicker ids={['loto6', 'loto7']} cur={gid} base="/lottery/loto" />
      <div class="grid g-12">
        <section class="lt-panel span-7" style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
          <div class="lt-panel-head">
            <div><div class="lt-kicker">{d.type}・1口{d.price}円</div><h2 class="lt-title">{d.name} <span>第{s.n + 1}回</span></h2></div>
            <span class={cls('lt-pill', s.onSale ? 'on' : 'off')}>{s.onSale ? '販売中' : '販売期間外'}</span>
          </div>
          <div class="lt-loto-info">
            <span>抽選 {drawWhen(drawDay(d, s.n))}（{untilLabel(s.draw)}）</span>
            <span>締切 {closeWhen(drawDay(d, s.n))}</span>
            {carry > 0 && <span class="lt-carry inline">キャリーオーバー {jpYen(carry)}</span>}
          </div>
          <div class="lt-pick-head">
            <b>1〜{L.max}から{L.pick}個を選ぶ</b>
            <span class="small">選択中 {sel.length}/{L.pick}</span>
          </div>
          <div class={cls('lt-numgrid', L.max > 40 && 'wide')} role="group" aria-label="数字を選ぶ">
            {Array.from({ length: L.max }, (_, i) => i + 1).map((n) => (
              <button class={cls('lt-num', sel.includes(n) && 'on')} aria-pressed={sel.includes(n)} disabled={!sel.includes(n) && sel.length >= L.pick} onClick={() => toggle(n)}>{n}</button>
            ))}
          </div>
          <div class="lt-buy-row" style={{ padding: '10px 14px' }}>
            <button class="lt-btn" onClick={() => setSel([])} disabled={!sel.length}>クリア</button>
            <button class="lt-btn" onClick={fillQuick} disabled={sel.length >= L.pick}><Shuffle size={15} />残りをランダム</button>
            <button class="lt-btn red" onClick={addLine} disabled={sel.length !== L.pick}><Plus size={15} />この{L.pick}個を追加</button>
          </div>
          <div class="lt-cart">
            <div class="row between wrap" style={{ gap: 6 }}>
              <b class="small">購入する口（{lines.length}口）</b>
              <div class="row wrap" style={{ gap: 6 }}>
                <span class="tiny sub">クイックピック</span>
                {[1, 5, 10].map((n) => <button class="lt-chip" onClick={() => addQuick(n)} disabled={lines.length >= MAX_LINES_PER_PURCHASE}>+{n}口</button>)}
                {lines.length > 0 && <button class="lt-chip" onClick={() => setLines([])}>全部消す</button>}
              </div>
            </div>
            {lines.length ? (
              <ol class="lt-lines">
                {lines.map((l, i) => (
                  <li><span class="tiny sub num">{String.fromCharCode(65 + (i % 26))}{i >= 26 ? Math.floor(i / 26) : ''}</span><span class="lt-balls">{l.map((n) => <Ball n={n} size={28} kind="pick" />)}</span>
                    <button class="icon-btn" aria-label="この口を削除" onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 size={14} /></button></li>
                ))}
              </ol>
            ) : <p class="small sub" style={{ padding: '8px 0' }}>数字を選んで「追加」するか、クイックピックで口を追加してください。</p>}
            <div class="lt-buy-row">
              <div class="lt-cost"><span>代金</span><b class="num">{yen(cost)}</b></div>
              <button class="lt-btn red lg" disabled={!s.onSale || !lines.length || cost > game.s.cash} onClick={buy}><ShoppingCart size={18} />{s.onSale ? `${lines.length}口を購入` : '販売期間外'}</button>
            </div>
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2>等級と当選確率</h2><span class="tiny sub">組合せ {comb(L.max, L.pick).toLocaleString()} 通り</span></div>
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>等級</th><th>条件</th><th class="num">確率</th><th class="num">理論平均賞金</th></tr></thead>
              <tbody>
                {L.tiers.map((t, i) => (
                  <tr><td><b>{t.name}</b></td><td class="small" style={{ whiteSpace: 'normal' }}>{tierCond(t, L.bonus)}</td><td class="num">{odds(probs[i])}</td><td class="num">{t.fixed ? `${jpYen(t.fixed)}（固定）` : jpYen(Math.round(exp.avgPrize[i] / 100) * 100)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="panel-body small stack" style={{ gap: 8 }}>
            <p><b>払戻のしくみ（パリミュチュエル方式）：</b>売上の{pct1(0.45)}が払戻金です。固定賞金の{L.tiers[L.tiers.length - 1].name}を支払った残りを、1等{pct1(L.alloc[0])}・2等{pct1(L.alloc[1])}…の割合で各等級に配分し、当選口数で等分します（100円未満切り捨て）。該当者がいない等級の配分と端数は次回の1等に繰り越されます（キャリーオーバー）。1等の上限は{jpYen(L.cap)}、キャリーオーバー発生時は{jpYen(L.capCarry)}です。</p>
            <p>全国の販売口数は毎回およそ{Math.round(L.npcLines / 1e4).toLocaleString()}万口。理論平均賞金はその口数で当選者が平均的に出た場合の目安で、実際の賞金は当選口数によって変わります。</p>
            <div class="lt-ev"><div><span>長期の払戻率</span><b>45.0%</b></div><div><span>今回の期待還元率（推定）</span><b>{pct1(exp.ret)}</b></div></div>
            <p class="tiny sub">今回の期待還元率は、1等該当なしで繰り越される分を除いた、この回だけの期待値です（繰り越し分は次回以降の当選者に払われます）。</p>
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>最近の当選番号</h2><a class="link small" href={hrefOf(`/lottery/results/${gid}`)}>すべての結果・抽選の再生へ</a></div>
        {recent.length ? (
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>回</th><th>本数字</th><th>ボーナス</th><th class="num">1等</th><th class="num">キャリーオーバー</th></tr></thead>
              <tbody>
                {recent.map((r) => (
                  <tr>
                    <td class="num">第{r.n + 1}回</td>
                    <td><span class="lt-balls">{r.loto!.main.map((n) => <Ball n={n} size={26} kind="main" />)}</span></td>
                    <td><span class="lt-balls">{r.loto!.bonus.map((n) => <Ball n={n} size={26} kind="bonus" />)}</span></td>
                    <td class="num">{r.loto!.winners[0] ? `${r.loto!.winners[0]}口 ${jpYen(r.loto!.prize[0])}` : '該当なし'}</td>
                    <td class="num">{r.loto!.carryOut ? jpYen(r.loto!.carryOut) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div class="empty">まだ抽選がありません。最初の抽選は {drawWhen(drawDay(d, s.n))} です。</div>}
      </section>
      <Note>各数字の出現は毎回独立です。過去によく出た数字・出ていない数字を選んでも当選確率は変わりません（どの組合せも1/{comb(L.max, L.pick).toLocaleString()}）。</Note>
    </div>
  );
}
