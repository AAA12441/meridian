// 売買提案・実行済み取引・投資成績・提案履歴・提案の詳細
// 注文はプレイヤーが「注文を確定する」を押したときだけ、既存の売買処理で実行する
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ArrowRight, Check, Minus, Plus } from 'lucide-preact';
import { Empty, Modal, Toggle, isMobile } from '../../components/common';
import type { PersonaId, Proposal } from '../../../engine/advisor/types';
import { EVAL_DAYS, EVAL_MAIN, PERSONAS, PERSONA_MAP, PROP_KIND, PROP_STATUS } from '../../../engine/advisor/defs';
import { diffAt, evalDone, isOpen, OPEN_BY_RANK } from '../../../engine/advisor/trade';
import { game, hrefOf, navigate, rev, toast } from '../../store';
import { cls, dayLabel, pctPlain, signedYen, shortYen, yen } from '../../format';
import { sfx } from '../../sfx';
import { Face, LockNote } from './shared';

const sgn = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${shortYen(Math.abs(v))}`;
const sp = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toFixed(d)}%`;
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const unit = (p: Proposal) => (p.t === 'fund' ? '円' : '株');
const curPx = (p: Proposal) => p.end ?? (p.t === 'fund' ? (game.funds.fund(p.cid) ? game.funds.navNow(p.cid) : p.px0) : game.company(p.cid)?.price ?? p.px0);
const KindTag = ({ p }: { p: Proposal }) => <span class={cls('av-kind', PROP_KIND[p.kind].tone)}>{PROP_KIND[p.kind].name}</span>;
const evalLabel = (p: Proposal) => (evalDone(p) ? '評価完了' : isOpen(p) && p.status !== 'partial' ? '' : '評価中');
const StTag = ({ p }: { p: Proposal }) => <span class={cls('av-st', p.status)}>{p.shadow ? '参考（担当外）' : PROP_STATUS[p.status]}{p.exec.some((x) => x.auto) && '（自動）'}{evalLabel(p) && `・${evalLabel(p)}`}</span>;
const diffWord = (p: Proposal, d: number) => (p.side === 'sell' ? (d >= 0 ? '回避できた損失' : '取り逃がした利益') : p.side === 'buy' ? (d >= 0 ? '買って得た分' : '買って失った分') : d >= 0 ? '持ち続けて得た分' : '持ち続けて失った分');

function Facts({ p }: { p: Proposal }) {
  const now = curPx(p), h = p.t === 'stock' ? game.s.holdings[p.cid] : null;
  const held = h?.shares ?? 0, avg = held > 0 ? h!.cost / held : 0, pl = held > 0 ? held * now - h!.cost : 0;
  const q = p.side === 'sell' && held > 0 ? game.quote(p.cid, 'sell', Math.min(p.qty, held)) : null;
  const rows: [string, string, string?][] = [
    ['提案日時', `${dayLabel(p.d)} ${(p.tick % 8) * 3}時`], [p.t === 'fund' ? '提案時の基準価額' : '提案時の株価', yen(p.px0, p.px0 < 1000 ? 1 : 0)], [p.t === 'fund' ? '現在の基準価額' : '現在の株価', `${yen(now, now < 1000 ? 1 : 0)}（${sp(now / p.px0 - 1)}）`, tone(now - p.px0)],
    ['平均取得単価', held > 0 ? yen(avg, avg < 1000 ? 1 : 0) : '—'], [p.t === 'fund' ? '現在の保有額' : '現在の保有株数', p.t === 'fund' ? shortYen(game.funds.holdingValue(p.cid)) : `${held.toLocaleString('ja-JP')}株`],
    [p.side === 'hold' ? '対象の株数' : `推奨${p.side === 'buy' ? '購入' : '売却'}${p.t === 'fund' ? '額' : '株数'}`, p.t === 'fund' ? yen(p.qty) : `${p.qty.toLocaleString('ja-JP')}株`], ['推奨売買金額', yen(p.amt)],
    ['現在の含み損益', held > 0 ? `${signedYen(pl)}（${sp(pl / h!.cost)}）` : '—', tone(pl)], ['売却した場合の確定損益', q && held > 0 ? signedYen(q.total - avg * q.qty) : '—', q ? tone(q.total - avg * q.qty) : ''],
    ['想定保有期間', p.horizon ? `約${p.horizon >= 240 ? `${p.horizon / 240}年` : `${Math.round(p.horizon / 20)}か月`}` : '—'], ['提案の有効期限', dayLabel(p.expire)], ['優先度', ['', '通常', '高', '最優先'][p.prio]],
  ];
  return <dl class="av-facts">{rows.map(([k, v, t]) => <div><dt>{k}</dt><dd class={t}>{v}</dd></div>)}</dl>;
}

function Order({ p }: { p: Proposal }) {
  const adv = game.advisor;
  const [qty, setQty] = useState(p.t === 'fund' ? p.qty : Math.max(1, p.qty - p.exec.reduce((a, x) => a + x.qty, 0)));
  const [confirm, setConfirm] = useState(false);
  const pv = adv.preview(p.id, qty)!;
  const stock = p.t === 'stock', step = stock ? 1 : 10_000, buy = p.side === 'buy';
  const set = (v: number) => setQty(Math.max(0, Math.floor(v)));
  const run = () => {
    const r = adv.execute(p.id, qty); // 確定の直前に、価格・資金・株数・取引できる状態を確かめ直す
    setConfirm(false);
    if (r.ok) { sfx.play('coin'); toast(`${p.name} を${stock ? `${r.qty.toLocaleString('ja-JP')}株` : yen(qty)} ${buy ? '購入' : '売却'}しました`, 'gold'); } else { sfx.play('error'); toast(r.error, 'neg'); }
  };
  const body = (
    <div class="av-pv">
      <div><span>{buy ? '必要資金' : '売却で受け取る額'}</span><b>{yen(Math.round(pv.total))}</b></div>
      <div><span>約定の見込み単価</span><b>{yen(pv.price, pv.price < 1000 ? 1 : 0)}</b></div>
      <div><span>手数料</span><b>{yen(pv.fee)}</b></div>
      {!buy && <div><span>確定損益（税引前）</span><b class={tone(pv.realized ?? 0)}>{pv.realized !== null ? signedYen(pv.realized) : '—'}</b></div>}
      <div><span>注文後の現金</span><b class={pv.cashAfter < 0 ? 'down' : ''}>{yen(Math.round(pv.cashAfter))}</b></div>
      <div><span>この銘柄の割合</span><b>{pctPlain(pv.wBefore, 0)} → {pctPlain(pv.wAfter, 0)}</b></div>
    </div>
  );
  return (
    <div class="av-order">
      <div class="av-qty" role="group" aria-label={stock ? '売買する株数' : '購入する金額'}>
        <button class="btn" onClick={() => set(qty - step)} aria-label="減らす"><Minus /></button>
        <input type="number" inputMode="numeric" min={0} step={step} value={qty} onInput={(e) => set(Number((e.target as HTMLInputElement).value) || 0)} aria-label={stock ? '株数' : '金額（円）'} />
        <button class="btn" onClick={() => set(qty + step)} aria-label="増やす"><Plus /></button>
        <span class="tiny sub">{unit(p)}</span>
        <button class="btn sm" onClick={() => set(p.qty)}>推奨</button>
        {stock && <button class="btn sm" onClick={() => set(Math.max(1, Math.floor(p.qty / 2)))}>半分</button>}
        <button class="btn sm" onClick={() => set(stock ? pv.max : Math.min(pv.max, p.qty * 2))}>{stock ? '最大' : '2倍'}</button>
      </div>
      {stock && <label class="tiny sub">金額で指定（円）：<input type="number" inputMode="numeric" step={10000} style={{ width: 130, height: 34, marginLeft: 6, background: 'var(--panel)', border: '1px solid var(--line-2)', color: 'var(--text)', borderRadius: 3, padding: '0 8px', fontFamily: 'var(--mono)' }} placeholder={String(Math.round(pv.gross))} onChange={(e) => { const y = Number((e.target as HTMLInputElement).value) || 0; if (y > 0) set(buy ? game.maxBuyQty(p.cid, y) : Math.floor(y / Math.max(1, curPx(p)))); }} aria-label="売買金額（円）" /></label>}
      {body}
      {!pv.ok && <div class="av-err" role="alert">{pv.error}</div>}
      <div class="av-acts2">
        <button class={cls('btn', buy ? 'buy' : 'sell')} disabled={!pv.ok} onClick={() => setConfirm(true)}>{buy ? '購入' : '売却'}の内容を確認</button>
        {p.status !== 'partial' && p.status !== 'deferred' && <button class="btn" onClick={() => adv.respond(p.id, 'deferred')}>見送る</button>}
        {p.status !== 'partial' && <button class="btn ghost" onClick={() => adv.respond(p.id, 'rejected')}>拒否する</button>}
      </div>
      {confirm && (
        <Modal title="注文内容の最終確認" onClose={() => setConfirm(false)}>
          <p style={{ lineHeight: 1.8 }}><b>{p.name}</b>（{p.tk}）を <b>{stock ? `${qty.toLocaleString('ja-JP')}株` : yen(qty)}</b> {buy ? '購入' : '売却'}します。成行注文で、いまの価格で約定します。</p>
          {adv.preview(p.id, qty)!.ok ? body : <div class="av-err" role="alert">{adv.preview(p.id, qty)!.error}</div>}
          <p class="tiny sub" style={{ marginTop: 10 }}>価格は確認中にも動きます。確定の時点の価格・現金・保有株数で約定します。</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button class="btn" onClick={() => setConfirm(false)}>やめる</button><button class={cls('btn', buy ? 'buy' : 'sell')} disabled={!adv.preview(p.id, qty)!.ok} onClick={run}>注文を確定する</button></div>
        </Modal>
      )}
    </div>
  );
}

function PropCard({ p, full }: { p: Proposal; full?: boolean }) {
  const adv = game.advisor, open = isOpen(p);
  return (
    <article class="av-prop">
      <header>
        <KindTag p={p} /><h3>{p.name}<small>{p.tk}</small></h3><StTag p={p} />
        <div class="av-meta" style={{ flexBasis: '100%' }}><span>担当：{PERSONA_MAP[p.persona].name}（{PERSONA_MAP[p.persona].title}）</span><span title="分析条件がどれだけそろっているかの目安です。利益が出る確率ではありません">確信度 {p.conf}/100（条件の充足度の目安）</span></div>
      </header>
      <Facts p={p} />
      <div class="av-why">
        <div><h4>提案理由</h4><ul>{p.reasons.map((r) => <li>{r}</li>)}</ul></div>
        <div><h4>想定されるリスク</h4><ul>{p.risks.map((r) => <li>{r}</li>)}</ul></div>
        {p.alts && (adv.rank >= 2 || full) && <div><h4>比べた選択肢</h4><ul>{p.alts.map((a, i) => <li><b>{a.label}</b>{i === 0 ? '（提案）' : ''}：{a.note}</li>)}</ul></div>}
        {p.note && <div class="tiny sub">撤回の理由：{p.note}</div>}
      </div>
      {open && p.side !== 'hold' && <Order p={p} />}
      {open && p.side === 'hold' && <div class="av-order"><div class="av-acts2"><button class="btn gold" onClick={() => { adv.respond(p.id, 'adopted'); toast('保有を続ける方針を記録しました', 'neu'); }}><Check />提案どおり保有を続ける</button><button class="btn ghost" onClick={() => adv.respond(p.id, 'rejected')}>従わない</button></div></div>}
      <div class="av-acts2" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>
        <button class="btn sm" onClick={() => navigate(p.t === 'fund' ? `/fund/${p.cid}` : `/stock/${p.cid}`)}>銘柄詳細<ArrowRight /></button>
        {!full && <button class="btn sm" onClick={() => navigate(`/advisor/prop/${p.id}`)}>詳細分析<ArrowRight /></button>}
      </div>
    </article>
  );
}

/** 自動運用のオン・オフ。オンにするときは内容を確認してから */
function AutoPanel() {
  rev.value; // 自動で注文された件数などを描き直す
  const adv = game.advisor, a = adv.st.auto, on = adv.autoOn, cap = a?.cap ?? 10;
  const [ask, setAsk] = useState(false);
  const P = PERSONA_MAP[adv.st.persona];
  const turn = (v: boolean) => { const r = adv.setAuto(v); if (r.ok) { sfx.play('click'); toast(v ? '自動運用をオンにしました' : '自動運用をオフにしました', v ? 'gold' : 'neu'); } else toast(r.error, 'neg'); setAsk(false); };
  return (
    <section class="panel">
      <div class="av-set" style={{ borderTop: 0 }}>
        <span><b>自動運用</b>{on && <span class="av-rank" style={{ marginLeft: 8 }}>オン</span>}<small>{on ? `${P.name}（${P.title}）の提案どおりに、1日1回の点検で自動的に注文しています（これまで${a?.n ?? 0}件）` : 'オンにすると、担当アドバイザーの売買提案を自動で注文します。オフのあいだは自動では売買しません'}</small></span>
        <Toggle checked={on} onChange={(v) => (v ? setAsk(true) : turn(false))} label="自動運用" />
      </div>
      {on && (
        <div class="av-set">
          <span>買い1回の上限<small>純資産に対する割合。売り（損切り・リバランスなど）は推奨どおりに実行します</small></span>
          <div class="seg" role="group" aria-label="買い1回の上限">{[5, 10, 20].map((c) => <button class={cls(cap === c && 'on')} aria-pressed={cap === c} onClick={() => adv.setAuto(true, c)}>{c}%</button>)}</div>
        </div>
      )}
      {ask && (
        <Modal title="自動運用をオンにしますか？" onClose={() => setAsk(false)}>
          <ul style={{ margin: 0, paddingLeft: '1.2em', lineHeight: 1.8, fontSize: 13.5 }}>
            <li>担当の <b>{P.name}（{P.title}）</b> が出す売買提案を、1日1回の点検のときに推奨の数量で自動的に注文します（1日3件まで）。確認の画面は出ません。</li>
            <li>買いは1回につき純資産の{cap}%まで。買ったあとに現金が支出の3か月分を下回る注文はしません。</li>
            <li>損切り・一部売却・リバランスなどの売りは、推奨どおりに実行します。</li>
            <li>あなたが見送り・拒否した提案は実行しません。担当を変えると、新しい担当の提案に従います。</li>
            <li>利益を約束するものではありません。提案が外れて損失が出ることがあります。結果は「実行済み取引」「投資成績」と通知で確認できます。</li>
            <li>いつでもこのスイッチでオフにできます。</li>
          </ul>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button class="btn" onClick={() => setAsk(false)}>やめる</button><button class="btn gold" onClick={() => turn(true)}>オンにする</button></div>
        </Modal>
      )}
    </section>
  );
}

export function TradeTab() {
  rev.value;
  const adv = game.advisor;
  useEffect(() => { adv.markSeen(); }, []);
  if (adv.rank < 1) return <section class="panel"><div class="panel-head"><h2>売買提案</h2></div><Empty>保有銘柄と市場を分析して、購入・売却・損切り・利益確定などの具体的な提案を出します。提案後の値動きも追跡し、従った場合と従わなかった場合を比べます。</Empty><LockNote need="standard" what="売買提案" /></section>;
  const ps = adv.proposals().sort((a, b) => b.prio - a.prio || b.d - a.d);
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <AutoPanel />
      <div class="tiny sub">提案は最大{OPEN_BY_RANK[adv.rank]}件。{adv.autoOn ? '自動運用がオンのあいだは、1日1回の点検のときに未対応の提案を推奨どおり注文します（ここで先に見送る・拒否すると、その提案は自動では実行しません）。' : '注文は「注文を確定する」を押したときだけ行われます。'}見送り・拒否した提案も、その後の値動きを追跡して成績に反映します。</div>
      {ps.length ? ps.map((p) => <PropCard key={p.id} p={p} />) : <section class="panel"><Empty>いま出ている提案はありません。保有銘柄や市場に変化があると、1日に1回の点検で提案が出ます。</Empty></section>}
    </div>
  );
}

export function DoneTab() {
  rev.value;
  const tp = game.advisor.tp;
  const rows = tp.props.filter((p) => p.exec.length).flatMap((p) => p.exec.map((x) => ({ p, x }))).sort((a, b) => b.x.d - a.x.d || b.x.tick - a.x.tick);
  const pf = game.advisor.perf(null);
  return (
    <div class="grid g-12">
      <section class="panel span-12">
        <div class="panel-head"><h2>アドバイザー経由の取引（実際の損益）</h2></div>
        <div class="av-stats">
          <div><span>購入額の合計</span><b>{shortYen(pf.real.buy)}</b></div>
          <div><span>実現損益</span><b class={tone(pf.real.realized)}>{sgn(pf.real.realized)}</b><small>提案で買った株の売却分</small></div>
          <div><span>未実現損益</span><b class={tone(pf.real.unrealized)}>{sgn(pf.real.unrealized)}</b><small>提案で買って保有中の分</small></div>
          <div><span>配当（税引前）・収益率</span><b>{shortYen(pf.real.div)}・{pf.real.roi !== null ? sp(pf.real.roi) : '—'}</b></div>
        </div>
      </section>
      <section class="panel span-12">
        <div class="panel-head"><h2>実行済みの取引</h2><span class="tiny sub">{rows.length}件</span></div>
        {rows.length ? (
          <div class="av-tbl av-tbl-done" style={{ margin: 12 }} tabIndex={0} role="region" aria-label="実行済みの取引">
            <table>
              <thead><tr><th>銘柄</th><th>提案</th><th>約定日</th><th>株数/金額</th><th>提案時の価格</th><th>約定価格</th><th>手数料</th><th>実現損益</th><th>現在値</th><th>未実現損益</th><th>収益率</th></tr></thead>
              <tbody>{rows.map(({ p, x }) => { const now = curPx(p), buy = p.side === 'buy'; const sh = p.t === 'fund' ? x.amt / x.px : x.qty; const un = buy ? sh * (now - x.px) - x.fee : null; return (
                <tr class="go" onClick={() => navigate(`/advisor/prop/${p.id}`)}>
                  <td>{p.name}{x.auto && <span class="av-rank" style={{ marginLeft: 6 }}>自動</span>}<br /><span class="tiny sub">{PERSONA_MAP[p.persona].name}・#{p.id}</span></td><td>{PROP_KIND[p.kind].name}</td><td>{dayLabel(x.d)}</td><td>{p.t === 'fund' ? yen(x.amt) : `${x.qty.toLocaleString('ja-JP')}株`}</td>
                  <td>{yen(p.px0, 1)}</td><td>{yen(x.px, 1)}</td><td>{yen(x.fee)}</td><td class={tone(x.realized ?? 0)}>{x.realized !== undefined ? signedYen(x.realized) : '—'}</td>
                  <td>{yen(now, 1)}</td><td class={tone(un ?? 0)}>{un !== null ? signedYen(un) : '—'}</td><td class={tone(un ?? x.realized ?? 0)}>{un !== null ? sp(un / Math.max(1, x.amt)) : x.realized !== undefined ? sp(x.realized / Math.max(1, x.amt - x.realized)) : '—'}</td>
                </tr>
              ); })}</tbody>
            </table>
          </div>
        ) : <Empty>提案に沿って注文した取引は、まだありません。</Empty>}
        <div class="av-fine">未実現損益は「その約定で買った分をいまの価格で評価した額」です。提案で買った株を通常の画面から売った場合も、平均取得単価の方式に合わせて担当者の実現損益に反映します。</div>
      </section>
    </div>
  );
}

function LineChart({ series, h = 180 }: { series: { label: string; color: string; pts: [number, number][] }[]; h?: number }) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return <Empty>記録が増えるとグラフを表示します。</Empty>;
  const W = isMobile.value ? 360 : 600, L = 54, R = 10, T = 10, B = 22;
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]), x0 + 1);
  const y0 = Math.min(0, ...all.map((p) => p[1])), y1 = Math.max(0, ...all.map((p) => p[1]), y0 + 1);
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (h - T - B);
  return (
    <div>
      <div class="av-key">{series.map((s) => <span><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <div class="av-chart"><svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={series.map((s) => `${s.label}：${s.pts.length ? shortYen(s.pts[s.pts.length - 1][1]) : '—'}`).join('、')}>
        {[y0, (y0 + y1) / 2, y1].map((t) => <g><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke="var(--line)" /><text x={L - 5} y={Y(t) + 4} text-anchor="end" font-size="11" fill="var(--sub)" font-family="var(--mono)">{shortYen(t)}</text></g>)}
        <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke="var(--line-2)" />
        <text x={L} y={h - 6} font-size="11" fill="var(--sub)">{dayLabel(x0)}</text><text x={W - R} y={h - 6} text-anchor="end" font-size="11" fill="var(--sub)">{dayLabel(x1)}</text>
        {series.map((s) => s.pts.length > 1 && <path d={s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')} fill="none" stroke={s.color} stroke-width="2" />)}
      </svg></div>
    </div>
  );
}
function Bars({ items }: { items: { label: string; v: number; sub?: string }[] }) {
  if (!items.length) return <Empty>まだ記録がありません。</Empty>;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.v)));
  return <div style={{ padding: '10px 14px', display: 'grid', gap: 7 }}>{items.map((i) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 34%) 1fr auto', gap: 8, alignItems: 'center', fontSize: 12.5 }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.label}{i.sub && <span class="tiny sub">　{i.sub}</span>}</span>
      <span style={{ height: 6, background: 'var(--line)', borderRadius: 3, overflow: 'hidden' }} aria-hidden="true"><i style={{ display: 'block', height: '100%', width: `${(Math.abs(i.v) / max) * 100}%`, background: i.v >= 0 ? 'var(--up)' : 'var(--down)' }} /></span>
      <span class={cls('num', tone(i.v))}>{sgn(i.v)}</span>
    </div>
  ))}</div>;
}

const PERIODS: [number, string][] = [[20, '1か月'], [60, '3か月'], [120, '半年'], [240, '1年'], [0, '全期間']];
export function PerfTab() {
  rev.value;
  const adv = game.advisor, tp = adv.tp, day = game.day;
  const [per, setPer] = useState(0);
  const [who, setWho] = useState<PersonaId | null>(adv.st.persona);
  const from = per ? day - per : undefined;
  const K = String(EVAL_MAIN);
  const pf = adv.perf(who, from);
  const list = useMemo(() => tp.props.filter((p) => (who === null || p.persona === who) && (from === undefined || p.d >= from) && p.ev[K]).sort((a, b) => a.d - b.d || a.id - b.id), [tp.props.length, who, per, day]);
  let c = 0; const cumH: [number, number][] = list.map((p) => [p.d + EVAL_MAIN, (c += p.ev[K].diff)]);
  let cr = 0; const cumR: [number, number][] = tp.pl.filter((x) => (who === null || x.p === who) && (from === undefined || x.d >= from)).map((x) => [x.d, (cr += x.v)]);
  // 提案で買った場合の騰落率の累計と、同じ期間の市場指数の累計（買いの提案だけ）
  let cb = 0, ci = 0; const buys = list.filter((p) => p.side === 'buy');
  const vsB: [number, number][] = buys.map((p) => [p.d + EVAL_MAIN, (cb += p.amt * (p.ev[K].px / p.px0 - 1))]), vsI: [number, number][] = buys.map((p) => [p.d + EVAL_MAIN, (ci += p.amt * (p.idx0 > 0 ? p.ev[K].idx / p.idx0 - 1 : 0))]);
  const month = new Map<number, number>(); for (const p of list) { const m = Math.floor((p.d + EVAL_MAIN) / 20); month.set(m, (month.get(m) ?? 0) + p.ev[K].diff); }
  const wr = new Map<number, [number, number]>(); for (const p of list) { const m = Math.floor((p.d + EVAL_MAIN) / 20); const x = wr.get(m) ?? [0, 0]; x[1]++; if (p.ev[K].diff > 0) x[0]++; wr.set(m, x); }
  const byCo = new Map<string, number>(), byKind = new Map<string, number>();
  for (const p of list) { byCo.set(p.name, (byCo.get(p.name) ?? 0) + p.ev[K].diff); byKind.set(PROP_KIND[p.kind].name, (byKind.get(PROP_KIND[p.kind].name) ?? 0) + p.ev[K].diff); }
  const ranked = [...list].sort((a, b) => b.ev[K].diff - a.ev[K].diff);
  const mLabel = (m: number) => { const d = dayLabel(m * 20); return d.replace(/\d+日$/, ''); };
  const Rank = ({ items }: { items: Proposal[] }) => items.length ? <div>{items.map((p) => <button class="av-rankrow" onClick={() => navigate(`/advisor/prop/${p.id}`)}><span>{p.name}・{PROP_KIND[p.kind].name}<small>{dayLabel(p.d)}・{PERSONA_MAP[p.persona].name}・{diffWord(p, p.ev[K].diff)}</small></span><b class={cls('num', tone(p.ev[K].diff))}>{sgn(p.ev[K].diff)}</b></button>)}</div> : <Empty>該当する提案はありません。</Empty>;
  return (
    <div class="grid g-12">
      <section class="panel span-12">
        <div class="panel-head"><h2>アドバイザー別の成績</h2><div class="seg" role="group" aria-label="期間">{PERIODS.map(([n, l]) => <button class={cls(per === n && 'on')} aria-pressed={per === n} onClick={() => setPer(n)}>{l}</button>)}</div></div>
        <div class="av-tbl av-tbl-perf" style={{ margin: 12 }} tabIndex={0} role="region" aria-label="アドバイザー別の成績">
          <table>
            <thead><tr><th>アドバイザー</th><th>提案数</th><th>採用率</th><th>成功率</th><th>従った場合の差額</th><th>回避した損失</th><th>取り逃がした利益</th><th>買い提案の平均</th><th>市場平均</th></tr></thead>
            <tbody>
              {[null, ...PERSONAS.map((p) => p.id)].map((id) => { const x = adv.perf(id, from); return (
                <tr class={cls('go')} onClick={() => setWho(id)} style={who === id ? { background: 'var(--gold-dim)' } : undefined} aria-selected={who === id}>
                  <td>{id ? <>{PERSONA_MAP[id].name}{id === adv.st.persona && '（担当）'}<br /><span class="tiny sub">{PERSONA_MAP[id].title}</span></> : '全員の合計'}</td><td>{x.total}</td><td>{x.adoptRate !== null ? pctPlain(x.adoptRate, 0) : '—'}</td>
                  <td>{x.winRate !== null ? `${pctPlain(x.winRate, 0)}（${x.wins}/${x.evaluated}）` : '—'}</td><td class={tone(x.hypo)}>{x.evaluated ? sgn(x.hypo) : '—'}</td><td class={tone(x.avoided)}>{x.evaluated ? sgn(x.avoided) : '—'}</td><td class={tone(x.missed)}>{x.evaluated ? sgn(x.missed) : '—'}</td>
                  <td class={tone(x.buyRet ?? 0)}>{x.buyRet !== null ? sp(x.buyRet) : '—'}</td><td class={tone(x.idxRet ?? 0)}>{x.idxRet !== null ? sp(x.idxRet) : '—'}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        <div class="av-fine">成功率＝提案から1か月後に「従った場合」が「従わなかった場合」を上回った提案の割合。1か月たっていない提案は含めません。担当外のアドバイザーの成績は、同じ時期に出した参考提案（注文はできません）の追跡です。行を選ぶと下の内訳が切り替わります（スマホでは主な列だけを表示し、残りは下の内訳に出します）。過去の成績は、今後の成績を約束するものではありません。</div>
      </section>
      <section class="panel span-12">
        <div class="panel-head"><h2>{who ? <><Face id={who} size={22} />{PERSONA_MAP[who].name}の成績</> : '全員の合計'}</h2>{who && who !== adv.st.persona && <button class="btn sm" onClick={() => { adv.setPersona(who); toast(`担当を${PERSONA_MAP[who].name}に変更しました`, 'neu'); }}>この人を担当にする</button>}</div>
        <div class="av-stats">
          <div><span>累計の提案数</span><b>{pf.total}</b><small>購入 {pf.buy}・売却 {pf.sell}・保有 {pf.hold}</small></div>
          <div><span>損切り／利益確定の提案</span><b>{pf.stop}／{pf.take}</b></div>
          <div><span>提案の採用率</span><b>{pf.adoptRate !== null ? pctPlain(pf.adoptRate, 0) : '—'}</b><small>{pf.adopted}/{pf.decided}件</small></div>
          <div><span>提案の成功率（1か月後）</span><b>{pf.winRate !== null ? pctPlain(pf.winRate, 0) : '—'}</b><small>{pf.wins}/{pf.evaluated}件を評価</small></div>
          <div><span>従った場合の差額（仮想）</span><b class={tone(pf.hypo)}>{sgn(pf.hypo)}</b></div>
          <div><span>損切り・売却で回避した損失</span><b class={tone(pf.avoided)}>{sgn(pf.avoided)}</b></div>
          <div><span>売却で取り逃がした利益</span><b class={tone(pf.missed)}>{sgn(pf.missed)}</b></div>
          <div><span>最大利益／最大損失（1提案）</span><b><span class="up">{sgn(pf.best)}</span>／<span class="down">{sgn(pf.worst)}</span></b></div>
          <div><span>最大ドローダウン（仮想の累計）</span><b class={pf.maxDd > 0 ? 'down' : ''}>{pf.maxDd > 0 ? `−${shortYen(pf.maxDd)}` : '±¥0'}</b></div>
          <div><span>買い提案 対 市場平均</span><b>{pf.buyRet !== null ? `${sp(pf.buyRet)} 対 ${sp(pf.idxRet ?? 0)}` : '—'}</b></div>
          <div><span>実現損益／未実現損益（実際）</span><b><span class={tone(pf.real.realized)}>{sgn(pf.real.realized)}</span>／<span class={tone(pf.real.unrealized)}>{sgn(pf.real.unrealized)}</span></b></div>
          <div><span>配当・投資収益率（実際）</span><b>{shortYen(pf.real.div)}・{pf.real.roi !== null ? sp(pf.real.roi) : '—'}</b></div>
        </div>
        <div class="av-fine">「仮想」は提案どおりに売買したと仮定した計算で、同じ資金・同じ手数料の条件で比べています（売った資金は現金のまま）。「実際」は提案画面から本当に売買した分だけです。2つは別々に集計しています。</div>
      </section>
      <section class="panel span-6"><div class="panel-head"><h2>累計の損益</h2></div><LineChart series={[{ label: '提案に従った場合の差額（仮想）', color: 'var(--gold)', pts: cumH }, { label: '実際の損益（実現＋配当）', color: '#4f8ef7', pts: cumR }]} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>買い提案と市場平均の比較</h2></div><LineChart series={[{ label: '提案どおりに買った場合', color: 'var(--up)', pts: vsB }, { label: '同じ額を市場平均で持った場合', color: 'var(--sub)', pts: vsI }]} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>月別の差額（従った場合 − 従わなかった場合）</h2></div><Bars items={[...month.entries()].sort((a, b) => a[0] - b[0]).slice(-12).map(([m, v]) => ({ label: mLabel(m), v }))} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>成功率の推移（月別）</h2></div>{wr.size ? <div style={{ padding: '10px 14px', display: 'grid', gap: 7 }}>{[...wr.entries()].sort((a, b) => a[0] - b[0]).slice(-12).map(([m, [w, n]]) => <div style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 34%) 1fr auto', gap: 8, alignItems: 'center', fontSize: 12.5 }}><span>{mLabel(m)}</span><span style={{ height: 6, background: 'var(--line)', borderRadius: 3, overflow: 'hidden' }} aria-hidden="true"><i style={{ display: 'block', height: '100%', width: `${(w / n) * 100}%`, background: 'var(--gold)' }} /></span><span class="num">{pctPlain(w / n, 0)}（{w}/{n}）</span></div>)}</div> : <Empty>まだ記録がありません。</Empty>}</section>
      <section class="panel span-6"><div class="panel-head"><h2>銘柄別の差額</h2></div><Bars items={[...byCo.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8).map(([label, v]) => ({ label, v }))} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>提案の種類別の差額</h2></div><Bars items={[...byKind.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([label, v]) => ({ label, v }))} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>成功した提案</h2></div><Rank items={ranked.filter((p) => p.ev[K].diff > 0).slice(0, 5)} /></section>
      <section class="panel span-6"><div class="panel-head"><h2>失敗した提案</h2></div><Rank items={ranked.filter((p) => p.ev[K].diff < 0).slice(-5).reverse()} /></section>
    </div>
  );
}

export function PropsTab() {
  rev.value;
  const adv = game.advisor;
  const [f, setF] = useState<'mine' | 'all' | 'adopted' | 'no'>('mine');
  const all = adv.tp.props;
  const list = all.filter((p) => (f === 'all' ? true : f === 'mine' ? !p.shadow : f === 'adopted' ? p.status === 'adopted' || p.status === 'partial' : !p.shadow && (p.status === 'rejected' || p.status === 'deferred' || p.status === 'expired' || p.status === 'withdrawn')));
  const K = String(EVAL_MAIN);
  return (
    <section class="panel">
      <div class="panel-head"><h2>過去の提案</h2><div class="seg" role="group" aria-label="絞り込み">{([['mine', '自分への提案'], ['adopted', '採用した'], ['no', '採用しなかった'], ['all', '参考提案も含む']] as const).map(([k, l]) => <button class={cls(f === k && 'on')} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div></div>
      {list.length ? (
        <div class="av-tbl av-tbl-props" style={{ margin: 12 }} tabIndex={0} role="region" aria-label="過去の提案">
          <table>
            <thead><tr><th>銘柄</th><th>提案</th><th>提案日</th><th>対応</th><th>提案時</th><th>現在</th><th>1か月後の差額</th></tr></thead>
            <tbody>{list.slice(0, 150).map((p) => { const e = p.ev[K], now = curPx(p); return (
              <tr class="go" onClick={() => navigate(`/advisor/prop/${p.id}`)}>
                <td>{p.name}<br /><span class="tiny sub">{PERSONA_MAP[p.persona].name}・#{p.id}</span></td><td><KindTag p={p} /></td><td>{dayLabel(p.d)}</td><td><StTag p={p} /></td>
                <td>{yen(p.px0, 1)}</td><td class={tone(now - p.px0)}>{yen(now, 1)}（{sp(now / p.px0 - 1)}）</td><td class={tone(e?.diff ?? 0)}>{e ? `${sgn(e.diff)}` : '評価前'}</td>
              </tr>
            ); })}</tbody>
          </table>
        </div>
      ) : <Empty>該当する提案はありません。</Empty>}
      <div class="av-fine">提案は、採用・見送り・拒否・期限切れ・撤回のどれになっても記録に残り、その後の値動きで評価します。提案時の内容は後から書き換えません。保存できる件数を超えた場合は、評価が終わった古い提案から順に（成績に関係なく）消します。</div>
    </section>
  );
}

export function PropDetail({ id }: { id: number }) {
  rev.value;
  const p = game.advisor.prop(id);
  if (!p) return <section class="panel"><Empty>この提案の記録は見つかりません。</Empty></section>;
  const c = p.t === 'stock' ? game.company(p.cid) : null, f = p.t === 'fund' ? game.funds.fund(p.cid) : null;
  // 株価の推移（日足）。提案日に印を付ける
  let pts: [number, number][] = f ? f.hist.map(([d, v]) => [d, v] as [number, number]) : [];
  if (c && c.candles.length) { const last = c.candles.length - 1; pts = c.candles.map((k, i) => [game.day - (last - i), k.c]); }
  const evs = EVAL_DAYS.filter(([n]) => p.ev[String(n)]).map(([n]) => [p.d + n, p.ev[String(n)].px] as [number, number]);
  const have = pts.filter((x) => x[0] >= p.d - 30);
  const series = have.length > 1 && have[0][0] <= p.d ? have : [[p.d, p.px0] as [number, number], ...evs, ...(evalDone(p) ? [] : [[game.day, curPx(p)] as [number, number]])].sort((a, b) => a[0] - b[0]);
  const W = isMobile.value ? 360 : 600, H = isMobile.value ? 210 : 200, L = 54, R = 10, T = 12, B = 22;
  const x0 = Math.min(...series.map((s) => s[0]), p.d), x1 = Math.max(...series.map((s) => s[0]), p.d + 1), y0 = Math.min(...series.map((s) => s[1]), p.px0) * 0.98, y1 = Math.max(...series.map((s) => s[1]), p.px0) * 1.02;
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const liveDiff = Math.round(diffAt(game, p, curPx(p)));
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div><button class="btn sm" onClick={() => history.back()}>← 戻る</button></div>
      <PropCard p={p} full />
      <section class="panel">
        <div class="panel-head"><h2>提案後の値動き</h2><span class="tiny sub">縦の線が提案した日</span></div>
        <div class="av-chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${p.name}の値動き。提案時 ${yen(p.px0, 1)}、現在 ${yen(curPx(p), 1)}`}>
          {[y0, (y0 + y1) / 2, y1].map((t) => <g><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke="var(--line)" /><text x={L - 5} y={Y(t) + 4} text-anchor="end" font-size="11" fill="var(--sub)" font-family="var(--mono)">{Math.round(t).toLocaleString('ja-JP')}</text></g>)}
          <line x1={X(p.d)} x2={X(p.d)} y1={T} y2={H - B} stroke="var(--gold)" stroke-dasharray="4 3" />
          <line x1={L} x2={W - R} y1={Y(p.px0)} y2={Y(p.px0)} stroke="var(--gold)" stroke-opacity="0.4" />
          <path d={series.map((s, i) => `${i ? 'L' : 'M'}${X(s[0]).toFixed(1)} ${Y(s[1]).toFixed(1)}`).join('')} fill="none" stroke="var(--text)" stroke-width="1.8" />
          <circle cx={X(p.d)} cy={Y(p.px0)} r="4.500" fill="var(--gold)" /><text x={Math.min(W - 70, X(p.d) + 8)} y={Math.max(T + 10, Y(p.px0) - 8)} font-size="11" fill="var(--gold-2)">提案 {PROP_KIND[p.kind].name}</text>
          {p.exec.map((x) => <circle cx={X(x.d)} cy={Y(x.px)} r="3.500" fill={p.side === 'buy' ? 'var(--up)' : 'var(--down)'}><title>約定</title></circle>)}
          <text x={L} y={H - 6} font-size="11" fill="var(--sub)">{dayLabel(x0)}</text><text x={W - R} y={H - 6} text-anchor="end" font-size="11" fill="var(--sub)">{dayLabel(x1)}</text>
        </svg></div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>従った場合と従わなかった場合</h2><span class={cls('num', tone(liveDiff))}>いま {sgn(liveDiff)}</span></div>
        <div class="av-tbl av-tbl-cmp" style={{ margin: 12 }} tabIndex={0} role="region" aria-label="期間ごとの比較">
          <table><thead><tr><th>時点</th><th>そのときの価格</th><th>提案時との差</th><th>差額（従った − 従わなかった）</th><th>評価</th></tr></thead>
            <tbody>{EVAL_DAYS.map(([n, label]) => { const e = p.ev[String(n)]; return <tr><td>{label}</td><td>{e ? yen(e.px, 1) : '—'}</td><td class={e ? tone(e.px - p.px0) : ''}>{e ? sp(e.px / p.px0 - 1) : '—'}</td><td class={e ? tone(e.diff) : ''}>{e ? sgn(e.diff) : `あと${Math.max(0, p.d + n - game.day)}日`}</td><td>{e ? diffWord(p, e.diff) : '評価前'}</td></tr>; })}</tbody></table>
        </div>
        <div class="av-fine">
          {p.side === 'sell' ? `従った場合＝提案時（${yen(p.px0, 1)}）に${p.qty.toLocaleString('ja-JP')}株を売って現金で持つ。従わなかった場合＝そのまま持ち続ける。プラスは売って避けられた損失、マイナスは売って取り逃がした利益です。` : p.side === 'buy' ? `従った場合＝提案時（${yen(p.px0, 1)}）に推奨の額を買う。従わなかった場合＝現金のまま持つ。` : '従った場合＝売らずに持ち続ける。従わなかった場合＝提案時に売って現金で持つ。'}
          手数料と、提案後に権利が確定した配当（税引前{p.div > 0 ? `・1株 ${p.div.toFixed(1)}円` : ''}）を入れています。税金は入れていません。この比較は計算だけで、実際の資産や株価には影響しません。
        </div>
      </section>
    </div>
  );
}
