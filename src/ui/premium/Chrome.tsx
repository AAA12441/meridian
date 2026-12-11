// プレミアムのデザイン（v26.3）：上部のヘッダー・下部のタブ・共通の装飾（紋章・月桂樹・面グラフ）。
// 画面の部品だけで、ゲームの状態は読むだけ（お金・会社を動かさない）。画像ファイルは使わず SVG で描く
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CalendarDays, ChevronRight, Coins, Crown, Home, BarChart3, PieChart, Factory, Menu, Pause, Play } from 'lucide-preact';
import type { GameSpeed } from '../../engine/types';
import { RANKS } from '../../engine/data';
import { game, rev, route, navigate, hrefOf, homeAlerts, settings, setSettings } from '../store';
import { cls, elapsedLabel, fitYen, gameDate, yen } from '../format';
import { PREMIUM_TABS, premiumTabOf, type PremiumTab } from '../nav';
import { sfx } from '../sfx';
import { isMobile } from '../components/common';

/** 紋章（月桂樹の輪に上昇する棒グラフ） */
let crestSeq = 0;
export function Crest({ size = 52 }: { size?: number }) {
  // 同じ id の定義が非表示の要素（スマホのサイドバー）にあると参照できなくなるため、描くたびに別の id にする
  const id = useMemo(() => `pmGold${++crestSeq}`, []);
  const gold = `url(#${id})`;
  return (
    <svg class="pm-crest" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe7a6" /><stop offset="0.55" stop-color="#d7ab4e" /><stop offset="1" stop-color="#8f6420" /></linearGradient>
      </defs>
      <Laurel x={32} y={33} r={25} fill={gold} />
      <circle cx="32" cy="32" r="18" fill="rgba(5,12,28,0.85)" stroke={gold} stroke-width="1.4" />
      <rect x="23" y="34" width="4" height="8" rx="0.8" fill={gold} />
      <rect x="29" y="29" width="4" height="13" rx="0.8" fill={gold} />
      <rect x="35" y="24" width="4" height="18" rx="0.8" fill={gold} />
      <path d="M21 31 L28 25 L33 27 L42 19" fill="none" stroke={gold} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M38.5 18.6 L42.4 18.6 L42.4 22.5" fill="none" stroke={gold} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** 月桂樹の輪（左右の枝）。中心 (x, y)・半径 r */
function Laurel({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  const leaves: preact.JSX.Element[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI / 2) + side * (0.35 + i * 0.32); // 下から左右に回る
      const lx = x + Math.cos(a) * r, ly = y + Math.sin(a) * r;
      const rot = (a * 180) / Math.PI + (side > 0 ? -60 : 60) + 90;
      leaves.push(<ellipse cx={lx} cy={ly} rx="2" ry="4.4" transform={`rotate(${rot} ${lx} ${ly})`} fill={fill} opacity={0.95 - i * 0.05} />);
    }
  }
  return <g>{leaves}</g>;
}

/** 金額の左右に置く月桂樹の枝（装飾） */
export function LaurelSide({ flip }: { flip?: boolean }) {
  return (
    <svg class={cls('pm-laurel', flip && 'flip')} viewBox="0 0 24 64" aria-hidden="true">
      <path d="M18 60 C 6 48, 4 28, 14 6" fill="none" stroke="#b8893a" stroke-width="1.2" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const t = i / 5, px = 18 - 12 * Math.sin(t * 2.4) + 2, py = 56 - t * 48;
        return <><ellipse cx={px - 4} cy={py} rx="2.2" ry="5" transform={`rotate(-35 ${px - 4} ${py})`} fill="#c99a3e" opacity="0.9" /><ellipse cx={px + 3} cy={py - 3} rx="2" ry="4.4" transform={`rotate(35 ${px + 3} ${py - 3})`} fill="#e3bd6a" opacity="0.8" /></>;
      })}
    </svg>
  );
}

/** 地球の光（ヘッダーの背景の装飾） */
function Globe() {
  return (
    <svg class="pm-globe" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">
      <defs>
        <radialGradient id="pmGlobe" cx="0.62" cy="0.75" r="0.6"><stop offset="0" stop-color="#1d4fa8" stop-opacity="0.9" /><stop offset="0.6" stop-color="#0c2a63" stop-opacity="0.55" /><stop offset="1" stop-color="#050b18" stop-opacity="0" /></radialGradient>
        <linearGradient id="pmRim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6fb6ff" stop-opacity="0" /><stop offset="0.5" stop-color="#9fd0ff" stop-opacity="0.9" /><stop offset="1" stop-color="#6fb6ff" stop-opacity="0" /></linearGradient>
      </defs>
      <circle cx="270" cy="250" r="210" fill="url(#pmGlobe)" />
      <path d="M70 160 A 210 210 0 0 1 470 120" fill="none" stroke="url(#pmRim)" stroke-width="2" />
      {[[120, 70, 330, 30], [170, 110, 380, 60], [90, 120, 260, 40]].map(([x1, y1, x2, y2]) => (
        <path d={`M${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - 50} ${x2} ${y2}`} fill="none" stroke="#e9c46a" stroke-opacity="0.45" stroke-width="0.8" />
      ))}
      {[[120, 70], [330, 30], [170, 110], [380, 60], [90, 120], [260, 40], [220, 95], [300, 120]].map(([x, y]) => <circle cx={x} cy={y} r="1.6" fill="#ffe7a8" />)}
    </svg>
  );
}

/** 上部：ロゴの帯（スクロールで隠れる）と、現金・ランク・日付の帯（上に固定）。controls は時間の速さと音量 */
let lastSpeed: GameSpeed = 1;
export function PremiumHeader({ controls, speed }: { controls: ComponentChildren; speed: () => { text: string; cls: string } }) {
  rev.value;
  const g = game, s = g.s;
  const total = g.totalAssets();
  const rank = RANKS[s.rankIndex];
  const next = RANKS[s.rankIndex + 1];
  const prog = next ? Math.max(0, Math.min(1, (total - rank.min) / (next.min - rank.min))) : 1;
  const gd = gameDate(g.day);
  const sp = settings.value.speed;
  if (sp !== 0) lastSpeed = sp;
  const st = speed();
  return (
    <>
      <div class="pm-hero">
        <Globe />
        <div class="pm-brand-row">
          <a class="pm-brand" href={hrefOf('/')} aria-label="MERIDIAN ホーム">
            <Crest />
            <span class="pm-brand-t">
              <small>グローバル経済シミュレーション</small>
              <b>MERIDIAN</b>
            </span>
          </a>
          <p class="pm-tagline">投資と経営で動かす、<br />もうひとつの世界経済</p>
          <div class="pm-ctl">{controls}</div>
        </div>
      </div>
      <header class="topbar pm-head">
        <div class="pm-chips">
          <a class="pm-chip" href={hrefOf('/history')} title={`現金 ${yen(s.cash)}（取引履歴へ）`}>
            <Coins class="pm-ci" /><span class="pm-cl">現金</span><b class="num">{fitYen(s.cash, isMobile.value ? 1e6 : 1e8)}</b>
          </a>
          <a class="pm-chip" href={hrefOf('/achievements')} title={next ? `次のランク「${next.name}」まで ${yen(next.min - total)}` : '最高ランク'}>
            <Crown class="pm-ci" /><span class="pm-cl">ランク</span><b class="pm-rank">{rank.name}</b>
            <i class="pm-rbar" aria-hidden="true"><i style={{ width: `${prog * 100}%` }} /></i>
            <ChevronRight class="pm-chev" />
          </a>
          <button class="pm-chip pm-date" title={`ゲーム開始から ${elapsedLabel(g.day)} 経過。タップで${sp === 0 ? '再開' : '一時停止'}`}
            aria-label={`${gd.year}年目 ${gd.month}月${gd.dom}日・${st.text}。${sp === 0 ? '時間を進める' : '一時停止する'}`}
            onClick={() => setSettings({ speed: sp === 0 ? lastSpeed : 0 })}>
            <CalendarDays class="pm-ci" />
            <span class="pm-dt"><b>{gd.year}年目 {gd.month}月{gd.dom}日</b><small>（第{(g.day + 1).toLocaleString()}日目）</small></span>
            <span class={cls('pm-sp', st.cls)}>{sp === 0 ? <Play /> : <Pause />}{st.text}</span>
          </button>
        </div>
      </header>
    </>
  );
}

const TAB_ICON: Record<PremiumTab, any> = { home: Home, market: BarChart3, portfolio: PieChart, biz: Factory, menu: Menu };
/** タブごとに最後に開いた画面（別のタブから戻ったときに続きを開く） */
const lastTab: Partial<Record<PremiumTab, string>> = {};

/** 下部のタブ（スマホ）。選択中のタブは金の枠で示す */
export function PremiumNav({ sub }: { sub: ComponentChildren }) {
  const cur = route.value;
  rev.value;
  const tab = premiumTabOf(cur);
  useEffect(() => { lastTab[tab] = cur; }, [cur, tab]);
  const alerts = homeAlerts.value;
  return (
    <>
      {sub}
      <nav class="bottom-nav pm-nav" aria-label="メインメニュー">
        {PREMIUM_TABS.map((it) => {
          const Icon = TAB_ICON[it.id];
          const on = tab === it.id;
          const to = on ? it.path : (lastTab[it.id] ?? it.path);
          return (
            <a href={hrefOf(to)} class={cls(on && 'on')} aria-current={on ? 'page' : undefined} onClick={(e) => { e.preventDefault(); sfx.play('click'); navigate(to); }}>
              <span class="bn-ico"><Icon />{it.id === 'home' && alerts > 0 && <span class="bn-badge" aria-label={`対応が必要な事項 ${alerts}件`}>{alerts > 9 ? '9+' : alerts}</span>}</span>{it.label}
            </a>
          );
        })}
      </nav>
    </>
  );
}

/** 面グラフ（目盛り付き）。値の列を左から右へ */
export function AreaChart({ data, h = 150, labels, fmt }: { data: number[]; h?: number; labels?: string[]; fmt?: (v: number) => string }) {
  // 文字が伸びないよう、置かれた幅に合わせて座標の幅を決める
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const upd = () => setW(Math.max(160, Math.round(el.clientWidth)));
    upd();
    let ro: ResizeObserver | null = null;
    try { ro = new ResizeObserver(upd); ro.observe(el); } catch { /* 古いブラウザは最初の幅のまま */ }
    return () => ro?.disconnect();
  }, []);
  return <div ref={ref} class="pm-area-wrap">{AreaSvg({ data, h, labels, fmt, W })}</div>;
}
function AreaSvg({ data, h, labels, fmt, W }: { data: number[]; h: number; labels?: string[]; fmt?: (v: number) => string; W: number }) {
  const H = h, padL = 40, padB = labels ? 18 : 6, padT = 8;
  if (data.length < 2) return <div class="pm-chart-empty small sub" style={{ height: h }}>記録がたまるとグラフを表示します</div>;
  let min = Infinity, max = -Infinity;
  for (const v of data) { if (v < min) min = v; if (v > max) max = v; }
  const span = max - min || Math.abs(max) * 0.01 || 1;
  min -= span * 0.08; max += span * 0.08;
  const dec = max - min < 4 ? 2 : max - min < 40 ? 1 : 0;
  const f = fmt ?? ((v: number) => v.toFixed(dec));
  const x = (i: number) => padL + (i / (data.length - 1)) * (W - padL - 6);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const up = data[data.length - 1] >= data[0];
  const col = up ? 'var(--up)' : 'var(--down)';
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(data.length - 1).toFixed(1)} ${H - padB}L${padL} ${H - padB}Z`;
  const ticks = [0, 1, 2, 3].map((k) => min + ((max - min) * (k + 0.5)) / 4);
  const gid = `pmA${up ? 'u' : 'd'}`;
  return (
    <svg class="pm-area" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`推移のグラフ（${up ? '上昇' : '下落'}）`} style={{ height: h }}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={col} stop-opacity="0.38" /><stop offset="1" stop-color={col} stop-opacity="0" /></linearGradient></defs>
      {ticks.map((t) => <><line x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} stroke="var(--line)" stroke-width="0.6" /><text x={padL - 4} y={y(t) + 3} text-anchor="end" class="pm-axis">{f(t)}</text></>)}
      <path d={area} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={col} stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
      <circle cx={x(data.length - 1)} cy={y(data[data.length - 1])} r="3" fill={col} />
      {labels && labels.map((l, i) => <text x={padL + (i / Math.max(1, labels.length - 1)) * (W - padL - 6)} y={H - 4} text-anchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} class="pm-axis">{l}</text>)}
    </svg>
  );
}

/** 都市の夜景（事業の見出しの装飾。画像の代わりに SVG で描く） */
export function Skyline() {
  const b = [[0, 46, 14], [12, 30, 12], [22, 52, 10], [30, 22, 16], [44, 38, 12], [54, 12, 14], [66, 34, 10], [74, 26, 14], [86, 44, 12], [96, 18, 12], [106, 36, 14]];
  return (
    <svg class="pm-sky" viewBox="0 0 120 80" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="pmSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b2147" /><stop offset="0.7" stop-color="#2c4f86" /><stop offset="1" stop-color="#e0a24a" /></linearGradient>
        <linearGradient id="pmBld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a4a7a" /><stop offset="1" stop-color="#0a1830" /></linearGradient>
      </defs>
      <rect width="120" height="80" fill="url(#pmSky)" />
      <circle cx="70" cy="70" r="10" fill="#ffd27a" opacity="0.6" />
      {b.map(([x, top, w]) => <g><rect x={x} y={top} width={w - 1} height={80 - top} fill="url(#pmBld)" />{Array.from({ length: Math.floor((80 - top) / 6) }, (_, i) => <rect x={x + 2} y={top + 3 + i * 6} width={w - 5} height="1.2" fill="#9cc4ff" opacity={0.25 + ((x + i) % 3) * 0.12} />)}</g>)}
    </svg>
  );
}
