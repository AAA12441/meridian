import { useState } from 'preact/hooks';
import { Coins, Landmark } from 'lucide-preact';
import { BONDS, BOND_MAP, type BondId } from '../../engine/bonds';
import { DAYS_PER_YEAR } from '../../engine/data';
import { GOLD_SPREAD, goldAsk, goldBid } from '../../engine/gold';
import { game, rev, toast } from '../store';
import { StockChart } from '../components/charts';
import { Empty, FlashNum, Modal, Stepper } from '../components/common';
import { cls, dayLabel, pct, signedYen, tone, yen } from '../format';
import { sfx } from '../sfx';

const CURVE = [1, 2, 3, 5, 7, 10, 15, 20, 30];

function YieldCurve() {
  const g = game;
  const pts = CURVE.map((t) => ({ t, y: g.bondYield(t) }));
  const W = 320, H = 120, px = 30, py = 14;
  const ymin = Math.max(0, Math.min(...pts.map((p) => p.y)) - 0.2), ymax = Math.max(...pts.map((p) => p.y)) + 0.2;
  const x = (t: number) => px + (Math.log(t) / Math.log(30)) * (W - px - 8);
  const y = (v: number) => H - py - ((v - ymin) / (ymax - ymin)) * (H - py * 2);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return (
    <svg class="yield-curve" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`利回り曲線：2年${pts[1].y.toFixed(2)}%、10年${pts[5].y.toFixed(2)}%、30年${pts[8].y.toFixed(2)}%`}>
      {[ymin, (ymin + ymax) / 2, ymax].map((v) => <g><line x1={px} x2={W - 4} y1={y(v)} y2={y(v)} class="grid" /><text x={2} y={y(v) + 3} class="ax">{v.toFixed(1)}%</text></g>)}
      <path d={d} class="line" />
      {pts.map((p) => <g><circle cx={x(p.t)} cy={y(p.y)} r={2.6} class="dot" /><text x={x(p.t)} y={H - 2} class="ax" text-anchor="middle">{p.t}年</text></g>)}
    </svg>
  );
}

function BuyBond({ id, onClose }: { id: BondId; onClose: () => void }) {
  rev.value;
  const g = game;
  const def = BOND_MAP[id];
  const [face, setFace] = useState(def.unit * (def.retail ? 10 : 2));
  const o = g.bondOffer(id);
  const cost = Math.ceil((face * o.price) / 100);
  const yearly = Math.floor((face * o.coupon) / 100);
  const buy = () => {
    const r = g.buyBond(id, face);
    if (!r.ok) { sfx.play('error'); toast(r.error ?? '購入できませんでした', 'neg'); return; }
    sfx.play('coin');
    toast(`${def.name}を額面${yen(face)}購入しました`, 'pos', `年利${o.coupon.toFixed(2)}%・満期は${def.years}年後`);
    onClose();
  };
  return (
    <Modal title={`${def.name}を購入`} onClose={onClose}>
      <p class="small sub" style={{ marginTop: 0 }}>{def.desc}</p>
      <dl class="sale-dl">
        <div><dt>{def.floating ? '当初の利率（半年ごとに見直し）' : '利率（固定）'}</dt><dd>年 {o.coupon.toFixed(2)}%</dd></div>
        {!def.retail && <div><dt>単価（額面100円あたり）</dt><dd>{o.price.toFixed(2)}円</dd></div>}
        <div><dt>満期</dt><dd>{def.years}年後（{dayLabel(g.day + def.years * DAYS_PER_YEAR)}）</dd></div>
        <div><dt>受け取る利子の目安</dt><dd>年 {yen(yearly)}（半年ごと {yen(Math.floor(yearly / 2))}）</dd></div>
      </dl>
      <div class="field">
        <label>額面（{yen(def.unit)}単位）</label>
        <Stepper value={face} onChange={setFace} step={def.unit} label="額面" />
      </div>
      <p class="tiny sub">{def.retail ? '元本保証。購入から1年経つと、直前2回分の利子相当額を差し引いて換金できます。' : '満期まで持てば額面で償還されます。途中で売ると、その時の金利水準で価格が決まります（金利が上がると値下がり）。'}</p>
      <div class="row sheet-actions" style={{ justifyContent: 'space-between', marginTop: 12 }}>
        <span class="small">支払額 <b class="num">{yen(cost)}</b>（現金 {yen(g.s.cash)}）</span>
        <div class="row"><button class="btn" onClick={onClose}>やめる</button><button class="btn buy" disabled={!(face > 0) || cost > g.s.cash} onClick={buy}>購入する</button></div>
      </div>
    </Modal>
  );
}

export function BondsPanel() {
  rev.value;
  const g = game;
  const st = g.s.bonds!;
  const [buyId, setBuyId] = useState<BondId | null>(null);
  const lots = st.lots;
  const value = g.bondValue();
  const cost = lots.reduce((a, l) => a + l.cost, 0);
  const sell = (id: number) => { const r = g.sellBond(id); if (!r.ok) { sfx.play('error'); toast(r.error ?? 'できませんでした', 'neg'); } else sfx.play('coin'); };
  const rate = g.s.economy.rate;
  return (
    <section class="panel">
      <div class="panel-head"><h2><Landmark />国債</h2><span class="tiny sub">政策金利 {rate.toFixed(2)}%・10年債利回り {g.bondYield(10).toFixed(3)}%</span></div>
      <div class="panel-body stack" style={{ gap: 14 }}>
        <div class="bond-top">
          <YieldCurve />
          <div class="bond-sum">
            <div><span class="tiny sub">保有評価額</span><b class="num">{yen(Math.round(value))}</b></div>
            <div><span class="tiny sub">評価損益</span><b class={cls('num', tone(value - cost))}>{signedYen(Math.round(value - cost))}</b></div>
            <div><span class="tiny sub">受取利子の累計</span><b class="num up">{yen(st.interest)}</b></div>
            <div><span class="tiny sub">売却・償還損益</span><b class={cls('num', tone(st.realized))}>{signedYen(Math.round(st.realized))}</b></div>
          </div>
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>金利が上がると利付国債の価格は下がり、下がると上がります。期間が長いほど値動きが大きくなります。利子は半年ごとに現金で受け取れます。</p>
        <div class="bond-grid">
          {BONDS.map((b) => {
            const o = g.bondOffer(b.id);
            return (
              <button class={cls('bond-card', b.retail && 'retail')} onClick={() => setBuyId(b.id)}>
                <span class="tiny sub">{b.retail ? '個人向け・元本保証' : `利付国債・${b.years}年`}</span>
                <b>{b.short}</b>
                <span class="num">年 {o.coupon.toFixed(2)}%</span>
                <span class="tiny sub">{b.retail ? `${yen(b.unit)}から` : `単価 ${o.price.toFixed(2)}円・${yen(b.unit)}から`}</span>
              </button>
            );
          })}
        </div>
        <h3 class="small" style={{ margin: 0 }}>保有中の国債</h3>
        {lots.length === 0 ? <Empty>まだ国債を持っていません。上の銘柄を選んで購入できます。</Empty> : (
          <ul class="corp-list">
            {lots.map((l) => {
              const def = BOND_MAP[l.bond];
              const v = g.lotValue(l);
              const redeem = def.retail ? g.retailRedeem(l) : Math.floor((l.face * g.lotPrice(l, 'bid')) / 100);
              const left = Math.max(0, l.maturityDay - g.day);
              return (
                <li key={l.id}>
                  <div class="corp-row static">
                    <span class="corp-name"><b>{def.name}</b><span class="tiny sub">額面 {yen(l.face)}・年{l.coupon.toFixed(2)}%・満期まで{left >= DAYS_PER_YEAR ? `${(left / DAYS_PER_YEAR).toFixed(1)}年` : `${left}日`}・受取利子 {yen(l.received)}</span></span>
                    <span class="corp-val">
                      <span class="num">{yen(Math.round(v))}</span>
                      <span class={cls('tiny num', tone(v - l.cost))}>{signedYen(Math.round(v - l.cost))}</span>
                      <button class="btn sm ghost" disabled={redeem === null} title={redeem === null ? '購入から1年経つと換金できます' : undefined} onClick={() => sell(l.id)}>{def.retail ? (redeem === null ? `換金は${l.issueDay + DAYS_PER_YEAR - g.day}日後から` : `${yen(redeem)}で換金`) : `${yen(redeem!)}で売却`}</button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {buyId && <BuyBond id={buyId} onClose={() => setBuyId(null)} />}
    </section>
  );
}

export function GoldPanel() {
  rev.value;
  const g = game;
  const gold = g.gold;
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [grams, setGrams] = useState(10);
  const ask = goldAsk(gold), bid = goldBid(gold);
  const ch = gold.price / gold.prevClose - 1;
  const value = gold.grams * gold.price;
  const avg = gold.grams ? gold.cost / gold.grams : 0;
  const maxBuy = Math.floor(g.s.cash / ask);
  const submit = () => {
    const r = side === 'buy' ? g.buyGold(grams) : g.sellGold(grams);
    if (!r.ok) { sfx.play('error'); toast(r.error ?? 'できませんでした', 'neg'); return; }
    sfx.play('coin');
    toast(`金 ${grams.toLocaleString()}gを${side === 'buy' ? '購入' : '売却'}しました`, side === 'buy' ? 'neu' : 'pos', `${yen(r.price!)}/g`);
  };
  return (
    <section class="panel">
      <div class="panel-head"><h2><Coins />金（ゴールド）</h2><span class="tiny sub">円建て・1gあたり</span></div>
      <div class="panel-body stack" style={{ gap: 12 }}>
        <div class="gold-quote">
          <div><span class="tiny sub">店頭販売価格（買うとき）</span><b class="num"><FlashNum value={ask} text={yen(ask)} /></b></div>
          <div><span class="tiny sub">店頭買取価格（売るとき）</span><b class="num">{yen(bid)}</b></div>
          <div><span class="tiny sub">前日比</span><b class={cls('num', tone(ch))}>{pct(ch)}</b></div>
        </div>
        <div class="chart-box gold-chart">
          <StockChart bars={gold.candles} mode="candle" intraday={false} visible={120} ma={true} showRsi={false} showMacd={false} markers={[]} resetKey="gold" />
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>金は利子を生みませんが、景気後退・金融危機・インフレの局面で買われやすく、株式の値下がりに備える分散先になります。利上げの時は売られやすくなります。売買価格の差は約{(GOLD_SPREAD * 100).toFixed(1)}%です。</p>
        <div class="gold-trade">
          <div class="seg buy-sell" role="group" aria-label="売買" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button class={cls('b', side === 'buy' && 'on')} onClick={() => setSide('buy')} aria-pressed={side === 'buy'}>買う</button>
            <button class={cls('s', side === 'sell' && 'on')} onClick={() => setSide('sell')} aria-pressed={side === 'sell'}>売る</button>
          </div>
          <div class="field">
            <label>重さ（g）<span class="mute">（{side === 'buy' ? `最大 ${maxBuy.toLocaleString()}g` : `保有 ${gold.grams.toLocaleString()}g`}）</span></label>
            <Stepper value={grams} onChange={setGrams} step={10} max={side === 'buy' ? maxBuy : gold.grams} label="重さ" />
            <div class="pct-row">{[10, 100, 500, 1000].map((n) => <button class="btn sm" onClick={() => setGrams(Math.min(n, side === 'buy' ? maxBuy : gold.grams))}>{n >= 1000 ? '1kg' : `${n}g`}</button>)}</div>
          </div>
          <div class="row between"><span class="small">{side === 'buy' ? '支払額' : '受取額'}</span><b class="num">{yen(grams * (side === 'buy' ? ask : bid))}</b></div>
          <button class={cls('btn lg block', side === 'buy' ? 'buy' : 'sell')} disabled={!(grams > 0) || (side === 'buy' ? grams > maxBuy : grams > gold.grams)} onClick={submit}>{side === 'buy' ? '金を買う' : '金を売る'}</button>
        </div>
        <div class="bond-sum">
          <div><span class="tiny sub">保有量</span><b class="num">{gold.grams.toLocaleString()}g</b></div>
          <div><span class="tiny sub">評価額</span><b class="num">{yen(Math.round(value))}</b></div>
          <div><span class="tiny sub">平均取得単価</span><b class="num">{gold.grams ? yen(Math.round(avg)) : '—'}</b></div>
          <div><span class="tiny sub">評価損益</span><b class={cls('num', tone(value - gold.cost))}>{gold.grams ? signedYen(Math.round(value - gold.cost)) : '—'}</b></div>
        </div>
        {gold.realized !== 0 && <p class="tiny sub" style={{ margin: 0 }}>売却損益の累計 <b class={tone(gold.realized)}>{signedYen(Math.round(gold.realized))}</b></p>}
      </div>
    </section>
  );
}

export function Bonds() {
  rev.value;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>国債・金</h1><p>株式以外の資産で、利子を受け取ったり値下がりに備えたりできます</p></div></div>
      <div class="grid g-12">
        <div class="span-7"><BondsPanel /></div>
        <div class="span-5"><GoldPanel /></div>
      </div>
    </div>
  );
}
