// 通常・ジャンボ系（組＋6桁番号）の購入画面
import { useState } from 'preact/hooks';
import { ShoppingCart } from 'lucide-preact';
import { DRAW_GAMES, LOTTERY_MAP, drawDay, fmtGroup, fmtNumber, unitSize, type LotteryId, type Purchase } from '../../../engine/lottery';
import { drawHitRate, drawReturn, drawTierInfo } from '../../../engine/lottery/math';
import { game, hrefOf, rev, toast } from '../../store';
import { Stepper } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { CodeTicket, GamePicker, Note, TicketArt, closeWhen, dayTime, drawWhen, jpYen, odds, pct1, untilLabel } from './parts';

type Mode = 'bara' | 'renban' | 'free';
const MODES: { id: Mode; label: string; sub: string }[] = [
  { id: 'bara', label: 'バラ', sub: '10枚1組・下1桁が0〜9（7等が必ず1枚）' },
  { id: 'renban', label: '連番', sub: '10枚1組・同じ組の連続した番号' },
  { id: 'free', label: '枚数指定', sub: '1枚から・番号はランダム' },
];

export function DrawPage({ id }: { id?: string }) {
  rev.value;
  const L = game.lottery;
  const gid = (id && LOTTERY_MAP[id as LotteryId]?.kind === 'draw' ? id : DRAW_GAMES.find((d) => L.sale(d.id).onSale)?.id ?? 'jumbo') as LotteryId;
  const d = LOTTERY_MAP[gid];
  const s = L.sale(gid);
  const [mode, setMode] = useState<Mode>('bara');
  const [qty, setQty] = useState(10);
  const [last, setLast] = useState<Purchase | null>(null);
  const step = mode === 'free' ? 1 : 10;
  const q = mode === 'free' ? qty : Math.max(10, Math.round(qty / 10) * 10);
  const cost = q * d.price;
  const info = drawTierInfo(d);
  const ret = drawReturn(d);
  const bought = L.qtyFor(gid, s.n);
  const buy = () => {
    if (!game.guard('lt-buy', 400)) return;
    const r = L.buyDraw(gid, mode, q);
    if (!r.ok) { sfx.play('error'); toast(r.msg, 'neg'); return; }
    playSfx('lt.buy');
    toast(`${d.name} 第${s.n + 1}回を${q.toLocaleString()}枚購入しました`, 'neu', `${yen(cost)}・抽選 ${drawWhen(drawDay(d, s.n))}`);
    setLast(r.p);
  };
  const preview = last && last.g === gid ? firstCodes(last, 3) : [];
  return (
    <div class="stack">
      <GamePicker ids={DRAW_GAMES.map((x) => x.id)} cur={gid} base="/lottery/draw" />
      <div class="grid g-12">
        <section class="lt-panel span-7" style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
          <div class="lt-panel-head">
            <div>
              <div class="lt-kicker">{d.type}</div>
              <h2 class="lt-title">{d.name} <span>第{s.n + 1}回</span></h2>
            </div>
            <span class={cls('lt-pill', s.onSale ? 'on' : 'off')}>{s.onSale ? '販売中' : '販売期間外'}</span>
          </div>
          <div class="lt-draw-body">
            <div class="lt-ticket-stack">
              {preview.length ? preview.map((c, i) => <div class="lt-ticket-wrap" style={{ ['--i' as any]: i }}><CodeTicket id={gid} n={last!.n} day={drawDay(d, last!.n)} code={c} /></div>)
                : <div class="lt-ticket-wrap"><TicketArt d={d} n={s.n} day={drawDay(d, s.n)} group="??" number="??????" note="購入すると組・番号が印字されます" /></div>}
            </div>
            <dl class="lt-dl">
              <div><dt>販売期間</dt><dd>{dayTime(s.open)} 〜 {closeWhen(drawDay(d, s.n))}</dd></div>
              <div><dt>抽選日時</dt><dd>{drawWhen(drawDay(d, s.n))}（{untilLabel(s.draw)}）</dd></div>
              <div><dt>1ユニット</dt><dd>{d.groups}組 × 10万枚 ＝ {(unitSize(d) / 1e4).toLocaleString()}万枚</dd></div>
              <div><dt>購入済み</dt><dd>{bought ? `${bought.toLocaleString()}枚` : 'なし'}</dd></div>
            </dl>
          </div>
          <div class="lt-buy">
            <div class="lt-seg" role="radiogroup" aria-label="買い方">
              {MODES.map((m) => <button role="radio" aria-checked={mode === m.id} class={cls(mode === m.id && 'on')} onClick={() => { setMode(m.id); if (m.id !== 'free') setQty(Math.max(10, Math.round(qty / 10) * 10)); }}><b>{m.label}</b><span>{m.sub}</span></button>)}
            </div>
            <div class="lt-buy-row">
              <div class="field">
                <label>枚数（{step === 10 ? '10枚単位' : '1枚単位'}）</label>
                <Stepper value={q} step={step} max={10000} onChange={(v) => setQty(Math.max(step, v))} label="枚数" />
              </div>
              <div class="lt-quick">
                {(mode === 'free' ? [1, 5, 10, 100] : [10, 30, 100, 1000]).map((v) => <button class={cls('lt-chip', q === v && 'on')} onClick={() => setQty(v)}>{v.toLocaleString()}枚</button>)}
              </div>
              <div class="lt-cost"><span>代金</span><b class="num">{yen(cost)}</b><span class="tiny">期待値 約{yen(Math.round(cost * ret))}</span></div>
              <button class="lt-btn red lg" disabled={!s.onSale || cost > game.s.cash} onClick={buy}><ShoppingCart size={18} />{s.onSale ? '購入する' : '販売期間外'}</button>
            </div>
            {cost > game.s.cash && s.onSale && <p class="small down">現金が足りません。</p>}
            {last && last.g === gid && <p class="small sub">直前の購入：{describe(last)}・<a class="link" href={hrefOf('/lottery/tickets')}>購入済み一覧で確認</a></p>}
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2>くじの概要</h2></div>
          <div class="panel-body stack small">
            <div class="lt-ev">
              <div><span>理論還元率</span><b>{pct1(ret)}</b></div>
              <div><span>1枚あたり期待値</span><b>{(ret * d.price).toFixed(1)}円</b></div>
              <div><span>何か当たる確率</span><b>{pct1(drawHitRate(d))}</b></div>
            </div>
            <p>券には「組」と6桁の「番号」（100000〜199999）が印字されます。抽選日に各等級の当選番号を抽選し、購入した券と照合します。</p>
            <p><b>重複当選の扱い：</b>1等・1等前後賞・1等組違い賞は互いに排他です（同じ券が両方に当たることはありません）。各等級の当選番号は、1枚の券が2つ以上の等級の条件を満たさないように抽選します（上位等級の番号とその前後の番号は下位等級の下N桁と一致せず、下N桁どうしも重なりません）。万一条件が重なった場合も、<b>賞金の最も高い1つの等級だけ</b>を支払います。</p>
            <p>連番で買うと、1等の前後の番号（前後賞）も同時に当たる可能性があります。当選金に受取期限はありません。</p>
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>賞品表（1ユニット {(unitSize(d) / 1e4).toLocaleString()}万枚あたり）</h2><span class="tiny sub">確率と期待値は本数÷枚数から計算した厳密な値</span></div>
        <div class="table-wrap">
          <table class="t lt-t lt-prize">
            <thead><tr><th>等級</th><th>当選条件</th><th class="num">当選金</th><th class="num">本数</th><th class="num">当選確率</th><th class="num">期待値/枚</th></tr></thead>
            <tbody>
              {info.map((t) => (
                <tr>
                  <td><b>{t.name}</b></td>
                  <td class="small">{t.cond}</td>
                  <td class="num"><b>{jpYen(t.prize)}</b></td>
                  <td class="num">{t.perUnit.toLocaleString()}本</td>
                  <td class="num">{odds(t.prob)}</td>
                  <td class="num">{t.ev.toFixed(2)}円</td>
                </tr>
              ))}
              <tr class="lt-total"><td colSpan={3}><b>合計</b>（価格 {d.price}円）</td><td class="num">{info.reduce((a, t) => a + t.perUnit, 0).toLocaleString()}本</td><td class="num">{pct1(drawHitRate(d))}</td><td class="num"><b>{(ret * d.price).toFixed(2)}円（{pct1(ret)}）</b></td></tr>
            </tbody>
          </table>
        </div>
      </section>
      <Note>期待値は「購入額のうち平均して戻る金額」です。{d.name}は1枚{d.price}円に対して平均{(ret * d.price).toFixed(1)}円の払い戻しで、買えば買うほど平均では損が増えます。</Note>
    </div>
  );
}

function firstCodes(p: Purchase, n: number): number[] {
  const out: number[] = [];
  if (p.blocks) for (let b = 0; b < p.blocks.length && out.length < n; b += 3) for (let i = 0; i < p.blocks[b + 2] && out.length < n; i++) out.push(p.blocks[b] * 100000 + p.blocks[b + 1] + i);
  if (p.bara) for (const c of p.bara) { if (out.length >= n) break; out.push(c); }
  return out;
}

export function describe(p: Purchase): string {
  const d = LOTTERY_MAP[p.g];
  if (p.blocks && p.blocks.length) {
    const parts: string[] = [];
    for (let b = 0; b < p.blocks.length; b += 3) parts.push(`${fmtGroup(d, p.blocks[b])} ${fmtNumber(p.blocks[b + 1])}〜${fmtNumber(p.blocks[b + 1] + p.blocks[b + 2] - 1)}番`);
    return `連番 ${p.qty.toLocaleString()}枚（${parts.join('、')}）`;
  }
  return `${p.mode === 'bara' ? 'バラ' : '枚数指定'} ${p.qty.toLocaleString()}枚`;
}
