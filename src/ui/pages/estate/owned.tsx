// 保有物件・家賃収入・ローン・ポートフォリオ
import { useState } from 'preact/hooks';
import { AlertTriangle, Landmark, RefreshCw } from 'lucide-preact';
import {
  BANKS, BANK_MAP, MONTH, REGION_MAP, TYPE_MAP, loanDebt, loanRate, maxYears, scoreLabel, type BankId, type Loan, type DemandSrc,
} from '../../../engine/estate';
import { gameDate } from '../../../engine/calendar';
import { game, hrefOf, navigate, toast } from '../../store';
import { cls } from '../../format';
import { Empty, Modal, Stepper } from '../../components/common';
import { sfx } from '../../sfx';
import { BuildingArt } from './art';
import { FlowChart, LineChart, ShareBar } from './charts';
import { estateSfx } from './sound';
import { CondBar, Kpi, SRC_COLOR, SRC_NAME, man, pct1, signedMan, yenFull } from './ui';

const monthLabel = (m: number) => { const g = gameDate(m * MONTH); return `${g.year}年目${g.month}月`; };

// ===== 保有物件 =====
export function OwnedPage() {
  const es = game.estate, st = es.st;
  const sm = es.summary();
  if (!st.owned.length) return <Empty>まだ物件を持っていません。<br /><a class="btn es-btn-gold" href={hrefOf('/estate/search')}>物件を探す</a></Empty>;
  return (
    <div class="stack" style={{ gap: 14 }}>
      <div class="es-kpis">
        <Kpi label="保有物件" value={`${sm.count}件`} sub={`入居率 ${pct1(sm.occupancy)}`} />
        <Kpi label="評価額合計" value={man(sm.value)} />
        <Kpi label="含み損益" value={signedMan(sm.unrealized)} tone={sm.unrealized >= 0 ? 'up' : 'down'} sub="評価額−購入価格−リフォーム費" />
        <Kpi label="月間キャッシュフロー見込み" value={signedMan(sm.cashflowMonthly)} tone={sm.cashflowMonthly >= 0 ? 'up' : 'down'} sub="家賃−経費−ローン返済" />
      </div>
      <div class="es-owned-list">
        {st.owned.map((p) => {
          const m = es.metrics(p);
          const l = es.loanOf(p);
          const w = es.working(p);
          const unr = es.unrealized(p);
          const hosted = es.hostedStores(p);
          return (
            <a class="es-owned" href={hrefOf(`/estate/p/${p.id}`)}>
              <div class="es-owned-img"><BuildingArt type={p.type} seed={p.seed} label={p.name} /></div>
              <div class="es-owned-main">
                <div class="es-card-loc">{REGION_MAP[p.region].name}・{TYPE_MAP[p.type].short}・{p.units}{TYPE_MAP[p.type].unitLabel}</div>
                <div class="es-card-name">{p.name}</div>
                <div class="row wrap" style={{ gap: 4 }}>
                  {p.owned!.sale && <span class="es-tag gold">売り出し中 {man(p.owned!.sale.ask)}</span>}
                  {w && <span class="es-tag">工事中（あと{w.until - game.day}日）</span>}
                  {l && l.overdue > 0 && <span class="es-tag down">延滞 {l.missed}か月</span>}
                  {p.ad && p.ad.until >= game.day && <span class="es-tag">募集中</span>}
                  {hosted.length > 0 && <span class="es-tag gold">自社コンビニ {hosted.length}店</span>}
                  <span class="es-tag">家賃 {Math.round(p.rentLevel * 100)}%</span>
                </div>
              </div>
              <dl class="es-owned-dl">
                <div><dt>評価額</dt><dd class="num">{man(p.value)}</dd></div>
                <div><dt>含み損益</dt><dd class={cls('num', unr >= 0 ? 'up' : 'down')}>{signedMan(unr)}</dd></div>
                <div><dt>{p.type === 'hotel' ? '稼働率' : '入居'}</dt><dd class="num">{p.type === 'hotel' ? pct1(m.occNow, 0) : `${p.occ}/${p.units}`}</dd></div>
                <div><dt>月額家賃</dt><dd class="num">{man(m.monthlyNow)}</dd></div>
                <div><dt>ローン残高</dt><dd class="num">{l ? man(loanDebt(l)) : '—'}</dd></div>
                <div><dt>状態</dt><dd><CondBar v={p.cond} /></dd></div>
              </dl>
            </a>
          );
        })}
      </div>
    </div>
  );
}

// ===== 家賃収入 =====
export function IncomePage() {
  const es = game.estate, st = es.st;
  const sm = es.summary();
  const ms = st.months.slice(-24);
  const bars = ms.map((m) => ({ m: m.m, label: monthLabel(m.m), inc: m.rent, exp: m.mgmt + m.repair + m.tax + m.other + m.ad + m.extra, loan: m.interest + m.principal }));
  const last = ms[ms.length - 1];
  const cur = st.cur;
  const daysLeft = MONTH - 1 - (game.day % MONTH);
  const accrued = st.owned.reduce((a, p) => a + Math.round(p.owned!.acc), 0);
  return (
    <div class="stack" style={{ gap: 14 }}>
      <div class="es-kpis">
        <Kpi label="今月の家賃（未収・日割り）" value={man(accrued)} sub={`月末まであと${daysLeft}日で受け取り`} />
        <Kpi label="月間家賃見込み" value={man(sm.rentMonthly)} sub={`経費見込み ${man(sm.expenseMonthly)}`} />
        <Kpi label="先月の純収支" value={last ? signedMan(last.rent - last.mgmt - last.repair - last.tax - last.other - last.ad - last.extra - last.interest - last.principal) : '—'} tone={last && last.rent >= last.mgmt + last.repair + last.tax + last.other + last.ad + last.extra + last.interest + last.principal ? 'up' : 'down'} />
        <Kpi label="累計の家賃収入" value={man(st.stats.rent)} sub={`累計の経費 ${man(st.stats.opex)}`} />
      </div>
      <section class="es-panel">
        <h3 class="es-panel-h">月次の収支（直近24か月）</h3>
        <FlowChart data={bars} />
        <p class="es-muted tiny">家賃は日割りで積み上がり、月末にまとめて現金に入ります。経費＝管理費・修繕積立・固定資産税（評価額の1.4%/年）・保険など・広告費・突発修繕。ローン返済は元金と利息の合計です。</p>
      </section>
      <section class="es-panel">
        <h3 class="es-panel-h">月別の明細</h3>
        {ms.length === 0 && cur.rent === 0 ? <p class="es-muted">まだ月末を迎えていません。</p> : (
          <div class="table-wrap">
            <table class="t es-table">
              <thead><tr><th>月</th><th class="num">家賃収入</th><th class="num">管理費</th><th class="num">修繕費</th><th class="num">固定資産税</th><th class="num">その他</th><th class="num">広告・突発</th><th class="num">利息</th><th class="num">元金</th><th class="num">純収支</th><th class="num">入居率</th></tr></thead>
              <tbody>{[...ms].reverse().map((m) => {
                const net = m.rent - m.mgmt - m.repair - m.tax - m.other - m.ad - m.extra - m.interest - m.principal;
                return <tr><td>{monthLabel(m.m)}</td><td class="num up">{m.rent.toLocaleString()}</td><td class="num">{m.mgmt.toLocaleString()}</td><td class="num">{m.repair.toLocaleString()}</td><td class="num">{m.tax.toLocaleString()}</td><td class="num">{m.other.toLocaleString()}</td><td class="num">{(m.ad + m.extra).toLocaleString()}</td><td class="num">{m.interest.toLocaleString()}</td><td class="num">{m.principal.toLocaleString()}</td><td class={cls('num', net >= 0 ? 'up' : 'down')}>{net.toLocaleString()}</td><td class="num">{pct1(m.occ, 0)}</td></tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>
      {st.owned.length > 0 && (
        <section class="es-panel">
          <h3 class="es-panel-h">物件別の収支（累計）</h3>
          <div class="table-wrap">
            <table class="t es-table">
              <thead><tr><th>物件</th><th class="num">月額家賃（現在）</th><th class="num">累計家賃</th><th class="num">累計経費</th><th class="num">差引</th><th class="num">直近の退去/入居</th></tr></thead>
              <tbody>{st.owned.map((p) => { const o = p.owned!; const m = es.metrics(p); return (
                <tr class="click" onClick={() => navigate(`/estate/p/${p.id}`)}><td><b>{p.name}</b></td><td class="num">{m.monthlyNow.toLocaleString()}</td><td class="num">{o.cum.rent.toLocaleString()}</td><td class="num">{o.cum.exp.toLocaleString()}</td><td class={cls('num', o.cum.rent - o.cum.exp >= 0 ? 'up' : 'down')}>{(o.cum.rent - o.cum.exp).toLocaleString()}</td><td class="num">{o.cur.out}/{o.cur.in}</td></tr>
              ); })}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

// ===== ローン =====
function ScoreGauge({ v }: { v: number }) {
  const t = (v - 300) / 550;
  const a = Math.PI * (1 - t);
  const x = 100 + 80 * Math.cos(a), y = 100 - 80 * Math.sin(a);
  return (
    <svg class="es-gauge" viewBox="0 0 200 120" role="img" aria-label={`信用スコア ${v}`}>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#1c2a45" stroke-width="14" stroke-linecap="round" />
      <path d={`M20 100 A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke="#d1a954" stroke-width="14" stroke-linecap="round" />
      <text x="100" y="92" text-anchor="middle" class="es-gauge-v">{v}</text>
      <text x="100" y="112" text-anchor="middle" class="es-gauge-l">{scoreLabel(v)}</text>
    </svg>
  );
}

function PrepayModal({ l, onClose }: { l: Loan; onClose: () => void }) {
  const es = game.estate;
  const [amt, setAmt] = useState(Math.min(l.balance, Math.max(0, Math.floor(game.s.cash / 10000) * 10000)));
  const [mode, setMode] = useState<'term' | 'payment'>('term');
  const fee = es.prepayFee(l);
  const go = () => {
    const r = es.prepay(l.id, amt, mode);
    if (!r.ok) { sfx.play('error'); toast(r.error ?? 'できませんでした', 'neg'); return; }
    estateSfx.contract(); toast(`${amt.toLocaleString()}円を繰り上げ返済しました`, 'pos'); onClose();
  };
  return (
    <Modal title="繰り上げ返済" onClose={onClose}>
      <p class="es-muted small">{l.propName}・残高 {yenFull(l.balance)}・年{l.rate.toFixed(2)}%（{l.kind === 'fixed' ? '固定' : '変動'}）</p>
      <div class="field" style={{ marginTop: 10 }}><label>返済額（円）</label><Stepper value={amt} onChange={setAmt} step={100000} max={l.balance} label="返済額" /></div>
      <div class="seg" style={{ marginTop: 10 }} role="group" aria-label="返済方法">
        <button class={cls(mode === 'term' && 'on')} onClick={() => setMode('term')}>期間短縮型</button>
        <button class={cls(mode === 'payment' && 'on')} onClick={() => setMode('payment')}>返済額軽減型</button>
      </div>
      <dl class="es-break">
        <div><dt>繰り上げ返済額</dt><dd>{yenFull(amt)}</dd></div>
        <div><dt>手数料</dt><dd>{yenFull(fee)}</dd></div>
        <div class="total"><dt>現金から支払う額</dt><dd>{yenFull(amt + fee)}</dd></div>
        <div><dt>返済後の残高</dt><dd>{yenFull(l.balance - amt)}</dd></div>
      </dl>
      <p class="es-muted tiny">{mode === 'term' ? '毎月の返済額はそのままで、返済期間が短くなります（利息の削減効果が大きい）。' : '返済期間はそのままで、毎月の返済額が下がります。'}</p>
      <div class="es-modal-actions"><button class="btn" onClick={onClose}>やめる</button><button class="btn es-btn-gold" disabled={!(amt > 0) || amt + fee > game.s.cash} onClick={go}>繰り上げ返済する</button></div>
    </Modal>
  );
}

function RefiModal({ l, onClose }: { l: Loan; onClose: () => void }) {
  const es = game.estate;
  const p = es.st.owned.find((x) => x.id === l.propId)!;
  const [bank, setBank] = useState<BankId>('mirai');
  const [kind, setKind] = useState<'fixed' | 'variable'>('variable');
  const my = maxYears(p, bank, game.day);
  const [years, setYears] = useState(Math.min(20, my));
  const y = Math.min(years, my);
  const q = es.quoteLoan(p, p.value, { bank, kind, years: y, down: 0 }, l);
  const fee = es.refiFee(l);
  const go = () => {
    const r = es.refinance(l.id, { bank, kind, years: y });
    if (!r.ok) { sfx.play('error'); toast(r.error ?? 'できませんでした', 'neg'); return; }
    estateSfx.contract(); toast(`${BANK_MAP[bank].name}に借り換えました`, 'pos'); onClose();
  };
  return (
    <Modal title="借り換え" onClose={onClose}>
      <p class="es-muted small">{l.propName}・残債 {yenFull(loanDebt(l))}・現在 年{l.rate.toFixed(2)}% 月{yenFull(l.payment)}</p>
      <div class="es-banks">{BANKS.map((b) => <button class={cls('es-bank', bank === b.id && 'on')} onClick={() => setBank(b.id)}><b>{b.name}</b><span>変動 {loanRate(game.s.economy, b.id, 'variable', y, es.st.score).toFixed(2)}%・固定 {loanRate(game.s.economy, b.id, 'fixed', y, es.st.score).toFixed(2)}%</span></button>)}</div>
      <div class="row wrap" style={{ gap: 10, marginTop: 10 }}>
        <div class="seg" role="group" aria-label="金利タイプ"><button class={cls(kind === 'variable' && 'on')} onClick={() => setKind('variable')}>変動金利</button><button class={cls(kind === 'fixed' && 'on')} onClick={() => setKind('fixed')}>固定金利</button></div>
        <div class="field" style={{ flex: 1, minWidth: 160 }}><label>借入期間（最長{my}年）</label><Stepper value={y} onChange={(v) => setYears(Math.max(5, v))} max={my} label="借入期間" /></div>
      </div>
      <dl class="es-break">
        <div><dt>新しい金利</dt><dd>年{q.rate.toFixed(2)}%</dd></div>
        <div><dt>新しい毎月の返済額</dt><dd>{yenFull(q.payment)}（{q.payment <= l.payment ? '−' : '+'}{yenFull(Math.abs(q.payment - l.payment))}）</dd></div>
        <div class="total"><dt>借り換え手数料（現金）</dt><dd>{yenFull(fee)}</dd></div>
      </dl>
      {!q.approved && <div class="es-reject"><AlertTriangle size={14} />{q.reasons.join(' / ')}</div>}
      <div class="es-modal-actions"><button class="btn" onClick={onClose}>やめる</button><button class="btn es-btn-gold" disabled={!q.approved || fee > game.s.cash} onClick={go}>借り換える</button></div>
    </Modal>
  );
}

export function LoansPage() {
  const es = game.estate, st = es.st, e = game.s.economy;
  const [pre, setPre] = useState<Loan | null>(null);
  const [refi, setRefi] = useState<Loan | null>(null);
  const total = es.loanBalance();
  const monthly = st.loans.reduce((a, l) => a + l.payment, 0);
  const payOver = (id: number) => { const r = es.payOverdue(id); if (!r.ok) { sfx.play('error'); toast(r.error ?? '', 'neg'); } else { sfx.play('coin'); toast('延滞分を支払いました', 'pos'); } };
  return (
    <div class="stack" style={{ gap: 14 }}>
      <div class="es-loan-top">
        <section class="es-panel es-score">
          <h3 class="es-panel-h">信用スコア</h3>
          <ScoreGauge v={st.score} />
          <p class="es-muted tiny">遅れずに返済すると上がり、延滞・競売で大きく下がります。スコアで金利・頭金の条件と審査が変わります。</p>
          {st.scoreHist.length > 1 && <LineChart data={st.scoreHist} height={110} label="信用スコアの推移" format={(v) => v.toFixed(0)} />}
        </section>
        <div class="stack" style={{ gap: 12 }}>
          <div class="es-kpis">
            <Kpi label="ローン残高" value={man(total)} sub={`${st.loans.length}件`} />
            <Kpi label="毎月の返済額" value={man(monthly)} />
            <Kpi label="累計の支払利息" value={man(st.stats.interest)} />
            <Kpi label="政策金利" value={`${e.rate.toFixed(2)}%`} sub="変動金利はこれに連動" />
          </div>
          {(st.unpaid > 0 || st.shortfall > 0) && (
            <div class="es-reject"><AlertTriangle size={14} />未払いの経費 {yenFull(st.unpaid)}・競売後の残債 {yenFull(st.shortfall)}。月末に現金から自動で支払われます。
              <button class="btn sm" onClick={() => { const r = es.payUnpaid(); if (!r.ok) toast(r.error ?? '', 'neg'); else toast('支払いました', 'pos'); }}>今すぐ支払う</button></div>
          )}
          <section class="es-panel">
            <h3 class="es-panel-h"><Landmark size={14} />取引銀行と現在の金利（{st.score}点の場合・20年）</h3>
            <div class="table-wrap">
              <table class="t es-table">
                <thead><tr><th>銀行</th><th class="num">変動</th><th class="num">固定</th><th class="num">最低頭金</th><th class="num">最長</th><th>特徴</th></tr></thead>
                <tbody>{BANKS.map((b) => <tr><td><b>{b.name}</b></td><td class="num">{loanRate(e, b.id, 'variable', 20, st.score).toFixed(2)}%</td><td class="num">{loanRate(e, b.id, 'fixed', 20, st.score).toFixed(2)}%</td><td class="num">{Math.round(b.minDown * 100)}%〜</td><td class="num">{b.maxYears}年</td><td class="es-muted small" style={{ whiteSpace: 'normal', minWidth: 180 }}>{b.desc}</td></tr>)}</tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
      {st.loans.length === 0 ? <Empty>借入はありません。物件の購入時にローンを利用できます（融資金は物件代金に直接充てられ、現金としては受け取りません）。</Empty> : (
        <div class="es-loans">
          {st.loans.map((l) => {
            const left = l.months - l.paidMonths;
            const prog = l.principal ? 1 - l.balance / l.principal : 0;
            return (
              <section class={cls('es-panel es-loan', l.overdue > 0 && 'bad')}>
                <div class="es-sec-head"><div><h2><a href={hrefOf(`/estate/p/${l.propId}`)}>{l.propName}</a></h2><span>{BANK_MAP[l.bank].name}・{l.kind === 'fixed' ? '固定金利' : '変動金利'} 年{l.rate.toFixed(2)}%</span></div>
                  {l.overdue > 0 && <span class="es-tag down">延滞 {l.missed}か月（3か月で競売）</span>}</div>
                <div class="es-bar"><i style={{ width: `${prog * 100}%` }} /></div>
                <dl class="es-break cols">
                  <div><dt>借入額</dt><dd>{yenFull(l.principal)}</dd></div>
                  <div><dt>残高</dt><dd>{yenFull(l.balance)}</dd></div>
                  <div><dt>毎月の返済額</dt><dd>{yenFull(l.payment)}</dd></div>
                  <div><dt>残り回数</dt><dd>{left}回（約{(left / 12).toFixed(1)}年）</dd></div>
                  <div><dt>支払済み利息</dt><dd>{yenFull(l.paidInterest)}</dd></div>
                  <div><dt>延滞額</dt><dd class={l.overdue ? 'down' : ''}>{yenFull(l.overdue)}</dd></div>
                </dl>
                <div class="row wrap" style={{ gap: 8 }}>
                  {l.overdue > 0 && <button class="btn sell" onClick={() => payOver(l.id)}>延滞分を支払う（{yenFull(l.overdue)}）</button>}
                  <button class="btn" onClick={() => setPre(l)} disabled={l.overdue > 0}>繰り上げ返済</button>
                  <button class="btn" onClick={() => setRefi(l)} disabled={l.overdue > 0}><RefreshCw />借り換え</button>
                </div>
              </section>
            );
          })}
        </div>
      )}
      {pre && <PrepayModal l={pre} onClose={() => setPre(null)} />}
      {refi && <RefiModal l={refi} onClose={() => setRefi(null)} />}
    </div>
  );
}

// ===== ポートフォリオ =====
export function PortfolioPage() {
  const es = game.estate, st = es.st;
  const sm = es.summary();
  const cost = st.owned.reduce((a, p) => a + es.costBasis(p), 0);
  const buy = st.owned.reduce((a, p) => a + p.owned!.buyPrice, 0);
  let fullRent = 0, noi = 0;
  for (const p of st.owned) { const m = es.metrics(p); fullRent += m.fullAnnual; noi += m.noi; }
  const bySrc: Record<string, number> = {};
  const byRegion: Record<string, number> = {};
  for (const p of st.owned) { const k = TYPE_MAP[p.type].src; bySrc[k] = (bySrc[k] ?? 0) + p.value; byRegion[p.region] = (byRegion[p.region] ?? 0) + p.value; }
  const regionList = Object.entries(byRegion).sort((a, b) => b[1] - a[1]);
  const top = regionList.slice(0, 5), rest = regionList.slice(5).reduce((a, x) => a + x[1], 0);
  const RC = ['#d1a954', '#6f8fc4', '#3fbf9f', '#c98a6a', '#a77bff'];
  const hist = st.months.map((m) => ({ d: m.m * MONTH + MONTH - 1, v: m.value - m.debt }));
  return (
    <div class="stack" style={{ gap: 14 }}>
      <div class="es-kpis">
        <Kpi label="評価額合計" value={man(sm.value)} sub={`取得費 ${man(cost)}`} />
        <Kpi label="不動産の純資産" value={man(sm.equity)} sub="評価額−ローン−未払い" tone={sm.equity >= 0 ? 'up' : 'down'} />
        <Kpi label="含み損益" value={signedMan(sm.unrealized)} tone={sm.unrealized >= 0 ? 'up' : 'down'} />
        <Kpi label="LTV（借入比率）" value={sm.value ? pct1(sm.loanBalance / sm.value) : '—'} />
        <Kpi label="表面利回り（取得価格）" value={buy ? pct1(fullRent / buy, 2) : '—'} />
        <Kpi label="実質利回り（取得費）" value={cost ? pct1(noi / cost, 2) : '—'} sub={`年間NOI ${man(noi)}`} />
        <Kpi label="売却損益（確定）" value={signedMan(st.stats.realized)} tone={st.stats.realized >= 0 ? 'up' : 'down'} />
      </div>
      {st.owned.length > 0 && (
        <div class="es-two">
          <section class="es-panel"><h3 class="es-panel-h">用途別の構成（評価額）</h3><ShareBar items={(Object.keys(SRC_NAME) as DemandSrc[]).map((k) => ({ label: SRC_NAME[k], value: bySrc[k] ?? 0, color: SRC_COLOR[k] }))} /></section>
          <section class="es-panel"><h3 class="es-panel-h">地域別の構成（評価額）</h3><ShareBar items={[...top.map(([k, v], i) => ({ label: REGION_MAP[k as keyof typeof REGION_MAP].name, value: v, color: RC[i] })), { label: 'その他', value: rest, color: '#5d6b80' }]} /></section>
        </div>
      )}
      <section class="es-panel"><h3 class="es-panel-h">不動産の純資産の推移（月末）</h3><LineChart data={hist} label="不動産の純資産" format={(v) => man(v)} /></section>
      <section class="es-panel">
        <h3 class="es-panel-h">売却履歴</h3>
        {st.sales.length === 0 ? <p class="es-muted">まだ売却した物件はありません。</p> : (
          <div class="table-wrap">
            <table class="t es-table">
              <thead><tr><th>物件</th><th>方法</th><th class="num">売却価格</th><th class="num">取得費</th><th class="num">手数料</th><th class="num">税金</th><th class="num">残債返済</th><th class="num">手取り</th><th class="num">売却損益</th><th class="num">保有</th></tr></thead>
              <tbody>{st.sales.map((r) => <tr><td><b>{r.name}</b></td><td>{r.kind === 'instant' ? '即時売却' : r.kind === 'listing' ? '売り出し' : '競売'}</td><td class="num">{r.price.toLocaleString()}</td><td class="num">{r.cost.toLocaleString()}</td><td class="num">{r.broker.toLocaleString()}</td><td class="num">{r.tax.toLocaleString()}</td><td class="num">{r.payoff.toLocaleString()}</td><td class="num">{r.net.toLocaleString()}</td><td class={cls('num', r.gain >= 0 ? 'up' : 'down')}>{r.gain.toLocaleString()}</td><td class="num">{r.holdDays}日</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
