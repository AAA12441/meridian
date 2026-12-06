import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type SeriesMarker, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { EPOCH, TICKS_PER_DAY } from '../../engine/data';
import type { Candle } from '../../engine/types';
import { cls, px, short } from '../format';

const C = { up: '#1ec98f', down: '#f04a5d', grid: 'rgba(31,42,58,0.55)', text: '#8a9ab2', gold: '#d1a954', blue: '#5b8def', violet: '#a77bff', line: '#1f2a3a', line2: '#2a374b', label: '#1c2636', main: '#ffffff' };
/** テーマ（ライト・ダーク）の色をグラフに読み込む。グラフを作るたびに、置かれた場所の色を使う（カジノなどの暗い画面にも合う） */
function refreshColors(el?: Element) {
  try {
    const cs = getComputedStyle(el ?? document.documentElement);
    const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    C.up = v('--up', C.up); C.down = v('--down', C.down); C.text = v('--sub', C.text); C.gold = v('--gold', C.gold); C.blue = v('--blue', C.blue);
    C.line = v('--line', C.line); C.line2 = v('--line-2', C.line2); C.label = v('--panel-3', C.label); C.main = v('--text', C.main);
    C.grid = C.line;
  } catch { /* 色を読めなくても既定の色で描く */ }
}

function timeLabel(t: number, intraday: boolean) {
  const sec = t - EPOCH;
  const day = Math.floor(sec / 86400);
  const y = Math.floor(day / 240) + 1;
  const d = (((day % 240) + 240) % 240) + 1;
  if (intraday) {
    const tickInDay = Math.round((sec - day * 86400) / (86400 / TICKS_PER_DAY));
    return `${d}日 ${9 + tickInDay}:00`;
  }
  return day < 0 ? `前${-day}日` : `${y}年${d}日`;
}

/** 指で操作する端末か（スマホ・タブレット） */
export const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * 指で操作する端末では、グラフの上の縦の動きを画面のスクロールに渡す（v12.4.7）。
 * 以前は右の数値（価格軸）を縦になぞると縦軸の拡大縮小になり、画面が下にスクロールしなかった。
 * 横のドラッグ（期間の移動）と2本指の拡大縮小はそのまま。縦軸の調整はグラフ右上のボタン（ScaleControls）で行う
 */
function touchOptions() {
  if (!isTouch()) return {};
  return {
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { axisPressedMouseMove: { time: true, price: false }, axisDoubleClickReset: { time: true, price: true }, mouseWheel: true, pinch: true },
  };
}

/** 縦軸の調整（指で操作する端末向け）：拡大・縮小・自動に戻す */
export function ScaleControls({ chart, scaleId = 'right' }: { chart: () => IChartApi | null | undefined; scaleId?: string }) {
  const [manual, setManual] = useState(false);
  if (!isTouch()) return null;
  const zoom = (f: number) => {
    const c = chart();
    if (!c) return;
    const ps = c.priceScale(scaleId);
    const r = ps.getVisibleRange();
    if (!r) return;
    const mid = (r.from + r.to) / 2, half = ((r.to - r.from) / 2) * f;
    ps.setAutoScale(false);
    ps.setVisibleRange({ from: mid - half, to: mid + half });
    setManual(true);
  };
  const auto = () => { const c = chart(); if (!c) return; c.priceScale(scaleId).setAutoScale(true); setManual(false); };
  return (
    <div class="chart-scale" role="group" aria-label="縦軸の調整">
      <button onClick={() => zoom(0.8)} aria-label="縦軸を拡大">＋</button>
      <button onClick={() => zoom(1.25)} aria-label="縦軸を縮小">−</button>
      <button class={cls(manual && 'on')} onClick={auto} aria-label="縦軸を自動に戻す" disabled={!manual}>自動</button>
    </div>
  );
}

function baseOptions(el: HTMLElement, intraday: boolean) {
  refreshColors(el);
  return {
    ...touchOptions(),
    width: el.clientWidth, height: el.clientHeight,
    layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: C.text, fontFamily: 'JetBrains Mono, monospace', fontSize: 11, panes: { separatorColor: C.line, separatorHoverColor: C.line2 } },
    grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
    crosshair: { mode: CrosshairMode.Normal, vertLine: { color: C.text, labelBackgroundColor: C.label }, horzLine: { color: C.text, labelBackgroundColor: C.label } },
    rightPriceScale: { borderColor: C.line },
    timeScale: { borderColor: C.line, rightOffset: 4, tickMarkFormatter: (t: Time) => timeLabel(t as number, intraday) },
    localization: { timeFormatter: (t: Time) => timeLabel(t as number, intraday), priceFormatter: (p: number) => px(p) },
  };
}

export function sma(v: number[], n: number): (number | null)[] {
  const out: (number | null)[] = [];
  let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; out.push(i >= n - 1 ? s / n : null); }
  return out;
}
function ema(v: number[], n: number): number[] {
  const k = 2 / (n + 1); const out: number[] = [];
  v.forEach((x, i) => out.push(i === 0 ? x : x * k + out[i - 1] * (1 - k)));
  return out;
}
export function rsi(v: number[], n = 14): (number | null)[] {
  const out: (number | null)[] = [null];
  let g = 0, l = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    const up = Math.max(0, d), dn = Math.max(0, -d);
    if (i <= n) { g += up / n; l += dn / n; out.push(i === n ? 100 - 100 / (1 + g / (l || 1e-9)) : null); }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out.push(100 - 100 / (1 + g / (l || 1e-9))); }
  }
  return out;
}
export function macd(v: number[]) {
  const a = ema(v, 12), b = ema(v, 26);
  const m = a.map((x, i) => x - b[i]);
  const sig = ema(m, 9);
  return { m, sig, hist: m.map((x, i) => x - sig[i]) };
}

export interface ChartMarker { time: number; kind: 'buy' | 'sell' | 'news'; text: string; tone?: 'pos' | 'neg' | 'neu' }

interface StockChartProps {
  bars: Candle[];
  mode: 'candle' | 'line';
  intraday: boolean;
  visible: number;          // 表示本数（0=全期間）
  ma: boolean;
  showRsi: boolean;
  showMacd: boolean;
  markers: ChartMarker[];
  /** 保有中の平均取得単価（点線で表示。null なら出さない） */
  costLine?: number | null;
  resetKey: string;          // 変わったら setData し直す
  onHover?: (b: Candle | null) => void;
}

export function StockChart(p: StockChartProps) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{
    chart: IChartApi; main: ISeriesApi<any>; vol: ISeriesApi<'Histogram'>; ma: ISeriesApi<'Line'>[];
    rsi?: ISeriesApi<'Line'>; macd?: ISeriesApi<'Line'>; sig?: ISeriesApi<'Line'>; hist?: ISeriesApi<'Histogram'>;
    markers: ReturnType<typeof createSeriesMarkers>; lastLen: number; lastT: number; cost?: any;
  } | null>(null);
  const hoverRef = useRef(p.onHover);
  hoverRef.current = p.onHover;
  const barsRef = useRef(p.bars);
  barsRef.current = p.bars;

  // チャートの構築（表示構成が変わった時のみ作り直す）
  useEffect(() => {
    const node = el.current!;
    const chart = createChart(node, baseOptions(node, p.intraday) as any);
    const main = p.mode === 'candle'
      ? chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down, priceLineColor: C.gold })
      : chart.addSeries(AreaSeries, { lineColor: C.gold, topColor: 'rgba(209,169,84,0.18)', bottomColor: 'rgba(209,169,84,0)', lineWidth: 2, priceLineColor: C.gold });
    const vol = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'custom', formatter: (v: number) => short(v) }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const ma = p.ma ? [
      chart.addSeries(LineSeries, { color: '#e8c547', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }),
      chart.addSeries(LineSeries, { color: C.blue, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }),
      chart.addSeries(LineSeries, { color: C.violet, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }),
    ] : [];
    let pane = 1;
    const s: any = { chart, main, vol, ma, lastLen: 0, lastT: 0 };
    if (p.showRsi) {
      s.rsi = chart.addSeries(LineSeries, { color: C.violet, lineWidth: 1, priceLineVisible: false }, pane);
      s.rsi.createPriceLine({ price: 70, color: 'rgba(240,74,93,0.5)', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
      s.rsi.createPriceLine({ price: 30, color: 'rgba(30,201,143,0.5)', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
      pane++;
    }
    if (p.showMacd) {
      s.hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      s.macd = chart.addSeries(LineSeries, { color: C.blue, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
      s.sig = chart.addSeries(LineSeries, { color: '#e8c547', lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
      pane++;
    }
    const panes = chart.panes();
    if (panes.length > 1) {
      const h = node.clientHeight;
      const sub = Math.round(h * (panes.length === 2 ? 0.24 : 0.2));
      for (let i = 1; i < panes.length; i++) panes[i].setHeight(sub);
    }
    s.markers = createSeriesMarkers(main, []);
    chart.subscribeCrosshairMove((param) => {
      const fn = hoverRef.current;
      if (!fn) return;
      if (!param.time) { fn(null); return; }
      const b = barsRef.current.find((x) => x.t === (param.time as number));
      fn(b ?? null);
    });
    st.current = s;
    const ro = new ResizeObserver(() => chart.applyOptions({ width: node.clientWidth, height: node.clientHeight }));
    ro.observe(node);
    return () => { ro.disconnect(); chart.remove(); st.current = null; };
  }, [p.mode, p.intraday, p.ma, p.showRsi, p.showMacd]);

  // データ更新：同じ系列なら最後の足だけ update して全体を再描画しない
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    const bars = p.bars;
    if (!bars.length) return;
    const t = (x: number) => x as UTCTimestamp;
    const toMain = (b: Candle) => (p.mode === 'candle' ? { time: t(b.t), open: b.o, high: b.h, low: b.l, close: b.c } : { time: t(b.t), value: b.c });
    const toVol = (b: Candle) => ({ time: t(b.t), value: b.v, color: b.c >= b.o ? 'rgba(30,201,143,0.35)' : 'rgba(240,74,93,0.35)' });
    const closes = bars.map((b) => b.c);
    const last = bars[bars.length - 1];
    const incremental = s.lastLen > 0 && (bars.length === s.lastLen || bars.length === s.lastLen + 1) && last.t >= s.lastT && bars.length > 1;
    const lineData = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? { time: t(bars[i].t) } : { time: t(bars[i].t), value: v }));
    if (incremental) {
      s.main.update(toMain(last));
      s.vol.update(toVol(last));
    } else {
      s.main.setData(bars.map(toMain));
      s.vol.setData(bars.map(toVol));
    }
    // インジケーターは計算量が小さいため毎回再計算（データ点は最大360）
    if (s.ma.length) [5, 25, 75].forEach((n, i) => { const v = sma(closes, n); if (incremental) { const x = v[v.length - 1]; if (x !== null) s.ma[i].update({ time: t(last.t), value: x }); } else s.ma[i].setData(lineData(v) as any); });
    if (s.rsi) { const v = rsi(closes); if (incremental) { const x = v[v.length - 1]; if (x !== null) s.rsi.update({ time: t(last.t), value: x }); } else s.rsi.setData(lineData(v) as any); }
    if (s.macd && s.sig && s.hist) {
      const { m, sig, hist } = macd(closes);
      const n = bars.length - 1;
      if (incremental) {
        s.macd.update({ time: t(last.t), value: m[n] }); s.sig.update({ time: t(last.t), value: sig[n] });
        s.hist.update({ time: t(last.t), value: hist[n], color: hist[n] >= 0 ? 'rgba(30,201,143,0.6)' : 'rgba(240,74,93,0.6)' });
      } else {
        s.macd.setData(bars.map((b, i) => ({ time: t(b.t), value: m[i] })));
        s.sig.setData(bars.map((b, i) => ({ time: t(b.t), value: sig[i] })));
        s.hist.setData(bars.map((b, i) => ({ time: t(b.t), value: hist[i], color: hist[i] >= 0 ? 'rgba(30,201,143,0.6)' : 'rgba(240,74,93,0.6)' })));
      }
    }
    if (!incremental) {
      const ts = s.chart.timeScale();
      if (p.visible > 0 && bars.length > p.visible) ts.setVisibleLogicalRange({ from: bars.length - p.visible, to: bars.length + 3 });
      else ts.fitContent();
    }
    s.lastLen = bars.length;
    s.lastT = last.t;
  }, [p.bars, p.bars.length, p.bars[p.bars.length - 1]?.c, p.resetKey, p.mode, p.intraday, p.ma, p.showRsi, p.showMacd]);

  // 期間切り替え
  useEffect(() => {
    const s = st.current;
    if (!s || !p.bars.length) return;
    const ts = s.chart.timeScale();
    if (p.visible > 0 && p.bars.length > p.visible) ts.setVisibleLogicalRange({ from: p.bars.length - p.visible, to: p.bars.length + 3 });
    else ts.fitContent();
  }, [p.visible]);

  // 売買位置・ニュース位置のマーカー
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    // 足の時刻とぴったり合わない売買（足の途中の約定など）は、その時点を含む直前の足に付ける
    const ts = p.bars.map((b) => b.t);
    const snap = (t: number) => {
      if (!ts.length || t < ts[0]) return null;
      let lo = 0, hi = ts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid - 1; }
      return ts[lo];
    };
    const ms: SeriesMarker<Time>[] = p.markers
      .map((m) => ({ ...m, time: snap(m.time) as number }))
      .filter((m) => m.time !== null)
      .sort((a, b) => a.time - b.time)
      .map((m) => m.kind === 'buy'
        ? { time: m.time as UTCTimestamp, position: 'belowBar', color: C.up, shape: 'arrowUp', text: m.text }
        : m.kind === 'sell'
          ? { time: m.time as UTCTimestamp, position: 'aboveBar', color: C.down, shape: 'arrowDown', text: m.text }
          : { time: m.time as UTCTimestamp, position: 'aboveBar', color: m.tone === 'pos' ? C.up : m.tone === 'neg' ? C.down : C.gold, shape: 'circle', text: 'N' });
    s.markers.setMarkers(ms);
  }, [p.markers, p.resetKey, p.mode, p.intraday, p.ma, p.showRsi, p.showMacd]);

  // 平均取得単価の点線
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    if (s.cost) { s.main.removePriceLine(s.cost); s.cost = undefined; }
    if (p.costLine && p.costLine > 0) s.cost = s.main.createPriceLine({ price: p.costLine, color: C.blue, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: '平均取得' });
  }, [p.costLine, p.resetKey, p.mode, p.intraday, p.ma, p.showRsi, p.showMacd]);

  return <div style={{ position: 'absolute', inset: 0 }}><div ref={el} style={{ position: 'absolute', inset: 0 }} /><ScaleControls chart={() => st.current?.chart} /></div>;
}

/** 総資産推移と市場指数（比較用に開始点を揃える） */
export function AssetChart({ assets, index, height = 260 }: { assets: { t: number; v: number }[]; index?: { t: number; v: number }[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ chart: IChartApi; a: ISeriesApi<'Area'>; i?: ISeriesApi<'Line'>; len: number } | null>(null);
  useEffect(() => {
    const node = el.current!;
    const chart = createChart(node, { ...baseOptions(node, false), height, localization: { timeFormatter: (t: Time) => timeLabel(t as number, false), priceFormatter: (p: number) => `${Math.round(p).toLocaleString('ja-JP')}円` } } as any);
    const a = chart.addSeries(AreaSeries, { lineColor: C.gold, topColor: 'rgba(209,169,84,0.22)', bottomColor: 'rgba(209,169,84,0.0)', lineWidth: 2, priceLineVisible: false });
    let i: ISeriesApi<'Line'> | undefined;
    if (index) {
      i = chart.addSeries(LineSeries, { color: 'rgba(91,141,239,0.8)', lineWidth: 1, priceScaleId: 'left', priceLineVisible: false, lastValueVisible: false });
      chart.applyOptions({ leftPriceScale: { visible: false } });
    }
    st.current = { chart, a, i, len: 0 };
    const ro = new ResizeObserver(() => chart.applyOptions({ width: node.clientWidth }));
    ro.observe(node);
    return () => { ro.disconnect(); chart.remove(); st.current = null; };
  }, []);
  useEffect(() => {
    const s = st.current;
    if (!s || !assets.length) return;
    const dedupe = (arr: { t: number; v: number }[]) => {
      const m = new Map<number, number>();
      for (const x of arr) m.set(x.t, x.v);
      return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));
    };
    const a = dedupe(assets);
    if (a.length === s.len + 0 && s.len > 0) s.a.update(a[a.length - 1]); else s.a.setData(a);
    if (s.i && index) s.i.setData(dedupe(index));
    if (a.length !== s.len) s.chart.timeScale().fitContent();
    s.len = a.length;
  }, [assets, assets.length, assets[assets.length - 1]?.v, index?.length]);
  return <div class="chart-wrap" style={{ height, position: 'relative' }}><div ref={el} style={{ height, position: 'relative' }} /><ScaleControls chart={() => st.current?.chart} /></div>;
}

/** 資産の内訳の分類（ダッシュボードのグラフ） */
export type MixKey = 'c' | 's' | 'f' | 'b' | 'k' | 'e' | 'o';
export const MIX_CATS: { k: MixKey; label: string; color: string }[] = [
  { k: 's', label: '株式', color: '#d1a954' },
  { k: 'f', label: '投資信託', color: '#4fc4b4' },
  { k: 'b', label: '国債・金', color: '#5b8def' },
  { k: 'k', label: '事業', color: '#f2a65a' },
  { k: 'e', label: '不動産', color: '#8c74e0' },
  { k: 'o', label: 'その他', color: '#c9a2d8' },
  { k: 'c', label: '現金', color: '#7d8aa0' },
];
type MixPoint = { t: number } & Record<MixKey | 'd', number>;
/**
 * 資産の内訳のグラフ。mode='stack' は分類ごとの積み上げ（線は純資産）、分類キーならその分類だけの推移
 * 積み上げは上の層から順に「その層までの合計」を塗りつぶして重ねる
 */
export function AssetMixChart({ points, mode, height = 260 }: { points: MixPoint[]; mode: 'stack' | MixKey; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ chart: IChartApi; layers: ISeriesApi<any>[]; net?: ISeriesApi<'Line'>; len: number } | null>(null);
  useEffect(() => {
    const node = el.current!;
    const chart = createChart(node, { ...baseOptions(node, false), height, localization: { timeFormatter: (t: Time) => timeLabel(t as number, false), priceFormatter: (p: number) => `${Math.round(p).toLocaleString('ja-JP')}円` } } as any);
    const layers: ISeriesApi<any>[] = [];
    let net: ISeriesApi<'Line'> | undefined;
    if (mode === 'stack') {
      // 上の層（合計の大きい層）から描き、下の層で塗り重ねる
      for (let i = MIX_CATS.length - 1; i >= 0; i--) {
        const c = MIX_CATS[i];
        layers.push(chart.addSeries(AreaSeries, { lineColor: c.color, topColor: c.color, bottomColor: c.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }));
      }
      net = chart.addSeries(LineSeries, { color: C.main, lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
    } else {
      const c = MIX_CATS.find((x) => x.k === mode)!;
      layers.push(chart.addSeries(AreaSeries, { lineColor: c.color, topColor: c.color + '55', bottomColor: c.color + '00', lineWidth: 2, priceLineVisible: false }));
    }
    st.current = { chart, layers, net, len: 0 };
    const ro = new ResizeObserver(() => chart.applyOptions({ width: node.clientWidth }));
    ro.observe(node);
    return () => { ro.disconnect(); chart.remove(); st.current = null; };
  }, [mode]);
  useEffect(() => {
    const S = st.current;
    if (!S || !points.length) return;
    const m = new Map<number, MixPoint>();
    for (const p of points) m.set(p.t, p);
    const pts = [...m.values()].sort((a, b) => a.t - b.t);
    const time = (p: MixPoint) => p.t as UTCTimestamp;
    if (mode === 'stack') {
      S.layers.forEach((ser, j) => {
        const i = MIX_CATS.length - 1 - j;
        ser.setData(pts.map((p) => ({ time: time(p), value: MIX_CATS.slice(0, i + 1).reduce((a, x) => a + Math.max(0, p[x.k]), 0) })));
      });
      S.net!.setData(pts.map((p) => ({ time: time(p), value: MIX_CATS.reduce((a, x) => a + p[x.k], 0) - p.d })));
    } else S.layers[0].setData(pts.map((p) => ({ time: time(p), value: p[mode] })));
    if (pts.length !== S.len) S.chart.timeScale().fitContent();
    S.len = pts.length;
  }, [mode, points]);
  return <div class="chart-wrap" style={{ height, position: 'relative' }}><div ref={el} style={{ height, position: 'relative' }} /><ScaleControls chart={() => st.current?.chart} /></div>;
}

/** 日付つきの系列（世界経済の四半期データなど）を描く汎用の折れ線 */
export interface DaySeries { name: string; color: string; data: { d: number; v: number }[]; area?: boolean; scale?: 'left' | 'right' }
export function SeriesChart({ series, height = 220, fmt = (v: number) => v.toFixed(2), base, xfmt }: { series: DaySeries[]; height?: number; fmt?: (v: number) => string; base?: number; /** 横軸の表示（日付以外の軸に使う。d は data の d） */ xfmt?: (d: number) => string }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ chart: IChartApi; s: ISeriesApi<any>[]; key: string } | null>(null);
  const fmtRef = useRef(fmt);
  fmtRef.current = fmt;
  const xRef = useRef(xfmt);
  xRef.current = xfmt;
  const shape = series.map((x) => `${x.name}:${x.area ? 1 : 0}:${x.scale ?? 'r'}`).join('|');
  useEffect(() => {
    const node = el.current!;
    const chart = createChart(node, {
      ...baseOptions(node, false), height,
      localization: { timeFormatter: (t: Time) => (xRef.current ? xRef.current(Math.round(((t as number) - EPOCH) / 86400)) : timeLabel(t as number, false)), priceFormatter: (p: number) => fmtRef.current(p) },
      handleScroll: false, handleScale: false,
    } as any);
    if (xRef.current) chart.applyOptions({ timeScale: { tickMarkFormatter: (t: Time) => xRef.current!(Math.round(((t as number) - EPOCH) / 86400)) } } as any);
    const s = series.map((x) => x.area
      ? chart.addSeries(AreaSeries, { lineColor: x.color, topColor: x.color + '33', bottomColor: x.color + '00', lineWidth: 2, priceLineVisible: false, priceScaleId: x.scale ?? 'right' })
      : chart.addSeries(LineSeries, { color: x.color, lineWidth: 2, priceLineVisible: false, priceScaleId: x.scale ?? 'right' }));
    if (series.some((x) => x.scale === 'left')) chart.applyOptions({ leftPriceScale: { visible: true, borderColor: C.line } });
    if (base !== undefined && s[0]) s[0].createPriceLine({ price: base, color: 'rgba(138,154,178,0.45)', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
    st.current = { chart, s, key: '' };
    const ro = new ResizeObserver(() => { chart.applyOptions({ width: node.clientWidth }); chart.timeScale().fitContent(); });
    ro.observe(node);
    return () => { ro.disconnect(); chart.remove(); st.current = null; };
  }, [shape, height, base]);
  useEffect(() => {
    const c = st.current;
    if (!c) return;
    const key = series.map((x) => `${x.data.length}:${x.data[x.data.length - 1]?.v ?? ''}`).join('|');
    if (key === c.key) return;
    c.key = key;
    series.forEach((x, i) => {
      const m = new Map<number, number>();
      for (const p of x.data) if (Number.isFinite(p.v)) m.set(EPOCH + p.d * 86400, p.v);
      c.s[i]?.setData([...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: t as UTCTimestamp, value: v })));
    });
    c.chart.timeScale().fitContent();
  });
  return <div ref={el} class="series-chart" style={{ height, position: 'relative' }} />;
}
