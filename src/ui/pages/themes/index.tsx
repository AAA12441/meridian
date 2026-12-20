// v39：世界経済100・株式市場100テーマの画面（進行中の案件・終わった案件・権利・テーマの一覧・案件の詳細）。
// 表示は公表された見出しと経過だけ。次の段階の結果・乱数・正解の売買は出さない。出来事はすべて架空。
import { useState } from 'preact/hooks';
import { Globe2, CandlestickChart, Ticket, ListTree, Archive, ArrowRight } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel, yen } from '../../format';
import { Empty } from '../../components/common';
import { caseList, caseRow, themeCatalog, rightsOf, stockTh, type CaseRow } from '../../../engine/themes/view';
import type { StageTag } from '../../../engine/themes/types';

const TABS = [
  { path: '/themes', label: '世界経済', icon: Globe2 },
  { path: '/themes/stocks', label: '株式市場', icon: CandlestickChart },
  { path: '/themes/rights', label: '権利・優待', icon: Ticket },
  { path: '/themes/done', label: '終わった案件', icon: Archive },
  { path: '/themes/list', label: 'テーマ一覧', icon: ListTree },
];
const FICTION = 'ゲーム内の出来事・企業・ニュースはすべて架空の未来です。結果は保証されず、売買の正解を示すものではありません。';

const TAG_TONE: Partial<Record<StageTag, string>> = { 噂: 'warn', 予兆: 'warn', 確定: 'gold', 延期: 'neg', 撤回: 'neg', 中止: 'neg', 決着: 'pos' };
export function TagChip({ t }: { t: StageTag }) { return <span class={cls('tag', TAG_TONE[t])}>{t}</span>; }

export function ThemesApp({ path }: { path: string }) {
  rev.value;
  const parts = path.split('/').filter(Boolean);
  if (!game.s.th) return <Empty>テーマは、ゲームを少し進めると表示されます。</Empty>;
  let page;
  if (parts[1] === 'c' && parts[2]) page = <CaseDetail id={Number(parts[2])} />;
  else if (parts[1] === 'stocks') page = <Cases ns="S" />;
  else if (parts[1] === 'rights') page = <Rights />;
  else if (parts[1] === 'done') page = <Done />;
  else if (parts[1] === 'list') page = <Catalog />;
  else page = <Cases ns="W" />;
  const cur = parts[1] === 'c' ? '' : path;
  return (
    <div class="stack th">
      <div class="page-head"><div><h1>経済テーマ</h1><p>{dayLabel(game.day)}　世界経済と株式市場の出来事を、予兆から決着まで同じ案件で追えます</p></div></div>
      <nav class="chips-row" aria-label="経済テーマのメニュー">
        {TABS.map((t) => <a href={hrefOf(t.path)} class={cls('chip', cur === t.path && 'on')} aria-current={cur === t.path ? 'page' : undefined}><t.icon />{t.label}</a>)}
      </nav>
      {page}
      <p class="tiny sub">{FICTION}</p>
    </div>
  );
}

export function CaseItem({ r }: { r: CaseRow }) {
  return (
    <li class="th-case">
      <a href={hrefOf(`/themes/c/${r.k.id}`)} class="row wrap" style={{ gap: '6px', alignItems: 'center' }}>
        <span class="mono tiny sub">{r.d.id}</span>
        <TagChip t={r.tag} />
        {r.held && <span class="tag pos">保有銘柄</span>}
        <b class="ellipsis" style={{ flex: '1 1 220px' }}>{r.title}</b>
        <span class="tiny sub">{r.who}{r.settled ? `・決着（影響はあと約${r.next}日）` : r.active ? `・次の確認 約${r.next}日後` : `・${r.k.res ?? '終了'}`}</span>
        <ArrowRight size={14} />
      </a>
    </li>
  );
}

function Cases({ ns }: { ns: 'W' | 'S' }) {
  const [heldOnly, setHeld] = useState(false);
  const rows = caseList(game, { ns, active: true }).filter((r) => !heldOnly || r.held);
  return (
    <section class="panel">
      <div class="panel-head"><h2>{ns === 'W' ? '進行中の世界経済の案件' : '進行中の株式市場の案件'}</h2>
        {ns === 'S' && <label class="row tiny"><input type="checkbox" checked={heldOnly} onChange={(e) => setHeld((e.target as HTMLInputElement).checked)} />保有銘柄だけ</label>}
      </div>
      <div class="panel-body">
        {rows.length ? <ul class="list th-list">{rows.map((r) => <CaseItem r={r} />)}</ul> : <Empty>いま進行中の案件はありません。</Empty>}
        <p class="tiny sub">「噂」は観測報道、「確定」は会社・当局の正式な発表、「延期」「撤回」「中止」は予定の変更です。次の確認の時期は目安で、結果は条件と情勢で分かれます。</p>
      </div>
    </section>
  );
}

function Done() {
  const rows = caseList(game, { active: false }).slice(0, 80);
  return (
    <section class="panel">
      <div class="panel-head"><h2>終わった案件</h2><span class="tiny sub">直近 {rows.length}件</span></div>
      <div class="panel-body">{rows.length ? <ul class="list th-list">{rows.map((r) => <CaseItem r={r} />)}</ul> : <Empty>まだ終わった案件はありません。</Empty>}</div>
    </section>
  );
}

function CaseDetail({ id }: { id: number }) {
  const k = game.s.th?.cases.find((x) => x.id === id);
  if (!k) return <Empty>案件が見つかりません（古い案件は整理されています）。</Empty>;
  const r = caseRow(game, k);
  const parent = k.from ? game.s.th!.cases.find((x) => x.id === k.from) : undefined;
  const kids = game.s.th!.cases.filter((x) => x.from === k.id);
  const cos = [k.t.co, k.t.co2].filter(Boolean).map((x) => game.company(x!)).filter(Boolean);
  const news = game.s.news.filter((n) => n.th === k.id).slice(0, 10);
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2><span class="mono">{r.d.id}</span> {r.d.name}</h2><TagChip t={r.tag} /></div>
        <div class="panel-body stack">
          <p>{r.d.bg}</p>
          <div class="row wrap tiny sub" style={{ gap: '12px' }}>
            <span>対象：{r.who || '世界'}</span><span>発生方式：{r.d.kind === 'ext' ? '既存の出来事の続き' : '新しい出来事'}（{r.d.mode === 'draw' ? '条件付きの抽選' : r.d.mode === 'sched' ? '日程・契約満了' : r.d.mode === 'corp' ? '企業の決議・権利' : '先行する出来事の結果'}）</span>
            <span>原因：{k.cause ?? '—'}</span><span>開始：{dayLabel(k.d0)}</span>
            {r.settled ? <span>決着：{k.res}（影響はあと約{r.next}日続きます）</span> : r.active ? <span>次の確認：約{r.next}日後</span> : <span>結末：{k.res ?? '終了'}（{dayLabel(k.end!)}）</span>}
          </div>
          {cos.length > 0 && <div class="row wrap" style={{ gap: '8px' }}>{cos.map((c) => <a class="chip" href={hrefOf(`/stock/${c!.id}`)}>{c!.name}の銘柄画面</a>)}</div>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>経過</h2></div>
        <div class="panel-body">
          <ol class="th-steps">{k.h.map((h) => { const t = r.d.st.find((s) => s.k === h[1])?.tag ?? '続報'; return <li><span class="tiny sub">{dayLabel(h[0])}</span> <TagChip t={t} /> {h[2]}</li>; })}</ol>
          {r.active && !r.settled && <p class="tiny sub">この先の展開はまだ決まっていません。保有銘柄に関係するときは、判断が必要になったら判断カードでお知らせします。</p>}
        </div>
      </section>
      {(parent || kids.length > 0) && (
        <section class="panel">
          <div class="panel-head"><h2>連鎖</h2></div>
          <div class="panel-body"><ul class="list th-list">{parent && <CaseItem r={caseRow(game, parent)} />}{kids.map((x) => <CaseItem r={caseRow(game, x)} />)}</ul></div>
        </section>
      )}
      {news.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>関連ニュース</h2></div>
          <div class="panel-body"><ul class="list">{news.map((n) => <li class="small"><span class="tiny sub">{dayLabel(n.day)}</span> {n.title}</li>)}</ul></div>
        </section>
      )}
    </div>
  );
}

function Rights() {
  const R = rightsOf(game);
  const [msg, setMsg] = useState('');
  const use = (id: number) => { const r = game.th!.ops.usePerk(id); setMsg(r.text); game.afterChange(); };
  const live = R.perks.filter((p) => !p.used && p.exp >= game.day);
  return (
    <div class="stack">
      <section class="panel">
        <div class="panel-head"><h2>株主優待券</h2></div>
        <div class="panel-body">
          {msg && <p class="small" role="status">{msg}</p>}
          {R.perks.length ? <ul class="list">{R.perks.map((p) => (
            <li class="row wrap" style={{ gap: '8px', alignItems: 'center' }}>
              <b>{p.nm}</b><span class="num">{yen(p.v)}分</span><span class="tiny sub">期限 {dayLabel(p.exp)}</span>
              {p.used ? <span class="tag">使用済み</span> : p.exp < game.day ? <span class="tag neg">期限切れ</span> : <button class="btn sm" onClick={() => use(p.id)}>使う</button>}
            </li>))}</ul> : <Empty>優待券はありません。優待を導入した企業の株を、権利確定日に必要な株数以上持っていると受け取れます。</Empty>}
          {live.length > 0 && <p class="tiny sub">使うと券面の額が現金で戻ります（取引履歴に記録）。1枚につき1回だけ使えます。</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>公開買付けに応募中の株</h2></div>
        <div class="panel-body">{R.tender.length ? <ul class="list">{R.tender.map((t) => <li><a href={hrefOf(`/themes/c/${t.k.id}`)}>{t.name}：{t.q.toLocaleString()}株（結果が出るまで売れません）</a></li>)}</ul> : <Empty>応募中の株はありません。</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>送金が止まっている配当</h2></div>
        <div class="panel-body">{R.fxdiv.length ? <ul class="list">{R.fxdiv.map((f) => <li>{f.tk}：現地通貨で {f.amt.toFixed(2)}（{dayLabel(f.day)}。決済制限の解除後に、その日の為替で1回だけ入金）</li>)}</ul> : <Empty>ありません。</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>破綻企業への請求権（残余財産）</h2></div>
        <div class="panel-body">{R.claims.length ? <ul class="list">{R.claims.map((c) => <li>{c.nm}（{c.tk}）：{c.sh.toLocaleString()}株分 {c.paid ? `・清算済み（${dayLabel(c.paid)}）` : '・清算の手続き中'}</li>)}</ul> : <Empty>ありません。</Empty>}</div>
      </section>
    </div>
  );
}

function Catalog() {
  const [ns, setNs] = useState<'W' | 'S'>('W');
  const rows = themeCatalog(game).filter((x) => x.d.ns === ns);
  return (
    <section class="panel">
      <div class="panel-head"><h2>テーマ一覧（{ns === 'W' ? '世界経済' : '株式市場'} 100）</h2>
        <div class="seg" role="group" aria-label="分類"><button class={cls(ns === 'W' && 'on')} onClick={() => setNs('W')} aria-pressed={ns === 'W'}>世界経済</button><button class={cls(ns === 'S' && 'on')} onClick={() => setNs('S')} aria-pressed={ns === 'S'}>株式市場</button></div>
      </div>
      <div class="panel-body">
        <table class="table small"><thead><tr><th>ID</th><th>テーマ</th><th>区分</th><th>発生方式</th><th class="num">発生</th></tr></thead>
          <tbody>{rows.map((x) => <tr><td class="mono">{x.d.id}</td><td title={x.d.bg}>{x.d.name}</td><td>{x.d.kind === 'ext' ? '既存の拡張' : '新規'}</td><td>{x.mode}</td><td class="num">{x.n}</td></tr>)}</tbody></table>
      </div>
    </section>
  );
}

/** 銘柄の詳細に出す欄（進行中の案件・主要指数・売買単位・売買停止・優待など） */
export function StockThemePanel({ cid }: { cid: string }) {
  rev.value;
  const t = stockTh(game, cid);
  if (!t) return null;
  const marks: string[] = [];
  if (t.idx) marks.push('主要指数（MERIDIAN コア30）の構成銘柄');
  if (t.idxAdd) marks.push('主要指数に採用予定');
  if (t.idxDel) marks.push('主要指数から除外予定');
  if (t.lot > 1) marks.push(`売買単位 ${t.lot}株`);
  if (t.prime) marks.push('上位市場');
  if (t.dual) marks.push('海外市場にも上場');
  if (t.watch) marks.push('監理銘柄（改善期間中）');
  if (t.divBan) marks.push('財務条件により配当を停止中');
  if (t.fineTick) marks.push('呼値を細分化（注文の値段は刻みにそろえます）');
  if (t.spr && t.spr > 1) marks.push('値付け業者の撤退で売り買いの差が広い');
  if (t.perk) marks.push(`株主優待あり（${t.perk.min}株以上・${yen(t.perk.v)}分${t.perk.until ? '・廃止' : ''}）`);
  if (t.tr > 0) marks.push(`自己株式 ${Math.round(t.tr).toLocaleString()}株`);
  if (!marks.length && !t.cases.length && !t.halt) return null;
  return (
    <section class="panel span-6">
      <div class="panel-head"><h2>経済テーマ・市場の制度</h2><a class="tiny link" href={hrefOf('/themes/stocks')}>一覧へ</a></div>
      <div class="panel-body stack">
        {t.halt && <p class="tag neg" role="status">{t.halt}</p>}
        {marks.length > 0 && <div class="row wrap" style={{ gap: '6px' }}>{marks.map((m) => <span class="tag">{m}</span>)}</div>}
        {t.cases.length > 0 && <ul class="list th-list">{t.cases.map((r) => <CaseItem r={r} />)}</ul>}
      </div>
    </section>
  );
}
