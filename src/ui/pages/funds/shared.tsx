// 投資信託の画面で共通に使う部品
import { useEffect, useRef, useState } from 'preact/hooks';
import { CAT_NAME, FUND_MAP, MGR, type FundDef, type FundId } from '../../../engine/funds/defs';
import { fundStats, type FundStats } from '../../../engine/funds/analytics';
import { MIN_ORDER } from '../../../engine/funds/sim';
import { TAX_RATE } from '../../../engine/data';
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

/** 口数の入力（小数あり・全角数字も可） */
export function UnitsInput({ value, onChange, label, id, max }: { value: number; onChange: (v: number) => void; label: string; id?: string; max?: number }) {
  const fmt = (v: number) => (v ? String(Math.round(v * 10000) / 10000) : '');
  const [txt, setTxt] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(fmt(value)); }, [value]);
  return (
    <div class="input-group">
      <input id={id} class="input num" inputMode="decimal" aria-label={label} value={txt} placeholder="0"
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setTxt(fmt(value)); }}
        onInput={(e) => {
          const raw = (e.currentTarget.value || '').replace(/[０-９．]/g, (c) => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xfee0))).replace(/[^\d.]/g, '');
          setTxt(e.currentTarget.value);
          const n = Math.max(0, Number(raw) || 0);
          onChange(max !== undefined ? Math.min(max, n) : n);
        }} />
      <span class="suffix">口</span>
    </div>
  );
}

type BuyMode = 'yen' | 'units';
type SellMode = 'yen' | 'units' | 'pct';
const SELL_PCTS = [10, 25, 50, 75, 100];

/**
 * 購入・売却（積立の設定は不要）。
 * 買う：金額指定・口数指定。売る：金額指定・口数指定・保有口数の割合（一部・全部）。
 * 約定は今の基準価額。購入・解約の手数料はかからない（信託報酬はファンド内で日々差し引き）。
 */
export function FundTrade({ id, initialSide = 'buy', onClose }: { id: string; initialSide?: 'buy' | 'sell'; onClose: () => void }) {
  rev.value;
  const g = game;
  const d = FUND_MAP[id as FundId];
  const h = g.funds.st.hold[id];
  const nav = g.funds.navNow(id);
  const cash = Math.floor(g.s.cash);
  const [side, setSide] = useState<'buy' | 'sell'>(h ? initialSide : 'buy');
  const [bmode, setBmode] = useState<BuyMode>('yen');
  const [smode, setSmode] = useState<SellMode>('pct');
  const [amount, setAmount] = useState(100_000);
  const [units, setUnits] = useState(10);
  const [samount, setSamount] = useState(0);
  const [sunits, setSunits] = useState(0);
  const [pct, setPct] = useState(100);
  const holdU = h?.u ?? 0;
  const holdVal = holdU * nav;
  // 買い：金額と口数
  const buyYen = bmode === 'yen' ? Math.floor(amount) : g.funds.costOfUnits(id, units);
  const buyU = buyYen / nav;
  const afterU = holdU + buyU;
  const afterCost = (h?.cost ?? 0) + buyYen;
  const buyErr = buyYen < MIN_ORDER ? `${MIN_ORDER.toLocaleString()}円以上で指定してください` : buyYen > cash ? '現金が足りません' : null;
  // 売り：口数に直す
  const sellU = !h ? 0 : smode === 'pct' ? (pct >= 100 ? holdU : holdU * pct / 100) : smode === 'units' ? Math.min(holdU, sunits) : Math.min(holdU, samount / nav);
  const sellAmt = Math.floor(sellU * nav);
  const sellCost = h && holdU > 0 ? h.cost * (sellU / holdU) : 0;
  const plEst = sellAmt - sellCost;
  const taxEst = g.s.tax?.on === false ? 0 : Math.max(0, Math.floor(plEst * TAX_RATE));
  const sellErr = !(sellU > 0) ? '売却する口数を指定してください' : sellAmt < 1 ? '1円未満になるため売却できません' : null;
  const realized = g.funds.st.realized?.[id] ?? 0;
  const submit = () => {
    if (side === 'buy') {
      const r = g.funds.buy(id, buyYen);
      if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
      toast(`${d.short}を${yen(buyYen)}${h ? '追加購入' : '購入'}しました`, 'pos', `基準価額 ${navFmt(r.nav)}・${unitsFmt(r.units)}口`);
    } else {
      const r = g.funds.sell(id, sellU);
      if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
      toast(`${d.short}を${unitsFmt(sellU)}口売却し、${yen(r.amount)}を受け取りました`, r.pl >= 0 ? 'pos' : 'neg', `実現損益 ${signedYen(Math.round(r.pl))}（税引前）`);
    }
    onClose();
  };
  const Row = ({ k, v, tone }: { k: string; v: string; tone?: string }) => <div><dt>{k}</dt><dd class={cls('num', tone)}>{v}</dd></div>;
  return (
    <Modal title={`${d.short}の${side === 'buy' ? (h ? '追加購入' : '購入') : '売却'}`} onClose={onClose}>
      <div class="fd-trade">
        {h && (
          <div class="seg buy-sell" role="group" aria-label="売買" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button class={cls('b', side === 'buy' && 'on')} onClick={() => setSide('buy')} aria-pressed={side === 'buy'}>買う</button>
            <button class={cls('s', side === 'sell' && 'on')} onClick={() => setSide('sell')} aria-pressed={side === 'sell'}>売る</button>
          </div>
        )}
        <dl class="sale-dl">
          <div><dt>現在の基準価額（1口）</dt><dd class="num">{navFmt(nav)}</dd></div>
          {h && <div><dt>保有</dt><dd class="num">{unitsFmt(holdU)}口・{yen(Math.round(holdVal))}</dd></div>}
          {h && <div><dt>平均取得単価</dt><dd class="num">{navFmt(h.cost / holdU)}</dd></div>}
        </dl>
        {side === 'buy' ? (
          <>
            <div class="seg" role="group" aria-label="指定の方法" style={{ marginTop: 8 }}>
              <button class={cls(bmode === 'yen' && 'on')} aria-pressed={bmode === 'yen'} onClick={() => setBmode('yen')}>金額で指定</button>
              <button class={cls(bmode === 'units' && 'on')} aria-pressed={bmode === 'units'} onClick={() => setBmode('units')}>口数で指定</button>
            </div>
            {bmode === 'yen' ? (
              <div class="field">
                <label for="fd-amt">購入金額（{MIN_ORDER.toLocaleString()}円から・1円単位）</label>
                <YenInput id="fd-amt" value={amount} onChange={setAmount} label="購入金額" />
                <div class="pct-row">{[1_000, 10_000, 100_000, 1_000_000].map((v) => <button class="btn sm" onClick={() => setAmount(v)}>{yen(v)}</button>)}<button class="btn sm" onClick={() => setAmount(cash)}>現金すべて</button></div>
              </div>
            ) : (
              <div class="field">
                <label for="fd-units">購入口数（小数で指定できます）</label>
                <UnitsInput id="fd-units" value={units} onChange={setUnits} label="購入口数" />
                <div class="pct-row">{[1, 10, 100].map((v) => <button class="btn sm" onClick={() => setUnits(v)}>{v}口</button>)}<button class="btn sm" onClick={() => setUnits(Math.floor((cash / nav) * 10000) / 10000)}>買える最大</button></div>
              </div>
            )}
            <dl class="sale-dl fd-preview" aria-live="polite">
              <Row k="購入金額" v={yen(buyYen)} />
              <Row k="購入口数" v={`${unitsFmt(buyU)}口`} />
              <Row k="購入時手数料" v="0円（ノーロード）" />
              <Row k="購入後の保有口数" v={`${unitsFmt(afterU)}口`} />
              <Row k="購入後の平均取得単価" v={afterU > 0 ? navFmt(afterCost / afterU) : '—'} />
              <Row k="購入後の現金残高" v={yen(cash - buyYen)} tone={cash - buyYen < 0 ? 'down' : undefined} />
            </dl>
            <p class="tiny sub">今の基準価額ですぐに約定します。信託報酬（年{effFee(d).toFixed(2)}%）は保有中にファンドの純資産から日割りで差し引かれ、現金からは引かれません。</p>
          </>
        ) : (
          <>
            <div class="seg" role="group" aria-label="指定の方法" style={{ marginTop: 8 }}>
              <button class={cls(smode === 'pct' && 'on')} aria-pressed={smode === 'pct'} onClick={() => setSmode('pct')}>割合で指定</button>
              <button class={cls(smode === 'yen' && 'on')} aria-pressed={smode === 'yen'} onClick={() => setSmode('yen')}>金額で指定</button>
              <button class={cls(smode === 'units' && 'on')} aria-pressed={smode === 'units'} onClick={() => setSmode('units')}>口数で指定</button>
            </div>
            {smode === 'pct' && (
              <div class="field">
                <span class="label">保有口数のうち売却する割合</span>
                <div class="pct-row" role="group" aria-label="売却する割合">{SELL_PCTS.map((v) => <button class={cls('btn sm', pct === v && 'on')} aria-pressed={pct === v} onClick={() => setPct(v)}>{v === 100 ? 'すべて' : `${v}%`}</button>)}</div>
              </div>
            )}
            {smode === 'yen' && (
              <div class="field">
                <label for="fd-samt">受け取りたい金額（保有評価額 {yen(Math.floor(holdVal))} まで）</label>
                <YenInput id="fd-samt" value={samount} onChange={(v) => setSamount(Math.min(v, Math.floor(holdVal)))} label="売却金額" />
              </div>
            )}
            {smode === 'units' && (
              <div class="field">
                <label for="fd-sunits">売却口数（保有 {unitsFmt(holdU)}口 まで）</label>
                <UnitsInput id="fd-sunits" value={sunits} onChange={setSunits} label="売却口数" max={holdU} />
              </div>
            )}
            <dl class="sale-dl fd-preview" aria-live="polite">
              <Row k="売却口数" v={`${unitsFmt(sellU)}口`} />
              <Row k="受取額（1円未満切り捨て）" v={yen(sellAmt)} />
              <Row k="解約手数料" v="0円" />
              <Row k="実現損益（税引前）" v={signedYen(Math.round(plEst))} tone={plEst >= 0 ? 'up' : 'down'} />
              <Row k="税金（概算）" v={taxEst > 0 ? `約${yen(taxEst)}` : '0円'} />
              <Row k="売却後の保有口数" v={`${unitsFmt(Math.max(0, holdU - sellU))}口`} />
              <Row k="売却後の現金残高" v={`約${yen(cash + sellAmt - taxEst)}`} />
            </dl>
            {realized !== 0 && <p class="tiny sub">このファンドの実現損益の累計：<b class={cls('num', realized >= 0 ? 'up' : 'down')}>{signedYen(Math.round(realized))}</b></p>}
          </>
        )}
        <div class="row sheet-actions" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <span class="small">現金 <b class="num">{yen(cash)}</b></span>
          <div class="row">
            <button class="btn" onClick={onClose}>やめる</button>
            {side === 'buy'
              ? <button class="btn buy" disabled={!!buyErr} title={buyErr ?? undefined} onClick={submit}>{yen(buyYen)}購入する</button>
              : <button class="btn sell" disabled={!!sellErr} title={sellErr ?? undefined} onClick={submit}>{unitsFmt(sellU)}口を売却する</button>}
          </div>
        </div>
        {side === 'buy' && buyErr && <p class="tiny down" role="alert">{buyErr}</p>}
        {side === 'sell' && sellErr && smode !== 'pct' && <p class="tiny down" role="alert">{sellErr}</p>}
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
