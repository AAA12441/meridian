// 投資信託の画面で共通に使う部品
import { useEffect, useRef, useState } from 'preact/hooks';
import { CAT_NAME, FUND_MAP, MGR, type FundDef, type FundId } from '../../../engine/funds/defs';
import { fundStats, type FundStats } from '../../../engine/funds/analytics';
import { MIN_ORDER } from '../../../engine/funds/sim';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, signedYen, yen } from '../../format';
import { Modal } from '../../components/common';
import { sfx } from '../../sfx';

export { CAT_NAME, MGR };

/** 割合（0.123 → +12.3%）。null は未算出 */
export const rp = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toFixed(d)}%`);
export const rpPlain = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`);
export const rTone = (v: number | null | undefined) => (v === null || v === undefined ? 'mute' : v > 0 ? 'up' : v < 0 ? 'down' : '');
/** 基準価額の表示（1口あたり円、小数なし） */
export const navFmt = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;
/** 口数（端数あり） */
export const unitsFmt = (u: number) => u.toLocaleString('ja-JP', { maximumFractionDigits: u < 10 ? 4 : 2 });
/** 億円 */
export function oku(yenV: number) {
  const o = yenV / 1e8;
  if (o >= 10_000) return `${(o / 10_000).toLocaleString('ja-JP', { maximumFractionDigits: 2 })}兆円`;
  return `${Math.round(o).toLocaleString('ja-JP')}億円`;
}

/** 実質的な信託報酬（バランス型は組入ファンドの報酬を含む） */
export function effFee(d: FundDef): number {
  return d.fee + (d.mix ?? []).reduce((a, m) => a + m.w * FUND_MAP[m.f].fee, 0);
}

const RISK_NAME = ['', '低い', 'やや低い', '中程度', 'やや高い', '高い'];
export function Risk({ n, label }: { n: number; label?: boolean }) {
  return (
    <span class="fd-risk" title={`リスク ${n}／5（${RISK_NAME[n]}）`} aria-label={`リスク ${n}／5`}>
      {[1, 2, 3, 4, 5].map((i) => <i class={cls(i <= n && 'on', `r${n}`)} />)}
      {label && <span class="tiny sub">{RISK_NAME[n]}</span>}
    </span>
  );
}

/** ファンドのロゴ（架空。運用会社ごとの形＋色） */
export function FundLogo({ id, size = 28 }: { id: string; size?: number }) {
  const d = FUND_MAP[id as FundId];
  const { shape, c1, c2 } = d.logo;
  const p: Record<string, preact.JSX.Element> = {
    globe: <g fill="none" stroke={c2} stroke-width="1.6"><circle cx="16" cy="16" r="8" /><path d="M8 16h16M16 8c-3 3-3 13 0 16M16 8c3 3 3 13 0 16" /></g>,
    flag: <g><path d="M10 8v16" stroke={c2} stroke-width="1.6" /><path d="M11 9h11l-3 4 3 4H11z" fill={c2} /></g>,
    chip: <g fill="none" stroke={c2} stroke-width="1.6"><rect x="10" y="10" width="12" height="12" rx="1.5" /><path d="M13 7v3M16 7v3M19 7v3M13 22v3M16 22v3M19 22v3M7 13h3M7 16h3M7 19h3M22 13h3M22 16h3M22 19h3" /></g>,
    bolt: <path d="M18 6l-8 12h5l-2 8 8-12h-5z" fill={c2} />,
    leaf: <g><path d="M9 23c0-9 6-14 14-15-1 9-6 15-14 15z" fill={c2} /><path d="M9 23l8-8" stroke={c1} stroke-width="1.4" /></g>,
    shield: <path d="M16 7l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9v-6z" fill="none" stroke={c2} stroke-width="1.8" />,
    atom: <g fill="none" stroke={c2} stroke-width="1.4"><ellipse cx="16" cy="16" rx="9" ry="3.6" /><ellipse cx="16" cy="16" rx="9" ry="3.6" transform="rotate(60 16 16)" /><ellipse cx="16" cy="16" rx="9" ry="3.6" transform="rotate(120 16 16)" /><circle cx="16" cy="16" r="1.6" fill={c2} /></g>,
    rocket: <g><path d="M16 6c4 3 5 8 4 13h-8c-1-5 0-10 4-13z" fill={c2} /><path d="M12 19l-3 4h4M20 19l3 4h-4" fill={c2} /><circle cx="16" cy="13" r="1.8" fill={c1} /></g>,
    bridge: <g fill="none" stroke={c2} stroke-width="1.6"><path d="M6 22h20M8 22c3-8 13-8 16 0M11 22v-4M16 22v-6M21 22v-4" /></g>,
    cross: <path d="M13 8h6v5h5v6h-5v5h-6v-5H8v-6h5z" fill={c2} />,
    house: <g><path d="M8 16l8-7 8 7v8H8z" fill={c2} /><rect x="14" y="18" width="4" height="6" fill={c1} /></g>,
    bond: <g fill="none" stroke={c2} stroke-width="1.6"><rect x="8" y="9" width="16" height="14" rx="1.5" /><path d="M11 13h10M11 16h10M11 19h6" /></g>,
    gold: <g fill={c2}><path d="M7 22l3-6h6l3 6z" /><path d="M13 16l3-6h6l3 6z" opacity=".8" /></g>,
    scale: <g fill="none" stroke={c2} stroke-width="1.6"><path d="M16 8v15M10 23h12M9 12h14" /><path d="M9 12l-3 6h6zM23 12l-3 6h6z" /></g>,
    spark: <path d="M16 6l2.5 7.5L26 16l-7.5 2.5L16 26l-2.5-7.5L6 16l7.5-2.5z" fill={c2} />,
    crown: <path d="M8 22l-1-11 5 4 4-6 4 6 5-4-1 11z" fill={c2} />,
    wave: <path d="M6 19c3-6 6-6 9 0s6 6 9 0" fill="none" stroke={c2} stroke-width="2" />,
  };
  return (
    <svg class="fd-logo" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={`${d.short}のロゴ`}>
      <rect x="0.5" y="0.5" width="31" height="31" rx="6" fill={c1} />
      {p[shape]}
    </svg>
  );
}

/** ファンド名（長い名前は2行まで・省略時は全文をツールチップに） */
export function FundName({ id, sub = true }: { id: string; sub?: boolean }) {
  const d = FUND_MAP[id as FundId];
  return (
    <a class="fd-name" href={hrefOf(`/fund/${id}`)} title={d.name}>
      <FundLogo id={id} />
      <span class="fd-name-t">
        <b>{d.name}</b>
        {sub && <span class="tiny sub">{d.ticker}・{CAT_NAME[d.cat]}{d.kind === 'etf' ? '・ETF' : ''}</span>}
      </span>
    </a>
  );
}

/** 成績はティックごとに再計算しない（日次で十分）。日付が変わるか保有が変わったら更新 */
const statCache = new Map<string, { day: number; key: number; v: FundStats }>();
export function statsOf(id: string): FundStats {
  const day = game.day;
  const f = game.funds.fund(id)!;
  const key = f.hist.length;
  const c = statCache.get(id);
  if (c && c.day === day && c.key === key) return c.v;
  const v = fundStats(game.funds, id);
  statCache.set(id, { day, key, v });
  return v;
}

/** 金額の入力（3桁区切り表示・全角数字も可） */
export function YenInput({ value, onChange, label, min = 0, step = 1000, id }: { value: number; onChange: (v: number) => void; label: string; min?: number; step?: number; id?: string }) {
  const [txt, setTxt] = useState(value ? value.toLocaleString('ja-JP') : '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(value ? value.toLocaleString('ja-JP') : ''); }, [value]);
  return (
    <div class="input-group">
      <input id={id} class="input num" inputMode="numeric" aria-label={label} value={txt} placeholder="0"
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setTxt(value ? value.toLocaleString('ja-JP') : ''); }}
        onInput={(e) => {
          const raw = (e.currentTarget.value || '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^\d]/g, '');
          setTxt(e.currentTarget.value);
          const n = Math.max(min, Number(raw || 0));
          onChange(n);
        }}
        onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); onChange(value + step); } if (e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(min, value - step)); } }} />
      <span class="suffix">円</span>
    </div>
  );
}

/** 購入・売却（金額指定で買い、口数か金額で売る） */
export function FundTrade({ id, initialSide = 'buy', onClose }: { id: string; initialSide?: 'buy' | 'sell'; onClose: () => void }) {
  rev.value;
  const g = game;
  const d = FUND_MAP[id as FundId];
  const h = g.funds.st.hold[id];
  const nav = g.funds.navNow(id);
  const [side, setSide] = useState<'buy' | 'sell'>(h ? initialSide : 'buy');
  const [amount, setAmount] = useState(100_000);
  const [sellAll, setSellAll] = useState(false);
  const holdVal = h ? h.u * nav : 0;
  const sellAmt = sellAll ? holdVal : Math.min(amount, holdVal);
  const sellUnits = h ? (sellAll ? h.u : Math.min(h.u, sellAmt / nav)) : 0;
  const plEst = h ? Math.floor(sellUnits * nav) - h.cost * (sellUnits / h.u) : 0;
  const buyErr = amount < MIN_ORDER ? `${MIN_ORDER}円以上で指定してください` : amount > g.s.cash ? '現金が足りません' : null;
  const submit = () => {
    if (side === 'buy') {
      const r = g.funds.buy(id, amount);
      if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
      toast(`${d.short}を${yen(amount)}購入しました`, 'pos', `基準価額 ${navFmt(r.nav)}・${unitsFmt(r.units)}口`);
    } else {
      const r = g.funds.sell(id, sellUnits);
      if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
      toast(`${d.short}を売却し${yen(r.amount)}を受け取りました`, r.pl >= 0 ? 'pos' : 'neg', `損益 ${signedYen(r.pl)}`);
    }
    onClose();
  };
  return (
    <Modal title={`${d.short}の${side === 'buy' ? '購入' : '売却'}`} onClose={onClose}>
      <div class="fd-trade">
        {h && (
          <div class="seg buy-sell" role="group" aria-label="売買" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button class={cls('b', side === 'buy' && 'on')} onClick={() => setSide('buy')} aria-pressed={side === 'buy'}>買う</button>
            <button class={cls('s', side === 'sell' && 'on')} onClick={() => setSide('sell')} aria-pressed={side === 'sell'}>売る</button>
          </div>
        )}
        <dl class="sale-dl">
          <div><dt>基準価額（1口）</dt><dd class="num">{navFmt(nav)}</dd></div>
          <div><dt>購入・売却の手数料</dt><dd>なし（信託報酬 年{effFee(d).toFixed(2)}% はファンド内で差し引き）</dd></div>
          {h && <div><dt>保有</dt><dd class="num">{unitsFmt(h.u)}口・{yen(Math.round(holdVal))}</dd></div>}
        </dl>
        {side === 'buy' ? (
          <>
            <div class="field">
              <label for="fd-amt">購入金額（{MIN_ORDER}円から・1円単位）</label>
              <YenInput id="fd-amt" value={amount} onChange={setAmount} label="購入金額" />
              <div class="pct-row">{[10_000, 100_000, 1_000_000].map((v) => <button class="btn sm" onClick={() => setAmount(v)}>{yen(v)}</button>)}<button class="btn sm" onClick={() => setAmount(Math.floor(g.s.cash))}>現金すべて</button></div>
            </div>
            <p class="small">約 <b class="num">{unitsFmt(amount / nav)}</b> 口（端数の口数で買えます）。今の基準価額ですぐに約定します。</p>
          </>
        ) : (
          <>
            <div class="field">
              <label for="fd-samt">売却金額</label>
              <YenInput id="fd-samt" value={Math.round(sellAll ? holdVal : amount)} onChange={(v) => { setSellAll(false); setAmount(v); }} label="売却金額" />
              <div class="pct-row">{[0.25, 0.5].map((k) => <button class="btn sm" onClick={() => { setSellAll(false); setAmount(Math.floor(holdVal * k)); }}>{k * 100}%</button>)}<button class={cls('btn sm', sellAll && 'on')} onClick={() => setSellAll(true)}>すべて</button></div>
            </div>
            <p class="small">{unitsFmt(sellUnits)}口を解約します。見込み損益 <b class={cls('num', plEst >= 0 ? 'up' : 'down')}>{signedYen(plEst)}</b>（税引前）</p>
          </>
        )}
        <div class="row sheet-actions" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <span class="small">現金 <b class="num">{yen(Math.floor(g.s.cash))}</b></span>
          <div class="row">
            <button class="btn" onClick={onClose}>やめる</button>
            {side === 'buy'
              ? <button class="btn buy" disabled={!!buyErr} title={buyErr ?? undefined} onClick={submit}>{yen(amount)}購入する</button>
              : <button class="btn sell" disabled={!(sellUnits > 0)} onClick={submit}>売却する</button>}
          </div>
        </div>
        {side === 'buy' && buyErr && <p class="tiny down" role="alert">{buyErr}</p>}
      </div>
    </Modal>
  );
}

/** 期間リターンのセル（未算出は「—」と注記） */
export function RetCell({ v, title }: { v: number | null; title?: string }) {
  return <td class={cls('num', rTone(v))} title={v === null ? '記録が足りないため未算出' : title}>{rp(v)}</td>;
}

/** 比較するファンド（画面をまたいで保持、最大5本） */
import { signal } from '@preact/signals';
export const compareIds = signal<string[]>(['gac', 'a500', 'bond']);
export function toggleCompare(id: string) {
  const cur = compareIds.value;
  if (cur.includes(id)) compareIds.value = cur.filter((x) => x !== id);
  else if (cur.length >= 5) toast('比較できるのは5本までです', 'neu');
  else compareIds.value = [...cur, id];
}
/** そのファンドを積立先に含む有効なプラン数 */
export function plansFor(id: string) { return game.funds.st.plans.filter((p) => p.items.some((x) => x.t === 'fund' && x.id === id)); }
