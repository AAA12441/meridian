// v40：企業グループ・M&A案件・商品・技術・国の興亡の画面。
// 表示は公表された情報だけ（検討中の案件・商品の成否・乱数・相手の判断の中身は出さない）。企業はすべて架空、出来事はゲーム内の架空の未来。
import { useState } from 'preact/hooks';
import { Building2, Handshake, Package, Cpu, Landmark, ArrowRight, Network } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel, pctPlain, shortYen, yen } from '../../format';
import { Empty } from '../../components/common';
import { entOf, fin, sharesOut, playerSh, floatSh, MONTH } from '../../../engine/corp/core';
import { DEAL_STAGE_NAME, NAT_TREND_NAME, STYLE_NAME, TECH_STAGE_NAME, type Deal, type DealStage, type Ent, type Product } from '../../../engine/corp/types';
import { MEGA, type GroupView } from '../../../engine/corp/sim';
import { supplyView } from '../../../engine/corp/supply';
import { techView } from '../../../engine/corp/tech';
import { natView } from '../../../engine/corp/nations';
import { IND20, IND20_MAP, type Ind20 } from '../../../engine/corp/ind20';
import { marketSize } from '../../../engine/corp/products';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import { INDUSTRY_MAP } from '../../../engine/wx/industries';
import type { CountryId } from '../../../engine/wx/types';

const TABS = [
  { path: '/groups', label: '企業グループ', icon: Building2 },
  { path: '/groups/deals', label: '買収・再編', icon: Handshake },
  { path: '/groups/products', label: '商品・市場', icon: Package },
  { path: '/groups/tech', label: '技術の時代', icon: Cpu },
  { path: '/groups/nations', label: '国の興亡', icon: Landmark },
];
const FICTION = '企業・商品・人物はすべて架空、出来事はゲーム内の架空の未来です。表示は公表された情報だけで、売買の正解を示すものではありません。';
const ctyNm = (c: string) => COUNTRY_MAP[c as CountryId]?.short ?? c;
const indNm = (i: string) => INDUSTRY_MAP[i as keyof typeof INDUSTRY_MAP]?.name ?? IND20_MAP[i as Ind20]?.nm ?? i;
const STAGE_TONE: Partial<Record<DealStage, string>> = { public: 'gold', screen: 'warn', settle: 'gold', integrate: 'gold', done: 'pos', withdrawn: 'neg', lapsed: 'neg', blocked: 'neg', failed: 'neg' };
const KIND_NM: Record<Deal['k'], string> = { tob: '公開買付け', buy: '相対の買収', sell: '売却', minor: '少数出資' };

export function GroupsApp({ path }: { path: string }) {
  rev.value;
  const parts = path.split('/').filter(Boolean);
  const sim = game.corp;
  if (!sim || !game.s.corp) return <Empty>企業グループは、ゲームを少し進めると表示されます。</Empty>;
  if (!sim.on() && !game.s.corp.ents.length) return <Empty>企業グループは無限モードで世界経済が動いているときに表示されます。</Empty>;
  let page;
  if (parts[1] === 'deal' && parts[2]) page = <DealDetail id={parts[2]} />;
  else if (parts[1] === 'g' && parts[2]) page = <GroupDetail id={parts[2]} />;
  else if (parts[1] === 'e' && parts[2]) page = <EntDetail id={parts[2]} />;
  else if (parts[1] === 'deals') page = <Deals />;
  else if (parts[1] === 'products') page = <Products />;
  else if (parts[1] === 'tech') page = <Tech />;
  else if (parts[1] === 'nations') page = <Nations />;
  else page = <Groups />;
  const cur = ['deal', 'g', 'e'].includes(parts[1] ?? '') ? '' : path;
  return (
    <div class="stack cg">
      <div class="page-head"><div><h1>企業グループ・世界の産業</h1><p>{dayLabel(game.day)}　会社どうしの買収・子会社・商品・技術・国の盛衰</p></div></div>
      <nav class="chips-row" aria-label="企業グループのメニュー">
        {TABS.map((t) => <a href={hrefOf(t.path)} class={cls('chip', cur === t.path && 'on')} aria-current={cur === t.path ? 'page' : undefined}><t.icon />{t.label}</a>)}
      </nav>
      {page}
      <p class="tiny sub">{FICTION}</p>
    </div>
  );
}

// ===================== 企業グループ =====================
function Groups() {
  const gs = game.corp!.groups();
  const [megaOnly, setMega] = useState(false);
  const rows = gs.filter((g) => !megaOnly || g.mega.ok).slice(0, 60);
  const st = game.s.corp!.stat;
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>企業グループの順位（グループ外部への売上）</h2>
          <label class="row tiny"><input type="checkbox" checked={megaOnly} onChange={(e) => setMega((e.target as HTMLInputElement).checked)} />巨大企業グループだけ</label>
        </div>
        <div class="panel-body">
          {rows.length ? (
            <div class="table-wrap"><table class="table small">
              <thead><tr><th>#</th><th>グループ（頂点の会社）</th><th>方針</th><th class="num">会社数</th><th class="num">国・業種</th><th class="num">外部売上</th><th class="num">営業利益</th></tr></thead>
              <tbody>{rows.map((g, i) => (
                <tr>
                  <td class="num">{i + 1}</td>
                  <td><a href={hrefOf(`/groups/g/${g.root}`)}>{g.nm}</a> {g.mega.ok && <span class="tag gold" title={g.mega.why}>巨大</span>}</td>
                  <td class="tiny">{g.style}</td>
                  <td class="num">{g.members.length}</td>
                  <td class="num">{g.ctys.length}・{g.inds.length}</td>
                  <td class="num">{shortYen(g.rev)}</td>
                  <td class="num">{shortYen(g.op)}</td>
                </tr>))}</tbody>
            </table></div>
          ) : <Empty>まだ親会社と子会社の関係はありません。月日が進むと、会社どうしの買収や子会社の設立で生まれます。</Empty>}
          <p class="tiny sub">巨大企業グループの条件：支配する会社{MEGA.kids}社以上・{MEGA.ctys}か国以上か{MEGA.inds}業種以上・グループ外部への売上が世界の上場企業の売上合計の{(MEGA.share * 100).toFixed(1)}%以上。支配は議決権の過半数（子会社が持つ株も合算）で判定し、グループ内の取引の売上は消しています。</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>これまでの再編（ゲーム開始から）</h2></div>
        <div class="panel-body">
          <div class="row wrap small" style={{ gap: '14px' }}>
            <span>公開買付け {st.tob}件（成立{st.tobOk}・不成立{st.tobFail}）</span><span>相対の買収 {st.buy}</span><span>売却 {st.sell}</span><span>審査で否決 {st.blocked}・条件付き {st.cond}</span>
            <span>子会社の設立 {st.found}（孫会社 {st.grand}）</span><span>持株会社化 {st.hold}</span><span>少数出資 {st.minor}</span><span>清算 {st.bank}</span><span>統合の失敗 {st.integFail}</span><span>対抗提案 {st.counter}</span>
          </div>
        </div>
      </section>
    </div>
  );
}

function GroupDetail({ id }: { id: string }) {
  const g = game.corp!.groupView(id);
  if (!g) return <Empty>グループが見つかりません。</Empty>;
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>{g.nm}</h2>{g.mega.ok && <span class="tag gold">巨大企業グループ</span>}</div>
        <div class="panel-body stack">
          <div class="row wrap small" style={{ gap: '14px' }}>
            <span>方針：{g.style}</span><span>会社数：{g.members.length}</span><span>階層：{g.depth + 1}段</span><span>国：{g.ctys.map(ctyNm).join('・')}</span>
          </div>
          <Consol g={g} />
          <p class="tiny sub">{g.mega.why}</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Network size={16} /> 組織図</h2><span class="tiny sub">議決権の過半数で支配する会社。持分は直接の持株比率／頂点から見た実質の持分</span></div>
        <div class="panel-body"><OrgTree g={g} /></div>
      </section>
    </div>
  );
}

function Consol({ g }: { g: GroupView }) {
  return (
    <div class="kpis">
      <div class="kpi"><div class="label">外部への売上（連結）</div><div class="value">{shortYen(g.rev)}</div></div>
      <div class="kpi"><div class="label">グループ内の取引（消去）</div><div class="value">{shortYen(g.intra)}</div></div>
      <div class="kpi"><div class="label">営業利益</div><div class="value">{shortYen(g.op)}</div></div>
      <div class="kpi"><div class="label">親会社の株主に帰属する利益（目安）</div><div class="value">{shortYen(g.net)}</div></div>
      <div class="kpi"><div class="label">非支配株主に帰属する利益（目安）</div><div class="value">{shortYen(g.nciNet)}</div></div>
      <div class="kpi"><div class="label">のれん（減損後）</div><div class="value">{shortYen(g.gw)}</div></div>
      <div class="kpi"><div class="label">従業員（概算）</div><div class="value">{g.emp.toLocaleString()}人</div></div>
    </div>
  );
}

function OrgTree({ g }: { g: GroupView }) {
  return (
    <ul class="list cg-tree">
      {g.members.map((m) => (
        <li style={{ paddingLeft: `${Math.min(6, m.depth) * 16}px` }} class="row wrap">
          <span aria-hidden="true" class="sub">{m.depth ? '└' : '■'}</span>
          <a href={hrefOf(`/groups/e/${m.id}`)}><b>{m.nm}</b></a>
          {m.listed ? <span class="tag">上場</span> : <span class="tag">未上場</span>}{m.hold && <span class="tag gold">持株会社</span>}
          <span class="tiny sub">{indNm(m.ind)}・{ctyNm(m.cty)}・売上{shortYen(m.rev)}</span>
          {m.depth > 0 && <span class="tiny">直接{pctPlain(m.direct, 0)}／実質{pctPlain(m.econ, 0)}</span>}
        </li>
      ))}
    </ul>
  );
}

function EntDetail({ id }: { id: string }) {
  const st = game.s.corp!, sim = game.corp!;
  const e = entOf(st, id);
  if (!e) return <Empty>会社が見つかりません。</Empty>;
  const f = fin(game, e);
  const root = sim.rootEnt(e);
  const holders = Object.entries(st.own[e.id] ?? {}).map(([o, h]) => ({ e: entOf(st, o), pct: h.sh / Math.max(1, f.sh) })).filter((x) => x.e).sort((a, b) => b.pct - a.pct);
  const mine = playerSh(game, e);
  const holds = Object.entries(st.own).filter(([, tab]) => tab[e.id]).map(([t, tab]) => { const te = entOf(st, t)!; return { e: te, pct: tab[e.id].sh / Math.max(1, sharesOut(game, te)) }; }).filter((x) => x.e).sort((a, b) => b.pct - a.pct);
  const sv = supplyView(sim, e.id);
  const prods = st.prods.filter((p) => p.own === e.id && p.st !== 'dev');
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>{e.nm}</h2>{e.st === 'gone' && <span class="tag neg">{e.why ?? '消滅'}</span>}</div>
        <div class="panel-body stack">
          <div class="row wrap small" style={{ gap: '14px' }}>
            <span>{f.listed ? '上場' : '未上場'}</span><span>{indNm(e.ind)}</span><span>{ctyNm(e.cty)}</span><span>経営方針：{STYLE_NAME[e.style]}</span>
            <span>売上 {shortYen(f.rev)}</span><span>営業利益率 {pctPlain(f.m)}</span><span>現金 {shortYen(f.cash)}・借入 {shortYen(f.debt)}</span>
            {root && root.id !== e.id && <span>グループ：<a href={hrefOf(`/groups/g/${root.id}`)}>{root.nm}</a></span>}
            {e.cid && <a class="chip" href={hrefOf(`/stock/${e.cid}`)}>銘柄の画面</a>}
          </div>
          {e.last && <p class="small">直近の経営判断：{e.last}</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>株主（法人）と保有株</h2></div>
        <div class="panel-body stack">
          {holders.length ? <ul class="list">{holders.map((h) => <li><a href={hrefOf(`/groups/e/${h.e!.id}`)}>{h.e!.nm}</a>　{pctPlain(h.pct)}</li>)}</ul> : <p class="small sub">法人の大株主はいません。</p>}
          {f.listed && <p class="tiny sub">流通株 {floatSh(game, e).toLocaleString()}株{mine ? `・あなたの保有 ${mine.toLocaleString()}株` : ''}（大株主の会社が持つ株は市場に出ません）</p>}
          {holds.length > 0 && <><h3 class="small">この会社が持つ株</h3><ul class="list">{holds.map((h) => <li><a href={hrefOf(`/groups/e/${h.e.id}`)}>{h.e.nm}</a>　{pctPlain(h.pct)}</li>)}</ul></>}
        </div>
      </section>
      {(sv.buys.length > 0 || sv.sells.length > 0) && (
        <section class="panel">
          <div class="panel-head"><h2>供給網（公表された契約）</h2></div>
          <div class="panel-body">
            <ul class="list small">
              {sv.buys.filter((x) => x.pub).map((x) => <li>仕入：{x.nm}から{indNm(x.k.item)}（{x.k.fixed ? '固定価格' : '市場連動'}・満期 {dayLabel(x.k.end)}）{x.intra && <span class="tag">グループ内</span>}{x.k.short > 0.05 && <span class="tag neg">不足{pctPlain(x.k.short, 0)}</span>}</li>)}
              {sv.sells.filter((x) => x.pub).map((x) => <li>販売：{x.nm}へ{indNm(x.k.item)}（満期 {dayLabel(x.k.end)}）{x.intra && <span class="tag">グループ内</span>}</li>)}
            </ul>
            <p class="tiny sub">金額の詳細は当事者のグループだけが知っています。</p>
          </div>
        </section>
      )}
      {prods.length > 0 && <section class="panel"><div class="panel-head"><h2>商品</h2></div><div class="panel-body"><ProdTable ps={prods} /></div></section>}
      <section class="panel">
        <div class="panel-head"><h2>沿革</h2></div>
        <div class="panel-body"><ol class="th-steps">{e.hist.map((h) => <li><span class="tiny sub">{dayLabel(h.d)}</span> {h.t} {h.k && h.k.startsWith('K') && game.s.corp!.deals.concat(game.s.corp!.past).some((d) => d.id === h.k) && <a class="tiny" href={hrefOf(`/groups/deal/${h.k}`)}>案件 {h.k}</a>}</li>)}</ol></div>
      </section>
    </div>
  );
}

// ===================== 買収・再編 =====================
function DealRow({ d }: { d: Deal }) {
  const st = game.s.corp!;
  const b = entOf(st, d.buyer), t = entOf(st, d.tgt);
  const held = t?.cid && game.s.holdings[t.cid]?.shares;
  return (
    <li class="th-case">
      <a href={hrefOf(`/groups/deal/${d.id}`)} class="row wrap" style={{ gap: '6px', alignItems: 'center' }}>
        <span class="mono tiny sub">{d.id}</span>
        <span class={cls('tag', STAGE_TONE[d.st])}>{DEAL_STAGE_NAME[d.st]}</span>
        {held ? <span class="tag pos">保有銘柄</span> : null}
        <b class="ellipsis" style={{ flex: '1 1 220px' }}>{b?.nm ?? '?'} → {t?.nm ?? '?'}（{KIND_NM[d.k]}）</b>
        <span class="tiny sub">{d.st === 'public' ? `応募の期限 ${dayLabel(d.due)}` : dayLabel(d.d0)}</span>
        <ArrowRight size={14} />
      </a>
    </li>
  );
}
function Deals() {
  const st = game.s.corp!;
  const live = st.deals.filter((d) => d.st !== 'review');
  const past = st.past.slice(0, 60);
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>進行中の案件（公表済み）</h2></div>
        <div class="panel-body">
          {live.length ? <ul class="list th-list">{live.map((d) => <DealRow d={d} />)}</ul> : <Empty>いま公表されている案件はありません。</Empty>}
          <p class="tiny sub">検討中の案件は公表されるまで表示しません（SNSの噂は未確認の情報です）。案件は「公表 → 応募 → 審査 → 決済 → 統合」の順に進み、撤回・不成立・否決で終わることもあります。</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>終わった案件</h2><span class="tiny sub">直近 {past.length}件</span></div>
        <div class="panel-body">{past.length ? <ul class="list th-list">{past.map((d) => <DealRow d={d} />)}</ul> : <Empty>まだありません。</Empty>}</div>
      </section>
    </div>
  );
}
const FLOW: DealStage[] = ['public', 'screen', 'settle', 'integrate', 'done'];
function DealDetail({ id }: { id: string }) {
  const st = game.s.corp!, sim = game.corp!;
  const d = st.deals.find((x) => x.id === id) ?? st.past.find((x) => x.id === id);
  if (!d || (d.st === 'review')) return <Empty>案件が見つかりません（検討中の案件は公表まで表示されません。古い案件は整理されています）。</Empty>;
  const b = entOf(st, d.buyer), t = entOf(st, d.tgt);
  const c = t?.cid ? game.company(t.cid) : undefined;
  const h = c ? game.s.holdings[c.id] : undefined;
  const out = t ? sharesOut(game, t) : 1;
  const news = game.s.news.filter((n) => n.ck === d.id).slice(0, 10);
  const act = (r: { ok: boolean; text: string }) => { toast(r.text, r.ok ? 'pos' : 'neg'); game.afterChange(); };
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2><span class="mono">{d.id}</span> {b?.nm} → {t?.nm}</h2><span class={cls('tag', STAGE_TONE[d.st])}>{DEAL_STAGE_NAME[d.st]}</span></div>
        <div class="panel-body stack">
          <ol class="row wrap tiny cg-flow">{FLOW.map((s) => <li class={cls('chip', d.st === s && 'on')}>{DEAL_STAGE_NAME[s]}</li>)}</ol>
          <div class="row wrap small" style={{ gap: '14px' }}>
            <span>種類：{KIND_NM[d.k]}</span>
            {d.k !== 'minor' && <span>1株 {yen(d.px)}{c && d.st === 'public' ? `（現在の株価の${Math.round(d.px / c.price * 100)}%）` : ''}</span>}
            {d.k === 'tob' && <span>下限 {pctPlain(d.min / out, 1)}・上限 {pctPlain(d.max / out, 1)}</span>}
            <span>公表 {dayLabel(d.d0)}</span>{d.st === 'public' && <span>応募の期限 {dayLabel(d.due)}</span>}
            {d.vs && <span>対抗する案件：<a href={hrefOf(`/groups/deal/${d.vs}`)}>{d.vs}</a></span>}
          </div>
          <p class="small">公表された目的：{d.why}</p>
          {d.rev && <p class="small">審査：{d.rev.v === 'ok' ? '承認' : d.rev.v === 'cond' ? '条件付きで承認' : '否決'}（{d.rev.why}）</p>}
          {d.res && <p class="small"><b>結果：</b>{d.res}</p>}
          {c && h && d.st === 'public' && d.k === 'tob' && (
            <div class="row wrap" style={{ gap: '8px' }}>
              <span class="small">あなたの保有 {h.shares.toLocaleString()}株{d.pl ? `（うち応募中 ${d.pl.toLocaleString()}株）` : ''}</span>
              {!d.pl ? <button class="btn sm primary" onClick={() => act(sim.tender(d.id))}>応募する</button> : <button class="btn sm" onClick={() => act(sim.untender(d.id))}>応募を取り消す</button>}
            </div>
          )}
          {c && <a class="chip" href={hrefOf(`/stock/${c.id}`)}>{c.name}の銘柄画面</a>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>経過</h2></div>
        <div class="panel-body"><ol class="th-steps">{d.log.map((l) => <li><span class="tiny sub">{dayLabel(l.d)}</span> {l.t}</li>)}</ol></div>
      </section>
      {news.length > 0 && <section class="panel"><div class="panel-head"><h2>関連ニュース</h2></div><div class="panel-body"><ul class="list">{news.map((n) => <li class="small"><span class="tiny sub">{dayLabel(n.day)}</span> {n.title}</li>)}</ul></div></section>}
      <section class="panel"><div class="panel-head"><h2>SNSの反応</h2></div><div class="panel-body"><a class="chip" href={hrefOf(`/z/k/${d.id}`)}>この案件の投稿を見る</a></div></section>
    </div>
  );
}

// ===================== 商品・市場 =====================
function ProdTable({ ps, mine }: { ps: Product[]; mine?: boolean }) {
  const sim = game.corp!;
  return (
    <div class="table-wrap"><table class="table small">
      <thead><tr><th>商品</th><th>業種</th><th>段階</th><th class="num">価格</th><th class="num">品質</th><th class="num">月の売上</th><th class="num">月の粗利</th>{mine && <th></th>}</tr></thead>
      <tbody>{ps.map((p) => (
        <tr>
          <td>{p.nm}{p.recall ? <span class="tag neg">回収中</span> : null}</td>
          <td>{IND20_MAP[p.ind as Ind20]?.nm}</td>
          <td>{p.st === 'dev' ? `開発中（${dayLabel(p.d0 + p.days)}発売予定）` : { intro: '導入期', grow: '成長期', mature: '成熟期', decline: '衰退期', ended: '販売終了', failed: '開発中止' }[p.st as string] ?? p.st}</td>
          <td class="num">{yen(p.px)}</td><td class="num">{p.st === 'dev' ? '—' : Math.round(p.q)}</td>
          <td class="num">{shortYen(p.rev30)}</td><td class="num">{shortYen(p.gp30)}</td>
          {mine && <td>{p.st !== 'ended' && p.st !== 'failed' && p.st !== 'dev' && <button class="btn sm" onClick={() => { const r = sim.setProduct(p.id, { end: true }); toast(r.text, r.ok ? 'neu' : 'neg'); game.afterChange(); }}>販売終了</button>}</td>}
        </tr>))}</tbody>
    </table></div>
  );
}
function Products() {
  const st = game.s.corp!;
  const firms = (game.s.firm?.firms ?? []).filter((f) => f.state === 'active');
  const [ind, setInd] = useState<Ind20>('game');
  const mine = st.prods.filter((p) => p.fid);
  const top = st.prods.filter((p) => !p.fid && p.ind === ind && p.st !== 'dev' && p.st !== 'ended' && p.st !== 'failed').sort((a, b) => b.rev30 - a.rev30).slice(0, 12);
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>あなたの会社の商品</h2></div>
        <div class="panel-body stack">
          {mine.length ? <ProdTable ps={mine} mine /> : <p class="small sub">まだ商品はありません。</p>}
          {firms.length ? firms.map((f) => <NewProduct fid={f.id} name={f.name} />) : <Empty>商品の開発には会社が必要です（<a href={hrefOf('/firm')}>起業・企業経営</a>）。</Empty>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>業種ごとの売れ筋（公表された売上）</h2>
          <select value={ind} onChange={(e) => setInd((e.target as HTMLSelectElement).value as Ind20)} aria-label="業種">{IND20.map((d) => <option value={d.id}>{d.nm}</option>)}</select>
        </div>
        <div class="panel-body stack">
          <p class="tiny sub">この業種の固有の判断：{IND20_MAP[ind].lever.nm}（{IND20_MAP[ind].lever.lo} ↔ {IND20_MAP[ind].lever.hi}）。主な指標：{IND20_MAP[ind].kpi.join('・')}</p>
          {top.length ? <ProdTable ps={top} /> : <Empty>この業種で販売中の商品はまだありません。</Empty>}
        </div>
      </section>
    </div>
  );
}
function NewProduct({ fid, name }: { fid: string; name: string }) {
  const sim = game.corp!;
  const inds = sim.prodInds(fid);
  const okInds = inds.filter((x) => x.ok);
  const [open, setOpen] = useState(false);
  const [ind, setInd] = useState<Ind20>(okInds[0]?.id ?? 'game');
  const [nm, setNm] = useState('');
  const [tq, setTq] = useState(60);
  const [pxMul, setPx] = useState(1);
  const [dev, setDev] = useState(5e8);
  const [days, setDays] = useState(180);
  const [ad, setAd] = useState(1e8);
  const [lever, setLever] = useState(0.5);
  const d = IND20_MAP[ind];
  const ctys: CountryId[] = ['mizuho'];
  const q = sim.productQuote({ ind, tq, px: d.px * pxMul, dev, days, ad, cap: 1e9, lever, ctys, ch: 0.5 });
  if (!open) return <div class="row wrap" style={{ gap: '8px' }}><b class="small">{name}</b><button class="btn sm" onClick={() => setOpen(true)} disabled={!okInds.length}>新しい商品を開発する</button>{!okInds.length && <span class="tiny sub">20業種のどれかの事業部門（鉄道・病院・スマホ・石油・スポーツ・映画・ホテル・ゲームなど）が必要です</span>}</div>;
  const start = () => {
    const r = sim.startProduct(fid, { nm, ind, seg: 'mass', tq, pxMul, dev, days, ad, cap: 1e9, lever, ctys, ch: 0.5 });
    toast(r.text, r.ok ? 'pos' : 'neg');
    if (r.ok) setOpen(false);
    game.afterChange();
  };
  return (
    <div class="card stack" style={{ padding: '12px' }}>
      <b>{name}：新しい商品</b>
      <label class="small">業種 <select value={ind} onChange={(e) => setInd((e.target as HTMLSelectElement).value as Ind20)}>{okInds.map((x) => <option value={x.id}>{IND20_MAP[x.id].nm}</option>)}</select></label>
      <label class="small">商品名 <input value={nm} maxLength={24} onInput={(e) => setNm((e.target as HTMLInputElement).value)} placeholder={`新しい${d.item}`} /></label>
      <label class="small">目標の品質 {tq} <input type="range" min={20} max={95} value={tq} onInput={(e) => setTq(Number((e.target as HTMLInputElement).value))} /></label>
      <label class="small">価格 {yen(d.px * pxMul)}（業界の標準の{Math.round(pxMul * 100)}%） <input type="range" min={40} max={300} value={pxMul * 100} onInput={(e) => setPx(Number((e.target as HTMLInputElement).value) / 100)} /></label>
      <label class="small">開発費 {shortYen(dev)} <input type="range" min={7} max={11} step={0.1} value={Math.log10(dev)} onInput={(e) => setDev(10 ** Number((e.target as HTMLInputElement).value))} /></label>
      <label class="small">開発期間 {days}日 <input type="range" min={60} max={600} step={10} value={days} onInput={(e) => setDays(Number((e.target as HTMLInputElement).value))} /></label>
      <label class="small">年間の広告費 {shortYen(ad)} <input type="range" min={6} max={10} step={0.1} value={Math.log10(Math.max(1e6, ad))} onInput={(e) => setAd(10 ** Number((e.target as HTMLInputElement).value))} /></label>
      <label class="small">{d.lever.nm}（{lever < 0.4 ? d.lever.lo : lever > 0.6 ? d.lever.hi : '中間'}） <input type="range" min={0} max={100} value={lever * 100} onInput={(e) => setLever(Number((e.target as HTMLInputElement).value) / 100)} /></label>
      <p class="tiny">見積もり：1{d.item.slice(-1) === 'ム' ? '本' : '単位'}あたりの原価 {yen(q.uc)}・損益分岐 {isFinite(q.be) ? `${Math.round(q.be).toLocaleString()}単位／年` : '価格が原価を下回っています'}・開発の失敗リスク 約{Math.round(q.risk * 100)}%・日本の市場の大きさ 約{Math.round(marketSize(sim, ind, 'mizuho') * 12).toLocaleString()}単位／年</p>
      <p class="tiny sub">開発費は毎日会社の現金から払います。成否は発売日まで分かりません。市場は有限で、ほかの会社の商品と取り合いになります。</p>
      <div class="row" style={{ gap: '8px' }}><button class="btn primary sm" onClick={start}>開発を始める</button><button class="btn sm" onClick={() => setOpen(false)}>やめる</button></div>
    </div>
  );
}

// ===================== 技術の時代 =====================
function Tech() {
  const v = techView(game.corp!);
  return (
    <div class="stack">
      {v.map((t) => {
        const lead = t.rows.slice(0, 5);
        const cnt = [0, 1, 2, 3, 4, 5].map((s) => t.rows.filter((r) => r.st === s).length);
        return (
          <section class="panel">
            <div class="panel-head"><h2>{t.nm}</h2><span class="tiny sub">発祥：{t.era.origin ? ctyNm(t.era.origin) : 'まだ商用化した国はありません'}</span></div>
            <div class="panel-body stack">
              <div class="row wrap tiny" style={{ gap: '10px' }}>{cnt.map((n, s) => n > 0 && <span>{TECH_STAGE_NAME[s as 0]} {n}か国</span>)}</div>
              <ul class="list small">{lead.map((r) => <li>{ctyNm(r.c)}：{r.stNm}・普及率 {pctPlain(r.ad, 0)}{r.stall > MONTH * 2 && <span class="tag neg">停滞</span>}</li>)}</ul>
              {t.era.turns.length > 0 && <ol class="th-steps">{t.era.turns.slice(0, 5).map((x) => <li><span class="tiny sub">{dayLabel(x.d)}</span> {x.t}</li>)}</ol>}
            </div>
          </section>
        );
      })}
      <p class="tiny sub">技術は国ごとに 研究→実証→商用化→普及→成熟→陳腐化 と進みます。進み方は技術力・経済規模・政策・人材・エネルギー価格・企業の採用で決まり、失敗や停滞もあります。普及の速さに応じて関連する産業の需要が伸び縮みします（普及しきると効果は止まります）。</p>
    </div>
  );
}

// ===================== 国の興亡 =====================
const TR_TONE: Record<string, string> = { rise: 'pos', recover: 'pos', stable: '', stagnant: 'warn', decline: 'neg', crisis: 'neg' };
function Nations() {
  const v = natView(game.corp!);
  const order = ['crisis', 'decline', 'rise', 'recover', 'stagnant', 'stable'];
  const rows = [...v].sort((a, b) => order.indexOf(a.tr) - order.indexOf(b.tr));
  const unions = game.s.corp!.unions;
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>経済の局面（四半期ごとの判定）</h2></div>
        <div class="panel-body">
          <ul class="list small">{rows.map((r) => <li class="row wrap" style={{ gap: '8px' }}><b>{ctyNm(r.c)}</b><span class={cls('tag', TR_TONE[r.tr])}>{NAT_TREND_NAME[r.tr]}</span><span class="tiny sub">{r.why.join('・') || '大きな変化はありません'}</span>{r.log[0] && <span class="tiny">（{dayLabel(r.log[0].d)} {r.log[0].t.split('：')[0]}）</span>}</li>)}</ul>
          <p class="tiny sub">公表された指標（成長率・債務・格付け・物価・失業・人口・技術の普及・為替）から判定したゲーム内の評価です。</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>経済連合・通貨統合</h2></div>
        <div class="panel-body">
          {unions.length ? <ul class="list small">{unions.map((u) => <li><b>{u.nm}</b>（{u.mem.map(ctyNm).join('・')}）：域内関税の撤廃 {pctPlain(u.tariff, 0)}・通貨 {{ none: '各国の通貨', talks: '統合を協議中', agreed: '統合に合意', delayed: '統合を延期', done: '共通通貨' }[u.cur]}<br /><span class="tiny sub">{u.log.slice(0, 3).map((l) => `${dayLabel(l.d)} ${l.t}`).join('／')}</span></li>)}</ul> : <Empty>まだありません。</Empty>}
        </div>
      </section>
    </div>
  );
}

/** 銘柄の詳細に出す欄：親会社・大株主・グループ（公表済みの情報だけ） */
export function StockGroupPanel({ cid }: { cid: string }) {
  rev.value;
  const st = game.s.corp;
  const id = st?.byCid[cid];
  const e = id ? entOf(st!, id) : undefined;
  if (!st || !e) return null;
  const holders = Object.entries(st.own[e.id] ?? {}).map(([o, h]) => ({ e: entOf(st, o), pct: h.sh / Math.max(1, sharesOut(game, e)) })).filter((x) => x.e && x.pct >= 0.01).sort((a, b) => b.pct - a.pct).slice(0, 5);
  const root = game.corp!.rootEnt(e);
  const deal = st.deals.find((d) => d.tgt === e.id && d.st !== 'review');
  if (!holders.length && (!root || root.id === e.id) && !deal) return null;
  return (
    <section class="panel">
      <div class="panel-head"><h2>企業グループ</h2></div>
      <div class="panel-body stack small">
        {root && root.id !== e.id && <p>グループ：<a href={hrefOf(`/groups/g/${root.id}`)}>{root.nm}</a></p>}
        {holders.length > 0 && <p>法人の大株主：{holders.map((h) => `${h.e!.nm} ${pctPlain(h.pct)}`).join('・')}</p>}
        {deal && <p><a href={hrefOf(`/groups/deal/${deal.id}`)}>進行中の案件 {deal.id}（{DEAL_STAGE_NAME[deal.st]}）</a></p>}
        <a class="chip" href={hrefOf(`/groups/e/${e.id}`)}>会社の沿革・株主・供給網</a>
      </div>
    </section>
  );
}
void (null as unknown as Ent);
