import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import { BarChart3, Check, Divide, Eraser, FastForward, Feather, Hand, ListChecks, Repeat, Scale, Undo2, X as Times } from 'lucide-preact';
import {
  ANNOUNCED, BET_INFO, betKey, betLabel, colorOf, expandAnnounced, expandFinal, expandNeighbors, findBet, isValidBet, payoutFor, spin, wins,
  type Announced, type InsideKind, type RouletteBet,
} from '../../casino/roulette';
import { game, rev, settings, toast } from '../store';
import { CasinoHeader, TableSelect, casinoBet, useTable } from '../components/casino';
import { TABLE_MAP, checkSpots } from '../../casino/tables';
import { haptic } from '../haptics';
import { CasinoToggles } from '../components/Jackpot';
import { Wheel, type WheelHandle, type WheelView, type SpinMode } from '../components/roulette/Wheel';
import { BetTable, svgHit } from '../components/roulette/Table';
import { Racetrack } from '../components/roulette/Racetrack';
import { ChipButton, ChipShape, RL_CHIPS } from '../components/roulette/Chips';
import { BetList, PnlPanel, PreviewPanel, StatsPanel, type PreviewData } from '../components/roulette/Panels';
import { candidatesAt, type Spot } from '../components/roulette/geometry';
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
type Armed = { key: string; bets: RouletteBet[]; alts?: Spot[] } | null;
/** 1回の流れ：受付 → 確定（引き落とし済み）→ 回転中 → 結果確定 → 配当処理完了 */
type Phase = 'open' | 'locked' | 'spinning' | 'result' | 'paid';
const PHASES: [Phase, string][] = [['open', 'ベット受付中'], ['locked', 'ベット確定'], ['spinning', '回転中'], ['result', '結果確定'], ['paid', '配当処理完了']];
const COLOR_JA = { red: '赤', black: '黒', green: '緑' } as const;
const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const savePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* noop */ } };
function useMedia(q: string) {
  const get = () => { try { return window.matchMedia(q).matches; } catch { return false; } };
  const [m, setM] = useState(get);
  useEffect(() => {
    let mq: MediaQueryList | null = null;
    try { mq = window.matchMedia(q); } catch { return; }
    const on = () => setM(mq!.matches);
    mq.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, [q]);
  return m;
}
const PICK_KINDS: InsideKind[] = ['straight', 'split', 'street', 'trio', 'corner', 'firstfour', 'sixline'];

export function Roulette() {
  // 軽量化（v12.4.8）：ゲームの時間が進むたびに画面全体（テーブル・レーストラック）を描き直さない。
  // 現金が変わったときだけ描き直す（ほかの表示は自分の操作で更新される）
  const cashSig = useComputed(() => { rev.value; return game.s.cash; });
  const wheel = useRef<WheelHandle>(null);
  const tableRef = useRef<SVGSVGElement>(null);
  const mounted = useRef(true);
  const pending = useRef<null | { id: number; n: number; total: number; payout: number; bets: RouletteBet[] }>(null);
  const coarse = useMemo(() => { try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; } }, []);

  const [bets, setBetsRaw] = useState<RouletteBet[]>(draft);
  const [undo, setUndo] = useState<RouletteBet[][]>([]);
  const [chip, setChip] = useState(1000);
  // v22：テーブル（一般・ハイリミット・VIP）の最低・最高賭け金
  const [table, setTableRaw] = useTable('roulette');
  useEffect(() => { setChip((c) => Math.min(table.max, Math.max(table.min, c))); }, [table.id]);
  const overLimit = (list: RouletteBet[]) => { const e = checkSpots(table, list.map((b) => b.amount)); if (e) { sfx.play('error'); haptic('error'); toast(e, 'neg'); } return !!e; };
  const [custom, setCustom] = useState('');
  const [tab, setTab] = useState<Tab>('table');
  const [zoom, setZoom] = useState(1);
  // v21：既定は1回のタップで置く（境界の近くをタップしたときだけ、置いたあとに「近くの候補」で置き直せる）
  const [confirmTap, setConfirmTap] = useState(() => pref('rl.confirm', '0') === '1');
  const [nearby, setNearby] = useState<{ key: string; alts: Spot[] } | null>(null);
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
  const [phase, setPhase] = useState<Phase>('open');
  // v12.4.9：盤は v12.2 より前の真上からの見た目に戻した（斜め視点は廃止）
  const view: WheelView = 'top';
  const [lite, setLite] = useState(() => pref('rl.lite', coarse && (navigator.hardwareConcurrency || 8) <= 4 ? '1' : '0') === '1');
  const narrow = useMedia('(max-width: 640px)');
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (mounted.current) fn(); }, ms)); };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const wheelBox = useRef<HTMLDivElement>(null);

  const setBets = (b: RouletteBet[]) => { draft = b; setBetsRaw(b); };
  const total = sum(bets);
  const cash = cashSig.value;

  // 画面を離れたら保留中の払い戻しを即時に確定
  useEffect(() => () => { mounted.current = false; if (pending.current) finalize(true); }, []);

  const finalize = (silent = false) => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    // 資金の確定は結果が出た時点で一度だけ（画面を離れても同じ処理）
    game.casinoResolve(p.id);
    game.s.rouletteHistory.unshift(p.n);
    if (game.s.rouletteHistory.length > 60) game.s.rouletteHistory.length = 60;
    game.s.rouletteRounds.unshift({ n: p.n, bet: p.total, payout: p.payout, session: SESSION, day: game.day });
    if (game.s.rouletteRounds.length > 1000) game.s.rouletteRounds.length = 1000;
    lastRound = p.bets;
    if (silent || !mounted.current) { draft = []; return; }
    const fast = settings.value.skipAnimations;
    setResult({ n: p.n, payout: p.payout, total: p.total });
    setPhase('result');
    // 結果を見せてから配当を表示（音は差し引きで判断：負けに勝ちの音は鳴らさない）
    later(() => {
      setPhase('paid');
      setSpinning(false);
      const net = p.payout - p.total;
      if (net > 0) { sfx.play(net >= p.total * 10 ? 'bigwin' : 'win'); haptic(net >= p.total * 10 ? 'big' : 'win'); } else if (p.payout > 0) playSfx('cs.return'); else sfx.play('lose');
      if (p.payout > 0) playSfx('cs.chips');
      setSettle(new Set(p.bets.filter((b) => wins(b, p.n)).map(betKey)));
      setCam(false);
      later(() => { setSettle(null); setBets([]); setUndo([]); setPhase('open'); }, fast ? 300 : 1900);
    }, fast ? 0 : 650);
  };

  // ===== ベット操作 =====
  const addBets = (add: RouletteBet[]) => {
    if (spinning || pending.current || phase === 'locked' || phase === 'result') return false;
    if (!add.length || add.some((b) => !(b.amount > 0) || !isValidBet(b))) { sfx.play('error'); return false; }
    const need = sum(add);
    const base = settle ? [] : bets;
    if (sum(base) + need > cash) { sfx.play('error'); toast(`現金が足りません（あと${yen(sum(base) + need - cash)}必要）`, 'neg'); return false; }
    const merged = merge(base, add);
    if (overLimit(merged)) return false;
    sfx.play('chip'); haptic('chip');
    setUndo([...undo, base]);
    setBets(merged);
    setSettle(null);
    setResult(null);
    setPhase('open');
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
    if (overLimit(next)) { setBetsRaw([...bets]); return; }
    setUndo([...undo, bets]); setBets(next);
  };
  const doUndo = () => { if (spinning || !undo.length) return; setNearby(null); setBets(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); sfx.play('click'); };
  const clearAll = () => { if (spinning || !bets.length) return; setNearby(null); setUndo([...undo, bets]); setBets([]); sfx.play('click'); };
  const rebet = () => {
    if (spinning || !lastRound.length) return;
    if (sum(lastRound) > cash) { toast('前回と同じベットをするには現金が足りません', 'neg'); return; }
    if (overLimit(lastRound)) return;
    setUndo([...undo, bets]); setBets(lastRound.map((b) => ({ ...b }))); setResult(null); setSettle(null); sfx.play('chip');
  };
  const scale = (f: number) => {
    if (spinning || !bets.length) return;
    const next = bets.map((b) => ({ ...b, amount: Math.floor((b.amount * f) / 100) * 100 })).filter((b) => b.amount > 0);
    if (sum(next) > cash) { toast(`2倍にするには現金が${yen(sum(next) - cash)}不足しています`, 'neg'); return; }
    if (overLimit(next)) return;
    setUndo([...undo, bets]); setBets(next); sfx.play('chip');
  };

  // ===== テーブルのタップ／クリック =====
  const spotBets = (s: Spot, amount = chip): RouletteBet[] => [{ kind: s.kind, numbers: [...s.numbers], amount }];
  const tapPlace = (key: string, list: RouletteBet[], pointerType: string, alts?: Spot[]) => {
    const needConfirm = confirmTap && pointerType !== 'mouse';
    if (needConfirm && armed?.key !== key) { setArmed({ key, bets: list, alts }); sfx.play('click'); return; }
    setArmed(null);
    addBets(list);
  };
  const armSpot = (s: Spot) => { setArmed({ key: betKey(s), bets: spotBets(s), alts: armed?.alts }); sfx.play('click'); };
  const onTableTap = (s: Spot, pointerType: string, at: { x: number; y: number }) => {
    if (tab === 'pick') {
      if (s.kind !== 'straight') return;
      const n = s.numbers[0];
      const next = new Set(picked);
      if (next.has(n)) next.delete(n); else next.add(n);
      setPicked(next); sfx.play('click');
      return;
    }
    // 境界の近くをタップしたときは、近くの別の対象も候補として出す（指で狙いにくい位置の選び直し）
    const alts = pointerType !== 'mouse' ? candidatesAt(at.x, at.y) : undefined;
    const many = alts && alts.length > 1 ? alts : undefined;
    if (!confirmTap || pointerType === 'mouse') {
      setArmed(null);
      if (addBets(spotBets(s)) && many) setNearby({ key: betKey(s), alts: many }); else setNearby(null);
      return;
    }
    tapPlace(betKey(s), spotBets(s), pointerType, many);
  };
  /** 直前に置いたチップを、近くの別の賭け方に置き直す（同じ額） */
  const replaceWith = (a: Spot) => {
    if (busy || !nearby || !undo.length) return;
    const prev = undo[undo.length - 1];
    const next = merge(prev, spotBets(a));
    if (sum(next) > cash) { toast('現金が足りません', 'neg'); return; }
    if (overLimit(next)) return;
    setBets(next); setNearby({ ...nearby, key: betKey(a) }); sfx.play('chip');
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
    if (spinning || pending.current || total <= 0 || phase === 'result') return;
    if (!game.guard('roulette', 400)) return;
    const list = bets.map((b) => ({ ...b, numbers: [...b.numbers] }));
    if (sum(list) > game.s.cash) { toast('現金が足りません', 'neg'); return; }
    if (overLimit(list)) return;
    if (!casinoBet(sum(list))) { return; }
    const n = spin(game.casinoRng);
    const payout = payoutFor(list, n);
    const straightHit = list.some((b) => b.kind === 'straight' && wins(b, n));
    const detail = `出目 ${n}（${colorOf(n) === 'red' ? '赤' : colorOf(n) === 'black' ? '黒' : '緑'}）／${list.length}件のベット${straightHit ? '／ストレート的中' : ''}`;
    pending.current = { id: game.casinoPending('roulette', sum(list), payout, detail), n, total: sum(list), payout, bets: list };
    setSpinning(true); setResult(null); setArmed(null); setHover(null); setSettle(null); setNearby(null);
    setPhase('locked');
    playSfx('cs.chips');
    const s = settings.value;
    const mode: SpinMode = s.skipAnimations ? 'instant' : s.reduceMotion ? 'reduced' : 'normal';
    // カメラをホイールへ：画面をホイールまで戻してから寄る
    try { wheelBox.current?.scrollIntoView({ behavior: mode === 'normal' ? 'smooth' : 'auto', block: 'center' }); } catch { /* noop */ }
    later(() => {
      setPhase('spinning');
      if (mode === 'normal') { setCam(true); sfx.play('spin'); }
      if (wheel.current) wheel.current.run(n, mode, () => finalize());
      else finalize();
    }, mode === 'instant' ? 0 : 380);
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

  const busy = spinning || phase === 'locked' || phase === 'result';
  const phaseIdx = PHASES.findIndex(([k]) => k === phase);
  const recent = game.s.rouletteHistory.slice(0, 14);
  const statusText = phase === 'open' ? (bets.length ? `${bets.length}件・合計 ${yen(total)}。スピンで確定します` : 'チップを選んでテーブルに置いてください')
    : phase === 'locked' ? `合計 ${yen(result ? result.total : total)} を引き落としました。変更はできません`
    : phase === 'spinning' ? 'ボールが止まるまでお待ちください'
    : phase === 'result' && result ? `出目 ${result.n}（${COLOR_JA[colorOf(result.n)]}）`
    : result ? `払い戻し ${yen(result.payout)} を受け取りました` : '';
  const armedOne = armed && armed.bets.length === 1 ? armed.bets[0] : null;
  const armedTotal = armed ? sum(armed.bets) : 0;

  return (
    <div class={cls('stack rl-page', cam && 'cam-on')}>
      <div class={cls('rl-cam-dim', cam && 'on')} aria-hidden="true" />
      <CasinoToggles />
      <CasinoHeader title="EUROPEAN ROULETTE" sub="シングルゼロ・全ベットRTP 97.30%" rules={rules}
        right={<div class="right"><div class="tiny sub">ベット合計</div><div class="num" style={{ fontSize: 18 }}>{yen(total)}</div></div>} />
      <div class="rl2">
        <div class="rl2-main casino">
          <div class="rl2-stage">
            <div class="rl2-wheelcol">
              <div class={cls('rl2-wheel', cam && 'cam')} ref={wheelBox}>
                <div class={cls('wheel-wrap', view)}><Wheel ref={wheel} view={view} lite={lite || !!settings.value.lowPower} /></div>
                <div class="rl-wheel-tools">
                  <button class={cls('btn sm', lite && 'on')} aria-pressed={lite} title="解像度を下げ、待機中は盤を止めて描画します" onClick={() => { setLite(!lite); savePref('rl.lite', lite ? '0' : '1'); }}><Feather />軽量表示{lite ? '：オン' : ''}</button>
                </div>
              </div>
              <ol class="rl-phase" aria-label="進行状況">
                {PHASES.map(([k, l], i) => <li class={cls(i < phaseIdx && 'done', i === phaseIdx && 'now')} aria-current={i === phaseIdx ? 'step' : undefined}>{l}</li>)}
              </ol>
              <div class="rl2-result" aria-live="polite">
                {result && phase !== 'locked' && phase !== 'spinning' ? (
                  <div class="rl-res">
                    <span class={cls('rl-res-n', colorOf(result.n))}>{result.n}</span>
                    <div class="rl-res-body">
                      <div class="rl-res-head">{COLOR_JA[colorOf(result.n)]}・{result.n === 0 ? '0' : `${result.n % 2 ? '奇数' : '偶数'}・${result.n <= 18 ? 'ロー' : 'ハイ'}`}</div>
                      {phase === 'result' ? <div class="small sub">配当を計算しています…</div> : (
                        <>
                          <dl class="rl-dl rl-res-dl">
                            <div><dt>ベット</dt><dd>{yen(result.total)}</dd></div>
                            <div><dt>払い戻し</dt><dd>{yen(result.payout)}</dd></div>
                            <div><dt>差し引き</dt><dd class={net > 0 ? 'up' : net < 0 ? 'down' : ''}>{signedYen(net)}</dd></div>
                            <div><dt>残高</dt><dd>{yen(cash)}</dd></div>
                          </dl>
                          <div class={cls('small', net > 0 ? 'up' : net < 0 ? 'down' : 'sub')}>
                            {net > 0 ? '勝ち' : net < 0 ? (result.payout > 0 ? '一部のベットが当選しましたが、全体では損失です' : '外れ') : '引き分け（賭け金と同額の払い戻し）'}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div class="rl-status">
                    <span class="small">{statusText}</span>
                    {spinning && phase === 'spinning' && <button class="btn sm" onClick={() => wheel.current?.finish()}><FastForward />演出をスキップ</button>}
                  </div>
                )}
              </div>
              {recent.length > 0 && (
                <div class="rl-recent" aria-label="直近の出目（左が新しい）">
                  <span class="tiny sub">直近</span>
                  <div class="rl-hist">{recent.map((n, i) => <span class={cls(colorOf(n), i === 0 && 'latest')}>{n}</span>)}</div>
                </div>
              )}
            </div>

            <div class="rl2-tablecol">
              <div class="rl2-tabs">
                <div class="tabs" role="tablist">
                  <button role="tab" aria-selected={tab === 'table'} class={cls(tab === 'table' && 'on')} onClick={() => { setTab('table'); setArmed(null); }}>テーブル</button>
                  <button role="tab" aria-selected={tab === 'track'} class={cls(tab === 'track' && 'on')} onClick={() => { setTab('track'); setArmed(null); }}>レーストラック</button>
                  <button role="tab" aria-selected={tab === 'pick'} class={cls(tab === 'pick' && 'on')} onClick={() => { setTab('pick'); setArmed(null); }}>数字から選ぶ</button>
                </div>
                <div class="row wrap rl2-opts">
                  {tab !== 'track' && (
                    <div class="seg" role="group" aria-label="ベット盤の大きさ">
                      {[1, 1.5, 2].map((z) => <button class={cls(zoom === z && 'on')} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 1 ? '画面幅' : `${z}倍`}</button>)}
                    </div>
                  )}
                  <label class="row tiny sub" style={{ gap: 6 }}><input type="checkbox" checked={confirmTap} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; setConfirmTap(v); savePref('rl.confirm', v ? '1' : '0'); setArmed(null); setNearby(null); }} />毎回確認してから置く</label>
                </div>
              </div>

              {tab === 'track' ? (
                <div class="rl2-trackwrap">
                  <Racetrack highlight={highlight} disabled={busy}
                    onHoverNumber={(n) => setTrackHover(n === null ? null : { n })} onHoverAnnounced={(a) => setTrackHover(a === null ? null : { a })}
                    onNumber={(n, pt) => tapPlace(`nb:${n}:${nbK}`, expandNeighbors(n, nbK, unit), pt)}
                    onAnnounced={(a, pt) => tapPlace(`an:${a}`, expandAnnounced(a, unit), pt)} />
                  <div class="row wrap" style={{ gap: 12, marginTop: 8 }}>
                    <div class="row" style={{ gap: 6 }}><span class="tiny sub">ネイバー（左右）</span>
                      <div class="seg">{[0, 1, 2, 3, 4].map((k) => <button class={cls(nbK === k && 'on')} aria-pressed={nbK === k} onClick={() => setNbK(k)}>{k === 0 ? '単体' : `±${k}`}</button>)}</div>
                    </div>
                    <div class="row wrap" style={{ gap: 4 }}><span class="tiny sub">ファイナル</span>
                      {Array.from({ length: 10 }, (_, d) => (
                        <button class="btn sm rl-final" disabled={busy} onMouseEnter={() => setTrackHover({ f: d })} onMouseLeave={() => setTrackHover(null)}
                          onClick={(e) => tapPlace(`fn:${d}`, expandFinal(d, unit), (e as any).pointerType || (coarse ? 'touch' : 'mouse'))}>{d}</button>
                      ))}
                    </div>
                  </div>
                  <p class="tiny mute" style={{ marginTop: 6 }}>数字をクリックするとホイール上の左右の数字を含めてストレートで賭けます。内側の帯はコールベット（1枚 {yen(unit)} 単位）。</p>
                </div>
              ) : (
                <div class={cls('rl2-tablewrap', zoom > 1 && 'zoomed')}>
                  <BetTable ref={tableRef} bets={bets} hover={tab === 'pick' ? null : hover} armed={armed ? armedSpot(armed) : null}
                    highlight={tab === 'pick' ? new Set() : highlight} picked={tab === 'pick' ? picked : new Set()} result={!spinning && result ? result.n : null} wonKeys={settle} zoom={zoom} vertical={false} chipR={narrow && zoom === 1 ? 24 : 16} disabled={busy}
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
                      <button class="btn sm gold" disabled={!pickBet || busy} onClick={() => { if (pickBet && addBets([{ ...pickBet, amount: chip }])) setPicked(new Set()); }}><ListChecks />{yen(chip)}をベット</button>
                    </div>
                  </div>
                </div>
              )}

              <div class="rl2-chips">
                {armed && (
                  <div class="rl-armedbar" aria-live="polite">
                    <div class="row between wrap" style={{ gap: 8 }}>
                      <div class="small">
                        <b>{armed.bets.length === 1 ? betLabel(armed.bets[0]) : `${armed.bets.length}件のベット`}</b>
                        <span class="sub">　{armedOne ? `${BET_INFO[armedOne.kind].odds}倍・確率 ${((armedOne.numbers.length / 37) * 100).toFixed(2)}%・当選時の純利益 ${signedYen(armedOne.amount * BET_INFO[armedOne.kind].odds)}` : `合計 ${yen(armedTotal)}`}</span>
                      </div>
                      <div class="row" style={{ gap: 6 }}>
                        <button class="btn sm" onClick={() => setArmed(null)}>やめる</button>
                        <button class="btn sm gold" disabled={busy} onClick={() => { const b = armed.bets; setArmed(null); addBets(b); }}><Check />{yen(armedTotal)}を置く</button>
                      </div>
                    </div>
                    {armed.alts && armed.alts.length > 1 && (
                      <div class="rl-alts" role="group" aria-label="近くの候補">
                        <span class="tiny sub">近くの候補</span>
                        {armed.alts.map((a) => <button class={cls('chip', betKey(a) === armed.key && 'on')} aria-pressed={betKey(a) === armed.key} onClick={() => armSpot(a)}>{betLabel(a)}</button>)}
                      </div>
                    )}
                  </div>
                )}
                {nearby && !armed && !busy && (
                  <div class="rl-alts rl-nearby" role="group" aria-label="近くの候補（置き直す）">
                    <span class="tiny sub">置き直す：</span>
                    {nearby.alts.slice(0, 5).map((a) => <button class={cls('chip', betKey(a) === nearby.key && 'on')} aria-pressed={betKey(a) === nearby.key} onClick={() => replaceWith(a)}>{betLabel(a)}</button>)}
                    <button class="chip" onClick={() => setNearby(null)}>このまま</button>
                  </div>
                )}
                <TableSelect table={table} onChange={(x) => { if (bets.length) { toast('テーブルを変えるときは、置いたチップを先に片付けてください', 'neu'); return; } setTableRaw(x); setChip((c) => Math.min(TABLE_MAP[x].max, Math.max(TABLE_MAP[x].min, c))); }} disabled={busy} />
                <div class="rl-tray" role="group" aria-label="チップの額（ドラッグでテーブルに置けます）">
                  {RL_CHIPS.filter((v) => v >= table.min && v <= table.max).map((v) => <ChipButton v={v} on={chip === v} disabled={v > cash || busy} onPick={() => { setChip(v); sfx.play('chip'); }} onDragStart={(e) => startDrag(e, v)} />)}
                  <div class="rl-custom">
                    <input class="input num" inputMode="numeric" placeholder="カスタム" value={custom} aria-label="カスタム金額"
                      onInput={(e) => setCustom((e.target as HTMLInputElement).value.replace(/[^\d]/g, ''))} />
                    <button class="btn sm" disabled={!(Number(custom) >= 100) || Number(custom) > cash} onClick={() => { setChip(Math.floor(Number(custom))); sfx.play('chip'); }}>使う</button>
                  </div>
                </div>
                <div class="row wrap between rl2-actions">
                  <div class="row wrap rl2-ops">
                    <button class="btn sm" aria-label="1つ戻す" onClick={doUndo} disabled={busy || !undo.length}><Undo2 /><span class="lbl">1つ戻す</span></button>
                    <button class="btn sm" aria-label="全ベット削除" onClick={clearAll} disabled={busy || !bets.length || !!settle}><Eraser /><span class="lbl">全削除</span></button>
                    <button class="btn sm" aria-label="前回と同じベット" onClick={rebet} disabled={busy || !lastRound.length || (bets.length > 0 && !settle)}><Repeat /><span class="lbl">前回と同じ</span></button>
                    <button class="btn sm" aria-label="2倍" onClick={() => scale(2)} disabled={busy || !bets.length || !!settle}><Times size={13} /><span class="lbl">2倍</span></button>
                    <button class="btn sm" aria-label="半額" onClick={() => scale(0.5)} disabled={busy || !bets.length || !!settle}><Divide /><span class="lbl">半額</span></button>
                  </div>
                  <div class="row rl2-go">
                    <div class="right"><div class="tiny sub">チップ {yen(chip)}／合計</div><div class="num rl-total">{yen(total)}</div></div>
                    <button class="btn gold lg rl-spin" onClick={doSpin} disabled={busy || total <= 0 || !!settle}>{busy ? '回転中…' : 'スピン'}</button>
                  </div>
                </div>
              </div>
            </div>
            <div class="rl2-preview"><PreviewPanel data={preview} armed={!!armed} /></div>
          </div>
        </div>

        <aside class="rl2-side">
          <section class="panel">
            <div class="panel-head"><h2><Hand />ベット内訳</h2><span class="tiny sub">{bets.length}件・{yen(total)}</span></div>
            <BetList bets={settle ? [] : bets} disabled={busy || !!settle} onRemove={removeKey} onAmount={setAmount} />
          </section>
          <section class="panel">
            <div class="panel-head"><h2><BarChart3 />統計と出目履歴</h2></div>
            <div class="panel-body"><StatsPanel rounds={game.s.rouletteRounds} count={game.s.rouletteRounds.length} session={SESSION} /></div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2><Scale />出目ごとの損益</h2></div>
            <div class="panel-body"><PnlPanel bets={settle ? [] : bets} /></div>
          </section>
        </aside>
      </div>
      {drag && (
        <svg class="rl-ghost" style={{ left: drag.x - 23, top: drag.y - 23 }} viewBox="-19 -19 38 40" width="46" height="48" aria-hidden="true"><ChipShape v={drag.v} r={16} /></svg>
      )}
    </div>
  );
}

/** タップ確認中のテーブル上のスポット（キー文字列から復元） */
function armedSpot(a: NonNullable<Armed>): Spot | null {
  if (a.bets.length !== 1) return null;
  return { kind: a.bets[0].kind, numbers: a.bets[0].numbers };
}
