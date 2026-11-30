import { useState } from 'preact/hooks';
import { CalendarClock, Handshake, Rocket, TrendingDown } from 'lucide-preact';
import { SECTOR_MAP } from '../../engine/data';
import { IPO_LOT, REASON_NAME, REASON_SHORT, allotRate } from '../../engine/corporate';
import type { Company, Ipo } from '../../engine/types';
import { limitState } from '../../engine/market';
import { game, navigate, rev, toast } from '../store';
import { Empty, Logo, Stepper } from '../components/common';
import { cls, dayLabel, pct, px, qty as fq, signedYen, yen } from '../format';
import { sfx } from '../sfx';

/** 一覧などに付けるバッジ */
export function ActionTag({ c }: { c: Company }) {
  const a = c.action;
  const isNew = c.listedDay !== undefined && game.day - c.listedDay < 10;
  return (
    <>
      {isNew && !a && <span class="tag pos" style={{ marginLeft: 6 }}>新規上場</span>}
      {limitState(c) === 'up' && <span class="tag pos" style={{ marginLeft: 6 }}>S高</span>}
      {limitState(c) === 'down' && <span class="tag neg" style={{ marginLeft: 6 }}>S安</span>}
      {a && <span class={cls('tag', a.kind === 'bankrupt' || a.kind === 'standards' ? 'neg' : 'gold')} style={{ marginLeft: 6 }}>{REASON_SHORT[a.kind]}{a.kind === 'merger' ? '予定' : a.kind === 'tob' || a.kind === 'mbo' ? '中' : ''}</span>}
    </>
  );
}

/** 銘柄詳細の上部に出す説明 */
export function ActionBanner({ c }: { c: Company }) {
  const a = c.action;
  const g = game;
  if (!a) {
    if (c.listedDay === undefined || g.day - c.listedDay > 20 || !c.offerPrice) return null;
    const r = c.price / c.offerPrice - 1;
    return (
      <div class="corp-banner pos" role="status">
        <Rocket />
        <div><b>{dayLabel(c.listedDay)}に新規上場</b><span>公募価格 {px(c.offerPrice)}円 → 現在 {px(c.price)}円（<span class={r >= 0 ? 'up' : 'down'}>{pct(r, 1)}</span>）</span></div>
      </div>
    );
  }
  const left = Math.max(0, a.endDay - g.day);
  const h = g.s.holdings[c.id];
  const into = a.intoId ? g.company(a.intoId) : undefined;
  let body = '';
  if (a.kind === 'tob' || a.kind === 'mbo') body = `${a.acquirer}が1株${px(a.price!)}円で買い付けます。株価は買付価格付近で推移し、上場廃止日に保有株は${px(a.price!)}円で現金化されます。`;
  else if (a.kind === 'merger') body = `1株につき${a.acquirer}株${a.ratio}株が割り当てられます${into ? `（現在の換算価値 ${px(into.price * a.ratio!)}円）` : ''}。端数は現金で精算されます。`;
  else if (a.kind === 'standards') body = '上場維持基準を満たせず整理銘柄に指定されました。売り圧力が続きます。上場廃止日の株価で保有株は現金化されます。';
  else body = '上場廃止日に保有株は無価値になります。それまでは売却できます。';
  const tone = a.kind === 'bankrupt' || a.kind === 'standards' ? 'neg' : 'gold';
  return (
    <div class={cls('corp-banner', tone)} role="status">
      {tone === 'neg' ? <TrendingDown /> : <Handshake />}
      <div>
        <b>{REASON_NAME[a.kind]}により上場廃止予定・あと{left}日</b>
        <span>{body}</span>
        {h && h.shares > 0 && <span class="small">保有 {fq(h.shares)}株{a.kind === 'tob' || a.kind === 'mbo' ? `・精算見込み ${yen(h.shares * a.price!)}（${signedYen(h.shares * a.price! - h.cost)}）` : ''}</span>}
      </div>
    </div>
  );
}

function IpoCard({ ipo }: { ipo: Ipo }) {
  rev.value;
  const g = game;
  const c = ipo.company;
  const max = g.ipoMaxQty(ipo);
  const [q, setQ] = useState(ipo.app?.qty ?? IPO_LOT);
  const left = ipo.listDay - g.day;
  const rate = allotRate(ipo.hype);
  const hype = ipo.hype > 0.66 ? '高' : ipo.hype > 0.33 ? '中' : '低';
  const apply = () => {
    const r = g.applyIpo(ipo.id, q);
    if (!r.ok) { sfx.play('error'); toast(r.error ?? '申し込めませんでした', 'neg'); return; }
    sfx.play('chip');
    toast(`${c.name}のIPOに${fq(q)}株申し込みました`, 'neu', `申込金 ${yen(q * ipo.offer)} を拘束中`);
  };
  const cancel = () => { g.cancelIpo(ipo.id); sfx.play('click'); toast('IPOの申込を取り消しました', 'neu'); };
  return (
    <article class="ipo-card">
      <header>
        <Logo c={c} size={36} />
        <div style={{ minWidth: 0 }}>
          <div class="tk">{c.ticker}<span class="tag" style={{ marginLeft: 6 }}>{SECTOR_MAP[c.sector].name}</span></div>
          <h3 class="ellipsis">{c.name}</h3>
        </div>
        <div class="ipo-when"><CalendarClock size={14} /><span>上場まで<b>{left}</b>日</span></div>
      </header>
      <p class="small sub">{c.desc}</p>
      <dl class="ipo-facts">
        <div><dt>公募価格</dt><dd>{px(ipo.offer)}円</dd></div>
        <div><dt>人気度</dt><dd><span class={cls('hype', `h-${hype}`)}>{hype}</span></dd></div>
        <div><dt>当選確率</dt><dd>約{Math.round(rate * 100)}%</dd></div>
        <div><dt>売上成長率</dt><dd class="up">{pct(c.growth, 0)}</dd></div>
      </dl>
      {ipo.app ? (
        <div class="ipo-applied">
          <span>申込済み <b>{fq(ipo.app.qty)}株</b>・申込金 {yen(ipo.app.reserved)} を拘束中</span>
          <button class="btn sm ghost" onClick={cancel}>申込を取り消す</button>
        </div>
      ) : (
        <div class="ipo-apply">
          <Stepper value={q} onChange={setQ} step={IPO_LOT} max={max} label="申込株数" />
          <button class="btn buy" onClick={apply} disabled={!(q > 0) || q * ipo.offer > g.s.cash}>抽選に申し込む</button>
          <span class="tiny sub">必要資金 {yen(q * ipo.offer)}・最大{fq(max)}株。100株ごとに抽選し、落選分は上場日に返金されます</span>
        </div>
      )}
    </article>
  );
}

export function CorporatePanel() {
  rev.value;
  const g = game;
  const s = g.s;
  const upcoming = s.ipos.filter((i) => i.status === 'upcoming');
  const recent = s.companies.filter((c) => c.listedDay !== undefined && g.day - c.listedDay <= 60).sort((a, b) => b.listedDay! - a.listedDay!);
  const pending = s.companies.filter((c) => c.action).sort((a, b) => a.action!.endDay - b.action!.endDay);
  return (
    <div class="corp">
      <section>
        <h2 class="corp-h"><Rocket />新規上場予定（IPO）</h2>
        <p class="small sub corp-lead">上場前に公募価格で抽選に申し込めます。人気が高いほど初値は上がりやすい一方、当選しにくくなります。</p>
        {upcoming.length ? <div class="ipo-grid">{upcoming.map((i) => <IpoCard key={i.id} ipo={i} />)}</div> : <Empty>現在予定されている新規上場はありません。数日おきに新しいIPOが発表されます。</Empty>}
      </section>
      <section>
        <h2 class="corp-h"><Handshake />上場廃止予定</h2>
        {pending.length ? (
          <ul class="corp-list">
            {pending.map((c) => {
              const a = c.action!;
              const h = s.holdings[c.id];
              const bad = a.kind === 'bankrupt' || a.kind === 'standards';
              return (
                <li key={c.id}>
                  <button class="corp-row" onClick={() => navigate(`/stock/${c.id}`)}>
                    <Logo c={c} />
                    <span class="corp-name"><b>{c.name}</b><span class="tiny sub">{c.ticker}・{REASON_NAME[a.kind]}{a.acquirer && a.kind !== 'mbo' ? `（${a.acquirer}）` : ''}</span></span>
                    <span class="corp-val">
                      <span class={cls('tag', bad ? 'neg' : 'gold')}>{a.kind === 'tob' || a.kind === 'mbo' ? `買付 ${px(a.price!)}円` : a.kind === 'merger' ? `1株→${a.ratio}株` : bad ? '株価下落中' : ''}</span>
                      <span class="tiny sub">あと{Math.max(0, a.endDay - g.day)}日{h?.shares ? `・保有${fq(h.shares)}株` : ''}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <Empty>上場廃止が予定されている銘柄はありません。</Empty>}
      </section>
      <section>
        <h2 class="corp-h"><Rocket />最近上場した銘柄</h2>
        {recent.length ? (
          <ul class="corp-list">
            {recent.map((c) => {
              const r = c.price / (c.offerPrice ?? c.price) - 1;
              return (
                <li key={c.id}>
                  <button class="corp-row" onClick={() => navigate(`/stock/${c.id}`)}>
                    <Logo c={c} />
                    <span class="corp-name"><b>{c.name}</b><span class="tiny sub">{c.ticker}・{dayLabel(c.listedDay!)}上場</span></span>
                    <span class="corp-val"><span class="num">{px(c.price)}円</span><span class={cls('tiny num', r >= 0 ? 'up' : 'down')}>公募比 {pct(r, 1)}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <Empty>直近60日に上場した銘柄はありません。</Empty>}
      </section>
      <section>
        <h2 class="corp-h"><TrendingDown />上場廃止の履歴</h2>
        {s.delistedLog.length ? (
          <ul class="corp-list">
            {s.delistedLog.slice(0, 20).map((d) => (
              <li key={d.id + d.day}>
                <div class="corp-row static">
                  <span class="corp-name"><b>{d.name}</b><span class="tiny sub">{d.ticker}・{SECTOR_MAP[d.sector].name}・{dayLabel(d.day)}</span></span>
                  <span class="corp-val"><span class={cls('tag', d.reason === 'bankrupt' || d.reason === 'standards' ? 'neg' : 'gold')}>{REASON_SHORT[d.reason]}</span><span class="tiny sub">{d.note}</span></span>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>まだ上場廃止になった銘柄はありません。</Empty>}
      </section>
    </div>
  );
}
