// 当選番号・抽選結果（保存済みの結果を演出で再生する。演出で結果は変わらない）
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight, FastForward, PlayCircle } from 'lucide-preact';
import { LOTTERY_MAP, SCHEDULED, drawDay, fmtGroup, fmtNumber, tierCount, type DrawRecord, type LotteryDef, type LotteryId } from '../../../engine/lottery';
import { game, navigate, rev } from '../../store';
import { isMobile } from '../../components/common';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { play as playSfx } from '../../../audio/sounds';
import { Ball, ballColor, DigitDrum, GamePicker, Note, drawWhen, jpYen, motion } from './parts';
import { PurchaseCard } from './TicketsPage';
import { ballSound, drumSound, rollSound, stopSound } from './sound';

export function ResultsPage({ id, n }: { id?: string; n?: string }) {
  rev.value;
  const L = game.lottery;
  const gid = (id && LOTTERY_MAP[id as LotteryId]?.sched ? id : SCHEDULED.find((d) => L.history(d.id).length && L.openTickets(d.id).length === 0 && game.s.lottery!.tickets.some((p) => p.g === d.id))?.id ?? 'loto6') as LotteryId;
  const d = LOTTERY_MAP[gid];
  const hist = L.history(gid);
  const rec = (n !== undefined ? hist.find((r) => r.n === Number(n)) : undefined) ?? hist[0];
  const idx = rec ? hist.indexOf(rec) : -1;
  const [play, setPlay] = useState(0);
  const [running, setRunning] = useState(false);
  const go = (r: DrawRecord) => { setPlay(0); setRunning(false); navigate(`/lottery/results/${gid}/${r.n}`); };
  const mine = rec ? game.s.lottery!.tickets.filter((p) => p.g === gid && p.n === rec.n) : [];
  const start = () => { setPlay((x) => x + 1); setRunning(true); };
  return (
    <div class="stack">
      <GamePicker ids={SCHEDULED.map((x) => x.id)} cur={gid} base="/lottery/results" />
      {!rec ? (
        <div class="panel"><div class="empty">{d.name}はまだ抽選がありません。次回の抽選は {drawWhen(drawDay(d, L.sale(gid).n))} です。</div></div>
      ) : (
        <>
          <section class="lt-panel" style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
            <div class="lt-panel-head">
              <div><div class="lt-kicker">{d.type}・{drawWhen(rec.day)}</div><h2 class="lt-title">{d.name} <span>第{rec.n + 1}回 抽選結果</span></h2></div>
              <div class="row wrap" style={{ gap: 6 }}>
                <button class="lt-btn sm" aria-label="新しい回" disabled={idx <= 0} onClick={() => go(hist[idx - 1])}><ChevronLeft size={14} />新しい回</button>
                <select class="input lt-select" value={rec.n} aria-label="回を選ぶ" onChange={(e) => go(hist.find((r) => r.n === Number((e.target as HTMLSelectElement).value))!)}>
                  {hist.map((r) => <option value={r.n}>第{r.n + 1}回</option>)}
                </select>
                <button class="lt-btn sm" aria-label="前の回" disabled={idx >= hist.length - 1} onClick={() => go(hist[idx + 1])}>前の回<ChevronRight size={14} /></button>
              </div>
            </div>
            <div class="lt-stage">
              {d.kind === 'draw' && <DrawShow key={`${gid}${rec.n}${play}`} d={d} rec={rec} play={play > 0} onDone={() => setRunning(false)} />}
              {d.kind === 'loto' && <BallShow key={`${gid}${rec.n}${play}`} d={d} rec={rec} play={play > 0} onDone={() => setRunning(false)} />}
              {d.kind === 'numbers' && <NumShow key={`${gid}${rec.n}${play}`} d={d} rec={rec} play={play > 0} onDone={() => setRunning(false)} />}
            </div>
            <div class="lt-stage-ctl">
              {running ? <button class="lt-btn" onClick={() => { setPlay(0); setRunning(false); }}><FastForward size={15} />演出をスキップ</button>
                : <button class="lt-btn red" onClick={start}><PlayCircle size={16} />抽選を再生</button>}
              <span class="tiny sub">演出は保存された抽選結果を再生するだけで、結果は変わりません。</span>
            </div>
          </section>
          {!running && (
            <>
              <section class="panel">
                <div class="panel-head"><h2>当選番号と払戻金</h2></div>
                {d.kind === 'draw' && <DrawBoard d={d} rec={rec} />}
                {d.kind === 'loto' && <LotoBoard d={d} rec={rec} />}
                {d.kind === 'numbers' && <NumBoard d={d} rec={rec} />}
              </section>
              <section class="panel">
                <div class="panel-head"><h2>あなたの購入と照合</h2></div>
                <div class="panel-body">
                  {mine.length ? <div class="lt-plist">{mine.map((p) => <PurchaseCard p={p} />)}</div> : <p class="small sub">この回の購入はありません。</p>}
                </div>
              </section>
            </>
          )}
        </>
      )}
      <Note>当選番号は抽選時刻に暗号論的乱数で一度だけ決まり、保存されます。各数字の出現は毎回独立で、過去の当選番号から次回を予測することはできません。</Note>
    </div>
  );
}

// ===== 組＋番号くじ =====
interface Item { tier: string; group?: string; groupLabel?: string; digits: string; note: string }
function drawItems(d: LotteryDef, rec: DrawRecord): Item[] {
  const items: Item[] = [];
  const tiers = d.tiers!;
  const order = tiers.map((t, i) => ({ t, i })).filter((x) => x.t.kind !== 'adj' && x.t.kind !== 'diffgroup').sort((a, b) => a.t.prize - b.t.prize);
  for (const { t, i } of order) {
    for (const v of rec.w![i]) {
      if (t.kind === 'exact') items.push({ tier: t.name, group: fmtGroup(d, Math.floor(v / 100000)).replace('組', ''), digits: fmtNumber(v % 100000), note: '組・番号' });
      else if (t.kind === 'groupDigit') items.push({ tier: t.name, group: String(Math.floor(v / 100000)), groupLabel: '組下1桁', digits: fmtNumber(v % 100000), note: '組の下1桁・番号' });
      else if (t.kind === 'number') items.push({ tier: t.name, digits: fmtNumber(v), note: '番号（各組共通）' });
      else items.push({ tier: t.name, digits: String(v).padStart(t.digits!, '0'), note: `下${t.digits}桁` });
    }
  }
  return items;
}

function DrawShow({ d, rec, play, onDone }: { d: LotteryDef; rec: DrawRecord; play: boolean; onDone: () => void }) {
  const items = useMemo(() => drawItems(d, rec), [rec]);
  const [k, setK] = useState(play ? 0 : items.length);
  const stopped = useRef(0);
  const cur = items[Math.min(k, items.length - 1)];
  const m = motion();
  useEffect(() => {
    if (!play) return;
    if (m === 'skip') { setK(items.length); onDone(); return; }
  }, []);
  useEffect(() => {
    if (!play || k >= items.length || m === 'skip') return;
    stopped.current = 0;
    const n = (cur.group ? cur.group.length : 0) + cur.digits.length;
    drumSound(m === 'reduce' ? 0.4 : 1.2 + n * 0.2);
  }, [k]);
  const onStop = () => {
    stopSound();
    const n = (cur.group ? cur.group.length : 0) + cur.digits.length;
    if (++stopped.current === n) {
      setTimeout(() => {
        if (k + 1 >= items.length) { playSfx('lt.done'); onDone(); }
        setK(k + 1);
      }, m === 'reduce' ? 250 : 700);
    }
  };
  const done = k >= items.length;
  return (
    <div class="lt-drawshow">
      <div class="lt-windmill" aria-hidden="true">
        <svg viewBox="-60 -60 120 120" class={cls(play && !done && m === 'full' && 'spin')}>
          {Array.from({ length: 10 }, (_, i) => {
            const a0 = (i * 36 * Math.PI) / 180, a1 = ((i + 1) * 36 * Math.PI) / 180;
            return <path d={`M0 0 L${Math.cos(a0) * 56} ${Math.sin(a0) * 56} A56 56 0 0 1 ${Math.cos(a1) * 56} ${Math.sin(a1) * 56} Z`} fill={['#e23a3a', '#ffcf3f', '#2aa6d9', '#2f9e55', '#ec6f9a'][i % 5]} stroke="#fff" stroke-width="1.5" />;
          })}
          <circle r="10" fill="#fff" stroke="#c0392b" stroke-width="3" />
        </svg>
        <div class="lt-windmill-cap">{d.name}</div>
      </div>
      <div class="lt-drawshow-main">
        {play && !done && cur && (
          <div class="lt-now" aria-live="polite">
            <div class="lt-now-t"><b>{cur.tier}</b><span>{cur.note}</span></div>
            <div class="lt-drums">
              {cur.group && <div class="lt-drum-grp"><span class="tiny">{cur.groupLabel ?? '組'}</span><div class="row" style={{ gap: 2 }}>{cur.group.split('').map((ch, i) => <DigitDrum key={`${k}g${i}`} value={Number(ch)} spinKey={k} delay={i * 160} onStop={onStop} color="#1f6fc2" size={isMobile.value ? 40 : 60} />)}</div></div>}
              <div class="lt-drum-grp"><span class="tiny">{cur.group ? '番号' : ''}</span><div class="row" style={{ gap: 2 }}>{cur.digits.split('').map((ch, i) => <DigitDrum key={`${k}n${i}`} value={Number(ch)} spinKey={k} delay={((cur.group?.length ?? 0) + i) * 160} onStop={onStop} size={isMobile.value ? 40 : 60} />)}</div></div>
            </div>
          </div>
        )}
        <ol class="lt-board">
          {items.slice(0, k).reverse().map((it, i) => (
            <li class={cls(i === 0 && play && 'new')}><b>{it.tier}</b><span class="num">{it.group ? `${it.groupLabel ? `組下1桁 ${it.group}` : `${it.group}組`} ` : ''}{it.digits}{it.note.startsWith('下') ? '' : '番'}</span><span class="tiny sub">{it.note}</span></li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function DrawBoard({ d, rec }: { d: LotteryDef; rec: DrawRecord }) {
  const w = rec.w!;
  const g1 = Math.floor(w[0][0] / 100000), i1 = w[0][0] % 100000;
  const fmt = (t: LotteryDef['tiers'] extends (infer X)[] | undefined ? X : never, ti: number): string => {
    switch (t.kind) {
      case 'exact': return w[ti].map((v) => `${fmtGroup(d, Math.floor(v / 100000))} ${fmtNumber(v % 100000)}番`).join('、');
      case 'adj': return `${fmtGroup(d, g1)} ${fmtNumber((i1 + 99999) % 100000)}番・${fmtNumber((i1 + 1) % 100000)}番`;
      case 'diffgroup': return `1等と同じ ${fmtNumber(i1)}番で組違い`;
      case 'groupDigit': return w[ti].map((v) => `組下1桁 ${Math.floor(v / 100000)}組 ${fmtNumber(v % 100000)}番`).join('、');
      case 'number': return w[ti].map((v) => `各組共通 ${fmtNumber(v)}番`).join('、');
      case 'suffix': return w[ti].map((v) => `下${t.digits}桁 ${String(v).padStart(t.digits!, '0')}番`).join('、');
    }
  };
  return (
    <div class="table-wrap">
      <table class="t lt-t lt-prize">
        <thead><tr><th>等級</th><th>当選番号</th><th class="num">当選金</th><th class="num">本数（全国）</th></tr></thead>
        <tbody>{d.tiers!.map((t, ti) => <tr><td><b>{t.name}</b></td><td class="num lt-wrap">{fmt(t as any, ti)}</td><td class="num">{jpYen(t.prize)}</td><td class="num">{(tierCount(d, t) * (rec.units ?? 1)).toLocaleString()}本</td></tr>)}</tbody>
      </table>
      <p class="tiny sub" style={{ padding: '6px 14px 12px' }}>全国の発売 {rec.units}ユニット。1枚の券が当たる等級は最も高い1つだけです。</p>
    </div>
  );
}

// ===== ロト：ボール抽選機 =====

function BallShow({ d, rec, play, onDone }: { d: LotteryDef; rec: DrawRecord; play: boolean; onDone: () => void }) {
  const L = d.loto!;
  const lo = rec.loto!;
  const seq = [...lo.order, ...lo.bonus];
  const [out, setOut] = useState(play ? 0 : seq.length);
  const cv = useRef<HTMLCanvasElement>(null);
  const outRef = useRef(out);
  outRef.current = out;
  const m = motion();
  useEffect(() => {
    if (!play) return;
    if (m === 'skip') { setOut(seq.length); onDone(); return; }
    const interval = m === 'reduce' ? 450 : 1200;
    rollSound(m === 'reduce' ? 0.5 : (seq.length * interval) / 1000 + 0.6);
    let k = 0;
    const t = setInterval(() => {
      k++;
      setOut(k);
      ballSound(k > L.pick);
      if (k >= seq.length) { clearInterval(t); setTimeout(() => { playSfx('lt.done'); onDone(); }, 600); }
    }, interval);
    return () => clearInterval(t);
  }, []);
  // 抽選機の中のボール（見た目だけの物理演算）
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const S = 240;
    c.width = S * dpr; c.height = S * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    const R = 108, br = 11;
    const balls = Array.from({ length: L.max }, (_, i) => {
      const a = Math.random() * Math.PI * 2, r = Math.random() * (R - br - 4);
      return { n: i + 1, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6 };
    });
    let raf = 0;
    const moving = play && m === 'full';
    const frame = () => {
      ctx.clearRect(0, 0, S, S);
      ctx.save();
      ctx.translate(S / 2, S / 2);
      const g = ctx.createRadialGradient(-30, -40, 10, 0, 0, R + 6);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(200,225,245,0.75)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, R + 6, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = '#c0392b'; ctx.stroke();
      const gone = new Set(seq.slice(0, outRef.current));
      for (const b of balls) {
        if (gone.has(b.n)) continue;
        if (moving && outRef.current < seq.length) {
          // 送風で渦を巻くように攪拌（見た目だけ。結果は保存済み）
          const tx = -b.y * 0.09, ty = b.x * 0.09;
          b.vx = b.vx * 0.94 + tx * 0.06 + (Math.random() - 0.5) * 1.6;
          b.vy = b.vy * 0.94 + ty * 0.06 + (Math.random() - 0.5) * 1.6 + 0.12;
          b.x += b.vx; b.y += b.vy;
          const dist = Math.hypot(b.x, b.y);
          if (dist > R - br) {
            const nx = b.x / dist, ny = b.y / dist;
            b.x = nx * (R - br); b.y = ny * (R - br);
            const dot = b.vx * nx + b.vy * ny;
            if (dot > 0) { b.vx -= 1.8 * dot * nx; b.vy -= 1.8 * dot * ny; }
          }
        }
        ctx.beginPath(); ctx.arc(b.x, b.y, br, 0, Math.PI * 2);
        ctx.fillStyle = ballColor(b.n); ctx.fill();
        ctx.beginPath(); ctx.arc(b.x, b.y, br * 0.62, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.fillStyle = '#222'; ctx.font = '700 9px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.n), b.x, b.y + 0.5);
      }
      ctx.restore();
      // 出口
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(S / 2 - 14, S - 10, 28, 10);
      if (moving && outRef.current < seq.length) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [play]);
  return (
    <div class="lt-ballshow">
      <canvas ref={cv} class="lt-machine" style={{ width: 240, height: 240 }} aria-label="数字ボール抽選機" />
      <div class="lt-tray">
        <div class="tiny sub">本数字（出た順）</div>
        <div class="lt-balls big" aria-live="polite">
          {lo.order.map((n, i) => (i < out ? <span class={cls('lt-drop', play && m === 'full' && 'anim')}><Ball n={n} size={44} kind="main" /></span> : <span class="lt-ball empty" style={{ width: 44, height: 44 }} />))}
        </div>
        <div class="tiny sub">ボーナス数字</div>
        <div class="lt-balls big">
          {lo.bonus.map((n, i) => (L.pick + i < out ? <span class={cls('lt-drop', play && m === 'full' && 'anim')}><Ball n={n} size={44} kind="bonus" /></span> : <span class="lt-ball empty" style={{ width: 44, height: 44 }} />))}
        </div>
        {out >= seq.length && <div class="small">本数字（昇順）：<b class="num">{lo.main.join('・')}</b>　ボーナス：<b class="num">{lo.bonus.join('・')}</b></div>}
      </div>
    </div>
  );
}

function LotoBoard({ d, rec }: { d: LotteryDef; rec: DrawRecord }) {
  const lo = rec.loto!;
  return (
    <div class="table-wrap">
      <table class="t lt-t">
        <thead><tr><th>等級</th><th class="num">当選口数（全国）</th><th class="num">1口あたり</th></tr></thead>
        <tbody>{d.loto!.tiers.map((t, i) => <tr><td><b>{t.name}</b></td><td class="num">{lo.winners[i] ? `${lo.winners[i].toLocaleString()}口` : '該当なし'}</td><td class="num">{lo.winners[i] ? jpYen(lo.prize[i]) : '—'}</td></tr>)}</tbody>
      </table>
      <div class="lt-ev" style={{ margin: '8px 14px 14px' }}>
        <div><span>販売口数</span><b>{(lo.npcLines + lo.playerLines).toLocaleString()}口</b></div>
        <div><span>売上</span><b>{jpYen(lo.sales)}</b></div>
        <div><span>前回からの繰越</span><b>{jpYen(lo.carryIn)}</b></div>
        <div><span>次回へのキャリーオーバー</span><b>{jpYen(lo.carryOut)}</b></div>
      </div>
    </div>
  );
}

// ===== ナンバーズ =====
function NumShow({ d, rec, play, onDone }: { d: LotteryDef; rec: DrawRecord; play: boolean; onDone: () => void }) {
  const digits = rec.num!.digits;
  const m = motion();
  const [go, setGo] = useState(play ? 1 : 0);
  const [done, setDone] = useState(!play || m === 'skip');
  const stopped = useRef(0);
  useEffect(() => {
    if (!play) return;
    if (m === 'skip') { onDone(); return; }
    drumSound(m === 'reduce' ? 0.4 : 1.4 + digits.length * 0.25);
    setGo(1);
  }, []);
  return (
    <div class="lt-numshow">
      <div class="lt-drums">
        {digits.map((v, i) => <DigitDrum key={i} value={v} spinKey={go} delay={i * 300} size={76} color={d.accent} instant={!play}
          onStop={() => { if (!play) return; stopSound(); if (++stopped.current === digits.length) { setDone(true); setTimeout(() => { sfx.play('win'); onDone(); }, 500); } }} />)}
      </div>
      <div class="lt-numbox big num" aria-live="polite">{done ? digits.join('') : digits.map(() => '?').join('')}</div>
    </div>
  );
}

function NumBoard({ d, rec }: { d: LotteryDef; rec: DrawRecord }) {
  const r = rec.num!;
  const rows: [string, number, number][] = [['ストレート', r.winners.S, r.pay.S], ['ボックス', r.winners.B, r.pay.B], ['セット（ストレート）', r.winners.SETS, r.pay.SETS], ['セット（ボックス）', r.winners.SETB, r.pay.SETB]];
  if (d.digits === 3) rows.push(['ミニ', r.winners.M, r.pay.M]);
  return (
    <div class="table-wrap">
      <table class="t lt-t">
        <thead><tr><th>申込方法</th><th class="num">当選口数（全国）</th><th class="num">1口あたり</th></tr></thead>
        <tbody>{rows.map(([name, w, p]) => <tr><td>{name}</td><td class="num">{w ? `${w.toLocaleString()}口` : '該当なし'}</td><td class="num">{w ? yen(p) : '—'}</td></tr>)}</tbody>
      </table>
      <p class="tiny sub" style={{ padding: '6px 14px 12px' }}>売上 {jpYen(r.sales)}。該当なしの払戻金は同じ申込方法の次回へ繰り越し（ストレート {jpYen(r.carryOut.S)}・ボックス {jpYen(r.carryOut.B)}{d.digits === 3 ? `・ミニ ${jpYen(r.carryOut.M)}` : ''}）。</p>
    </div>
  );
}
