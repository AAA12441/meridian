// 対決（v31）：期間を決めて、同じ物差しで成績を比べる。賞品はお金ではなく称号・名声・人脈
import { useState } from 'preact/hooks';
import { Swords } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { CH_DAYS, CH_KINDS, TITLES, chDaysName, chKindName, current, fmtScore } from '../../../engine/rivals/challenge';
import { blockReason } from '../../../engine/rivals/interaction';
import type { ChKind } from '../../../engine/rivals/types';
import { RivalAvatar } from '../../components/rivals/RivalAvatar';
import { Kpi, man } from './ui';

export function DuelPage() {
  rev.value;
  const rv = game.rivals;
  const c = rv.st.ch;
  return (
    <div class="stack">
      {c ? <Current /> : <Start />}
      <Titles />
      <History />
    </div>
  );
}

function Current() {
  const rv = game.rivals;
  const c = rv.st.ch!;
  const r = rv.rival(c.rid);
  const cur = current(rv, c);
  const left = Math.max(0, c.d1 - rv.day);
  const lead = cur.me - cur.op;
  const data = (s: [number, number][]) => [[c.d0, 0] as [number, number], ...s].map(([d, v]) => ({ d, v }));
  const fmt = (v: number) => fmtScore(c.kind, v);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Swords size={16} aria-hidden="true" /> 対決中：{chKindName(c.kind)}</h2><span class="tiny sub">{chDaysName(c.days)}・残り{left}日（{dayLabel(c.d1)}まで）</span></div>
      <div class="panel-body stack">
        <div class="rv-duel-vs">
          <div class="rv-duel-side"><RivalAvatar me size={48} /><b class="small">あなた</b><b class={cls('num rv-duel-score', cur.me >= 0 ? 'up' : 'down')}>{fmt(cur.me)}</b></div>
          <span class="rv-duel-mid tiny sub">VS</span>
          <div class="rv-duel-side">{r && <a href={hrefOf(`/rivals/p/${r.id}`)}><RivalAvatar r={r} size={48} /></a>}<b class="small ellipsis">{r?.nm ?? '—'}</b><b class={cls('num rv-duel-score', cur.op >= 0 ? 'up' : 'down')}>{fmt(cur.op)}</b></div>
        </div>
        <p class={cls('small', lead >= 0 ? 'up' : 'down')} style={{ margin: 0, textAlign: 'center' }}>{lead === 0 ? '互角です' : lead > 0 ? `あなたが ${fmt(Math.abs(lead)).replace('+', '')} リード` : `相手が ${fmt(Math.abs(lead)).replace('+', '')} リード`}</p>
        {c.a.s.length >= 1 ? <SeriesChart series={[{ name: 'あなた', color: '#c9a227', data: data(c.a.s) }, { name: r?.nm ?? '相手', color: '#3b82f6', data: data(c.b.s) }]} height={180} fmt={fmt} /> : <Empty>5日ごとに記録します</Empty>}
        <p class="tiny sub" style={{ margin: 0 }}>{CH_KINDS.find((k) => k.k === c.kind)?.desc}</p>
        <div class="rv-modal-btns"><button class="btn sm" onClick={() => { rv.quitChallenge(); toast('対決を取りやめました（負け扱い）', 'neu'); }}>取りやめる（負け扱い）</button></div>
      </div>
    </section>
  );
}

function Start() {
  const rv = game.rivals;
  const cands = rv.st.list.filter((r) => r.st === 'active').sort((a, b) => Math.abs(a.nw - game.totalAssets()) - Math.abs(b.nw - game.totalAssets()));
  const [rid, setRid] = useState(cands[0]?.id ?? '');
  const [kind, setKind] = useState<ChKind>('ret');
  const [days, setDays] = useState(60);
  const r = rv.rival(rid);
  const why = r ? blockReason(rv, r, 'duel') : '相手を選んでください';
  const go = () => {
    const res = rv.challenge(rid, kind, days);
    toast(res.text, res.ok ? 'gold' : 'neg');
  };
  return (
    <section class="panel">
      <div class="panel-head"><h2>対決を申し込む</h2><span class="tiny sub">同時に1つまで。相手が受けると始まります</span></div>
      <div class="panel-body stack">
        <label class="rv-field"><span class="tiny sub">相手（資産の近い順）</span>
          <select class="input" value={rid} onChange={(e) => setRid((e.target as HTMLSelectElement).value)}>{cands.map((x) => <option value={x.id}>{x.nm}（{man(x.nw)}）</option>)}</select></label>
        <label class="rv-field"><span class="tiny sub">勝負の内容</span>
          <select class="input" value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as ChKind)}>{CH_KINDS.map((k) => <option value={k.k}>{k.name}</option>)}</select>
          <span class="tiny sub">{CH_KINDS.find((k) => k.k === kind)?.desc}</span></label>
        <div class="seg rv-seg-wrap" role="radiogroup" aria-label="期間">{CH_DAYS.map((d) => <button role="radio" aria-checked={days === d.d} class={cls(days === d.d && 'on')} onClick={() => setDays(d.d)}>{d.name}</button>)}</div>
        <p class="tiny sub" style={{ margin: 0 }}>賞品はお金ではなく、称号・名声・人脈です。成績は入金・給与・借入を除いた運用の結果で比べます</p>
        {why && <p class="tiny sub" style={{ margin: 0 }}>{why}</p>}
        <button class="btn buy" disabled={!!why} onClick={go}><Swords size={14} aria-hidden="true" />申し込む</button>
      </div>
    </section>
  );
}

function Titles() {
  const st = game.rivals.st;
  return (
    <section class="panel">
      <div class="panel-head"><h2>称号と名声</h2><span class="tiny sub">名声 {st.fame}</span></div>
      <div class="panel-body">
        {st.titles.length ? <ul class="rv-log">{st.titles.map((t) => <li class="pos"><span class="tiny sub">{dayLabel(t.d)}</span><span class="small"><b>{TITLES[t.id]?.name ?? t.id}</b>：{TITLES[t.id]?.desc}</span></li>)}</ul>
          : <Empty>対決に勝つ・順位を上げると称号を得られます</Empty>}
      </div>
    </section>
  );
}

function History() {
  const rv = game.rivals;
  const log = rv.st.chLog;
  if (!log.length) return null;
  const win = log.filter((c) => c.res?.win === 1).length, lose = log.filter((c) => c.res?.win === 2).length;
  return (
    <section class="panel">
      <div class="panel-head"><h2>これまでの対決</h2><span class="tiny sub">{win}勝 {lose}敗 {log.length - win - lose}分</span></div>
      <div class="rv-kpis panel-body"><Kpi label="勝率" value={`${Math.round(win / log.length * 100)}%`} sub={`${log.length}回`} /></div>
      <div class="rv-list panel-body">
        {log.slice().reverse().slice(0, 20).map((c) => {
          const r = rv.rival(c.rid); const res = c.res;
          return (
            <div class="rv-row">
              <RivalAvatar r={r} size={32} />
              <div class="rv-row-main">
                <div class="rv-row-top"><b class="small ellipsis">{r?.nm ?? '—'}</b><span class={cls('tag', res?.win === 1 ? 'pos' : res?.win === 2 ? 'neg' : '')}>{res?.win === 1 ? '勝ち' : res?.win === 2 ? '負け' : '引き分け'}</span>{res?.title && <span class="tag gold">{TITLES[res.title]?.name}</span>}</div>
                <span class="tiny sub">{chKindName(c.kind)}・{chDaysName(c.days)}・{dayLabel(c.d0)}〜{dayLabel(c.d1)}</span>
                {res?.why.length ? <span class="tiny sub">{res.why.join('／')}</span> : null}
              </div>
              <div class="rv-row-right"><b class="num small">{res ? fmtScore(c.kind, res.me) : '—'}</b><span class="tiny sub">相手 {res ? fmtScore(c.kind, res.op) : '—'}</span></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
