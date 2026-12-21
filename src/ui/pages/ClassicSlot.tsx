// v22：クラシックスロット（3リール×3段・5ライン）。抽選（spinClassic）を先に行い、リールはその停止位置に止める
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FastForward, Minus, Plus } from 'lucide-preact';
import { CLASSICS, CLASSIC_MAP, CLINES, CLINE_BETS, CSYM_NAME, computeClassic, cstrips, cwindow, spinClassic, type CSym, type ClassicResult } from '../../casino/classic';
import { game, navigate, settings } from '../store';
import { CasinoHeader, GameHistory, casinoBet } from '../components/casino';
import { ClassicSymbol } from '../components/ClassicSymbols';
import { preloadArt } from '../casinoArt';
import { CasinoToggles } from '../components/Jackpot';
import { cls, yen } from '../format';
import { sfx } from '../sfx';
import { haptic } from '../haptics';
import { play as playSfx, reelSpin, type LoopHandle } from '../../audio/sounds';

const LINE_PATH = (ln: number[]) => ln.map((row, i) => `${i === 0 ? 'M' : 'L'}${50 + i * 100} ${50 + row * 100}`).join(' ');

export function ClassicSlot({ id }: { id?: string }) {
  const m = CLASSIC_MAP[id ?? ''] ?? CLASSICS[0];
  const st = cstrips(m);
  const stats = useMemo(() => computeClassic(m), [m.id]);
  const [lineBet, setLineBet] = useState(() => { try { return Number(localStorage.getItem('casino.classic.bet')) || 20; } catch { return 20; } });
  const [grid, setGrid] = useState<CSym[][]>(() => st.map((s, i) => cwindow(s, (i * 5) % s.length)));
  const [anim, setAnim] = useState<CSym[][] | null>(null);
  const [res, setRes] = useState<ClassicResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ amount: number; label: string; tier: 0 | 1 | 2 | 3 } | null>(null);
  const [lineIdx, setLineIdx] = useState(-1);
  const reelEls = useRef<(HTMLDivElement | null)[]>([]);
  const anims = useRef<Animation[]>([]);
  const pending = useRef<number | null>(null);
  const loop = useRef<LoopHandle | null>(null);
  const mounted = useRef(true);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const totalBet = lineBet * CLINES.length;
  sfx.theme = m.sound;

  useEffect(() => { setGrid(st.map((s, i) => cwindow(s, (i * 5) % s.length))); setRes(null); setBanner(null); preloadArt((Object.keys(CSYM_NAME) as CSym[]).filter((x) => x !== 'X').map((x) => `cl_${x}`)); }, [m.id]);
  // 画面を離れたら：アニメーション・音を止め、保留中の払い戻しを確定（二重には払わない）
  useEffect(() => () => {
    mounted.current = false;
    loop.current?.stop(); anims.current.forEach((a) => a.cancel());
    if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
  }, []);
  // 当選ラインが2本以上なら1本ずつ順に強調
  useEffect(() => {
    if (!res || busy || anim || res.wins.length < 2 || settings.value.reduceMotion || settings.value.lowPower) { setLineIdx(-1); return; }
    let i = -1;
    const t = window.setInterval(() => { i++; setLineIdx(i); }, 1000);
    return () => window.clearInterval(t);
  }, [res, busy, anim]);

  const setBet = (v: number) => { setLineBet(v); try { localStorage.setItem('casino.classic.bet', String(v)); } catch { /* noop */ } };
  const stepBet = (d: number) => { const i = CLINE_BETS.indexOf(lineBet); const n = CLINE_BETS[Math.max(0, Math.min(CLINE_BETS.length - 1, (i < 0 ? 2 : i) + d))]; setBet(n); sfx.play('click'); haptic('tap'); };

  const finish = (r: ClassicResult) => {
    if (pending.current !== null) { game.casinoResolve(pending.current); pending.current = null; }
    setBusy(false);
    const x = r.payout / r.totalBet;
    if (r.payout > r.totalBet) {
      const tier = x >= 50 ? 3 : x >= 15 ? 2 : x >= 4 ? 1 : 0;
      setBanner({ amount: r.payout, tier, label: tier === 3 ? 'MEGA WIN' : tier === 2 ? 'BIG WIN' : tier === 1 ? 'NICE WIN' : 'WIN' });
      sfx.play(tier >= 2 ? 'bigwin' : 'win'); haptic(tier >= 2 ? 'big' : 'win');
    } else if (r.payout > 0) {
      // 払い戻しが賭け金以下：勝ちの演出・音にしない
      setBanner({ amount: r.payout, tier: 0, label: `払い戻し（賭け金 ${yen(r.totalBet)} 以下）` });
      playSfx('cs.return');
    }
  };

  const spin = () => {
    if (!mounted.current || busy || pending.current !== null) return;
    if (!game.guard('classic', 250)) return;
    const bet = totalBet;
    if (!casinoBet(bet)) return;
    // 抽選はここで1回だけ（演出は結果に合わせるだけ）
    const r = spinClassic(m, lineBet, game.casinoRng);
    const detail = r.wins.length ? r.wins.map((w) => m.rules[w.rule].name).slice(0, 3).join('・') : 'はずれ';
    pending.current = game.casinoPending(`classic:${m.name}`, bet, r.payout, `${r.wins.length}ライン当選（${detail}）`);
    setBusy(true); setRes(null); setBanner(null); setLineIdx(-1);
    sfx.play('spin'); haptic('tap');
    const sv = settings.value;
    const done = () => { setGrid(r.grid); setAnim(null); setRes(r); finish(r); };
    if (sv.skipAnimations) { done(); return; }
    // 各リール：最終の表示窓＋帯の続き＋いまの表示窓。左から順に止まる（リールごとに長さが違う）
    const seqs = st.map((strip, i) => {
      const fill = sv.reduceMotion || sv.lowPower ? 5 : 12 + i * 6;
      const L = strip.length;
      const mid: CSym[] = [];
      for (let k = fill; k >= 1; k--) mid.push(strip[((r.stops[i] + 2 + k) % L + L) % L]);
      return [...cwindow(strip, r.stops[i]), ...mid.reverse(), ...gridRef.current[i]];
    });
    setAnim(seqs);
    loop.current?.stop();
    loop.current = reelSpin(m.sound);
    requestAnimationFrame(() => {
      if (!mounted.current) return;
      let n = 0;
      anims.current = seqs.map((seq, i) => {
        const el = reelEls.current[i]!;
        const cell = el.parentElement!.clientHeight / 3;
        const dist = (seq.length - 3) * cell;
        const quick = sv.reduceMotion || sv.lowPower;
        // 始動（少し上に戻る）→ 加速 → 減速 → 止まる直前に少し行き過ぎて戻る
        const a = el.animate(
          [
            { transform: `translateY(${-dist}px)` },
            { transform: `translateY(${-dist - cell * 0.15}px)`, offset: 0.06 },
            { transform: `translateY(${cell * 0.1}px)`, offset: 0.9 },
            { transform: 'translateY(0)' },
          ],
          { duration: (quick ? 450 : 850) + i * (quick ? 120 : 380), easing: 'cubic-bezier(.35,.05,.25,1)', fill: 'forwards' },
        );
        a.onfinish = () => {
          sfx.play('reel', (i - 1) * 0.4); haptic('stop');
          n++;
          loop.current?.set(1 - n / seqs.length);
          if (n === seqs.length) { loop.current?.stop(); loop.current = null; if (mounted.current) done(); }
        };
        return a;
      });
    });
  };
  const skip = () => anims.current.forEach((a) => { try { a.finish(); } catch { /* noop */ } });

  const winCells = useMemo(() => {
    const out: boolean[][] = [[false, false, false], [false, false, false], [false, false, false]];
    if (!res) return out;
    const lines = lineIdx >= 0 ? [res.wins[lineIdx % res.wins.length]] : res.wins;
    for (const w of lines) {
      const r = m.rules[w.rule];
      CLINES[w.line].forEach((row, reel) => { if (r.p[reel] !== '*') out[reel][row] = true; });
    }
    return out;
  }, [res, lineIdx]);
  const shownLines = res && !anim ? (lineIdx >= 0 ? [res.wins[lineIdx % res.wins.length]] : res.wins) : [];
  const pal = m.palette;

  const rules = (
    <div class="stack small">
      <p>3リール×3段・5ライン（横3本・斜め2本）固定。総ベット＝ライン賭け金×5。1ラインで最も高い役を1つだけ支払います（ライン賭け金×倍率）。プログレッシブジャックポットの対象外のかわりに、基本の還元率が高めです。</p>
      <p class="row" style={{ gap: 6, alignItems: 'center' }}><span class="cs-mini cs-blank-key"><ClassicSymbol s="X" /></span><span><b>空白</b>：絵柄のない止まり位置です（ハズレ）。リールには細い線と◇の印で表示します。</span></p>
      {m.wildMult > 1 && <p><b>ワイルド（WILD の星）</b>：空白以外のシンボルの代わりになり、代わりになった1枚ごとに配当が{m.wildMult}倍になります（2枚で{m.wildMult ** 2}倍）。3枚揃いは専用の役です。</p>}
      <table class="t"><thead><tr><th>役</th><th>並び</th><th class="num">倍率</th><th class="num">1ラインの確率</th></tr></thead><tbody>
        {m.rules.map((r, i) => (
          <tr>
            <td>{r.name}</td>
            <td><span class="row" style={{ gap: 2 }}>{r.p.map((p) => <span class="cs-mini">{p === '*' ? '何でも' : p === 'ANY' ? '空白以外' : p === 'ANYBAR' ? 'BAR' : p === 'ANYFRUIT' ? 'フルーツ' : <ClassicSymbol s={p} />}</span>)}</span></td>
            <td class="num">×{r.pay}</td>
            <td class="num">{stats.ruleP[i] > 0 ? `1/${Math.round(1 / stats.ruleP[i]).toLocaleString('ja-JP')}` : '—'}</td>
          </tr>
        ))}
      </tbody></table>
      <table class="t"><tbody>
        <tr><td>理論RTP（全組み合わせ {st.map((s) => s.length).join('×')} 通りの数え上げ）</td><td class="num"><b>{(stats.rtp * 100).toFixed(2)}%</b></td></tr>
        <tr><td>ハウスエッジ</td><td class="num">{((1 - stats.rtp) * 100).toFixed(2)}%</td></tr>
        <tr><td>当選頻度（1回転で1ライン以上）</td><td class="num">{(stats.hit * 100).toFixed(1)}%</td></tr>
        <tr><td>ボラティリティ（1回の払い戻し倍率の標準偏差）</td><td class="num">{m.volatility}（{stats.sd.toFixed(2)}）</td></tr>
        <tr><td>賭け金</td><td class="num">総ベット {yen(CLINE_BETS[0] * 5)}〜{yen(CLINE_BETS[CLINE_BETS.length - 1] * 5)}</td></tr>
      </tbody></table>
      <p class="sub">抽選はリールの停止位置を暗号論的乱数で決めるだけで、所持金・連勝・連敗・プレイ時間では変わりません。演出（回転・停止の順番・スキップ）は結果に影響しません。</p>
    </div>
  );

  return (
    <div class="stack">
      <CasinoToggles />
      <CasinoHeader title="CLASSIC SLOTS" sub={`${m.name}・${m.kind}・RTP ${(stats.rtp * 100).toFixed(2)}%・ボラティリティ ${m.volatility}`} rules={rules} />
      <div class="theme-tabs" role="tablist" aria-label="クラシックスロットの機種">
        {CLASSICS.map((x) => <button role="tab" aria-selected={x.id === m.id} class={cls('theme-tab', x.id === m.id && 'on')} disabled={busy} onClick={() => navigate(`/casino/classic/${x.id}`)}>{x.name}</button>)}
      </div>
      <div class={cls('classic-machine', m.id)} style={{ ['--cm-bg' as any]: pal.bg, ['--cm-panel' as any]: pal.panel, ['--cm-frame' as any]: pal.frame, ['--cm-accent' as any]: pal.accent, ['--cm-glow' as any]: pal.glow }}>
        <div class="cm-top">
          <div class="cm-name">{m.name}</div>
          <div class="cm-tag">{m.tagline}</div>
        </div>
        <div class="cm-window">
          <div class="cm-reels">
            {grid.map((w, i) => {
              const cells = anim ? anim[i] : w;
              return (
                <div class="cm-reel" aria-label={`リール${i + 1}：${w.map((x) => CSYM_NAME[x]).join('・')}`}>
                  <div class="cm-strip" ref={(el) => { reelEls.current[i] = el; }}>
                    {cells.map((s, k) => <div class={cls('cm-cell', !anim && k < 3 && winCells[i][k] && 'win')}><ClassicSymbol s={s} /></div>)}
                  </div>
                </div>
              );
            })}
          </div>
          <svg class="cm-lines" viewBox="0 0 300 300" preserveAspectRatio="none" aria-hidden="true">
            {shownLines.map((w) => <path d={LINE_PATH(CLINES[w.line])} />)}
          </svg>
          <div class="cm-payline-marks" aria-hidden="true">{[1, 0, 2].map((r) => <span style={{ top: `${(r + 0.5) * 33.333}%` }} />)}</div>
          {banner && (
            <div class={cls('cm-banner', `t${banner.tier}`, banner.label.startsWith('払い戻し') && 'muted')} role="status">
              <div class="lbl">{banner.label}</div>
              <div class="amt num">{yen(banner.amount)}</div>
            </div>
          )}
        </div>
        <div class="cm-info" aria-live="polite">
          {res && !anim ? (res.wins.length ? (lineIdx >= 0 ? `ライン${res.wins[lineIdx % res.wins.length].line + 1}：${m.rules[res.wins[lineIdx % res.wins.length].rule].name}　${yen(res.wins[lineIdx % res.wins.length].amount)}` : `${res.wins.length}ライン当選・合計 ${yen(res.payout)}`) : 'はずれ') : busy ? '回転中…' : `総ベット ${yen(totalBet)}（${yen(lineBet)}×5ライン）`}
        </div>
        <div class="cm-controls">
          <div class="cm-bet" role="group" aria-label="ライン賭け金">
            <button class="btn" aria-label="賭け金を下げる" onClick={() => stepBet(-1)} disabled={busy || lineBet <= CLINE_BETS[0]}><Minus /></button>
            <div class="cm-betv"><span class="tiny sub">ライン</span><b class="num">{yen(lineBet)}</b><span class="tiny sub">総 {yen(totalBet)}</span></div>
            <button class="btn" aria-label="賭け金を上げる" onClick={() => stepBet(1)} disabled={busy || lineBet >= CLINE_BETS[CLINE_BETS.length - 1] || (CLINE_BETS[CLINE_BETS.indexOf(lineBet) + 1] ?? 0) * 5 > game.s.cash}><Plus /></button>
          </div>
          {busy && !settings.value.skipAnimations
            ? <button class="btn lg cm-spin" onClick={skip} aria-label="すぐ止める"><FastForward />ストップ</button>
            : <button class="btn gold lg cm-spin" onClick={spin} disabled={busy || totalBet > game.s.cash}>SPIN</button>}
        </div>
      </div>
      <GameHistory game={`classic:${m.name}`} />
    </div>
  );
}
