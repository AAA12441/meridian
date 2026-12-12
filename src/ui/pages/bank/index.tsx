// 銀行（v27）：スマートフォンの銀行アプリを参考にした、預金・ローン・信用スコア・銀行の比較・中央銀行
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { AlertTriangle, ArrowRight, Building2, Landmark, Newspaper, PiggyBank, Receipt, Scale, ShieldCheck, Wallet } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel, signedYen, yen } from '../../format';
import { SeriesChart } from '../../components/charts';
import { Empty } from '../../components/common';
import { BANK_DEF, BANK_KIND_DESC, BANK_KIND_NAME, LOAN_NAME, STATUS_NAME, fundingCost, loanYield, minScoreOf, scoreBand, type BankKind } from '../../../engine/bank';
import { COUNTRY_MAP, HOME } from '../../../engine/wx/countries';
import { GUIDE_TEXT } from '../../../engine/wx';
import type { CountryId } from '../../../engine/wx/types';
import { BankName, Dl, Hint, StatusBadge, TipList, man, pct } from './ui';
import { DepositPage } from './deposit';
import { LoanPage, CorpPage } from './loan';
import { ScorePage, ScoreGauge } from './score';
import '../../../styles/bank.css';

export const BANK_NAV: { path: string; label: string }[] = [
  { path: '/bank', label: 'ホーム' },
  { path: '/bank/deposit', label: '預金' },
  { path: '/bank/loan', label: 'ローン' },
  { path: '/bank/score', label: '信用スコア' },
  { path: '/bank/banks', label: '銀行比較' },
  { path: '/bank/corp', label: '法人融資' },
  { path: '/bank/cb', label: '中央銀行' },
  { path: '/bank/history', label: '取引履歴' },
];

export function Shell({ path, children }: { path: string; children: ComponentChildren }) {
  rev.value;
  const bk = game.bank;
  const sm = bk.summary();
  const active = (p: string) => (p === '/bank' ? path === '/bank' : path === p || path.startsWith(p + '/'));
  const od = bk.st.loans.some((l) => l.overdue > 0 || l.defaulted !== undefined);
  const risky = bk.open().filter((b) => (b.status === 'stress' || b.status === 'run') && bk.yenAt(b.id) + bk.st.dep.filter((d) => d.bank === b.id && d.ccy).length > 0);
  return (
    <div class="stack bk">
      <header class="bk-top">
        <div class="bk-top-main">
          <span class="tiny sub">総預金残高</span>
          <b class="bk-big num">{yen(sm.deposits)}</b>
          <span class="tiny sub">現金 {man(sm.cash)}・借入 {man(sm.debt)}</span>
        </div>
        <a class="bk-top-score" href={hrefOf('/bank/score')} aria-label="信用スコアを見る"><span class="tiny sub">信用スコア</span><b class={cls('num', scoreBand(sm.score).tone)}>{sm.score}</b><span class="tiny">{scoreBand(sm.score).label}</span></a>
      </header>
      <nav class="bk-nav" aria-label="銀行メニュー">
        {BANK_NAV.map((n) => <a class={cls('bk-nav-link', active(n.path) && 'on')} aria-current={active(n.path) ? 'page' : undefined} href={hrefOf(n.path)}>{n.label}</a>)}
      </nav>
      {od && <a class="bk-alert" href={hrefOf('/bank/loan')}><AlertTriangle size={15} />延滞中のローンがあります。ローンの画面で返済してください<ArrowRight size={14} /></a>}
      {risky.map((b) => <a class="bk-alert" href={hrefOf('/bank/deposit')}><AlertTriangle size={15} />取引のある{b.name}が「{STATUS_NAME[b.status]}」です。預金を確認してください<ArrowRight size={14} /></a>)}
      {children}
    </div>
  );
}

export function BankApp({ path }: { path: string }) {
  const p = path.split('/').filter(Boolean);
  if (p[1] === 'deposit') return <Shell path={path}><DepositPage /></Shell>;
  if (p[1] === 'loan') return <Shell path={path}><LoanPage /></Shell>;
  if (p[1] === 'score') return <Shell path={path}><ScorePage /></Shell>;
  if (p[1] === 'banks') return <Shell path={path}><BanksPage /></Shell>;
  if (p[1] === 'b' && p[2]) return <Shell path="/bank/banks"><BankDetail id={p[2]} /></Shell>;
  if (p[1] === 'corp') return <Shell path={path}><CorpPage /></Shell>;
  if (p[1] === 'cb') return <Shell path={path}><CbPage /></Shell>;
  if (p[1] === 'history') return <Shell path={path}><HistoryPage /></Shell>;
  return <Shell path={path}><HomePage /></Shell>;
}

// ===== ホーム =====
function HomePage() {
  rev.value;
  const bk = game.bank, sm = bk.summary();
  const hist = bk.st.hist;
  const news = game.s.news.filter((n) => n.title.startsWith('【銀行】') || /銀行|金利|金融|中央銀行|利上げ|利下げ|信用/.test(n.title)).slice(0, 6);
  const home = game.wx?.ready ? game.wx.country(HOME) : null;
  return (
    <>
      <Hint>銀行では、お金を預けて利息を受け取ったり、ローンで借りたりできます。預金の金利もローンの金利も、中央銀行の政策金利と銀行の経営状態で変わります。円の預金は1つの銀行につき1,000万円まで預金保険で守られます。</Hint>
      <section class="bk-cards">
        <Card icon={<Wallet size={16} />} label="利用可能資金" value={man(sm.available)} sub="現金＋普通預金＋カードローンの空き" />
        <Card icon={<PiggyBank size={16} />} label="総預金残高" value={man(sm.deposits)} sub={`利息の見込み 年${man(sm.intYear)}（税引後）`} />
        <Card icon={<Receipt size={16} />} label="総借入残高" value={man(sm.debt)} sub={sm.estateDebt ? `うち不動産ローン ${man(sm.estateDebt)}` : '銀行ローンの合計'} tone={sm.debt > 0 ? 'down' : undefined} />
        <Card icon={<Scale size={16} />} label="毎月の返済額" value={man(sm.monthlyPay)} sub={`支払利息 年約${man(sm.payIntYear)}`} />
        <Card icon={<PiggyBank size={16} />} label="受取利息（累計）" value={man(sm.intGot)} sub="預金の利息（税引後）" tone="up" />
        <Card icon={<Receipt size={16} />} label="支払利息（累計）" value={man(sm.intPaid)} sub="ローンの利息・遅延損害金" tone={sm.intPaid > 0 ? 'down' : undefined} />
      </section>
      <section class="panel">
        <div class="panel-head"><h2><ShieldCheck />信用スコア</h2><a class="tiny" href={hrefOf('/bank/score')}>くわしく</a></div>
        <div class="panel-body"><ScoreGauge v={sm.score} /></div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>預金と借入の推移</h2></div>
        <div class="panel-body">
          {hist.length > 1
            ? <SeriesChart height={200} fmt={(v) => man(v)} xfmt={(m) => `${Math.floor(m / 12) + 1}年目${(m % 12) + 1}か月`} series={[{ name: '預金', color: '#3fbf8f', area: true, data: hist.map((h) => ({ d: h.m, v: h.dep })) }, { name: '借入', color: '#e0697a', data: hist.map((h) => ({ d: h.m, v: h.debt })) }]} />
            : <p class="small sub" style={{ margin: 0 }}>月が変わるごとに記録します。</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>アドバイザーの提案</h2></div>
        <div class="panel-body"><TipList /></div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Landmark />金利の状況</h2><a class="tiny" href={hrefOf('/bank/cb')}>中央銀行</a></div>
        <div class="panel-body">
          <Dl rows={[
            ['政策金利（日本銀行）', pct(game.s.economy.rate)],
            ['方針', home?.mx ? GUIDE_TEXT[home.mx.guide] : '—'],
            ['普通預金の金利（最高）', pct(Math.max(...bk.open().map((b) => bk.rateFor(b.id, 'ordinary', 0))), 3)],
            ['1年定期の金利（最高）', pct(Math.max(...bk.open().filter((b) => bk.offers(b.id, 'time')).map((b) => bk.rateFor(b.id, 'time', 12))), 3)],
            ['新規の貸出金利（国内の平均）', home?.mx ? pct(home.mx.rL) : '—'],
          ]} />
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Newspaper />金融ニュース</h2></div>
        <div class="panel-body">
          {news.length ? <ul class="bk-news">{news.map((n) => <li><span class="tiny sub">{dayLabel(n.day)}</span><b class={cls('small', n.tone === 'neg' && 'down', n.tone === 'pos' && 'up')}>{n.title.replace('【銀行】', '')}</b></li>)}</ul> : <p class="small sub" style={{ margin: 0 }}>まだ金融のニュースはありません。</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Building2 />銀行一覧</h2><a class="tiny" href={hrefOf('/bank/banks')}>比較する</a></div>
        <div class="panel-body flush"><BankRows short /></div>
      </section>
    </>
  );
}
function Card({ icon, label, value, sub, tone }: { icon: ComponentChildren; label: string; value: string; sub: string; tone?: 'up' | 'down' }) {
  return <div class="bk-card"><span class="tiny sub bk-card-l">{icon}{label}</span><b class={cls('num', tone)}>{value}</b><span class="tiny sub">{sub}</span></div>;
}

// ===== 銀行一覧・比較 =====
type SortKey = 'ord' | 'time' | 'loan' | 'fee' | 'rating' | 'car';
function BankRows({ short, sort = 'rating', kind }: { short?: boolean; sort?: SortKey; kind?: BankKind | 'all' }) {
  rev.value;
  const bk = game.bank;
  const rows = bk.open().filter((b) => !kind || kind === 'all' || b.kind === kind).map((b) => {
    const pl = bk.offers(b.id, 'personal') ? bk.quote({ bank: b.id, kind: 'personal', amount: 1_000_000, months: 60, rtype: 'fixed', method: 'annuity' }).rate : null;
    return { b, ord: bk.rateFor(b.id, 'ordinary', 0), time: bk.offers(b.id, 'time') ? bk.rateFor(b.id, 'time', 12) : 0, loan: pl, fee: BANK_DEF[b.id]?.fee ?? 0 };
  });
  const cmp: Record<SortKey, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
    ord: (a, b) => b.ord - a.ord, time: (a, b) => b.time - a.time, loan: (a, b) => (a.loan ?? 99) - (b.loan ?? 99), fee: (a, b) => a.fee - b.fee, rating: (a, b) => b.b.health - a.b.health, car: (a, b) => b.b.car - a.b.car,
  };
  rows.sort(cmp[sort]);
  return (
    <ul class="bk-banks">
      {rows.slice(0, short ? 6 : 99).map((r) => (
        <li><a href={hrefOf(`/bank/b/${r.b.id}`)}>
          <div class="bk-banks-l"><BankName id={r.b.id} sub /><StatusBadge b={r.b} /></div>
          <div class="bk-banks-r">
            <span><i class="tiny sub">格付け</i><b>{r.b.rating}</b></span>
            <span><i class="tiny sub">普通</i><b class="num">{pct(r.ord, 3)}</b></span>
            {!short && <span><i class="tiny sub">1年定期</i><b class="num">{r.time ? pct(r.time, 3) : '—'}</b></span>}
            {!short && <span><i class="tiny sub">個人ローン</i><b class="num">{r.loan !== null ? pct(r.loan) : '—'}</b></span>}
            {!short && <span><i class="tiny sub">手数料</i><b class="num">{r.fee ? yen(r.fee) : '無料'}</b></span>}
            {!short && <span><i class="tiny sub">自己資本比率</i><b class="num">{pct(r.b.car, 1)}</b></span>}
          </div>
        </a></li>
      ))}
    </ul>
  );
}
function BanksPage() {
  const [sort, setSort] = useState<SortKey>('rating');
  const [kind, setKind] = useState<BankKind | 'all'>('all');
  const SORTS: [SortKey, string][] = [['rating', '健全度'], ['ord', '普通預金'], ['time', '1年定期'], ['loan', 'ローン金利'], ['fee', '手数料'], ['car', '自己資本比率']];
  return (
    <>
      <Hint>格付け（AAA〜CCC）と自己資本比率が高い銀行ほど経営が安定しています。金利が高い銀行は、預金を集めるために上乗せしていることもあります。個人ローンの金利は、あなたの信用スコアで計算した目安（100万円・5年・固定）です。</Hint>
      <section class="panel">
        <div class="panel-head"><h2>銀行の比較</h2></div>
        <div class="panel-body">
          <div class="chips" role="group" aria-label="種類">{(['all', 'major', 'regional', 'net', 'invest', 'foreign'] as const).map((k) => <button class={cls('chip', kind === k && 'on')} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'すべて' : BANK_KIND_NAME[k]}</button>)}</div>
          <div class="chips" role="group" aria-label="並べ替え" style={{ marginTop: 8 }}>{SORTS.map(([k, l]) => <button class={cls('chip', sort === k && 'on')} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
          {kind !== 'all' && <p class="small sub">{BANK_KIND_DESC[kind]}</p>}
        </div>
        <div class="panel-body flush"><BankRows sort={sort} kind={kind} /></div>
      </section>
      {game.bank.st.banks.some((b) => b.status === 'failed' || b.status === 'merged') && (
        <section class="panel"><div class="panel-head"><h2>破綻・合併で消えた銀行</h2></div>
          <div class="panel-body"><ul class="bk-news">{game.bank.st.banks.filter((b) => b.status === 'failed' || b.status === 'merged').map((b) => <li><b class="small">{b.name}</b><span class="tiny sub">{STATUS_NAME[b.status]}（{dayLabel(b.since)}）→ {game.bank.bank(b.to ?? '')?.name ?? '—'}が引き継ぎ</span></li>)}</ul></div>
        </section>
      )}
    </>
  );
}
function BankDetail({ id }: { id: string }) {
  rev.value;
  const bk = game.bank, b = bk.bank(id), d = BANK_DEF[id];
  if (!b || !d) return <Empty>銀行が見つかりません。</Empty>;
  const c = bk.country(b.cty);
  const terms = [1, 3, 6, 12, 36, 60];
  const pl = b.ttm;
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>{b.name}</h2><StatusBadge b={b} /></div>
        <div class="panel-body">
          <p class="small">{d.desc}</p>
          <Dl rows={[
            ['種類', `${d.sub ?? BANK_KIND_NAME[d.kind]}（${COUNTRY_MAP[b.cty].name}）`], ['格付け・健全度', `${b.rating}・${b.health}/100`],
            ['審査の目安', `信用スコア ${minScoreOf(id)}以上・${d.strict >= 0.65 ? '厳しめ' : d.strict >= 0.45 ? 'ふつう' : '柔軟'}`], ['振込・繰上返済の手数料', d.fee ? yen(d.fee) : '無料'],
            ...(d.ticker ? [['上場銘柄', d.ticker] as [string, string]] : []),
            ...(b.bail ? [['公的資金', `${man(b.bail)}（${dayLabel(b.bailDay ?? 0)}）`] as [string, string]] : []),
          ]} />
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>金利</h2></div>
        <div class="panel-body">
          <Dl rows={[
            ['普通預金', pct(bk.rateFor(id, 'ordinary', 0), 3)],
            ...(bk.offers(id, 'time') ? terms.map((t) => [`定期 ${t >= 12 ? `${t / 12}年` : `${t}か月`}`, pct(bk.rateFor(id, 'time', t), 3)] as [string, string]) : []),
            ...(['personal', 'auto', 'edu', 'card'] as const).filter((k) => bk.offers(id, k)).map((k) => [LOAN_NAME[k], `年${pct(bk.quote({ bank: id, kind: k, amount: 1_000_000, months: 60, rtype: 'fixed', method: 'annuity' }).rate)}〜`] as [string, string]),
          ]} />
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>経営状況（直近12か月）</h2></div>
        <div class="panel-body">
          <Dl rows={[
            ['総資産', man(b.assets)], ['預金残高', man(b.deposits)], ['貸出残高', man(b.loans)], ['保有国債', man(b.bonds)], ['現金・流動性資産', man(b.liquid)], ['自己資本', man(b.equity)],
            ['自己資本比率', pct(b.car, 1)], ['不良債権（比率）', `${man(b.npl)}（${pct(b.nplR, 1)}）`], ['貸倒引当金', man(b.allow)],
            ['金利収入', man(pl.ii)], ['預金利息などの支払い', man(pl.ie)], ['手数料収入', man(pl.fee)], ['営業費用', man(pl.opex)], ['貸倒の費用', man(pl.credit)], ['国債の評価損益', man(pl.mtm)], ['純利益', <b class={pl.net >= 0 ? 'up' : 'down'}>{man(pl.net)}</b>],
            ['貸出の利回り・調達コスト', `${pct(loanYield(b, c))}・${pct(fundingCost(b, c))}`],
          ]} />
          {b.hist.length > 1 && <SeriesChart height={180} fmt={(v) => `${v.toFixed(1)}%`} xfmt={(m) => `${Math.floor(m / 12) + 1}年目${(m % 12) + 1}か月`} series={[{ name: '自己資本比率', color: '#3fbf8f', data: b.hist.map((h) => ({ d: h.m, v: h.car })) }, { name: '不良債権比率', color: '#e0697a', data: b.hist.map((h) => ({ d: h.m, v: h.nplR })) }]} />}
        </div>
      </section>
      <Hint title="銀行のもうけ方">銀行は預金で集めたお金を、より高い金利で企業や個人に貸して利ざやを得ます。景気が悪くなると返せない貸出（不良債権）が増え、引当金の費用で利益が減ります。金利が急に上がると、保有する国債の価格が下がって自己資本が減ることもあります。</Hint>
      <a class="btn block" href={hrefOf('/bank/deposit')}>この銀行に預ける・借りる</a>
    </>
  );
}

// ===== 中央銀行 =====
const STANCE: Record<string, string> = { hike: '利上げ局面', cut: '利下げ局面', hold: '据え置き', qe: '量的緩和', qt: '金融引き締め（資産の縮小）', emergency: '緊急の金融支援' };
const CB_CTYS: CountryId[] = ['mizuho', 'armelia', 'eisen', 'albion', 'huaron', 'ocia', 'maplia', 'alpina'];
function CbPage() {
  rev.value;
  const w = game.wx;
  if (!w?.ready) return <Empty>世界経済のデータがまだありません。</Empty>;
  const evs = game.bank.st.events.slice(0, 12);
  return (
    <>
      <Hint title="金融政策の伝わり方">中央銀行が政策金利を上げると、数日で銀行の新規の貸出金利が、数週間〜数か月で住宅ローン・設備投資・消費の金利が上がります。企業の利益・株価・不動産価格・為替・物価への影響は、業種によって時間差があります（すべてが同時に同じ方向へは動きません）。</Hint>
      {CB_CTYS.map((id) => {
        const c = w.country(id), d = COUNTRY_MAP[id];
        if (!c) return null;
        const m = c.mx;
        return (
          <section class="panel">
            <div class="panel-head"><h2>{d.cb.name}（{d.name}）</h2><span class="tiny sub">{STANCE[c.cbStance] ?? c.cbStance}</span></div>
            <div class="panel-body">
              <Dl rows={[
                ['政策金利', pct(id === HOME ? game.s.economy.rate : c.rate)], ['インフレ率', pct(c.infl, 1)], ['GDP成長率', pct(c.growth, 1)], ['失業率', pct(c.unemp, 1)],
                ['資産の規模（量的緩和）', `GDP比 ${c.qe.toFixed(0)}%`], ['今後の方針', m ? GUIDE_TEXT[m.guide] : '—'], ['次回の会合', c.nextMeeting ? dayLabel(c.nextMeeting) : '—'],
                ...(m ? [['金利の波及（新規貸出・住宅・設備・消費）', `${pct(m.rL)}・${pct(m.rH)}・${pct(m.rI)}・${pct(m.rC)}`] as [string, string], ['銀行全体（不良債権・自己資本・貸出態度）', `${pct(m.npl, 1)}・${pct(m.cap, 1)}・${m.std > 0.3 ? '厳しい' : m.std < -0.3 ? '緩い' : 'ふつう'}`] as [string, string]] : []),
              ]} />
            </div>
          </section>
        );
      })}
      <section class="panel">
        <div class="panel-head"><h2>銀行の出来事</h2></div>
        <div class="panel-body">{evs.length ? <ul class="bk-news">{evs.map((e) => <li><span class="tiny sub">{dayLabel(e.d)}</span><b class="small">{e.t}</b></li>)}</ul> : <p class="small sub" style={{ margin: 0 }}>まだ大きな出来事はありません。</p>}</div>
      </section>
    </>
  );
}

// ===== 取引履歴 =====
function HistoryPage() {
  rev.value;
  const log = game.bank.st.log.slice(0, 120);
  const t = game.bank.st.totals;
  return (
    <>
      <section class="bk-cards">
        <Card icon={<PiggyBank size={16} />} label="受取利息（累計）" value={man(t.intGot)} sub="税引後" tone="up" />
        <Card icon={<Receipt size={16} />} label="支払利息（累計）" value={man(t.intPaid)} sub="遅延損害金を含む" />
        <Card icon={<Receipt size={16} />} label="手数料（累計）" value={man(t.fees)} sub="繰上返済・一括返済" />
        <Card icon={<ShieldCheck size={16} />} label="預金保険で保護" value={man(t.insured)} sub={t.lost > 0 ? `失った額 ${man(t.lost)}` : '破綻による損失なし'} />
      </section>
      <section class="panel">
        <div class="panel-head"><h2>銀行の取引</h2><a class="tiny" href={hrefOf('/history')}>すべての入出金</a></div>
        <div class="panel-body flush">
          {log.length ? <ul class="bk-log">{log.map((x) => <li><div><b class="small">{x.t}</b><span class="tiny sub">{dayLabel(x.d)}</span></div><span class={cls('num small', x.a > 0 ? 'up' : x.a < 0 ? 'down' : '')}>{x.a ? signedYen(x.a) : ''}</span></li>)}</ul> : <div class="panel-body"><p class="small sub" style={{ margin: 0 }}>まだ取引はありません。</p></div>}
        </div>
      </section>
    </>
  );
}
