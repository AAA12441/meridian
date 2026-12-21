import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FastForward, Minus, Plus, Square, Repeat } from 'lucide-preact';
import {
  LINE_BETS, PAYLINES, THEMES, THEME_MAP, computeRtp, estimateStats,
  SYMS, spinSlot, strips, windowAt, type SpinResult, type Sym, type ThemeDef,
} from '../../casino/slots';
import { randInt } from '../../engine/rng';
import { JP_RATE_TOTAL, JP_TIERS, WHEEL_JP_FULL_BET, jpChance, jpRtp, playerSpinJp, wheelJp, type JpTier } from '../../engine/jackpot';
import { CasinoToggles, JackpotBoard, JackpotCelebration } from '../components/Jackpot';
import { game, navigate, rev, settings, toast } from '../store';
import { CasinoHeader, GameHistory, SlotSymbol, casinoBet } from '../components/casino';
import { cls, short, yen } from '../format';
import { sfx } from '../sfx';
import { haptic } from '../haptics';
import { play as playSfx, reelSpin, type LoopHandle } from '../../audio/sounds';
import { preloadArt } from '../casinoArt';

const statsCache = new Map<string, { hitRate: number; sd: number }>();
function themeStats(t: ThemeDef) {
  let s = statsCache.get(t.id);
  if (!s) { s = estimateStats(t, 20000); statsCache.set(t.id, s); }
  return s;
}
export function volLabel(sd: number) { return sd < 2.2 ? '低' : sd < 2.35 ? '中' : sd < 3 ? '高' : '超高'; }

function Reel({ t, index, window: win, spinning, onRef, winRows }: { t: ThemeDef; index: number; window: Sym[]; spinning: Sym[] | null; onRef: (el: HTMLDivElement | null) => void; winRows: number[] }) {
  const cells = spinning ?? win;
  return (
    <div class="reel" aria-label={`リール${index + 1}`}>
      <div class="reel-strip" ref={onRef}>
        {cells.map((s, i) => <div class={cls('reel-cell', !spinning && winRows.includes(i) && 'win')}><SlotSymbol t={t} s={s} /></div>)}
      </div>
    </div>
  );
}

function BonusWheel({ t, index, bet, onDone }: { t: ThemeDef; index: number; bet: number; onDone: () => void }) {
  const ref = useRef<SVGGElement>(null);
  const n = t.wheel.length;
  const seg = 360 / n;
  useEffect(() => {
    const s = settings.value;
    const target = 360 * 6 + (360 - (index * seg + seg / 2));
    const dur = s.skipAnimations ? 10 : s.reduceMotion ? 1200 : 4200;
    sfx.play('spin');
    const a = ref.current!.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${target}deg)` }], { duration: dur, easing: 'cubic-bezier(.12,.75,.15,1)', fill: 'forwards' });
    // 盤面の停止は中立の音。当否の音は払い戻しと賭け金を比べて finishRound で鳴らす
    a.onfinish = () => { playSfx('cs.settle'); setTimeout(onDone, s.skipAnimations ? 0 : 1100); };
    return () => a.cancel();
  }, []);
  const pal = t.palette;
  return (
    <div class="overlay">
      <div class="modal" style={{ width: 'min(420px, 100%)', background: pal.panel, borderColor: pal.accent, textAlign: 'center' }}>
        <div class="modal-body">
          <div class="casino-title" style={{ color: pal.glow, fontSize: 18, marginBottom: 10 }}>BONUS WHEEL</div>
          <div class="bonus-wheel">
            <svg viewBox="-110 -110 220 220">
              <g ref={ref} style={{ transformOrigin: '0 0', transformBox: 'view-box' }}>
                {t.wheel.map((m, i) => {
                  const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
                  const am = (a0 + a1) / 2;
                  return (
                    <g>
                      <path d={`M0 0 L${Math.cos(a0) * 100} ${Math.sin(a0) * 100} A100 100 0 0 1 ${Math.cos(a1) * 100} ${Math.sin(a1) * 100} Z`} fill={m === 0 ? pal.accent : i % 2 ? pal.bg : '#ffffff10'} stroke={pal.accent} stroke-width="0.8" />
                      <text x={Math.cos(am) * 70} y={Math.sin(am) * 70} text-anchor="middle" dominant-baseline="middle" font-family="JetBrains Mono, monospace" font-size={m === 0 ? 9 : 11} fill={m === 0 ? pal.bg : '#fff'} transform={`rotate(${(am * 180) / Math.PI + 90} ${Math.cos(am) * 70} ${Math.sin(am) * 70})`}>{m === 0 ? 'JACKPOT' : `×${m}`}</text>
                    </g>
                  );
                })}
              </g>
              <circle r="16" fill={pal.panel} stroke={pal.accent} />
              <path d="M0 -112 L-8 -96 L8 -96 Z" fill={pal.glow} />
            </svg>
          </div>
          <p class="sub small" style={{ marginTop: 10 }}>賞金は総ベット（{yen(bet)}）× 倍率。JACKPOTは MINI ジャックポットの {Math.round(Math.min(1, bet / WHEEL_JP_FULL_BET) * 100)}%（総ベット÷{yen(WHEEL_JP_FULL_BET)}、上限は全額）を獲得します。</p>
        </div>
      </div>
    </div>
  );
}

export function Slots({ theme: tid }: { theme?: string }) {
  rev.value;
  const t = THEME_MAP[tid ?? ''] ?? THEMES[0];
  const st = strips(t);
  const [lineBet, setLineBet] = useState(50);
  const [grid, setGrid] = useState<Sym[][]>(() => st.map((s, i) => windowAt(s, (i * 7) % s.length)));
  const [anim, setAnim] = useState<Sym[][] | null>(null);
  const [res, setRes] = useState<SpinResult | null>(null);
  const [banner, setBanner] = useState<{ amount: number; big: boolean; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [bonus, setBonus] = useState<{ index: number; bet: number; payout: number; jw: number } | null>(null);
  /** v21：ジャックポット獲得の演出（種類・金額） */
  const [celebrate, setCelebrate] = useState<{ tier: JpTier; amount: number } | null>(null);
  const jpRef = useRef<{ tier: JpTier; amount: number } | null>(null);
  /** v21：当選ラインを1本ずつ強調する（表示中のライン番号） */
  const [lineIdx, setLineIdx] = useState(-1);
  const [auto, setAuto] = useState(0);
  const [coins, setCoins] = useState(0);
  const reelEls = useRef<(HTMLDivElement | null)[]>([]);
  const anims = useRef<Animation[]>([]);
  const pending = useRef<number | null>(null);
  const freeRef = useRef(false);
  const spinLoop = useRef<LoopHandle | null>(null);
  const autoRef = useRef(0);
  autoRef.current = auto;
  // 画面を離れたあとに予約済みのスピンが動かないようにする（以前はオート中に離れると、画面外で賭け続けていた）
  const mounted = useRef(true);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (mounted.current) fn(); }, ms)); };
  const lbRef = useRef(lineBet);
  lbRef.current = lineBet;
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const rtp = useMemo(() => computeRtp(t), [t.id]);
  const ts = useMemo(() => themeStats(t), [t.id]);
  const free = game.s.slotFree && game.s.slotFree.theme === t.id && game.s.slotFree.left > 0 ? game.s.slotFree : null;
  const otherFree = game.s.slotFree && game.s.slotFree.theme !== t.id && game.s.slotFree.left > 0 ? game.s.slotFree : null;
  const totalBet = (free ? free.lineBet : lineBet) * PAYLINES.length;
  // v21：理論RTP。ジャックポットは3種類の長期平均（初期金額÷K＋積立割合）と、ボーナスホイールの MINI（MINI の時間平均 ＝ 初期金額＋積立割合×K で見積もる）
  const jpMini = JP_TIERS[0];
  const wheelJpRtp = (rtp.bonusRate * (t.wheel.filter((m) => m === 0).length / t.wheel.length) * (jpMini.seed + jpMini.rate * jpMini.k) * Math.min(1, totalBet / WHEEL_JP_FULL_BET)) / totalBet;
  const rtpTotal = rtp.total - rtp.jackpot + jpRtp() + wheelJpRtp;
  sfx.theme = t.sound;

  // v21：当選ラインが2本以上なら、結果を見せたあと1本ずつ順に強調する（画面を離れる・次のスピンで止める）
  useEffect(() => {
    if (!res || busy || anim || res.lineWins.length < 2 || settings.value.reduceMotion || settings.value.lowPower) { setLineIdx(-1); return; }
    let i = -1;
    const id = window.setInterval(() => { i++; setLineIdx(i); }, 1100);
    return () => window.clearInterval(id);
  }, [res, busy, anim]);
  // テーマ変更時はリールを初期化
  useEffect(() => { setGrid(st.map((s, i) => windowAt(s, (i * 7) % s.length))); setRes(null); setBanner(null); setAuto(0); preloadArt(SYMS.map((x) => `slot_${t.id}_${x}`)); }, [t.id]);
  // 画面を離れたら保留中の払い戻しを確定
  useEffect(() => () => {
    mounted.current = false; autoRef.current = 0;
    timers.current.forEach((x) => window.clearTimeout(x));
    spinLoop.current?.stop(); anims.current.forEach((a) => a.cancel());
    if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
  }, []);

  const finishRound = (r: SpinResult, payout: number, jackpotWin: number) => {
    if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
    setBusy(false);
    const big = payout >= r.totalBet * 20;
    // 実際に支払った額（フリースピンは0）。払い戻しが賭け金以下なら「勝ち」の演出はしない
    const cost = freeRef.current ? 0 : r.totalBet;
    const x = r.totalBet > 0 ? payout / r.totalBet : 0;
    if (jpRef.current) { setCelebrate(jpRef.current); jpRef.current = null; }
    if (payout > cost) {
      setBanner({ amount: payout, big, label: jackpotWin > 0 ? 'JACKPOT' : x >= 50 ? 'MEGA WIN' : big ? 'BIG WIN' : x >= 5 ? 'NICE WIN' : r.mult > 1 ? `FREE SPIN ×${r.mult}` : 'WIN' });
      sfx.play(big ? 'bigwin' : 'win'); haptic(big ? 'big' : 'win');
      if (big && !settings.value.reduceMotion && !settings.value.noFlash && !settings.value.lowPower) setCoins((c) => c + 1);
    } else if (payout > 0) {
      setBanner({ amount: payout, big: false, label: `払い戻し（賭け金 ${yen(cost)} を下回る）` });
      playSfx('cs.return');
    }
    if (r.freeSpinsAwarded) toast(`フリースピン ${r.freeSpinsAwarded}回を獲得（配当×${t.freeMult}）`, 'gold');
    // オートプレイ継続
    const fs = game.s.slotFree;
    if (fs && fs.theme === t.id && fs.left > 0) { later(() => doSpin(), settings.value.skipAnimations ? 250 : 900); return; }
    if (fs && fs.left <= 0) { toast(`フリースピン終了：合計 ${yen(fs.won)}`, 'gold'); game.s.slotFree = null; game.afterChange(); }
    if (autoRef.current > 0) {
      if (r.bonus || r.freeSpinsAwarded || jackpotWin > 0) { setAuto(0); return; }
      const left = autoRef.current - 1;
      autoRef.current = left;
      setAuto(left);
      if (left > 0) later(() => { if (autoRef.current > 0) doSpin(); }, settings.value.skipAnimations ? 200 : 450);
    }
  };

  const doSpin = () => {
    if (!mounted.current || pending.current !== null) return;
    const s = game.s;
    const fs = s.slotFree && s.slotFree.theme === t.id && s.slotFree.left > 0 ? s.slotFree : null;
    // 別のテーマのフリースピンが残っている間は有料スピンをしない（以前は新しいフリースピンで上書きされて消えていた）
    if (!fs && s.slotFree && s.slotFree.left > 0 && s.slotFree.theme !== t.id) {
      toast(`${THEME_MAP[s.slotFree.theme]?.name ?? '別のテーマ'}のフリースピンが残っています。先に使い切ってください`, 'neu');
      setAuto(0); autoRef.current = 0;
      return;
    }
    const lb = fs ? fs.lineBet : lbRef.current;
    const bet = lb * PAYLINES.length;
    if (!fs) {
      if (!game.guard('slot', 200)) return;
      if (!casinoBet(bet)) { setAuto(0); return; }
    } else fs.left--;
    // v21：有料スピンは賭け金の1%を3つのジャックポットへ積み立て、賭け金に比例した確率で抽選（資産・直近の損益では変わらない）
    const jpDraw = fs ? null : playerSpinJp(s, bet, game.casinoRng);
    const r = spinSlot(t, lb, game.casinoRng, !!fs);
    const jpWheel = r.jackpot ? wheelJp(s, bet) : null;
    const jackpotWin = (jpDraw?.amount ?? 0) + (jpWheel?.amount ?? 0);
    jpRef.current = jpDraw ?? (jpWheel && jpWheel.amount > 0 ? jpWheel : null);
    const payout = r.payout + jackpotWin;
    if (fs) fs.won += payout;
    if (r.freeSpinsAwarded) {
      if (fs) fs.left += r.freeSpinsAwarded;
      else s.slotFree = { theme: t.id, left: r.freeSpinsAwarded, lineBet: lb, won: 0 };
    }
    const detail = `${fs ? 'フリースピン・' : ''}${r.lineWins.length}ライン当選${r.scatters >= 3 ? `・スキャッター${r.scatters}個` : ''}${r.bonus ? '・ボーナス' : ''}${jpDraw ? `・${JP_TIERS.find((x) => x.id === jpDraw.tier)!.name}ジャックポット` : ''}${jpWheel ? '・ホイールのMINIジャックポット' : ''}`;
    pending.current = game.casinoPending(`slot:${t.name}`, fs ? 0 : bet, payout, detail, jackpotWin > 0);
    freeRef.current = !!fs;
    setBusy(true); setRes(null); setBanner(null); setLineIdx(-1);
    sfx.play('spin');

    const sv = settings.value;
    const after = () => {
      setGrid(r.grid);
      setAnim(null);
      setRes(r);
      if (r.bonus) setBonus({ index: r.wheelIndex, bet, payout, jw: jackpotWin });
      else finishRound(r, payout, jackpotWin);
    };
    if (sv.skipAnimations) { after(); return; }
    // 各リール：最終表示窓＋ストリップの続き＋現在の表示窓
    const seqs = st.map((strip, i) => {
      const fill = sv.reduceMotion ? 6 : 14 + i * 5;
      const L = strip.length;
      const mid: Sym[] = [];
      for (let k = fill; k >= 1; k--) mid.push(strip[((r.stops[i] + 2 + k) % L + L) % L]);
      return [...windowAt(strip, r.stops[i]), ...mid.reverse(), ...gridRef.current[i]];
    });
    setAnim(seqs);
    spinLoop.current?.stop();
    spinLoop.current = reelSpin(t.sound);
    requestAnimationFrame(() => {
      if (!mounted.current) return;
      let doneCount = 0;
      anims.current = seqs.map((seq, i) => {
        const el = reelEls.current[i]!;
        const cell = el.parentElement!.clientHeight / 3;
        const dist = (seq.length - 3) * cell;
        const a = el.animate(
          [{ transform: `translateY(${-dist}px)` }, { transform: `translateY(${cell * 0.08}px)`, offset: 0.92 }, { transform: 'translateY(0)' }],
          { duration: (sv.reduceMotion ? 500 : 900) + i * (sv.reduceMotion ? 120 : 260), easing: 'cubic-bezier(.3,.05,.3,1)', fill: 'forwards' },
        );
        // 各リールの停止音は左から右へ定位させる（停止は全リール同じ音で、外れの惜しさは強調しない）
        a.onfinish = () => {
          sfx.play('reel', (i - (seqs.length - 1) / 2) * 0.35); haptic('stop');
          doneCount++;
          spinLoop.current?.set(1 - doneCount / seqs.length);
          if (doneCount === seqs.length) { spinLoop.current?.stop(); spinLoop.current = null; after(); }
        };
        return a;
      });
    });
  };

  const skip = () => anims.current.forEach((a) => { try { a.finish(); } catch { /* noop */ } });

  const winCells = useMemo(() => {
    const m: number[][] = [[], [], [], [], []];
    if (!res) return m;
    for (const w of res.lineWins) PAYLINES[w.line].slice(0, w.count).forEach((row, reel) => { if (!m[reel].includes(row)) m[reel].push(row); });
    res.grid.forEach((col, reel) => col.forEach((s, row) => { if ((s === 'S' && res.scatters >= 3) || (s === 'B' && res.bonus)) m[reel].push(row); }));
    return m;
  }, [res]);

  const pal = t.palette;
  const rules = (
    <div class="stack small">
      <p>5リール×3段・{PAYLINES.length}ライン固定。左端のリールから同じシンボルが3つ以上並ぶと配当になります（ライン賭け金×倍率）。各ラインは最も高い役だけを支払います。</p>
      <div class="paytable">
        {(['H1', 'H2', 'H3', 'A', 'K', 'Q', 'J', 'T', 'W'] as const).map((s) => (
          <div class="pt-item" style={{ background: pal.bg }}>
            <SlotSymbol t={t} s={s} />
            <div class="pays">{[5, 4, 3].map((n) => <div>{n}個 <b>×{t.pays[s][n - 3]}</b></div>)}</div>
          </div>
        ))}
      </div>
      <p><b>ワイルド</b>：スキャッターとボーナス以外のすべてのシンボルの代わりになります。<br />
        <b>スキャッター（{t.symbolNames.S}）</b>：どこに出ても3/4/5個で総ベット×{t.scatterPay.join('/')}倍、さらにフリースピン{t.freeSpins.join('/')}回（配当×{t.freeMult}、再獲得あり）。<br />
        <b>ボーナス（{t.symbolNames.B}）</b>：リール1・3・5に揃うとボーナスホイール（総ベット×{t.wheel.filter((m) => m > 0).join('・')}倍、またはJACKPOT）。<br />
        <b>プログレッシブジャックポット</b>：全テーマ共通の3種類（MINI・MAJOR・GRAND）。あなたとゲーム世界のほかの利用者の賭け金の一部（合計{(JP_RATE_TOTAL * 100).toFixed(1)}%）が積み立てられ、時間がたつと増えます。有料スピンのたびに、賭け金に比例した確率で抽選します（賭け金1円あたりの確率はあなたもほかの利用者も同じ。資産・直近の損益・景気では変わりません）。1回で当たるのは最も大きい1つだけで、当たった種類だけ初期金額に戻ります。</p>
      <table class="t"><thead><tr><th>種類</th><th class="num">初期金額</th><th class="num">積立</th><th class="num">いまの総ベット{yen(totalBet)}での確率</th></tr></thead><tbody>
        {JP_TIERS.map((j) => <tr><td>{j.name}</td><td class="num">{yen(j.seed)}</td><td class="num">{(j.rate * 100).toFixed(1)}%</td><td class="num">1/{Math.round(1 / jpChance(j.id, totalBet)).toLocaleString('ja-JP')}</td></tr>)}
      </tbody></table>
      <table class="t"><tbody>
        <tr><td>ライン配当</td><td class="num">{(rtp.line * 100).toFixed(2)}%</td></tr>
        <tr><td>スキャッター配当</td><td class="num">{(rtp.scatter * 100).toFixed(2)}%</td></tr>
        <tr><td>フリースピン</td><td class="num">{(rtp.free * 100).toFixed(2)}%</td></tr>
        <tr><td>ボーナスホイール</td><td class="num">{(rtp.bonus * 100).toFixed(2)}%</td></tr>
        <tr><td>ジャックポット（長期平均・3種類）</td><td class="num">{(jpRtp() * 100).toFixed(2)}%</td></tr>
        <tr><td>ホイールのMINI（目安・総ベット{yen(totalBet)}）</td><td class="num">{(wheelJpRtp * 100).toFixed(2)}%</td></tr>
        <tr><td><b>理論RTP（合計・目安）</b></td><td class="num"><b>{(rtpTotal * 100).toFixed(2)}%</b></td></tr>
      </tbody></table>
      <p class="sub">RTPはリール配列から厳密に計算した値で、40万回のシミュレーションで一致を検証しています。フリースピン発生率 1/{Math.round(1 / rtp.freeTriggerRate)}回、ボーナス発生率 1/{Math.round(1 / rtp.bonusRate)}回、当選頻度 約{(ts.hitRate * 100).toFixed(1)}%。</p>
    </div>
  );

  return (
    <div class="stack">
      <CasinoToggles />
      <CasinoHeader title="VIDEO SLOTS" sub={`${t.name}・${t.tagline}・RTP ${(rtpTotal * 100).toFixed(2)}%・ボラティリティ ${t.volatility}`} rules={rules} />
      <div class="theme-tabs" role="tablist" aria-label="スロットのテーマ">
        {THEMES.map((x) => <button role="tab" aria-selected={x.id === t.id} class={cls('theme-tab', x.id === t.id && 'on')} disabled={busy} onClick={() => navigate(`/casino/slots/${x.id}`)}>{x.name}</button>)}
      </div>
      <div class="slot-machine" style={{ background: `radial-gradient(900px 300px at 50% -20%, ${pal.accent}22, transparent 70%), ${pal.bg}`, borderColor: `${pal.accent}55`, ['--glow' as any]: pal.glow, ['--cell' as any]: 'clamp(54px, 9.5vw, 118px)' }}>
        <div class="slot-top">
          <div>
            <div class="slot-name" style={{ color: pal.glow }}>{t.name}</div>
            <div class="small" style={{ color: pal.low }}>{t.tagline}</div>
          </div>
          {free && <div class="tag gold" style={{ fontSize: 13, padding: '4px 10px' }}>フリースピン 残り{free.left}回・獲得 {yen(free.won)}</div>}
        </div>
        <JackpotBoard />
        <div class="reels">
          {grid.map((w, i) => <Reel t={t} index={i} window={w} spinning={anim ? anim[i] : null} onRef={(el) => (reelEls.current[i] = el)} winRows={winCells[i]} />)}
          {res && !anim && res.lineWins.length > 0 && (
            <svg class="paylines-svg" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true">
              {res.lineWins.slice(0, 8).map((w, k) => (lineIdx >= 0 && k !== lineIdx % Math.min(8, res.lineWins.length) ? null :
                <polyline points={PAYLINES[w.line].slice(0, w.count).map((row, reel) => `${reel * 100 + 50},${row * 100 + 50}`).join(' ')} fill="none" stroke={[pal.glow, pal.accent, '#ffffff', pal.high[0], pal.high[1]][k % 5]} stroke-width={lineIdx >= 0 ? 6 : 4} stroke-linecap="round" stroke-linejoin="round" opacity={lineIdx >= 0 ? 0.95 : 0.75} vector-effect="non-scaling-stroke" />
              ))}
            </svg>
          )}
          {res && !anim && lineIdx >= 0 && res.lineWins.length > 0 && (() => { const w = res.lineWins[lineIdx % Math.min(8, res.lineWins.length)]; return (
            <div class="slot-line-tag" aria-live="polite">ライン{w.line + 1}：{t.symbolNames[w.sym]}×{w.count}　{yen(w.amount)}</div>
          ); })()}
          {banner && (
            <div class="win-banner" style={{ ['--glow' as any]: pal.glow }}>
              <div class="t">{banner.label}</div>
              <div class="v">{yen(banner.amount)}</div>
            </div>
          )}
          {coins > 0 && <Coins key={coins} />}
        </div>
        <div class="slot-ctl">
          <button class="spin-btn" style={{ background: `radial-gradient(circle at 40% 35%, ${pal.glow}, ${pal.accent})`, color: pal.accent }} onClick={() => (busy ? skip() : doSpin())}
            aria-label={busy ? '演出をスキップ' : free ? 'フリースピン中' : 'スピン'}>
            <span style={{ color: '#111' }}>{busy ? <FastForward /> : free ? 'FREE' : 'SPIN'}</span>
          </button>
          <div class="bet-info stack" style={{ gap: 6 }}>
            <div class="row wrap" style={{ gap: 10 }}>
              <span class="small" style={{ color: pal.low }}>ライン賭け金</span>
              <div class="row" style={{ gap: 4 }}>
                <button class="icon-btn" aria-label="賭け金を下げる" disabled={busy || !!free || LINE_BETS.indexOf(lineBet) === 0} onClick={() => { sfx.play('click'); setLineBet(LINE_BETS[Math.max(0, LINE_BETS.indexOf(lineBet) - 1)]); }}><Minus /></button>
                <span class="num" style={{ minWidth: 64, textAlign: 'center' }}>{yen(free ? free.lineBet : lineBet)}</span>
                <button class="icon-btn" aria-label="賭け金を上げる" disabled={busy || !!free || LINE_BETS.indexOf(lineBet) === LINE_BETS.length - 1} onClick={() => { sfx.play('click'); setLineBet(LINE_BETS[Math.min(LINE_BETS.length - 1, LINE_BETS.indexOf(lineBet) + 1)]); }}><Plus /></button>
              </div>
              <span class="small" style={{ color: pal.low }}>× {PAYLINES.length}ライン ＝ 総ベット <b class="num" style={{ color: '#fff' }}>{yen(totalBet)}</b></span>
            </div>
            <div class="small" style={{ color: pal.low }} aria-live="polite">
              {res && !busy ? (res.payout > 0 || res.jackpot ? `${res.lineWins.length}ライン当選${res.scatters >= 3 ? `・スキャッター${res.scatters}個` : ''}` : 'はずれ') : busy ? '回転中…（ボタンでスキップ）' : 'スピンを押してください'}
              {otherFree && <span>　{THEME_MAP[otherFree.theme].name}にフリースピンが残っています（使い切るまで、このテーマでは回せません）</span>}
            </div>
          </div>
          <div class="row" style={{ gap: 6 }}>
            {auto > 0 ? (
              <button class="btn" onClick={() => setAuto(0)}><Square />オート停止（残り{auto}）</button>
            ) : (
              <>
                {[10, 50].map((n) => <button class="btn sm" disabled={busy || !!free} onClick={() => { setAuto(n); autoRef.current = n; doSpin(); }}><Repeat />オート{n}</button>)}
              </>
            )}
          </div>
        </div>
      </div>
      <div class="grid g-12">
        <section class="panel span-7"><div class="panel-head"><h2>プレイ履歴</h2></div><GameHistory game="slot" /></section>
        <section class="panel span-5">
          <div class="panel-head"><h2>このマシンについて</h2></div>
          <div class="panel-body">
            <dl class="dl" style={{ gridTemplateColumns: '1fr', margin: 0 }}>
              <div><dt>理論RTP（目安）</dt><dd>{(rtpTotal * 100).toFixed(2)}%</dd></div>
              <div><dt>ボラティリティ</dt><dd>{t.volatility}（標準偏差 {ts.sd.toFixed(2)}倍）</dd></div>
              <div><dt>当選頻度</dt><dd>約{(ts.hitRate * 100).toFixed(1)}%</dd></div>
              <div><dt>フリースピン発生率</dt><dd>1/{Math.round(1 / rtp.freeTriggerRate)}回</dd></div>
              <div><dt>ボーナス発生率</dt><dd>1/{Math.round(1 / rtp.bonusRate)}回</dd></div>
              <div><dt>最高配当（1ライン）</dt><dd>×{short(t.pays.W[2])}</dd></div>
            </dl>
          </div>
        </section>
      </div>
      {celebrate && <JackpotCelebration tier={celebrate.tier} amount={celebrate.amount} onClose={() => setCelebrate(null)} />}
      {bonus && res && (
        <BonusWheel t={t} index={bonus.index} bet={bonus.bet} onDone={() => {
          const b = bonus;
          setBonus(null);
          finishRound(res, b.payout, b.jw);
        }} />
      )}
    </div>
  );
}

function Coins() {
  const items = useMemo(() => Array.from({ length: 28 }, () => ({ left: Math.random() * 100, delay: Math.random() * 0.8, dur: 1.4 + Math.random() * 1.2 })), []);
  return <div class="coins" aria-hidden="true">{items.map((c) => <i style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s` }} />)}</div>;
}

export { randInt };
