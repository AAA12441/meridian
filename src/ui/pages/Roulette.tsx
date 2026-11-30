import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BarChart3, Divide, Eraser, FastForward, Hand, ListChecks, Repeat, Scale, Undo2, X as Times } from 'lucide-preact';
import {
  ANNOUNCED, BET_INFO, betKey, betLabel, colorOf, expandAnnounced, expandFinal, expandNeighbors, findBet, isValidBet, payoutFor, spin, wins,
  type Announced, type InsideKind, type RouletteBet,
} from '../../casino/roulette';
import { game, rev, settings, toast } from '../store';
import { CasinoHeader } from '../components/casino';
import { Wheel, type WheelHandle } from '../components/roulette/Wheel';
import { BetTable, svgHit } from '../components/roulette/Table';
import { Racetrack } from '../components/roulette/Racetrack';
import { ChipButton, ChipShape, RL_CHIPS } from '../components/roulette/Chips';
import { BetList, PnlPanel, PreviewPanel, StatsPanel, type PreviewData } from '../components/roulette/Panels';
import type { Spot } from '../components/roulette/geometry';
import { cls, signedYen, yen } from '../format';
import { sfx } from '../sfx';
import { play as playSfx } from '../../audio/sounds';
import '../../styles/roulette.css';

// ページを移動しても未確定のベットを保持（引き落としはスピン時なので資金は動かない）
let draft: RouletteBet[] = [];
let lastRound: RouletteBet[] = [];
const SESSION = Math.random().toString(36).slice(2, 10);

const sum = (bs: RouletteBet[]) => bs.reduce((a, b) => a + b.amount, 0);
function merge(base: RouletteBet[], add: RouletteBet[]): RouletteBet[] {
  const out = base.map((b) => ({ ...b }));
  for (const b of add) {
    const k = betKey(b);
    const ex = out.find((x) => betKey(x) === k);
    if (ex) ex.amount += b.amount; else out.push({ ...b, numbers: [...b.numbers].sort((x, y) => x - y) });
  }
  return out;
}

type Tab = 'table' | 'track' | 'pick';
type Armed = { key: string; bets: RouletteBet[] } | null;
const PICK_KINDS: InsideKind[] = ['straight', 'split', 'street', 'trio', 'corner', 'firstfour', 'sixline'];

export function Roulette() {
  rev.value;
  const wheel = useRef<WheelHandle>(null);
  const tableRef = useRef<SVGSVGElement>(null);
  const mounted = useRef(true);
  const pending = useRef<null | { id: number; n: number; total: number; payout: number; bets: RouletteBet[] }>(null);
  const coarse = useMemo(() => { try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; } }, []);

  const [bets, setBetsRaw] = useState<RouletteBet[]>(draft);
  const [undo, setUndo] = useState<RouletteBet[][]>([]);
  const [chip, setChip] = useState(1000);
  const [custom, setCustom] = useState('');
  const [tab, setTab] = useState<Tab>('table');
  const [zoom, setZoom] = useState(1);
  const [confirmTap, setConfirmTap] = useState(coarse);
  const [hover, setHover] = useState<Spot | null>(null);
  const [trackHover, setTrackHover] = useState<{ n?: number; a?: Announced; f?: number } | null>(null);
  const [armed, setArmed] = useState<Armed>(null);
  const [nbK, setNbK] = useState(2);
  const [pickKind, setPickKind] = useState<InsideKind>('split');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ n: number; payout: number; total: number } | null>(null);
  const [settle, setSettle] = useState<Set<string> | null>(null);
  const [drag, setDrag] = useState<{ v: number; x: number; y: number } | null>(null);
  const [cam, setCam] = useState(false);
  const wheelBox = useRef<HTMLDivElement>(null);
  const camTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(camTimer.current), []);

  const setBets = (b: RouletteBet[]) => { draft = b; setBetsRaw(b); };
  const total = sum(bets);
  const cash = game.s.cash;

  // 画面を離れたら保留中の払い戻しを即時に確定
  useEffect(() => () => { mounted.current = false; if (pending.current) finalize(true); }, []);

  const finalize = (silent = false) => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    game.casinoResolve(p.id);
    game.s.rouletteHistory.unshift(p.n);
    if (game.s.rouletteHistory.length > 60) game.s.rouletteHistory.length = 60;
    game.s.rouletteRounds.unshift({ n: p.n, bet: p.total, payout: p.payout, session: SESSION, day: game.day });
    if (game.s.rouletteRounds.length > 1000) game.s.rouletteRounds.length = 1000;
    lastRound = p.bets;
    if (silent || !mounted.current) { draft = []; return; }
    setSpinning(false);
    setResult({ n: p.n, payout: p.payout, total: p.total });
    const net = p.payout - p.total;
    if (net > 0) sfx.play(net >= p.total * 10 ? 'bigwin' : 'win'); else if (p.payout > 0) playSfx('cs.return'); else sfx.play('lose');
    const won = new Set(p.bets.filter((b) => wins(b, p.n)).map(betKey));
    const fast = settings.value.skipAnimations;
    setSettle(won);
    window.clearTimeout(camTimer.current);
    camTimer.current = window.setTimeout(() => { if (mounted.current) setCam(false); }, fast ? 200 : 1400);
    setTimeout(() => { if (mounted.current) { setSettle(null); setBets([]); setUndo([]); } }, fast ? 300 : 1900);
  };

  // ===== ベット操作 =====
  const addBets = (add: RouletteBet[]) => {
    if (spinning || pending.current) return false;
    if (!add.length || add.some((b) => !(b.amount > 0) || !isValidBet(b))) { sfx.play('error'); return false; }
    const need = sum(add);
    const base = settle ? [] : bets;
    if (sum(base) + need > cash) { sfx.play('error'); toast(`現金が足りません（あと${yen(sum(base) + need - cash)}必要）`, 'neg'); return false; }
    sfx.play('chip');
    setUndo([...undo, base]);
    setBets(merge(base, add));
    setSettle(null);
    setResult(null);
    return true;
  };
  const placeSpot = (s: Spot, amount = chip) => addBets([{ kind: s.kind, numbers: s.numbers, amount }]);
  const removeKey = (k: string) => {
    if (spinning) return;
    if (!bets.some((b) => betKey(b) === k)) return;
    setUndo([...undo, bets]); setBets(bets.filter((b) => betKey(b) !== k)); sfx.play('click');
  };
  const setAmount = (k: string, v: number) => {
    if (spinning) return;
    if (!(v > 0)) { removeKey(k); return; }
    const next = bets.map((b) => (betKey(b) === k ? { ...b, amount: v } : b));
    if (sum(next) > cash) { toast('現金を超えるベットはできません', 'neg'); setBetsRaw([...bets]); return; }
    setUndo([...undo, bets]); setBets(next);
  };
  const doUndo = () => { if (spinning || !undo.length) return; setBets(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); sfx.play('click'); };
  const clearAll = () => { if (spinning || !bets.length) return; setUndo([...undo, bets]); setBets([]); sfx.play('click'); };
  const rebet = () => {
    if (spinning || !lastRound.length) return;
    if (sum(lastRound) > cash) { toast('前回と同じベットをするには現金が足りません', 'neg'); return; }
    setUndo([...undo, bets]); setBets(lastRound.map((b) => ({ ...b }))); setResult(null); setSettle(null); sfx.play('chip');
  };
  const scale = (f: number) => {
    if (spinning || !bets.length) return;
    const next = bets.map((b) => ({ ...b, amount: Math.floor((b.amount * f) / 100) * 100 })).filter((b) => b.amount > 0);
    if (sum(next) > cash) { toast(`2倍にするには現金が${yen(sum(next) - cash)}不足しています`, 'neg'); return; }
    setUndo([...undo, bets]); setBets(next); sfx.play('chip');
  };

  // ===== テーブルのタップ／クリック =====
  const spotBets = (s: Spot, amount = chip): RouletteBet[] => [{ kind: s.kind, numbers: [...s.numbers], amount }];
  const tapPlace = (key: string, list: RouletteBet[], pointerType: string) => {
    const needConfirm = confirmTap && pointerType !== 'mouse';
    if (needConfirm && armed?.key !== key) { setArmed({ key, bets: list }); sfx.play('click'); return; }
    setArmed(null);
    addBets(list);
  };
  const onTableTap = (s: Spot, pointerType: string) => {
    if (tab === 'pick') {
      if (s.kind !== 'straight') return;
      const n = s.numbers[0];
      const next = new Set(picked);
      if (next.has(n)) next.delete(n); else next.add(n);
      setPicked(next); sfx.play('click');
      return;
    }
    tapPlace(betKey(s), spotBets(s), pointerType);
  };
  const onTableRemove = (s: Spot) => removeKey(betKey(s));

  // ===== ドラッグ＆ドロップ =====
  const startDrag = (e: PointerEvent, v: number) => {
    if (spinning) return;
    const x0 = e.clientX, y0 = e.clientY;
    let active = false;
    let over: Spot | null = null;
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) active = true;
      if (!active) return;
      ev.preventDefault();
      setDrag({ v, x: ev.clientX, y: ev.clientY });
      over = tableRef.current ? svgHit(tableRef.current, ev.clientX, ev.clientY) : null;
      setHover(over);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (active) {
        setDrag(null); setHover(null);
        if (over && tab !== 'pick') { setChip(v); placeSpot(over, v); }
      }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // ===== スピン =====
  const doSpin = () => {
    if (spinning || pending.current || total <= 0) return;
    if (!game.guard('roulette', 400)) return;
    const list = bets.map((b) => ({ ...b, numbers: [...b.numbers] }));
    if (sum(list) > game.s.cash) { toast('現金が足りません', 'neg'); return; }
    if (!game.casinoDebit(sum(list))) { sfx.play('error'); toast('現金が足りません', 'neg'); return; }
    const n = spin(game.casinoRng);
    const payout = payoutFor(list, n);
    const straightHit = list.some((b) => b.kind === 'straight' && wins(b, n));
    const detail = `出目 ${n}（${colorOf(n) === 'red' ? '赤' : colorOf(n) === 'black' ? '黒' : '緑'}）／${list.length}件のベット${straightHit ? '／ストレート的中' : ''}`;
    pending.current = { id: game.casinoPending('roulette', sum(list), payout, detail), n, total: sum(list), payout, bets: list };
    setSpinning(true); setResult(null); setArmed(null); setHover(null); setSettle(null);
    sfx.play('spin');
    const s = settings.value;
    // カメラをホイールへ：画面をホイールまで戻してからズームイン
    window.clearTimeout(camTimer.current);
    try { wheelBox.current?.scrollIntoView({ behavior: s.reduceMotion || s.skipAnimations ? 'auto' : 'smooth', block: 'center' }); } catch { /* noop */ }
    if (!s.skipAnimations) setCam(true);
    const dur = s.skipAnimations ? 1 : s.reduceMotion ? 1800 : 5800;
    if (wheel.current) wheel.current.run(n, dur, () => finalize());
    else finalize();
  };

  // ===== プレビュー =====
  const unit = chip;
  let preview: PreviewData | null = null;
  if (armed) {
    preview = { title: armed.bets.length === 1 ? betLabel(armed.bets[0]) : `${armed.bets.length}件のベット`, bets: armed.bets, existing: armed.bets.length === 1 ? bets.find((b) => betKey(b) === armed.key)?.amount ?? 0 : undefined };
  } else if (hover) {
    preview = { title: betLabel(hover), bets: spotBets(hover), existing: bets.find((b) => betKey(b) === betKey(hover))?.amount ?? 0 };
  } else if (trackHover?.n !== undefined) {
    const list = expandNeighbors(trackHover.n, nbK, unit);
    preview = nbK === 0 ? { title: `ストレート ${trackHover.n}`, bets: list, existing: bets.find((b) => b.kind === 'straight' && b.numbers[0] === trackHover.n)?.amount ?? 0 } : { title: `ネイバー ${trackHover.n}（ホイール上で左右${nbK}個）`, bets: list };
  } else if (trackHover?.a) {
    preview = { title: ANNOUNCED[trackHover.a].name, bets: expandAnnounced(trackHover.a, unit), note: `${ANNOUNCED[trackHover.a].sub}。` };
  } else if (trackHover?.f !== undefined) {
    preview = { title: `ファイナル ${trackHover.f}`, bets: expandFinal(trackHover.f, unit), note: `末尾が${trackHover.f}の数字にストレート。` };
  }
  const highlight = new Set<number>(preview ? preview.bets.flatMap((b) => b.numbers) : []);
  if (settle && result) for (const b of bets) if (settle.has(betKey(b))) b.numbers.forEach((x) => highlight.add(x));

  const pickBet = findBet(pickKind, [...picked]);
  const pickHint: Record<InsideKind, string> = {
    straight: '数字を1つ選択', split: '隣り合う2つの数字（0と1/2/3も可）', street: '同じ縦列の3数字（例：1・2・3）', trio: '0・1・2 または 0・2・3',
    corner: '正方形に並ぶ4数字', firstfour: '0・1・2・3', sixline: '隣り合う2列の6数字',
  };

  const net = result ? result.payout - result.total : 0;
  const rules = (
    <div class="stack small">
      <p>0〜36の37ポケットを持つヨーロピアンルーレットです。抽選は暗号論的乱数で行い、過去の勝敗・所持金・賭け金・プレイ回数による操作は一切ありません。配当は純利益の倍率で、当選時は賭け金も返却されます。</p>
      <table class="t"><thead><tr><th>ベット</th><th>置く位置</th><th class="num">数字</th><th class="num">配当</th><th class="num">当選確率</th></tr></thead><tbody>
        {([['straight', '数字の中央'], ['split', '2数字の境界線（0との境界も可）'], ['street', '列の下端'], ['trio', '0と1・2／2・3の交点'], ['corner', '4数字の交差点'], ['firstfour', '0と1の下端の角'], ['sixline', '2列の下端の交点'],
          ['dozen', '1st/2nd/3rd 12'], ['column', '右端の2:1'], ['red', '赤・黒'], ['odd', '奇数・偶数'], ['low', '1-18・19-36']] as [keyof typeof BET_INFO, string][]).map(([k, w]) => (
          <tr><td>{k === 'red' ? '赤・黒' : k === 'odd' ? '奇数・偶数' : k === 'low' ? 'ロー・ハイ' : BET_INFO[k].name}</td><td class="sub">{w}</td><td class="num">{BET_INFO[k].size}</td><td class="num">{BET_INFO[k].odds}倍</td><td class="num">{((BET_INFO[k].size / 37) * 100).toFixed(2)}%</td></tr>
        ))}
      </tbody></table>
      <p>どのベットも理論上の還元率（RTP）は 36/37 ＝ <b class="num">97.30%</b>（ハウスエッジ2.70%）です。0は赤黒・奇数偶数・ハイローの対象外です。</p>
      <p>レーストラックはホイール上の並びに基づくコールベットです。ネイバーはホイール上で隣り合う数字で、テーブル上の隣とは異なります。複合ベットはすべて通常ベットに展開して置かれます。</p>
      <p>操作：チップを選んでクリック／タップ、またはチップをテーブルへドラッグ。右クリックでその位置のベットを取り消し。スマホでは「タップで確認」をオンにすると、1回目のタップで内容を確認し、2回目で配置します。</p>
    </div>
  );

  return (
    <div class={cls('stack rl-page', cam && 'cam-on')}>
      <div class={cls('rl-cam-dim', cam && 'on')} aria-hidden="true" />
      <CasinoHeader title="EUROPEAN ROULETTE" sub="シングルゼロ・全ベットRTP 97.30%" rules={rules}
        right={<div class="right"><div class="tiny sub">ベット合計</div><div class="num" style={{ fontSize: 18 }}>{yen(total)}</div></div>} />
      <div class="rl2">
        <div class="rl2-main casino">
          <div class="rl2-top">
            <div class={cls('rl2-wheel', cam && 'cam')} ref={wheelBox}>
              <div class="wheel-wrap"><Wheel ref={wheel} /></div>
              <div class="rl2-result" aria-live="polite">
                {spinning && <button class="btn sm" onClick={() => wheel.current?.finish()}><FastForward />演出をスキップ</button>}
                {result && !spinning && (
                  <div class="row" style={{ gap: 12 }}>
                    <span class="rl-hist"><span class={colorOf(result.n)} style={{ width: 46, height: 46, fontSize: 19 }}>{result.n}</span></span>
                    <div>
                      <div class="tiny sub">払い戻し {yen(result.payout)}／ベット {yen(result.total)}</div>
                      <div class={cls('num', net > 0 ? 'up' : net < 0 ? 'down' : '')} style={{ fontSize: 20 }}>
                        {net > 0 ? `${signedYen(net)} の勝ち` : net < 0 ? (result.payout > 0 ? `${signedYen(net)}（一部当選・全体では損失）` : `${signedYen(net)}`) : '±¥0（引き分け）'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div class="rl2-preview"><PreviewPanel data={preview} armed={!!armed} /></div>
          </div>

          <div class="rl2-tabs">
            <div class="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'table'} class={cls(tab === 'table' && 'on')} onClick={() => { setTab('table'); setArmed(null); }}>テーブル</button>
              <button role="tab" aria-selected={tab === 'track'} class={cls(tab === 'track' && 'on')} onClick={() => { setTab('track'); setArmed(null); }}>レーストラック</button>
              <button role="tab" aria-selected={tab === 'pick'} class={cls(tab === 'pick' && 'on')} onClick={() => { setTab('pick'); setArmed(null); }}>数字から選ぶ</button>
            </div>
            <div class="row wrap rl2-opts">
              {tab !== 'track' && (
                <div class="seg" role="group" aria-label="テーブルの拡大">
                  {[1, 1.5, 2].map((z) => <button class={cls(zoom === z && 'on')} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z}x</button>)}
                </div>
              )}
              <label class="row tiny sub" style={{ gap: 6 }}><input type="checkbox" checked={confirmTap} onChange={(e) => { setConfirmTap((e.target as HTMLInputElement).checked); setArmed(null); }} />タップで確認してから置く</label>
            </div>
          </div>

          {tab === 'track' ? (
            <div class="rl2-trackwrap">
              <Racetrack highlight={highlight} disabled={spinning}
                onHoverNumber={(n) => setTrackHover(n === null ? null : { n })} onHoverAnnounced={(a) => setTrackHover(a === null ? null : { a })}
                onNumber={(n, pt) => tapPlace(`nb:${n}:${nbK}`, expandNeighbors(n, nbK, unit), pt)}
                onAnnounced={(a, pt) => tapPlace(`an:${a}`, expandAnnounced(a, unit), pt)} />
              <div class="row wrap" style={{ gap: 12, marginTop: 8 }}>
                <div class="row" style={{ gap: 6 }}><span class="tiny sub">ネイバー（左右）</span>
                  <div class="seg">{[0, 1, 2, 3, 4].map((k) => <button class={cls(nbK === k && 'on')} aria-pressed={nbK === k} onClick={() => setNbK(k)}>{k === 0 ? '単体' : `±${k}`}</button>)}</div>
                </div>
                <div class="row wrap" style={{ gap: 4 }}><span class="tiny sub">ファイナル</span>
                  {Array.from({ length: 10 }, (_, d) => (
                    <button class="btn sm rl-final" disabled={spinning} onMouseEnter={() => setTrackHover({ f: d })} onMouseLeave={() => setTrackHover(null)}
                      onClick={(e) => tapPlace(`fn:${d}`, expandFinal(d, unit), (e as any).pointerType || (coarse ? 'touch' : 'mouse'))}>{d}</button>
                  ))}
                </div>
              </div>
              <p class="tiny mute" style={{ marginTop: 6 }}>数字をクリックするとホイール上の左右の数字を含めてストレートで賭けます。内側の帯はコールベット（1枚 {yen(unit)} 単位）。</p>
            </div>
          ) : (
            <div class={cls('rl2-tablewrap', zoom > 1 && 'zoomed')}>
              <BetTable ref={tableRef} bets={bets} hover={tab === 'pick' ? null : hover} armed={armed ? armedSpot(armed) : null}
                highlight={tab === 'pick' ? new Set() : highlight} picked={tab === 'pick' ? picked : new Set()} result={!spinning && result ? result.n : null} wonKeys={settle} zoom={zoom} disabled={spinning}
                onMove={setHover} onTap={onTableTap} onRemove={onTableRemove} />
            </div>
          )}

          {tab === 'pick' && (
            <div class="rl2-picker">
              <div class="chips">{PICK_KINDS.map((k) => <button class={cls('chip', pickKind === k && 'on')} aria-pressed={pickKind === k} onClick={() => { setPickKind(k); setPicked(new Set()); }}>{BET_INFO[k].name}</button>)}</div>
              <div class="row wrap between" style={{ marginTop: 8 }}>
                <span class="small">{pickHint[pickKind]}：<b class="mono">{[...picked].sort((a, b) => a - b).join('・') || '未選択'}</b> {pickBet ? <span class="tag pos">有効な組み合わせ</span> : picked.size ? <span class="tag neg">この組み合わせには賭けられません</span> : null}</span>
                <div class="row">
                  <button class="btn sm" onClick={() => setPicked(new Set())} disabled={!picked.size}>選び直す</button>
                  <button class="btn sm gold" disabled={!pickBet || spinning} onClick={() => { if (pickBet && addBets([{ ...pickBet, amount: chip }])) setPicked(new Set()); }}><ListChecks />{yen(chip)}をベット</button>
                </div>
              </div>
            </div>
          )}

          <div class="rl2-chips">
            <div class="rl-tray" role="group" aria-label="チップの額（ドラッグでテーブルに置けます）">
              {RL_CHIPS.map((v) => <ChipButton v={v} on={chip === v} disabled={v > cash || spinning} onPick={() => { setChip(v); sfx.play('chip'); }} onDragStart={(e) => startDrag(e, v)} />)}
              <div class="rl-custom">
                <input class="input num" inputMode="numeric" placeholder="カスタム" value={custom} aria-label="カスタム金額"
                  onInput={(e) => setCustom((e.target as HTMLInputElement).value.replace(/[^\d]/g, ''))} />
                <button class="btn sm" disabled={!(Number(custom) >= 100) || Number(custom) > cash} onClick={() => { setChip(Math.floor(Number(custom))); sfx.play('chip'); }}>使う</button>
              </div>
            </div>
            <div class="row wrap between rl2-actions">
              <div class="row wrap">
                <button class="btn sm" onClick={doUndo} disabled={spinning || !undo.length}><Undo2 />1つ戻す</button>
                <button class="btn sm" onClick={clearAll} disabled={spinning || !bets.length || !!settle}><Eraser />全ベット削除</button>
                <button class="btn sm" onClick={rebet} disabled={spinning || !lastRound.length || (bets.length > 0 && !settle)}><Repeat />前回と同じ</button>
                <button class="btn sm" onClick={() => scale(2)} disabled={spinning || !bets.length || !!settle}><Times size={13} />2倍</button>
                <button class="btn sm" onClick={() => scale(0.5)} disabled={spinning || !bets.length || !!settle}><Divide />半額</button>
              </div>
              <div class="row">
                <div class="right"><div class="tiny sub">選択中 {yen(chip)}／ベット合計</div><div class="num">{yen(total)}</div></div>
                <button class="btn gold lg" onClick={doSpin} disabled={spinning || total <= 0 || !!settle}>{spinning ? '回転中…' : 'スピン'}</button>
              </div>
            </div>
          </div>
        </div>

        <aside class="rl2-side">
          <section class="panel">
            <div class="panel-head"><h2><Hand />ベット内訳</h2><span class="tiny sub">{bets.length}件・{yen(total)}</span></div>
            <BetList bets={settle ? [] : bets} disabled={spinning || !!settle} onRemove={removeKey} onAmount={setAmount} />
          </section>
          <section class="panel">
            <div class="panel-head"><h2><Scale />出目ごとの損益</h2></div>
            <div class="panel-body"><PnlPanel bets={settle ? [] : bets} /></div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2><BarChart3 />統計と出目履歴</h2></div>
            <div class="panel-body"><StatsPanel rounds={game.s.rouletteRounds} count={game.s.rouletteRounds.length} session={SESSION} /></div>
          </section>
        </aside>
      </div>
      {drag && (
        <svg class="rl-ghost" style={{ left: drag.x - 22, top: drag.y - 22 }} viewBox="-18 -18 36 36" width="44" height="44" aria-hidden="true"><ChipShape v={drag.v} r={16} /></svg>
      )}
    </div>
  );
}

/** タップ確認中のテーブル上のスポット（キー文字列から復元） */
function armedSpot(a: NonNullable<Armed>): Spot | null {
  if (a.bets.length !== 1) return null;
  return { kind: a.bets[0].kind, numbers: a.bets[0].numbers };
}
