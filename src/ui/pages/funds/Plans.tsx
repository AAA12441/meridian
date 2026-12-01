// 積立投資：ダッシュボード・積立設定の作成と管理・実行履歴
import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { AlertTriangle, CalendarClock, Pause, Pencil, Play, Plus, Repeat, Target, Trash2, X } from 'lucide-preact';
import { FUND_DEFS, FUND_MAP, type FundId } from '../../../engine/funds/defs';
import { MIN_ORDER } from '../../../engine/funds/sim';
import type { Plan, PlanFreq, PlanItem, PlanMode, ShortRule } from '../../../engine/funds/types';
import { WEEKDAY_JA } from '../../../engine/calendar';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel, signedYen, yen } from '../../format';
import { Donut, Empty, Modal, Toggle } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { sfx } from '../../sfx';
import { FundLogo, rp, rTone, YenInput } from './shared';

/** 他の画面から「この銘柄で積立」を始めるときの下書き */
export const planDraft = signal<Partial<Plan> | null>(null);

const FREQ_NAME: Record<PlanFreq, string> = { daily: '毎日', weekly: '毎週', biweekly: '隔週', monthly: '毎月', quarterly: '3か月ごと', yearly: '毎年', custom: 'カスタム', payday: '給料日（入金後）' };
const MODE_NAME: Record<PlanMode, string> = { fixed: '固定金額', income: '収入連動', cash: '現金残高連動', surplus: '余剰資金' };
const SHORT_NAME: Record<ShortRule, string> = { skip: '今回はスキップ', partial: '使える額の範囲で積立', pause: '積立を一時停止' };
const STATUS: Record<string, { l: string; c: string }> = { ok: { l: '実行', c: 'pos' }, partial: { l: '一部実行', c: 'gold' }, skip: { l: '見送り', c: '' }, paused: { l: '一時停止', c: 'neg' }, fail: { l: '失敗', c: 'neg' } };
const COLORS = ['#d1a954', '#5b8def', '#1ec98f', '#c4632a', '#a38ad6', '#2f8f8a', '#e06c8a', '#8a9ab2'];

export function freqLabel(p: Plan) {
  switch (p.freq) {
    case 'weekly': return `毎週${WEEKDAY_JA[p.wd]}曜`;
    case 'biweekly': return `隔週${WEEKDAY_JA[p.wd]}曜`;
    case 'monthly': return `毎月${p.dom}日`;
    case 'quarterly': return `3か月ごと（${p.mon + 1}か月目の${p.dom}日）`;
    case 'yearly': return `毎年${((p.mon + 3) % 12) + 1}月${p.dom}日`;
    case 'custom': return `${p.every}日ごと`;
    case 'payday': return '給料日・賞与日（入金後）';
    default: return '毎日';
  }
}
export function amountLabel(p: Plan) {
  const cap = p.cap > 0 ? `・上限${yen(p.cap)}` : '';
  switch (p.mode) {
    case 'fixed': return yen(p.amount);
    case 'income': return `収入の${p.pct}%${cap}`;
    case 'cash': return `現金残高の${p.pct}%${cap}`;
    case 'surplus': return `${yen(p.minCash)}を超える余剰資金${cap}`;
  }
}
const itemName = (x: { t: 'fund' | 'stock'; id: string }) => (x.t === 'fund' ? FUND_MAP[x.id as FundId]?.short ?? x.id : game.company(x.id)?.name ?? x.id);

export function PlansPage() {
  rev.value;
  const g = game;
  const fs = g.funds;
  const st = fs.st;
  const [edit, setEdit] = useState<Partial<Plan> | null>(planDraft.value ? { ...planDraft.value } : null);
  useEffect(() => { planDraft.value = null; }, []);
  const [onlyFail, setOnlyFail] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Plan | null>(null);
  const value = fs.assets();
  const principal = fs.principal();
  const dist = fs.distTotal();
  const active = st.plans.filter((p) => p.enabled);
  const monthly = active.reduce((a, p) => a + fs.monthlyAmount(p), 0);
  const next = active.map((p) => ({ p, d: fs.nextDue(p) })).filter((x) => x.d !== null).sort((a, b) => a.d! - b.d!)[0];
  const goals = st.plans.filter((p) => p.goal > 0);
  const goalRate = goals.length ? goals.reduce((a, p) => a + Math.min(1, fs.planValue(p) / p.goal), 0) / goals.length : null;
  const first = st.plans.length ? Math.min(...st.plans.map((p) => p.created)) : null;
  const held = Object.entries(st.hold).map(([id, h]) => ({ id, v: h.u * fs.navNow(id) })).sort((a, b) => b.v - a.v);
  const runs = onlyFail ? st.runs.filter((r) => r.status !== 'ok') : st.runs;
  const gain = value - principal;
  return (
    <>
      <div class="page-head">
        <div><h1>積立投資</h1><p>決めた金額・頻度で自動的に購入します。資金は共通ウォレットの現金から引き落とされ、借入れはしません</p></div>
        <button class="btn buy" onClick={() => setEdit({})}><Plus />積立を新しく作る</button>
      </div>
      <div class="wx-kpis k8 fd-kpis">
        <div class="wx-stat"><span class="l">投資信託の評価額</span><span class="v num">{yen(Math.round(value))}</span><span class="s">{held.length}本</span></div>
        <div class="wx-stat"><span class="l">累計の投資元本</span><span class="v num">{yen(Math.round(principal))}</span><span class="s">現金から払い込んだ額</span></div>
        <div class="wx-stat"><span class="l">累計の運用損益</span><span class={cls('v num', rTone(gain))}>{signedYen(Math.round(gain))}</span><span class="s">{principal ? rp(value / principal - 1) : '—'}（分配金の再投資を含む）</span></div>
        <div class="wx-stat"><span class="l">受け取った分配金</span><span class="v num">{yen(Math.round(dist))}</span><span class="s">税引後</span></div>
        <div class="wx-stat"><span class="l">1か月の積立予定額</span><span class="v num">{yen(Math.round(monthly))}</span><span class="s">固定金額・上限額から計算</span></div>
        <div class="wx-stat"><span class="l">次回の積立</span><span class="v num">{next ? dayLabel(next.d!).replace(/^\d+年目 /, '') : '—'}</span><span class="s">{next ? next.p.name : '有効な積立なし'}</span></div>
        <div class="wx-stat"><span class="l">有効な積立</span><span class="v num">{active.length}／{st.plans.length}件</span><span class="s">{first !== null ? `開始から${Math.max(0, g.day - first)}日` : 'まだありません'}</span></div>
        <div class="wx-stat"><span class="l">資産目標の達成率</span><span class="v num">{goalRate === null ? '—' : `${Math.round(goalRate * 100)}%`}</span><span class="s">{goals.length ? `目標のある${goals.length}件の平均` : '目標は未設定'}</span></div>
      </div>

      <div class="grid g-12" style={{ marginTop: 12 }}>
        <section class="panel span-8">
          <div class="panel-head"><h2><Repeat />資産の推移</h2><span class="tiny sub">入金による増加と運用による増加を分けて表示</span></div>
          <div class="panel-body">
            <PrincipalBar principal={principal} value={value} />
            {st.track.length < 3 ? <Empty>投資信託を買うと、評価額と元本の推移がここに表示されます。</Empty> : (
              <SeriesChart height={230} fmt={(v) => `¥${Math.round(v).toLocaleString('ja-JP')}`} series={[
                { name: '評価額', color: '#d1a954', data: st.track.map(([d, v]) => ({ d, v })), area: true },
                { name: '払込元本', color: '#8a9ab2', data: st.track.map(([d, , p]) => ({ d, v: p })) },
              ]} />
            )}
          </div>
        </section>
        <section class="panel span-4">
          <div class="panel-head"><h2>ファンド別の構成</h2></div>
          <div class="panel-body fd-donut">
            {held.length === 0 ? <Empty>保有しているファンドはありません。</Empty> : (
              <>
                <Donut size={150} slices={held.map((x, i) => ({ label: FUND_MAP[x.id as FundId].short, value: x.v, color: COLORS[i % COLORS.length] }))} center={<span class="small num">{held.length}本</span>} />
                <ul class="fd-legend">{held.map((x, i) => <li><i style={{ background: COLORS[i % COLORS.length] }} /><a href={hrefOf(`/fund/${x.id}`)}>{FUND_MAP[x.id as FundId].short}</a><span class="num">{rp(x.v / value).replace('+', '')}</span></li>)}</ul>
              </>
            )}
          </div>
        </section>

        <section class="panel span-12">
          <div class="panel-head"><h2><CalendarClock />積立の設定</h2><span class="tiny sub">積立を止めても、買った資産はそのまま保有します</span></div>
          {st.plans.length === 0 ? (
            <div class="panel-body"><Empty>まだ積立がありません。「積立を新しく作る」から、積立先・金額・頻度を決めて始められます。</Empty></div>
          ) : (
            <ul class="fd-plans">
              {st.plans.map((p) => {
                const nd = fs.nextDue(p);
                const pv = fs.planValue(p);
                return (
                  <li class={cls('fd-plan', !p.enabled && 'off')}>
                    <div class="fd-plan-h">
                      <Toggle checked={p.enabled} onChange={(v) => fs.setPlanEnabled(p.id, v)} label={`${p.name}を${p.enabled ? '停止' : '再開'}`} />
                      <div class="fd-plan-t">
                        <b>{p.name}</b>
                        <span class="small sub">{amountLabel(p)}・{freqLabel(p)}{p.end !== null ? `・${dayLabel(p.end)}まで` : ''}</span>
                      </div>
                      <div class="fd-plan-n small">
                        <span class="sub">次回</span> <b class="num">{p.enabled && nd !== null ? dayLabel(nd) : p.enabled ? '終了' : '停止中'}</b>
                      </div>
                      <div class="row">
                        <button class="btn sm" onClick={() => setEdit({ ...p })}><Pencil />編集</button>
                        <button class="btn sm ghost" onClick={() => fs.setPlanEnabled(p.id, !p.enabled)}>{p.enabled ? <><Pause />一時停止</> : <><Play />再開</>}</button>
                        <button class="btn sm ghost" onClick={() => setConfirmDel(p)} aria-label={`${p.name}を解除`}><Trash2 /></button>
                      </div>
                    </div>
                    <AllocBar items={p.items} />
                    <div class="fd-plan-f small">
                      <span><span class="sub">累計の積立額</span> <b class="num">{yen(Math.round(p.invested))}</b>（{p.runs}回）</span>
                      <span><span class="sub">積立先の評価額</span> <b class="num">{yen(Math.round(pv))}</b></span>
                      {p.goal > 0 && <span class="fd-goal"><Target /><span class="sub">目標</span> <b class="num">{yen(p.goal)}</b><span class="wx-hbar"><i style={{ width: `${Math.min(100, (pv / p.goal) * 100)}%`, background: p.goalHit ? 'var(--up)' : 'var(--gold)' }} /></span><span class="num">{Math.round((pv / p.goal) * 100)}%</span></span>}
                      {p.minCash > 0 && <span><span class="sub">手元に残す額</span> <b class="num">{yen(p.minCash)}</b></span>}
                      <span><span class="sub">残高不足のとき</span> {SHORT_NAME[p.onShort]}</span>
                      {p.useTarget && <span class="tag gold">目標配分で配分を調整</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section class="panel span-12">
          <div class="panel-head">
            <h2><Repeat />積立の実行履歴</h2>
            <span class="seg" role="group" aria-label="表示"><button class={cls(!onlyFail && 'on')} aria-pressed={!onlyFail} onClick={() => setOnlyFail(false)}>すべて</button><button class={cls(onlyFail && 'on')} aria-pressed={onlyFail} onClick={() => setOnlyFail(true)}>見送り・失敗</button></span>
          </div>
          {runs.length === 0 ? <Empty>{onlyFail ? '見送り・失敗した積立はありません。' : 'まだ積立は実行されていません。'}</Empty> : (
            <div class="table-wrap">
              <table class="t">
                <thead><tr><th>日付</th><th>積立</th><th class="num">予定額</th><th class="num">購入額</th><th>結果</th><th class="hide-sm">内訳・理由</th><th class="hide-sm">実行ID</th></tr></thead>
                <tbody>
                  {runs.slice(0, 60).map((r) => {
                    const p = st.plans.find((x) => x.id === r.plan);
                    return (
                      <tr>
                        <td class="small">{dayLabel(r.d)}</td>
                        <td>{p?.name ?? `（解除済み #${r.plan}）`}</td>
                        <td class="num">{yen(r.want)}</td>
                        <td class="num">{yen(Math.round(r.amt))}</td>
                        <td><span class={cls('tag', STATUS[r.status].c)}>{STATUS[r.status].l}</span></td>
                        <td class="hide-sm small fd-wrap">{r.reason ?? r.items.map((x) => `${itemName(x)} ${yen(Math.round(x.amt))}`).join('、')}</td>
                        <td class="hide-sm tiny mute num">{r.key}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {edit && <PlanEditor init={edit} onClose={() => setEdit(null)} />}
      {confirmDel && (
        <Modal title="積立を解除しますか？" onClose={() => setConfirmDel(null)}>
          <p class="small">「{confirmDel.name}」の設定を削除します。これまでに買ったファンド・株式は売却されず、そのまま保有します。実行履歴も残ります。</p>
          <div class="row sheet-actions" style={{ justifyContent: 'flex-end' }}>
            <button class="btn" onClick={() => setConfirmDel(null)}>やめる</button>
            <button class="btn sell" onClick={() => { fs.removePlan(confirmDel.id); toast(`「${confirmDel.name}」を解除しました`, 'neu', '保有している資産はそのままです'); setConfirmDel(null); }}>解除する</button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** 元本と運用益の内訳（入金による増加と運用による増加を区別） */
function PrincipalBar({ principal, value }: { principal: number; value: number }) {
  if (value <= 0 && principal <= 0) return null;
  const gain = value - principal;
  const max = Math.max(value, principal);
  return (
    <div class="fd-pbar" aria-label={`元本 ${yen(Math.round(principal))}、運用損益 ${signedYen(Math.round(gain))}`}>
      <div class="fd-pbar-track">
        <i class="p" style={{ width: `${(Math.min(principal, value) / max) * 100}%` }} />
        {gain > 0 ? <i class="g" style={{ width: `${(gain / max) * 100}%` }} /> : <i class="l" style={{ width: `${(-gain / max) * 100}%` }} />}
      </div>
      <div class="row wrap small">
        <span><i class="dot p" />払込元本 <b class="num">{yen(Math.round(principal))}</b></span>
        <span><i class={cls('dot', gain >= 0 ? 'g' : 'l')} />{gain >= 0 ? '運用益' : '運用損'} <b class={cls('num', rTone(gain))}>{signedYen(Math.round(gain))}</b></span>
      </div>
    </div>
  );
}

/** 配分の可視化 */
export function AllocBar({ items }: { items: PlanItem[] }) {
  return (
    <div class="fd-alloc">
      <div class="fd-alloc-bar">{items.map((x, i) => <i style={{ width: `${x.w}%`, background: COLORS[i % COLORS.length] }} title={`${itemName(x)} ${x.w}%`} />)}</div>
      <ul class="fd-legend inline">{items.map((x, i) => <li><i style={{ background: COLORS[i % COLORS.length] }} />{x.t === 'fund' ? <a href={hrefOf(`/fund/${x.id}`)}>{itemName(x)}</a> : <a href={hrefOf(`/stock/${x.id}`)}>{itemName(x)}（個別株）</a>}<span class="num">{x.w}%</span></li>)}</ul>
    </div>
  );
}

/** 積立に回さずに残しておく現金の内訳 */
function ReserveNote() {
  const b = game.reserveBreakdown();
  if (b.total <= 0) return null;
  const parts = [b.store > 0 && `コンビニの運転資金 ${yen(b.store)}（固定費の3日分${b.store > 0 ? '' : ''}）`, b.loans > 0 && `不動産ローンの返済 ${yen(b.loans)}`, b.arrears > 0 && `コンビニの未払い ${yen(b.arrears)}`].filter(Boolean);
  return <p class="tiny sub">現金のうち {yen(b.total)} は積立に使わずに残します：{parts.join('・')}。商品の仕入れはその日の売上で賄われるので含めていません。</p>;
}

function PlanEditor({ init, onClose }: { init: Partial<Plan>; onClose: () => void }) {
  const g = game;
  const fs = g.funds;
  const isNew = init.id === undefined;
  const [p, setP] = useState<Partial<Plan>>({
    name: '', mode: 'fixed', amount: 30_000, pct: 20, incomeSrc: ['conv', 'rent', 'dividend'], cap: 0, minCash: 0, freq: 'monthly', dom: 1, mon: 0, wd: 0, every: 10,
    start: g.day + 1, end: null, items: [{ t: 'fund', id: 'gac', w: 100 }], onShort: 'partial', useTarget: false, goal: 0, ...init,
  });
  const [addStock, setAddStock] = useState('');
  const set = (patch: Partial<Plan>) => setP({ ...p, ...patch });
  const items = p.items ?? [];
  const sum = items.reduce((a, x) => a + x.w, 0);
  const err = fs.validatePlan({ ...p, end: p.end ?? null } as Plan);
  const preview = useMemo(() => {
    const tmp = { ...p, id: -1, enabled: true, lastDay: -1, incBase: fs.incomeOf(p as Plan), invested: 0, runs: 0, created: g.day, end: p.end ?? null } as Plan;
    return { next: fs.nextDue(tmp, Math.max(g.day + 1, tmp.start)), amt: err ? 0 : fs.planAmount(tmp), monthly: fs.monthlyAmount(tmp), avail: fs.planCash(tmp) };
  }, [JSON.stringify(p)]);
  const setW = (i: number, w: number) => set({ items: items.map((x, j) => (j === i ? { ...x, w: Math.max(0, Math.min(100, Math.round(w * 10) / 10)) } : x)) });
  const even = () => {
    const n = items.length;
    const base = Math.floor((100 / n) * 10) / 10;
    set({ items: items.map((x, i) => ({ ...x, w: i === 0 ? Math.round((100 - base * (n - 1)) * 10) / 10 : base })) });
  };
  const addFund = (id: string) => { if (!id || items.some((x) => x.t === 'fund' && x.id === id)) return; set({ items: [...items, { t: 'fund', id, w: 0 }] }); };
  const addStk = (id: string) => { if (!id || items.some((x) => x.t === 'stock' && x.id === id)) return; set({ items: [...items, { t: 'stock', id, w: 0 }] }); setAddStock(''); };
  const save = (enable: boolean) => {
    const input = { ...p, enabled: enable, end: p.end ?? null };
    const r = isNew ? fs.createPlan(input) : fs.updatePlan(init.id!, input);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return; }
    if (!isNew && enable !== r.plan.enabled) fs.setPlanEnabled(r.plan.id, enable);
    toast(enable ? `「${r.plan.name}」を開始しました` : `「${r.plan.name}」を保存しました（停止中）`, enable ? 'pos' : 'neu', enable && preview.next !== null ? `次回 ${dayLabel(preview.next)}` : undefined);
    onClose();
  };
  const stocks = g.s.companies.filter((c) => c.status === 'listed').sort((a, b) => b.price * b.shares - a.price * a.shares);
  const endMonths = p.end === null || p.end === undefined ? 0 : Math.max(1, Math.round((p.end - (p.start ?? g.day)) / 20));
  return (
    <Modal wide title={isNew ? '積立を作る' : `「${init.name}」を編集`} onClose={onClose}>
      <div class="fd-editor">
        <div class="field"><label for="pl-name">積立の名前</label><input id="pl-name" class="input" maxLength={30} placeholder="例：老後の資産づくり" value={p.name} onInput={(e) => set({ name: e.currentTarget.value })} /></div>

        <fieldset class="fd-fs">
          <legend>積立先と配分</legend>
          <ul class="fd-items">
            {items.map((x, i) => (
              <li>
                {x.t === 'fund' ? <FundLogo id={x.id} size={22} /> : <span class="tag">個別株</span>}
                <span class="fd-items-n" title={itemName(x)}>{itemName(x)}</span>
                <input type="range" min={0} max={100} step={5} value={x.w} aria-label={`${itemName(x)}の配分`} onInput={(e) => setW(i, Number(e.currentTarget.value))} />
                <div class="input-group fd-w"><input class="input num" inputMode="decimal" value={x.w} aria-label={`${itemName(x)}の配分（%）`} onInput={(e) => setW(i, Number(e.currentTarget.value.replace(/[^\d.]/g, '')) || 0)} /><span class="suffix">%</span></div>
                <button class="btn sm ghost" aria-label={`${itemName(x)}を外す`} onClick={() => set({ items: items.filter((_, j) => j !== i) })}><X /></button>
              </li>
            ))}
          </ul>
          <AllocBar items={items.filter((x) => x.w > 0)} />
          <div class="row wrap">
            <select class="input sm" value="" onChange={(e) => addFund(e.currentTarget.value)} aria-label="ファンドを追加"><option value="">＋ ファンドを追加</option>{FUND_DEFS.filter((d) => !items.some((x) => x.t === 'fund' && x.id === d.id)).map((d) => <option value={d.id}>{d.name}</option>)}</select>
            <select class="input sm" value={addStock} onChange={(e) => addStk(e.currentTarget.value)} aria-label="個別株を追加"><option value="">＋ 個別株を追加</option>{stocks.slice(0, 120).map((c) => <option value={c.id}>{c.name}（{c.ticker}）</option>)}</select>
            <button class="btn sm" onClick={even} disabled={items.length < 2}>均等に配分</button>
            <span class={cls('small num', Math.abs(sum - 100) < 0.01 ? 'up' : 'down')} role="status">合計 {Math.round(sum * 10) / 10}%</span>
          </div>
          {items.some((x) => x.t === 'stock') && <p class="tiny sub">個別株は1株単位で、予算で買える株数だけ買います。1株に届かない残りは現金のまま残ります（売買手数料がかかります）。</p>}
        </fieldset>

        <fieldset class="fd-fs">
          <legend>金額</legend>
          <div class="seg" role="group" aria-label="積立方法">{(Object.keys(MODE_NAME) as PlanMode[]).map((m) => <button class={cls(p.mode === m && 'on')} aria-pressed={p.mode === m} onClick={() => set({ mode: m })}>{MODE_NAME[m]}</button>)}</div>
          <div class="fd-grid2">
            {p.mode === 'fixed' && <div class="field"><label for="pl-amt">1回の積立金額（{MIN_ORDER}円から）</label><YenInput id="pl-amt" value={p.amount ?? 0} onChange={(v) => set({ amount: v })} label="積立金額" /></div>}
            {(p.mode === 'income' || p.mode === 'cash') && <div class="field"><label for="pl-pct">{p.mode === 'income' ? '前回の積立日からの収入のうち' : '積立日の現金残高のうち'}</label><div class="input-group"><input id="pl-pct" class="input num" inputMode="decimal" value={p.pct} onInput={(e) => set({ pct: Number(e.currentTarget.value.replace(/[^\d.]/g, '')) || 0 })} /><span class="suffix">%</span></div></div>}
            {p.mode === 'income' && (
              <div class="field"><span class="lab">対象の収入</span>
                <div class="chips">{([['salary', '給与（手取り）'], ['bonus', '賞与（手取り）'], ['side', '副業収入'], ['conv', 'コンビニの純利益'], ['rent', '不動産の純家賃収入'], ['dividend', '配当・分配金']] as const).map(([k, l]) => {
                  const on = (p.incomeSrc ?? []).includes(k);
                  return <button class={cls('chip', on && 'on')} aria-pressed={on} onClick={() => set({ incomeSrc: on ? (p.incomeSrc ?? []).filter((x) => x !== k) : [...(p.incomeSrc ?? []), k] })}>{l}</button>;
                })}</div>
              </div>
            )}
            <div class="field"><label for="pl-min">手元に残す最低現金残高{p.mode === 'surplus' ? '（これを超えた分を積立）' : ''}</label><YenInput id="pl-min" value={p.minCash ?? 0} onChange={(v) => set({ minCash: v })} label="最低現金残高" step={10_000} /></div>
            <div class="field"><label for="pl-cap">1回の上限額（0は上限なし）</label><YenInput id="pl-cap" value={p.cap ?? 0} onChange={(v) => set({ cap: v })} label="上限額" step={10_000} /></div>
            <div class="field"><label for="pl-short">現金が足りないとき</label><select id="pl-short" class="input" value={p.onShort} onChange={(e) => set({ onShort: e.currentTarget.value as ShortRule })}>{(Object.keys(SHORT_NAME) as ShortRule[]).map((k) => <option value={k}>{SHORT_NAME[k]}</option>)}</select></div>
          </div>
          <p class="tiny sub">指値注文で拘束中の資金、コンビニの運転資金（直近の経費3日分）、不動産ローンの1か月分の返済予定額は、積立に使いません。</p>
        </fieldset>

        <fieldset class="fd-fs">
          <legend>頻度と期間</legend>
          <div class="seg wrap" role="group" aria-label="頻度">{(Object.keys(FREQ_NAME) as PlanFreq[]).map((f) => <button class={cls(p.freq === f && 'on')} aria-pressed={p.freq === f} onClick={() => set({ freq: f })}>{FREQ_NAME[f]}</button>)}</div>
          <div class="fd-grid2">
            {(p.freq === 'weekly' || p.freq === 'biweekly') && <div class="field"><label for="pl-wd">曜日</label><select id="pl-wd" class="input" value={p.wd} onChange={(e) => set({ wd: Number(e.currentTarget.value) })}>{WEEKDAY_JA.map((w, i) => <option value={i}>{w}曜日</option>)}</select></div>}
            {(p.freq === 'quarterly') && <div class="field"><label for="pl-mon">何か月目</label><select id="pl-mon" class="input" value={p.mon} onChange={(e) => set({ mon: Number(e.currentTarget.value) })}>{[0, 1, 2].map((m) => <option value={m}>{m + 1}か月目</option>)}</select></div>}
            {(p.freq === 'yearly') && <div class="field"><label for="pl-mon2">月</label><select id="pl-mon2" class="input" value={p.mon} onChange={(e) => set({ mon: Number(e.currentTarget.value) })}>{Array.from({ length: 12 }, (_, m) => <option value={m}>{((m + 3) % 12) + 1}月</option>)}</select></div>}
            {(p.freq === 'monthly' || p.freq === 'quarterly' || p.freq === 'yearly') && <div class="field"><label for="pl-dom">積立日（1か月は20日）</label><select id="pl-dom" class="input" value={p.dom} onChange={(e) => set({ dom: Number(e.currentTarget.value) })}>{Array.from({ length: 20 }, (_, i) => <option value={i + 1}>{i + 1}日{i === 19 ? '（月末）' : ''}</option>)}</select></div>}
            {p.freq === 'custom' && <div class="field"><label for="pl-every">間隔（日）</label><input id="pl-every" class="input num" inputMode="numeric" value={p.every} onInput={(e) => set({ every: Math.max(1, Number(e.currentTarget.value.replace(/\D/g, '')) || 1) })} /></div>}
            <div class="field"><label for="pl-start">開始</label><select id="pl-start" class="input" value={Math.max(1, (p.start ?? g.day + 1) - g.day)} onChange={(e) => set({ start: g.day + Number(e.currentTarget.value) })}>{[1, 5, 10, 20, 40, 60].map((n) => <option value={n}>{n === 1 ? '明日から' : `${n}日後から`}（{dayLabel(g.day + n)}）</option>)}</select></div>
            <div class="field"><label for="pl-end">終了</label><select id="pl-end" class="input" value={endMonths} onChange={(e) => { const m = Number(e.currentTarget.value); set({ end: m ? (p.start ?? g.day + 1) + m * 20 - 1 : null }); }}>{[0, 6, 12, 36, 60, 120, 240].map((m) => <option value={m}>{m === 0 ? '終了日なし' : m >= 12 ? `${m / 12}年間` : `${m}か月間`}</option>)}</select></div>
          </div>
          <p class="tiny sub">市場は毎日開いているため休場日はありません。1か月は20日なので「存在しない日付」は起きません。ゲームを高速で進めても、各積立日に1回ずつ実行されます（実行IDで二重購入を防止）。</p>
        </fieldset>

        <fieldset class="fd-fs">
          <legend>目標</legend>
          <div class="fd-grid2">
            <div class="field"><label for="pl-goal">目標資産額（積立先の評価額、0は設定なし）</label><YenInput id="pl-goal" value={p.goal ?? 0} onChange={(v) => set({ goal: v })} label="目標資産額" step={100_000} /></div>
            <div class="field"><span class="lab">目標配分に合わせる</span><Toggle checked={!!p.useTarget} onChange={(v) => set({ useTarget: v })} label="目標配分で配分を調整" /><span class="tiny sub">オンにすると、<a href={hrefOf('/funds/analysis')}>目標資産配分</a>に足りない区分の積立先へ多めに配分します（売却はしません）</span></div>
          </div>
        </fieldset>

        <div class="fd-preview" role="status">
          <span><span class="sub small">次回の積立日</span> <b class="num">{preview.next !== null ? dayLabel(preview.next) : '—'}</b></span>
          <span><span class="sub small">今の条件での1回の額</span> <b class="num">{yen(preview.amt)}</b></span>
          <span><span class="sub small">1か月あたり（目安）</span> <b class="num">{yen(Math.round(preview.monthly))}</b></span>
          <span><span class="sub small">積立に使える現金</span> <b class="num">{yen(Math.floor(preview.avail))}</b></span>
        </div>
        <ReserveNote />
        {err && <p class="small down" role="alert"><AlertTriangle style={{ width: 14, height: 14, verticalAlign: '-2px' }} /> {err}</p>}
        <div class="row sheet-actions" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button class="btn" onClick={onClose}>やめる</button>
          <button class="btn" disabled={!!err} onClick={() => save(false)}>停止中のまま保存</button>
          <button class="btn buy" disabled={!!err} onClick={() => save(true)}>{isNew ? '保存して積立を開始' : '保存して有効にする'}</button>
        </div>
      </div>
    </Modal>
  );
}
