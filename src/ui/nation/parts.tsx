// 国家運営モード：共通の部品（国旗・緊張度の表示・棒・折れ線・確認の画面）
import { NDEF } from '../../engine/nation/data';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { X } from 'lucide-preact';
import { stageOf } from '../../engine/nation/content';
import { short, shortYen } from '../format';
import type { Nation } from '../../engine/nation/types';

export const money = (v: number) => shortYen(v);
export const smoney = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${short(Math.abs(v))}円`;
export const people = (v: number) => (v >= 1e8 ? `${(v / 1e8).toFixed(2)}億人` : v >= 1e4 ? `${(v / 1e4).toFixed(v >= 1e6 ? 0 : 1)}万人` : `${Math.round(v).toLocaleString('ja-JP')}人`);
export const pc1 = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
export const ymText = (m: number) => `${Math.floor(m / 12) + 1}年目 ${(m % 12) + 1}月`;

/** 架空の国旗（2色と図柄。国ごとに決まった形） */
/** 国旗：実在の国は端末の国旗の絵文字（本編と同じ）。旗の色を編集した国・絵文字のない国は簡単な図柄 */
export function Flag({ n, size = 22 }: { n: Pick<Nation, 'c1' | 'c2' | 'sym'> & { id?: string; flagEdited?: boolean }; size?: number }) {
  const d = n.id ? NDEF[n.id] : undefined;
  if (d && !n.flagEdited) return <span class="nflag nflag-e" style={{ fontSize: `${size}px` }} aria-hidden="true">{d.flag}</span>;
  const w = size * 1.5, h = size, k = n.sym % 6;
  return (
    <svg class="nflag" width={w} height={h} viewBox="0 0 30 20" aria-hidden="true">
      <rect width="30" height="20" fill={n.c1} />
      {k === 0 && <rect y="10" width="30" height="10" fill={n.c2} />}
      {k === 1 && <rect x="0" width="10" height="20" fill={n.c2} />}
      {k === 2 && <circle cx="15" cy="10" r="5.5" fill={n.c2} />}
      {k === 3 && <><rect x="9" width="4" height="20" fill={n.c2} /><rect y="8" width="30" height="4" fill={n.c2} /></>}
      {k === 4 && <path d="M0 0 L14 10 L0 20 Z" fill={n.c2} />}
      {k === 5 && <><rect y="7" width="30" height="6" fill={n.c2} /><circle cx="15" cy="10" r="2" fill={n.c1} /></>}
      <rect width="30" height="20" fill="none" stroke="currentColor" stroke-opacity="0.35" />
    </svg>
  );
}

/** 緊張度：数値・段階の名前・記号（色だけに頼らない） */
export function Tens({ v, label }: { v: number; label?: string }) {
  const st = stageOf(v), i = v >= 80 ? 4 : v >= 60 ? 3 : v >= 40 ? 2 : v >= 20 ? 1 : 0;
  return <span class={`ntens t${i}`} title={`${label ?? '緊張度'} ${v.toFixed(0)}（${st.name}）`}><span aria-hidden="true">{st.mark}</span>{label && <span class="ntens-l">{label}</span>}<b class="num">{v.toFixed(0)}</b><span class="ntens-s">{st.name}</span></span>;
}
export function Bar({ v, max = 100, tone = '', label }: { v: number; max?: number; tone?: string; label?: string }) {
  return <span class={`nbar ${tone}`} role="img" aria-label={label ?? `${v.toFixed(0)}`}><i style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%` }} /></span>;
}
export function Stat({ k, v, sub, tone }: { k: string; v: ComponentChildren; sub?: ComponentChildren; tone?: string }) {
  return <div class="nstat"><span class="nstat-k">{k}</span><b class={`nstat-v num ${tone ?? ''}`}>{v}</b>{sub && <span class="nstat-s">{sub}</span>}</div>;
}
export const Mark = ({ ok, children }: { ok: boolean; children: ComponentChildren }) => <span class={ok ? 'nok' : 'nng'}><span aria-hidden="true">{ok ? '✓' : '✕'}</span> {children}</span>;

/** 折れ線（複数の系列）。値の上にポインタを置くと数値が出る */
export function Lines({ series, h = 150, fmt = (v: number) => v.toFixed(1), xs }: { series: { name: string; color: string; data: number[]; dash?: boolean }[]; h?: number; fmt?: (v: number) => string; xs?: string[] }) {
  const W = 600, n = Math.max(1, ...series.map((s) => s.data.length));
  const all = series.flatMap((s) => s.data).filter(Number.isFinite);
  if (all.length < 2) return <p class="small sub">まだ記録がありません（月を進めると表示されます）</p>;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const x = (i: number) => 6 + (i / Math.max(1, n - 1)) * (W - 12), y = (v: number) => h - 14 - ((v - lo) / (hi - lo)) * (h - 22);
  return (
    <div class="nlines">
      <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" role="img" aria-label={series.map((s) => `${s.name} ${fmt(s.data[s.data.length - 1] ?? 0)}`).join('、')}>
        {[0, 0.5, 1].map((t) => <line x1="0" x2={W} y1={y(lo + (hi - lo) * t)} y2={y(lo + (hi - lo) * t)} class="nl-grid" />)}
        {series.map((s) => <polyline fill="none" stroke={s.color} stroke-width="2" stroke-dasharray={s.dash ? '5 4' : undefined} vector-effect="non-scaling-stroke" points={s.data.map((v, i) => `${x(i + n - s.data.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />)}
      </svg>
      <div class="nl-axis"><span>{fmt(hi)}</span><span>{fmt(lo)}</span></div>
      <div class="nl-leg">{xs && <span class="sub">{xs[0]} 〜 {xs[1]}</span>}{series.map((s) => <span><i style={{ background: s.color }} class={s.dash ? 'dash' : ''} />{s.name} <b class="num">{fmt(s.data[s.data.length - 1] ?? 0)}</b></span>)}</div>
    </div>
  );
}

/** 中央の確認の画面。閉じるボタン・Esc で閉じる。最初のフォーカスは安全な側（閉じる） */
export function NModal({ title, onClose, children, foot, wide, lock }: { title: ComponentChildren; onClose?: () => void; children: ComponentChildren; foot?: ComponentChildren; wide?: boolean; lock?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose && !lock) onClose(); };
    document.addEventListener('keydown', onKey);
    ((ref.current?.querySelector('[data-safe]') ?? ref.current?.querySelector('footer button')) as HTMLElement | null)?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="nov" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget && onClose && !lock) onClose(); }}>
      <div class={`nmodal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <header><h2>{title}</h2>{onClose && !lock && <button class="icon-btn" onClick={onClose} aria-label="閉じる"><X /></button>}</header>
        <div class="nmodal-b">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>
  );
}
export function Term({ w, children }: { w: string; children: ComponentChildren }) { return <abbr class="nterm" title={w} tabIndex={0}>{children}</abbr>; }
export const GLOSSARY: [string, string][] = [
  ['二国間緊張度', '2つの国の間の緊張（0〜100）。20で警戒、40で緊迫、60で危機、80で重大危機。会談や支援で下がり、制裁・最後通告・宣戦で上がります。'],
  ['地域緊張度', '地域全体の緊張。周辺国の警戒や投資、物流に響きます。'],
  ['世界緊張度', '世界共通の緊張。高いと貿易と成長が鈍り、資源の値段が上がります。'],
  ['評価・信頼・脅威', '相手がこちらをどう見ているか。国ごとに別で、こちらから見た値とは違います。'],
  ['開戦決議', '議会のある政体では、宣戦の前に議会の可決が必要です。可決から6か月だけ有効です。'],
  ['開戦理由の正当性', '領土問題・最後通告の拒否・制裁を受けている等で上がります。低いと信頼の低下・国内の反発・制裁の危険が大きくなります。'],
  ['防衛条約と同盟', '防衛条約は宣戦されたときだけ参戦の義務が生じます。同盟は相手が始めた戦争への参加も求められます。'],
  ['戦況', '−100〜100。25ごとに地域が1つ占領されます。占領は支配が変わるだけで、領有は講和で決まります。'],
  ['戦争疲弊', '0〜100。長期化・死傷者・物資不足・増税で上がり、支持率と士気を下げます。停戦・講和で下がります。'],
  ['一時停戦', '期限つきで戦闘を止めます。戦争は終わらず、維持費は続きます。期限が来たら延長・講和・再開を決めます。'],
  ['白紙講和', '占領地を元に戻し、賠償なしで戦争を終えます。'],
  ['国内避難', '家を離れて国内で避難している人。総人口は減りません。国外に出た人は「国外流出」として数えます。'],
  ['国庫と債務', '国庫が足りない月は自動で国債を発行します。債務がGDPの90%を超えると金利が上がります。'],
  ['復興率', '被害の再建・避難民の帰還・復員の進み具合をまとめた値。'],
];
