// ライバル・資産家ランキング・人間関係（v31）
// タブ：総合ランキング・身近なライバル・人物一覧・人間関係・ライバルニュース・資産推移・対決・引退・破産者・あなたの持分・設定
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ArrowRight, Search, Trophy } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Toggle, useKept } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { relLabel } from '../../../engine/rivals/relationship';
import { around, domRank, nextTarget, type RankRow } from '../../../engine/rivals/ranking';
import { rrLabel } from '../../../engine/rivals/relationship';
import type { Rival, RivalDiff } from '../../../engine/rivals/types';
import { RivalAvatar } from '../../components/rivals/RivalAvatar';
import { Kpi, PRow, RelBadge, StTag, WatchBtn, man, pctS } from './ui';
import { RivalPage } from './detail';
import { DuelPage } from './duel';
import '../../../styles/rivals.css';

export const RV_NAV: { path: string; label: string }[] = [
  { path: '/rivals', label: '総合ランキング' },
  { path: '/rivals/near', label: '身近なライバル' },
  { path: '/rivals/list', label: '人物一覧' },
  { path: '/rivals/rel', label: '人間関係' },
  { path: '/rivals/news', label: 'ライバルニュース' },
  { path: '/rivals/chart', label: '資産推移' },
  { path: '/rivals/duel', label: '対決' },
  { path: '/rivals/retired', label: '引退' },
  { path: '/rivals/fallen', label: '破産者' },
  { path: '/rivals/mine', label: 'あなたの持分' },
  { path: '/rivals/settings', label: '設定' },
];

export function RivalsApp({ path }: { path: string }) {
  rev.value;
  const st = game.rivals.st;
  const p = path.split('/').filter(Boolean);
  if (!st.on || !st.list.length) return <JoinPage />;
  if (p[1] === 'p' && p[2]) return <RivalPage id={p[2]} />;
  const body = (() => {
    switch (p[1]) {
      case 'near': return <NearPage />;
      case 'list': return <ListPage />;
      case 'rel': return <RelPage />;
      case 'news': return <NewsPage />;
      case 'chart': return <ChartPage />;
      case 'duel': return <DuelPage />;
      case 'retired': return <OutPage kind="retired" />;
      case 'fallen': return <OutPage kind="fallen" />;
      case 'mine': return <MinePage />;
      case 'settings': return <SettingsPage />;
      default: return <RankPage />;
    }
  })();
  return <Shell path={path}>{body}</Shell>;
}

function Shell({ path, children }: { path: string; children: ComponentChildren }) {
  const rv = game.rivals, me = rv.st.me;
  const rows = rv.ranking();
  const nt = nextTarget(rows);
  const active = (p: string) => (p === '/rivals' ? path === '/rivals' : path === p || path.startsWith(p + '/'));
  return (
    <div class="stack rv">
      <header class="rv-top">
        <RivalAvatar me size={52} />
        <div class="rv-top-main">
          <span class="tiny sub">資産家ランキング（純資産）</span>
          <b class="rv-big num">{me.rank}<small>位</small><span class="tiny sub"> ／{me.n}人中</span></b>
          <span class="tiny sub">{nt ? <>あと<b class="num up">{man(nt.gap)}</b>で{nt.row.nm}を追い抜けます</> : 'あなたが首位です'}</span>
        </div>
        <div class="rv-top-side">
          <span class="tiny sub">前月の順位</span><b class="num">{me.prank || '—'}</b>
          {me.prank > 0 && me.prank !== me.rank && <span class={cls('tiny num', me.prank > me.rank ? 'up' : 'down')}>{me.prank > me.rank ? `▲${me.prank - me.rank}` : `▼${me.rank - me.prank}`}</span>}
        </div>
      </header>
      <nav class="bk-nav" aria-label="ライバルのメニュー">
        {RV_NAV.map((n) => <a class={cls('bk-nav-link', active(n.path) && 'on')} aria-current={active(n.path) ? 'page' : undefined} href={hrefOf(n.path)}>{n.label}</a>)}
      </nav>
      {children}
    </div>
  );
}

// ================= 参加（旧セーブ・オフのとき） =================
function JoinPage() {
  const rv = game.rivals, st = rv.st;
  const had = st.list.length > 0;
  return (
    <div class="stack rv">
      <section class="panel">
        <div class="panel-head"><h2><Trophy />ライバルと資産家ランキング</h2></div>
        <div class="panel-body stack">
          <p class="small" style={{ margin: 0 }}>個性のある投資家・経営者（初めは30人）が、株式・不動産・事業・ベンチャー投資で実際に資産を動かし、あなたと順位を競います。交流・共同事業・対決・連続イベントもあります。</p>
          <ul class="small sub" style={{ margin: 0, paddingLeft: '1.2em' }}>
            <li>参加しても、あなたの現金・保有株・会社・不動産・借入・実績・取引履歴は変わりません</li>
            <li>{had ? '再開すると、今日から活動を再開します（止めていた間の計算はしません）' : '参加した日から活動が始まります（過去にさかのぼった計算はしません）'}</li>
            <li>ライバルの株は実在の銘柄の値動きを使い、初期設定では市場の価格に影響しません</li>
          </ul>
          <button class="btn buy lg" onClick={() => { rv.setOn(true); toast(had ? 'ライバル機能を再開しました' : `資産家ランキングに参加しました（${rv.st.me.rank}位）`, 'gold'); }}>{had ? '再開する' : '参加する'}</button>
        </div>
      </section>
    </div>
  );
}

// ================= 総合ランキング =================
type SortK = 'nw' | 'mchg' | 'ret' | 'peak' | 'st' | 'es' | 'bz' | 'like' | 'age';
const SORTS: { k: SortK; label: string }[] = [
  { k: 'nw', label: '純資産' }, { k: 'mchg', label: '前月比' }, { k: 'ret', label: '年間の運用成績' }, { k: 'peak', label: '過去最高の資産' },
  { k: 'st', label: '株式・投信' }, { k: 'es', label: '不動産' }, { k: 'bz', label: '事業' }, { k: 'like', label: '好感度' }, { k: 'age', label: '年齢（若い順）' },
];
type Area = 'all' | 'dom' | 'for';

function sortVal(r: Rival | undefined, k: SortK, meNw: number): number {
  const rv = game.rivals;
  if (!r) { const me = rv.st.me; return k === 'nw' || k === 'peak' ? meNw : k === 'mchg' ? me.mchg : k === 'ret' ? me.ret : k === 'like' ? 101 : k === 'age' ? -1 : -Infinity; }
  if (k === 'nw') return r.nw; if (k === 'mchg') return r.mchg; if (k === 'ret') return r.ret; if (k === 'peak') return r.peak; if (k === 'like') return r.rel.like; if (k === 'age') return -r.age;
  const sh = rv.sheetOf(r);
  return k === 'st' ? sh.st + sh.fd : k === 'es' ? sh.es : sh.bz;
}

function RankPage() {
  const rv = game.rivals;
  const rows = rv.ranking();
  const [area, setArea] = useKept<Area>('rv:area', 'all');
  const [sort, setSort] = useKept<SortK>('rv:sort', 'nw');
  const [all, setAll] = useState(false);
  const meNw = rows.find((x) => x.me)?.nw ?? 0;
  let list = rows.filter((x) => area === 'all' || (area === 'dom' ? x.dom : !x.dom));
  if (sort !== 'nw') list = [...list].sort((a, b) => sortVal(b.r, sort, meNw) - sortVal(a.r, sort, meNw));
  const meIdx = list.findIndex((x) => x.me);
  const shown = all ? list : list.slice(0, 30);
  const nt = nextTarget(rows);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>あなたの前後</h2><span class="tiny sub">全体の順位</span></div>
        <ol class="rv-list panel-body">{around(rows, 3).map((x) => <RankLine x={x} />)}</ol>
        {nt && <p class="small rv-pad">あと<b class="num up">{man(nt.gap)}</b>で<a href={hrefOf(`/rivals/p/${nt.row.id}`)}>{nt.row.nm}</a>を追い抜けます</p>}
      </section>
      <section class="panel">
        <div class="panel-head"><h2>資産家ランキング</h2><span class="tiny sub">ライバルの資産は公開情報からの推定</span></div>
        <div class="panel-body stack">
          <div class="rv-filters">
            <div class="seg" role="tablist" aria-label="地域">{([['all', '全体'], ['dom', '国内'], ['for', '海外']] as const).map(([k, l]) => <button role="tab" aria-selected={area === k} class={cls(area === k && 'on')} onClick={() => setArea(k)}>{l}</button>)}</div>
            <select class="input" aria-label="並べ替え" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as SortK)}>{SORTS.map((s) => <option value={s.k}>{s.label}</option>)}</select>
          </div>
          {area !== 'all' && <p class="tiny sub" style={{ margin: 0 }}>{area === 'dom' ? '国内' : '海外'}だけの順位：あなたは{area === 'dom' ? `${domRank(rows, 'me')}位` : '（国内の資産家のため対象外）'}</p>}
          <ol class="rv-list">{shown.map((x, i) => <RankLine x={x} no={sort === 'nw' && area === 'all' ? x.rank : i + 1} sort={sort} />)}</ol>
          {!all && list.length > 30 && <button class="btn" onClick={() => setAll(true)}>すべて表示（{list.length}人）</button>}
          {!all && meIdx >= 30 && <p class="tiny sub" style={{ margin: 0 }}>あなたは{meIdx + 1}番目です（上の「あなたの前後」に表示しています）</p>}
        </div>
      </section>
    </>
  );
}

function RankLine({ x, no, sort = 'nw' }: { x: RankRow; no?: number; sort?: SortK }) {
  const rv = game.rivals, me = rv.st.me;
  const ch = x.me ? (me.prank ? me.prank - me.rank : 0) : x.r ? (x.r.prank ? x.r.prank - x.r.rank : 0) : 0;
  const mchg = x.me ? me.mchg : x.r?.mchg ?? 0;
  const ret = x.me ? me.ret : x.r?.ret ?? 0;
  const val = sort === 'nw' || sort === 'peak' || sort === 'st' || sort === 'es' || sort === 'bz' ? man(sortVal(x.r, sort, x.nw)) : sort === 'mchg' ? pctS(mchg) : sort === 'ret' ? pctS(ret) : sort === 'like' ? (x.r ? Math.round(x.r.rel.like) : '—') : x.r ? `${x.r.age}歳` : '—';
  const inner = (
    <>
      <span class="rv-no num">{no ?? x.rank}</span>
      <span class={cls('rv-chg tiny num', ch > 0 ? 'up' : ch < 0 ? 'down' : 'sub')} aria-label={ch ? `前月から${Math.abs(ch)}${ch > 0 ? '上昇' : '下降'}` : '前月から変わらず'}>{ch > 0 ? `▲${ch}` : ch < 0 ? `▼${-ch}` : '－'}</span>
      {x.me ? <RivalAvatar me size={36} /> : <RivalAvatar r={x.r} size={36} />}
      <div class="rv-row-main">
        <div class="rv-row-top"><b class="ellipsis">{x.me ? 'あなた' : x.nm}</b>{x.r && <RelBadge r={x.r} />}{x.r && <StTag r={x.r} />}</div>
        <div class="tiny sub ellipsis">{x.me ? '運用成績は給与などの入金を除く' : `${x.r!.age}歳・${x.r!.title}`}</div>
      </div>
      <div class="rv-row-right">
        <b class="num">{val}</b>
        <span class={cls('tiny num', mchg >= 0 ? 'up' : 'down')}>前月比 {pctS(mchg)}</span>
        <span class="tiny sub num">1年 {pctS(ret)}</span>
      </div>
    </>
  );
  return <li class={cls('rv-rank-li', x.me && 'me')}>{x.me ? <div class="rv-row">{inner}</div> : <a class="rv-row" href={hrefOf(`/rivals/p/${x.id}`)}>{inner}</a>}</li>;
}

// ================= 身近なライバル =================
function NearPage() {
  const rv = game.rivals;
  const rows = rv.ranking();
  const near = around(rows, 3).filter((x) => !x.me && x.r);
  const watch = rv.st.watch.map((id) => rv.rival(id)).filter(Boolean) as Rival[];
  const rel = rv.st.list.filter((r) => r.rel.n > 0 && r.st !== 'retired').sort((a, b) => b.rel.comp - a.rel.comp).slice(0, 8);
  const meNw = rows.find((x) => x.me)?.nw ?? 0;
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>順位の近い人</h2></div>
        <div class="rv-list panel-body">{near.map((x) => <PRow r={x.r!} right={<><b class="num">{man(x.nw)}</b><span class={cls('tiny num', x.nw >= meNw ? 'down' : 'up')}>{x.nw >= meNw ? `あなたより ${man(x.nw - meNw)} 多い` : `あなたより ${man(meNw - x.nw)} 少ない`}</span></>} />)}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>注目の人物</h2><span class="tiny sub">★で追加（ホームに表示・5人まで）</span></div>
        <div class="rv-list panel-body">{watch.length ? watch.map((r) => <PRow r={r} sub={<span class="tiny sub">{r.now}</span>} />) : <Empty>人物の画面の★で注目の人物を追加できます</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>競い合っている人</h2><span class="tiny sub">競争意識の高い順</span></div>
        <div class="rv-list panel-body">{rel.length ? rel.map((r) => <PRow r={r} sub={<span class="tiny sub">競争意識 {Math.round(r.rel.comp)}・好感度 {Math.round(r.rel.like)}</span>} />) : <Empty>まだ交流のある人はいません。人物の画面から面会を申し込めます</Empty>}</div>
      </section>
    </>
  );
}

// ================= 人物一覧 =================
function ListPage() {
  const rv = game.rivals;
  const [q, setQ] = useKept('rv:q', '');
  const [tier, setTier] = useKept<string>('rv:tier', '');
  const list = rv.st.list.filter((r) => r.st !== 'retired' && (!q || (r.nm + r.title + r.job + r.prof).includes(q)) && (!tier || r.tier === tier)).sort((a, b) => b.nw - a.nw);
  return (
    <section class="panel">
      <div class="panel-head"><h2>人物一覧</h2><span class="tiny sub">{list.length}人</span></div>
      <div class="panel-body stack">
        <div class="rv-filters">
          <label class="rv-search"><Search size={16} aria-hidden="true" /><input class="input" type="search" placeholder="名前・肩書で探す" aria-label="名前・肩書で探す" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></label>
          <select class="input" aria-label="区分" value={tier} onChange={(e) => setTier((e.target as HTMLSelectElement).value)}>
            <option value="">すべての区分</option>
            {(['rookie', 'indiv', 'young', 'estate', 'mid', 'large', 'vc', 'foreign', 'zaibatsu'] as const).map((t) => <option value={t}>{({ rookie: '駆け出し', indiv: '個人投資家', young: '若手起業家', estate: '不動産投資家', mid: '中堅経営者', large: '大手経営者', vc: 'ベンチャー投資家', foreign: '海外の資産家', zaibatsu: '財閥' })[t]}</option>)}
          </select>
        </div>
        <div class="rv-cards">{list.map((r) => (
          <a class="rv-card" href={hrefOf(`/rivals/p/${r.id}`)}>
            <RivalAvatar r={r} size={56} />
            <div class="rv-card-main">
              <div class="rv-row-top"><b class="ellipsis">{r.nm}</b><StTag r={r} /></div>
              <span class="tiny sub ellipsis">{r.age}歳・{r.title}</span>
              <span class="tiny sub">{r.pers.join('・')}</span>
              <span class="rv-card-foot"><b class="num small">{man(r.nw)}</b><RelBadge r={r} /></span>
            </div>
            <WatchBtn r={r} />
          </a>
        ))}</div>
        {!list.length && <Empty>該当する人物はいません</Empty>}
      </div>
    </section>
  );
}

// ================= 人間関係 =================
function RelPage() {
  const rv = game.rivals;
  const mine = rv.st.list.filter((r) => r.st !== 'retired' && (r.rel.n > 0 || Math.abs(r.rel.like) >= 5 || r.rel.tags.length)).sort((a, b) => b.rel.n - a.rel.n || b.rel.like - a.rel.like);
  const groups = new Map<string, Rival[]>();
  for (const r of mine) { const l = relLabel(r.rel); groups.set(l, [...(groups.get(l) ?? []), r]); }
  const pairs: { a: Rival; b: Rival; x: { like: number; comp: number } }[] = [];
  for (const a of rv.st.list) for (const [id, x] of Object.entries(a.rr)) { const b = rv.rival(id); if (b && a.id < b.id && a.st !== 'retired' && b.st !== 'retired' && (Math.abs(x.like) >= 20 || x.comp >= 40)) pairs.push({ a, b, x }); }
  pairs.sort((p, q) => Math.abs(q.x.like) + q.x.comp - Math.abs(p.x.like) - p.x.comp);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>あなたとの関係</h2><span class="tiny sub">{mine.length}人</span></div>
        <div class="panel-body stack">
          {!mine.length && <Empty>まだ交流のある人はいません。人物の画面から面会や食事を申し込めます</Empty>}
          {[...groups.entries()].map(([l, rs]) => (
            <div class="stack" style={{ gap: 4 }}>
              <span class="tiny sub">{l}（{rs.length}人）</span>
              <div class="rv-list">{rs.map((r) => <PRow r={r} right={<><span class="tiny sub">好感度 <b class="num">{Math.round(r.rel.like)}</b></span><span class="tiny sub">信頼 <b class="num">{Math.round(r.rel.trust)}</b></span><span class="tiny sub">交流 {r.rel.n}回</span></>} />)}</div>
            </div>
          ))}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>ライバル同士の関係</h2><span class="tiny sub">取引・買収・競争から生まれた関係</span></div>
        <ul class="rv-pairs panel-body">
          {pairs.slice(0, 30).map((p) => (
            <li>
              <a href={hrefOf(`/rivals/p/${p.a.id}`)}><RivalAvatar r={p.a} size={28} /><span class="ellipsis small">{p.a.nm}</span></a>
              <span class={cls('tag', p.x.like <= -30 ? 'neg' : p.x.like >= 20 ? 'pos' : '')}>{rrLabel(p.x)}</span>
              <a href={hrefOf(`/rivals/p/${p.b.id}`)}><RivalAvatar r={p.b} size={28} /><span class="ellipsis small">{p.b.nm}</span></a>
            </li>
          ))}
          {!pairs.length && <li class="sub small">目立った関係はまだありません</li>}
        </ul>
      </section>
    </>
  );
}

// ================= ニュース =================
const LV_NAME = ['記録', '通常', '重要', '速報'];
function NewsPage() {
  const rv = game.rivals;
  const [lv, setLv] = useKept<number>('rv:lv', 0);
  const list = rv.st.news.filter((n) => n.lv >= lv);
  return (
    <section class="panel">
      <div class="panel-head"><h2>ライバルニュース</h2><span class="tiny sub">ライバルの実際の取引・出来事から</span></div>
      <div class="panel-body stack">
        <div class="seg" role="tablist" aria-label="重要度">{[0, 1, 2, 3].map((k) => <button role="tab" aria-selected={lv === k} class={cls(lv === k && 'on')} onClick={() => setLv(k)}>{k === 0 ? 'すべて' : `${LV_NAME[k]}以上`}</button>)}</div>
        <ul class="rv-news">
          {list.slice(0, 120).map((n) => {
            const r = n.rid ? rv.rival(n.rid) : undefined;
            const body = (<>
              {r ? <RivalAvatar r={r} size={32} /> : <span class="rv-news-ic"><Trophy size={16} /></span>}
              <div class="rv-row-main"><div class="rv-row-top"><span class={cls('tag', n.lv >= 3 ? 'neg' : n.lv === 2 ? 'gold' : '')}>{LV_NAME[n.lv]}</span><b class="small">{n.t}</b></div><span class="tiny sub">{n.b}</span><span class="tiny sub">{dayLabel(n.d)}</span></div>
              {n.go && <ArrowRight size={16} class="sub" />}
            </>);
            return <li class={n.tone}>{n.go ? <a class="rv-news-a" href={hrefOf(n.go)}>{body}</a> : <div class="rv-news-a">{body}</div>}</li>;
          })}
          {!list.length && <li><Empty>まだニュースはありません</Empty></li>}
        </ul>
      </div>
    </section>
  );
}

// ================= 資産推移 =================
const COLORS = ['#3b82f6', '#e0703c', '#9b59d0', '#2fae7a', '#d4a72c', '#d94f6b'];
function ChartPage() {
  const rv = game.rivals;
  const rows = rv.ranking();
  const def = around(rows, 2).filter((x) => !x.me).map((x) => x.id).slice(0, 3);
  const [sel, setSel] = useKept<string[]>('rv:chart', def);
  const [rel, setRel] = useKept<boolean>('rv:chartRel', false);
  const ids = sel.filter((id) => rv.rival(id)).slice(0, 5);
  const ser = (h: [number, number, number][], hy: [number, number, number][]) => { const pts = [...hy, ...h]; const base = pts[0]?.[1] || 1; return pts.map((p) => ({ d: p[0], v: rel ? (p[1] / base) * 100 : p[1] })); };
  const me = rv.st.me;
  const series = [{ name: 'あなた', color: '#c9a227', data: ser(me.h, me.hy) }, ...ids.map((id, i) => { const r = rv.rival(id)!; return { name: r.nm, color: COLORS[i % COLORS.length], data: ser(r.h, r.hy) }; })];
  const toggle = (id: string) => setSel(ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 5 ? ids : [...ids, id]);
  return (
    <section class="panel">
      <div class="panel-head"><h2>資産推移の比較</h2><span class="tiny sub">月末の純資産（ライバルは推定）</span></div>
      <div class="panel-body stack">
        <Toggle checked={rel} onChange={setRel} label="開始時を100とした比率で比べる" />
        {series[0].data.length < 2 ? <Empty>1か月たつと推移が表示されます</Empty> : <SeriesChart series={series} height={260} fmt={(v) => (rel ? v.toFixed(1) : man(v))} />}
        <div class="rv-legend">{series.map((s) => <span><i style={{ background: s.color }} />{s.name}</span>)}</div>
        <span class="tiny sub">比べる人を選ぶ（5人まで）</span>
        <div class="rv-chips">{rows.filter((x) => !x.me).slice(0, 50).map((x) => <button class={cls('rv-chip', ids.includes(x.id) && 'on')} aria-pressed={ids.includes(x.id)} onClick={() => toggle(x.id)}>{x.nm}</button>)}</div>
      </div>
    </section>
  );
}

// ================= 引退・破産者 =================
function OutPage({ kind }: { kind: 'retired' | 'fallen' }) {
  const rv = game.rivals;
  const list = rv.st.list.filter((r) => (kind === 'retired' ? r.st === 'retired' : r.st === 'bankrupt' || r.bk > 0)).sort((a, b) => (b.out?.d ?? 0) - (a.out?.d ?? 0) || b.peak - a.peak);
  return (
    <section class="panel">
      <div class="panel-head"><h2>{kind === 'retired' ? '引退した人' : '破産した人'}</h2><span class="tiny sub">{list.length}人・過去最高の資産と記録を残しています</span></div>
      <div class="rv-list panel-body">
        {list.map((r) => <PRow r={r} sub={<span class="tiny sub">{r.out ? `${dayLabel(r.out.d)}：${r.out.why}` : r.now}{r.bk > 0 ? `・破産${r.bk}回` : ''}{r.heir ? `・後継者 ${rv.rival(r.heir)?.nm ?? ''}` : ''}</span>} right={<><b class="num">{man(r.peak)}</b><span class="tiny sub">過去最高</span></>} />)}
        {!list.length && <Empty>{kind === 'retired' ? 'まだ引退した人はいません' : 'まだ破産した人はいません'}</Empty>}
      </div>
    </section>
  );
}

// ================= あなたの持分・貸し借り =================
function MinePage() {
  const rv = game.rivals;
  const m = rv.mine();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>ライバルの会社の持分</h2><span class="tiny sub">共同事業・出資・買い取った会社</span></div>
        <div class="rv-list panel-body">
          {m.biz.map(({ b, r, val }) => (
            <div class="rv-row">
              {r ? <RivalAvatar r={r} size={36} /> : <span class="rv-news-ic"><Trophy size={16} /></span>}
              <div class="rv-row-main">
                <b class="ellipsis small">{b.nm}</b>
                <span class="tiny sub">持分 {(b.pOwn * 100).toFixed(1)}%・{r ? `${r.nm}${b.own > 0 ? `（${(b.own * 100).toFixed(0)}%）` : 'が経営'}` : '雇われ経営者が経営'}・売上 年{man(b.rev)}・利益率 {(b.mg * 100).toFixed(1)}%</span>
                <span class="tiny sub">出資額 {man(b.pCost ?? 0)}</span>
              </div>
              <div class="rv-row-right">
                <b class="num">{man(val)}</b><span class={cls('tiny num', val >= (b.pCost ?? 0) ? 'up' : 'down')}>{pctS((b.pCost ?? 0) > 0 ? val / (b.pCost ?? 1) - 1 : 0)}</span>
                <button class="btn sm" disabled={busy === b.id} onClick={() => { setBusy(b.id); const x = rv.sellStake(b.id); toast(x.text, x.ok ? 'gold' : 'neg'); setBusy(null); }}>売る（評価の9割）</button>
              </div>
            </div>
          ))}
          {!m.biz.length && <Empty>まだ持分はありません。人物の画面から共同事業・出資・買収を提案できます</Empty>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>貸したお金</h2></div>
        <div class="rv-list panel-body">
          {m.loans.map((l) => <PRow r={l.r} right={<><b class="num">{man(l.bal)}</b><span class="tiny sub">年{l.rate}%・毎月返済</span></>} />)}
          {!m.loans.length && <Empty>貸しているお金はありません</Empty>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>借りたお金</h2><span class="tiny sub">毎月1日に自動で返済（現金が足りないと信頼が下がる）</span></div>
        <div class="rv-list panel-body">
          {m.debts.map((d) => d.r ? <PRow r={d.r} right={<><b class="num">{man(d.bal)}</b><span class="tiny sub">年{d.rate}%・毎月{man(d.pay)}</span>{d.miss > 0 && <span class="tiny down">返済の遅れ {d.miss}回</span>}</>} /> : null)}
          {!m.debts.length && <Empty>借りているお金はありません</Empty>}
        </div>
      </section>
    </>
  );
}

// ================= 設定 =================
function SettingsPage() {
  const rv = game.rivals, st = rv.st;
  const DIFFS: { k: RivalDiff; l: string; d: string }[] = [
    { k: 'casual', l: 'カジュアル', d: 'ライバルの判断の誤差が大きく、行動がゆっくり。敵対的な行動が少ない' },
    { k: 'normal', l: 'スタンダード', d: '標準' },
    { k: 'hard', l: 'ハード', d: 'ライバルの判断が正確で、行動が速い。買収・競争を仕掛けてくることが増える' },
  ];
  return (
    <section class="panel">
      <div class="panel-head"><h2>ライバル機能の設定</h2></div>
      <div class="panel-body stack">
        <div class="rv-set">
          <div><b class="small">ライバル機能</b><p class="tiny sub">オフにしても人物と関係の記録は残ります。再開すると、その日から活動します</p></div>
          <Toggle checked={st.on} onChange={(v) => rv.setOn(v)} label="ライバル機能を使う" />
        </div>
        <div class="rv-set col">
          <div><b class="small">難易度</b><p class="tiny sub">ライバルの資産を直接増減させる補正はしません。判断の正確さ・速さ・行動の傾向だけが変わります</p></div>
          <div class="seg wrap" role="radiogroup" aria-label="難易度">{DIFFS.map((x) => <button role="radio" aria-checked={st.diff === x.k} class={cls(st.diff === x.k && 'on')} onClick={() => rv.setDiff(x.k)}>{x.l}</button>)}</div>
          <p class="tiny sub" style={{ margin: 0 }}>{DIFFS.find((x) => x.k === st.diff)?.d}</p>
        </div>
        <div class="rv-set">
          <div><b class="small">株価への影響</b><p class="tiny sub">オンにすると、ライバルの売買が株価の需給に小さな影響を与えます（1日・1銘柄あたり最大0.5%）。オフ（初期設定）では値動きを参照するだけです</p></div>
          <Toggle checked={st.mkt === 1} onChange={(v) => rv.setMkt(v ? 1 : 0)} label="ライバルの売買を株価に反映する" />
        </div>
        <div class="rv-set col">
          <b class="small">統計</b>
          <p class="tiny sub" style={{ margin: 0 }}>参加 {dayLabel(st.start)}・活動中 {rv.activeCount()}人・登場 {st.stat.born}人・破産 {st.stat.bankrupt}件・再起 {st.stat.reborn}件・引退 {st.stat.retired}人・称号 {st.titles.length}個・名声 {Math.round(st.fame)}</p>
          {import.meta.env.DEV && <p class="tiny sub" style={{ margin: 0 }}>処理時間 平均 {(rv.perf.sum / Math.max(1, rv.perf.n)).toFixed(2)}ms/日</p>}
        </div>
      </div>
    </section>
  );
}
void WatchBtn;
