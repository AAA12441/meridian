// スクラッチくじ（Canvasで削る。結果は購入時に確定済みで、削り方では変わらない）
import { useEffect, useRef, useState } from 'preact/hooks';
import { Eye, Gift, ShoppingCart } from 'lucide-preact';
import { LOTTERY_MAP, type ScratchCard } from '../../../engine/lottery';
import { scratchReturn } from '../../../engine/lottery/math';
import { SCRATCH_SET, SCRATCH_SYMBOLS, SCRATCH_TIERS } from '../../../engine/lottery/scratch';
import { game, rev, toast } from '../../store';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { jpYen, motion, Note, odds, pct1, ScratchSymbol } from './parts';
import { scratchSound } from './sound';

const AUTO_REVEAL = 0.6;

export function ScratchPage() {
  rev.value;
  const d = LOTTERY_MAP.scratch;
  const L = game.lottery;
  const all = game.s.lottery!.scratch;
  const unopened = all.filter((c) => !c.revealed);
  const [curId, setCurId] = useState<number | null>(null);
  const cur = all.find((c) => c.id === curId) ?? unopened[unopened.length - 1] ?? null;
  const buy = (n: number) => {
    if (!game.guard('lt-scratch', 300)) return;
    const r = L.buyScratch(n);
    if (!r.ok) { sfx.play('error'); toast(r.msg, 'neg'); return; }
    playSfx('lt.buy');
    setCurId(r.cards[0].id);
  };
  const revealAll = () => {
    let total = 0;
    for (const c of [...unopened]) { const x = L.revealScratch(c.id); if (x) total += x.prize; }
    // まとめて開けた合計が購入額を超えたときだけ当選音（下回るときは中立の音）
    const cost = unopened.length * LOTTERY_MAP.scratch.price;
    if (total > cost) playSfx(total >= 100000 ? 'lt.bigwin' : 'lt.win'); else if (total > 0) playSfx('cs.return');
    if (total > 0) { toast(`${unopened.length}枚をまとめて開示：当選合計 ${yen(total)}`, 'gold'); }
    else toast(`${unopened.length}枚をまとめて開示：当選はありませんでした`, 'neu');
  };
  const claim = (c: ScratchCard) => { const v = L.claim(c.id); if (v) { sfx.play('coin'); toast(`当選金 ${yen(v)} を受け取りました`, 'gold'); } };
  const recent = all.filter((c) => c.revealed).slice(0, 24);
  return (
    <div class="stack">
      <div class="grid g-12">
        <section class="lt-panel span-7" style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
          <div class="lt-panel-head">
            <div><div class="lt-kicker">{d.type}・1枚{d.price}円</div><h2 class="lt-title">{d.name}</h2></div>
            <div class="row wrap" style={{ gap: 6 }}>
              {[1, 5, 10, 50].map((n) => <button class="lt-btn red" disabled={game.s.cash < n * d.price} onClick={() => buy(n)}><ShoppingCart size={15} />{n}枚 {yen(n * d.price)}</button>)}
            </div>
          </div>
          <div class="lt-scratch-area">
            {cur ? <ScratchCardView key={cur.id} card={cur} onClaim={() => claim(cur)} onNext={() => setCurId(unopened.filter((c) => c.id !== cur.id).slice(-1)[0]?.id ?? null)} hasNext={unopened.some((c) => c.id !== cur.id)} />
              : <div class="lt-scratch-empty">
                <ScratchSymbol s={0} size={64} />
                <p>カードを購入すると、ここで削れます。<br />マウスでドラッグ、またはスマホは指でなぞってください。</p>
              </div>}
          </div>
          <div class="lt-buy-row" style={{ padding: '0 14px 14px' }}>
            <span class="small sub">未開封 {unopened.length}枚</span>
            {unopened.length > 1 && <button class="lt-btn" onClick={revealAll}><Eye size={15} />未開封をすべて開示</button>}
          </div>
          {unopened.length > 1 && (
            <div class="lt-thumbs" aria-label="未開封のカード">
              {unopened.slice().reverse().map((c, i) => <button class={cls('lt-thumb', cur?.id === c.id && 'on')} onClick={() => setCurId(c.id)} aria-label={`未開封カード${i + 1}`}>{i + 1}</button>)}
            </div>
          )}
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2>賞品表（同じ絵柄が3つそろうと当選）</h2></div>
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>絵柄</th><th>等級</th><th class="num">当選金</th><th class="num">確率</th></tr></thead>
              <tbody>
                {SCRATCH_TIERS.map((t) => (
                  <tr><td><span class="row" style={{ gap: 4 }}><ScratchSymbol s={t.sym} size={22} />×3</span></td><td>{t.name}</td><td class="num"><b>{jpYen(t.prize)}</b></td><td class="num">{odds(t.count / SCRATCH_SET)}</td></tr>
                ))}
                <tr class="lt-total"><td colSpan={2}>理論還元率</td><td class="num" colSpan={2}><b>{pct1(scratchReturn())}</b>（1枚あたり{(scratchReturn() * d.price).toFixed(1)}円）</td></tr>
              </tbody>
            </table>
          </div>
          <div class="panel-body small sub">
            {SCRATCH_SYMBOLS[7]}の絵柄は賞金なし。結果は購入した瞬間に決まっていて、削る位置や順番では変わりません。開示した当選金は未受取として保管され、いつでも受け取れます。
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>開示済みのカード</h2></div>
        {recent.length ? (
          <div class="lt-recent">
            {recent.map((c) => (
              <div class={cls('lt-recent-card', c.prize > 0 && 'win')}>
                <div class="lt-mini-grid">{c.cells.map((s) => <ScratchSymbol s={s} size={20} />)}</div>
                <div class="small">{c.tier >= 0 ? <b>{SCRATCH_TIERS[c.tier].name} {jpYen(c.prize)}</b> : <span class="sub">はずれ</span>}</div>
                {c.prize > 0 && (c.claimed ? <span class="tiny sub">受取済み</span> : <button class="lt-btn red sm" onClick={() => claim(c)}><Gift size={13} />受け取る</button>)}
              </div>
            ))}
          </div>
        ) : <div class="empty">まだ開示したカードはありません。</div>}
      </section>
      <Note>スクラッチの理論還元率は{pct1(scratchReturn())}です。1枚{d.price}円あたり平均{(scratchReturn() * d.price).toFixed(1)}円が戻る計算で、続けて買うほど平均的には損が増えます。</Note>
    </div>
  );
}

function ScratchCardView({ card, onClaim, onNext, hasNext }: { card: ScratchCard; onClaim: () => void; onNext: () => void; hasNext: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [revealed, setRevealed] = useState(card.revealed);
  const [initRevealed] = useState(card.revealed);
  const [ratio, setRatio] = useState(0);
  const down = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const moves = useRef(0);

  // 銀色の削り面を描く
  useEffect(() => {
    if (initRevealed) return;
    const c = cv.current, w = wrap.current;
    if (!c || !w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = w.clientWidth, H = w.clientHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    c.style.width = `${W}px`; c.style.height = `${H}px`;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#c9ccd3'); g.addColorStop(0.45, '#eef0f4'); g.addColorStop(0.55, '#b9bdc6'); g.addColorStop(1, '#d9dce2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 細かい粒子と模様
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 900; i++) { ctx.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#7d828c'; ctx.fillRect(Math.random() * W, Math.random() * H, 1.4, 1.4); }
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#7d828c';
    ctx.font = `700 ${Math.max(12, W / 22)}px "Zen Kaku Gothic New", sans-serif`;
    ctx.textAlign = 'center';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) ctx.fillText('けずる', (x + 0.5) * (W / 3), (y + 0.5) * (H / 3) + 6);
    ctx.globalAlpha = 1;
  }, [card.id]);

  const scratchAt = (x: number, y: number) => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const W = c.clientWidth;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(22, W / 11);
    ctx.beginPath();
    const p = lastPt.current ?? { x, y };
    ctx.moveTo(p.x, p.y); ctx.lineTo(x + 0.01, y);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    lastPt.current = { x, y };
    scratchSound();
    if (++moves.current % 6 === 0) measure();
  };
  const measure = () => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let clear = 0, total = 0;
    const step = 8 * 4;
    for (let i = 3; i < data.length; i += step * 4) { total++; if (data[i] < 40) clear++; }
    const r = total ? clear / total : 0;
    setRatio(r);
    if (r >= AUTO_REVEAL) reveal();
  };
  const reveal = () => {
    if (revealed) return;
    const c = game.lottery.revealScratch(card.id);
    setRevealed(true);
    down.current = false;
    const price = LOTTERY_MAP.scratch.price;
    if (c && c.prize > price) playSfx(c.prize >= 100000 ? 'lt.bigwin' : 'lt.win');
    else if (c && c.prize > 0) playSfx('cs.return');
    else playSfx('lt.done', { gain: 0.5 });
  };
  const pos = (e: PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const winSym = card.tier >= 0 ? SCRATCH_TIERS[card.tier].sym : -1;
  const m = motion();
  return (
    <div class="lt-scratch">
      <div class="lt-scratch-card">
        <div class="lt-scratch-band">
          <span>ラッキー・スクラッチ</span>
          <span class="tiny">No.{String(card.id).padStart(6, '0')}・同じ絵柄3つで当選</span>
        </div>
        <div class="lt-scratch-field" ref={wrap}>
          <div class="lt-scratch-grid">
            {card.cells.map((s) => <div class={cls('lt-scratch-cell', revealed && s === winSym && 'hit')}><ScratchSymbol s={s} size={52} /><span class="tiny">{SCRATCH_SYMBOLS[s]}</span></div>)}
          </div>
          {!initRevealed && (
            <canvas ref={cv} class={cls('lt-scratch-cv', revealed && 'gone', m !== 'full' && 'nofade')} aria-label="削る面（ドラッグで削る）"
              onPointerDown={(e) => { if (revealed) return; down.current = true; lastPt.current = null; (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId); const p = pos(e); scratchAt(p.x, p.y); }}
              onPointerMove={(e) => { if (!down.current || revealed) return; const p = pos(e); scratchAt(p.x, p.y); }}
              onPointerUp={() => { down.current = false; lastPt.current = null; measure(); }}
              onPointerCancel={() => { down.current = false; lastPt.current = null; }}
            />
          )}
        </div>
      </div>
      <div class="lt-scratch-side" aria-live="polite">
        {!revealed ? (
          <>
            <div class="lt-meter"><div style={{ width: `${Math.min(100, (ratio / AUTO_REVEAL) * 100)}%` }} /></div>
            <p class="small sub">削った割合 {Math.round(ratio * 100)}%（{Math.round(AUTO_REVEAL * 100)}%で自動判定）</p>
            <button class="lt-btn" onClick={reveal}><Eye size={15} />一括開示</button>
          </>
        ) : (
          <>
            {card.prize > 0 ? (
              <div class="lt-result win">
                <div class="lt-result-t">{SCRATCH_TIERS[card.tier].name} 当選</div>
                <div class="lt-result-v">{jpYen(card.prize)}</div>
                {game.s.lottery!.scratch.find((c) => c.id === card.id)?.claimed ? <span class="small sub">受取済み</span> : <button class="lt-btn red" onClick={onClaim}><Gift size={15} />受け取る</button>}
              </div>
            ) : (
              <div class="lt-result">
                <div class="lt-result-t">はずれ</div>
                <div class="small sub">3つそろった絵柄はありませんでした</div>
              </div>
            )}
            {hasNext && <button class="lt-btn" onClick={onNext}>次のカードを削る</button>}
          </>
        )}
      </div>
    </div>
  );
}
