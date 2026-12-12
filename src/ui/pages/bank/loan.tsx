// ローン（v27）：個人向けローンの申し込み・返済、法人融資の審査と株式発行との比較
import { useState } from 'preact/hooks';
import { Building, CreditCard, Factory, Receipt } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel, yen } from '../../format';
import { sfx } from '../../sfx';
import { CORP_PRODS, LOAN_NAME, LOAN_PRODS, corpBorrow, corpQuote, equityVsDebt, type CorpKind, type LoanKind } from '../../../engine/bank';
import type { PLoan } from '../../../engine/bank/types';
import { AmountInput, BankName, Confirm, Dl, Hint, man, pct } from './ui';

const METHOD: Record<string, string> = { annuity: '元利均等（毎月の返済額が一定）', principal: '元金均等（最初は多く、だんだん減る）', revolving: '残高スライド（残高の3%以上）' };

export function LoanPage() {
  rev.value;
  const bk = game.bank;
  const est = game.estate?.st.loans ?? [];
  return (
    <>
      <Hint>ローンは借りた額より多く返す必要があります（利息）。毎月の返済は月の1日に現金から引き落とされ、足りなければ普通預金から引き落とします。それでも足りないと延滞になり、3か月続くと債務不履行（残りの全額をすぐ返す義務）になります。</Hint>
      <section class="panel">
        <div class="panel-head"><h2><Receipt />借入中のローン</h2><span class="tiny sub">合計 {man(bk.liabilities())}</span></div>
        <div class="panel-body flush">
          {bk.st.loans.length ? <ul class="bk-deps">{bk.st.loans.map((l) => <LoanRow l={l} />)}</ul> : <div class="panel-body"><p class="small sub" style={{ margin: 0 }}>銀行のローンはありません。</p></div>}
        </div>
      </section>
      {est.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2><Building />不動産ローン</h2><a class="tiny" href={hrefOf('/estate/loans')}>不動産の画面で管理</a></div>
          <div class="panel-body"><ul class="bk-news">{est.map((l) => <li><b class="small">{l.propName}</b><span class="small">{game.bank.bank(l.bank)?.name ?? l.bank}・年{l.rate.toFixed(2)}%（{l.kind === 'fixed' ? '固定' : '変動'}）</span><span class="small num">残高 {man(l.balance)}・月 {yen(l.payment)}</span></li>)}</ul></div>
        </section>
      )}
      <Apply />
    </>
  );
}

function LoanRow({ l }: { l: PLoan }) {
  const bk = game.bank;
  const [mode, setMode] = useState<null | 'prepay' | 'payoff' | 'draw' | 'od'>(null);
  const [amt, setAmt] = useState(100_000);
  const [pm, setPm] = useState<'term' | 'payment'>('term');
  const card = l.kind === 'card';
  const left = Math.max(0, l.months - l.paid);
  const pq = mode === 'prepay' ? bk.prepayQuote(l.id, amt, pm) : null;
  const po = bk.payoffQuote(l.id)!;
  const done = (r: { ok: boolean; error?: string }, msg: string) => { if (!r.ok) { sfx.play('error'); toast(r.error ?? '', 'neg'); return false; } sfx.play('coin'); toast(msg, 'pos'); return true; };
  return (
    <li class={cls(l.overdue > 0 || l.defaulted !== undefined ? 'bk-bad' : '')}>
      <div class="bk-dep-head"><BankName id={l.bank} /><span class="bk-dep-kind">{LOAN_NAME[l.kind]}</span>{l.defaulted !== undefined ? <span class="bk-badge st-run">債務不履行</span> : l.overdue > 0 ? <span class="bk-badge st-stress">延滞 {l.missed}回</span> : null}</div>
      <div class="bk-dep-body">
        <div><span class="tiny sub">残高</span><b class="num">{yen(l.bal + l.overdue)}</b>{card && <span class="tiny sub">限度額 {man(l.limit ?? 0)}</span>}</div>
        <div><span class="tiny sub">金利（年）</span><b class="num">{pct(l.rate)}</b><span class="tiny sub">{l.rtype === 'fixed' ? '固定' : '変動（毎月見直し）'}</span></div>
        {!card && l.defaulted === undefined && <div><span class="tiny sub">毎月の返済</span><b class="num">{l.method === 'principal' ? `元金 ${yen(l.pay)}＋利息` : yen(l.pay)}</b><span class="tiny sub">残り {left}回・{METHOD[l.method].split('（')[0]}</span></div>}
        <div><span class="tiny sub">次の返済日</span><b>{dayLabel(l.next)}</b></div>
        {l.overdue > 0 && <div><span class="tiny sub">延滞額（遅延損害金 年14.6%）</span><b class="num down">{yen(l.overdue)}</b></div>}
        <div><span class="tiny sub">これまでに払った利息</span><b class="num">{yen(l.paidInt)}</b></div>
      </div>
      <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {l.overdue > 0 && <button class="btn sm sell" onClick={() => setMode('od')}>延滞分を返す（{man(l.overdue)}）</button>}
        {card && l.defaulted === undefined && <button class="btn sm" onClick={() => { setAmt(100_000); setMode('draw'); }}><CreditCard size={14} />借りる</button>}
        {l.bal > 0 && l.overdue <= 0 && l.defaulted === undefined && <button class="btn sm" onClick={() => { setAmt(Math.min(l.bal, 100_000)); setMode('prepay'); }}>{card ? '返す' : '繰上返済'}</button>}
        {(l.bal > 0 || l.overdue > 0) && <button class="btn sm ghost" onClick={() => setMode('payoff')}>一括返済（{man(po.total)}）</button>}
      </div>
      {mode === 'prepay' && pq && (
        <Confirm title={card ? 'カードローンを返す' : '繰上返済'} okLabel="返済する" onOk={() => done(bk.prepay(l.id, amt, pm), `${yen(pq.amt)}を返済しました`)} onClose={() => setMode(null)}>
          <AmountInput label="返済する金額" value={amt} onChange={(v) => setAmt(Math.min(v, Math.ceil(l.bal)))} max={Math.min(l.bal, game.s.cash)} presets={[100_000, 500_000]} />
          {!card && <div class="seg bk-seg" role="group" aria-label="繰上返済の方法"><button class={cls(pm === 'term' && 'on')} onClick={() => setPm('term')}>期間を短くする</button><button class={cls(pm === 'payment' && 'on')} onClick={() => setPm('payment')}>毎月の返済を減らす</button></div>}
          <Dl rows={[['返済後の残高', yen(pq.after)], ...(!card ? [[pm === 'term' ? '残りの回数' : '毎月の返済', pm === 'term' ? `${left}回 → ${pq.months}回` : `${yen(l.pay)} → ${yen(pq.pay)}`] as [string, string]] : []), ['減る利息の見込み', <b class="up">{yen(pq.saved)}</b>], ['手数料', pq.fee ? yen(pq.fee) : '無料']]} />
          <p class="small">メリット：利息の総額が減ります。　デメリット：手元の現金が減り、急な出費に備えにくくなります。</p>
        </Confirm>
      )}
      {mode === 'payoff' && (
        <Confirm title="一括返済" okLabel="一括で返済する" onOk={() => done(bk.payoff(l.id), `${LOAN_NAME[l.kind]}を一括返済しました`)} onClose={() => setMode(null)}>
          <Dl rows={[['元金', yen(po.principal)], ['経過した利息', yen(po.interest)], ['延滞分', yen(po.overdue)], ['手数料', po.fee ? yen(po.fee) : '無料'], ['合計', <b>{yen(po.total)}</b>], ['現金', yen(game.s.cash)]]} />
        </Confirm>
      )}
      {mode === 'od' && (
        <Confirm title="延滞分を返す" okLabel="返済する" onOk={() => done(bk.payOverdue(l.id), '延滞分を返済しました')} onClose={() => setMode(null)}>
          <Dl rows={[['延滞額', yen(l.overdue)], ['現金', yen(game.s.cash)]]} />
          <p class="small">延滞を解消すると、遅延損害金が止まり、債務不履行を避けられます。</p>
        </Confirm>
      )}
      {mode === 'draw' && (
        <Confirm title="カードローンで借りる" okLabel="借りる" onOk={() => done(bk.cardDraw(l.id, amt), `${yen(amt)}を借りました`)} onClose={() => setMode(null)}>
          <AmountInput label="借りる金額" value={amt} onChange={setAmt} max={(l.limit ?? 0) - l.bal} presets={[10_000, 100_000]} />
          <Dl rows={[['金利（年）', pct(l.rate)], ['1か月の利息の目安', yen(amt * l.rate / 1200)], ['毎月の最低返済', `${yen(Math.max(10_000, (l.bal + amt) * 0.03))}＋利息`]]} />
          <p class="small down">カードローンは金利が高く、最低額だけ返すと利息が長く続きます。</p>
        </Confirm>
      )}
    </li>
  );
}

function Apply() {
  rev.value;
  const bk = game.bank;
  const [kind, setKind] = useState<LoanKind>('personal');
  const banks = bk.open().filter((b) => bk.offers(b.id, kind));
  const [bank, setBank] = useState('lumina');
  const bid = banks.some((b) => b.id === bank) ? bank : banks[0]?.id ?? 'teito';
  const p = LOAN_PRODS.find((x) => x.kind === kind)!;
  const [amount, setAmount] = useState(1_000_000);
  const [months, setMonths] = useState(60);
  const [rtype, setRtype] = useState<'fixed' | 'variable'>('fixed');
  const [method, setMethod] = useState<'annuity' | 'principal'>('annuity');
  const [conf, setConf] = useState(false);
  const mo = Math.max(p.minM, Math.min(p.maxM, months));
  const q = bk.quote({ bank: bid, kind, amount, months: mo, rtype, method });
  const ok = () => {
    const r = bk.borrow(q.opts);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return false; }
    sfx.play('coin'); toast(kind === 'card' ? `カードローンを契約しました（限度額 ${man(amount)}）` : `${man(amount)}を借りました`, 'pos');
    return true;
  };
  return (
    <section class="panel">
      <div class="panel-head"><h2>ローンを申し込む</h2></div>
      <div class="panel-body bk-form">
        <div class="chips" role="group" aria-label="ローンの種類">{LOAN_PRODS.map((x) => <button class={cls('chip', kind === x.kind && 'on')} aria-pressed={kind === x.kind} onClick={() => { setKind(x.kind); setMonths(Math.min(x.maxM, Math.max(x.minM, 60))); }}>{LOAN_NAME[x.kind]}</button>)}</div>
        <p class="tiny sub" style={{ margin: 0 }}>{p.desc}</p>
        {p.viaEstate ? <a class="btn block" href={hrefOf('/estate/search')}>不動産の画面で物件を選ぶ</a> : <>
          <label class="tiny sub">銀行</label>
          <select class="input" value={bid} onChange={(e) => setBank((e.target as HTMLSelectElement).value)}>{banks.map((b) => <option value={b.id}>{b.name}（{b.rating}）</option>)}</select>
          <AmountInput label={kind === 'card' ? '限度額' : '借入希望額'} value={amount} onChange={setAmount} max={q.max} presets={[100_000, 1_000_000, 5_000_000]} />
          {kind !== 'card' && <>
            <label class="tiny sub">借入期間：{mo >= 12 ? `${(mo / 12).toFixed(mo % 12 ? 1 : 0)}年` : `${mo}か月`}（{mo}回）</label>
            <input type="range" min={p.minM} max={p.maxM} step={p.minM >= 12 ? 12 : 6} value={mo} onInput={(e) => setMonths(Number((e.target as HTMLInputElement).value))} aria-label="借入期間" />
            <div class="seg bk-seg" role="group" aria-label="金利のタイプ"><button class={cls(rtype === 'fixed' && 'on')} onClick={() => setRtype('fixed')}>固定金利</button><button class={cls(rtype === 'variable' && 'on')} onClick={() => setRtype('variable')}>変動金利</button></div>
            <div class="seg bk-seg" role="group" aria-label="返済の方法"><button class={cls(method === 'annuity' && 'on')} onClick={() => setMethod('annuity')}>元利均等</button><button class={cls(method === 'principal' && 'on')} onClick={() => setMethod('principal')}>元金均等</button></div>
          </>}
          <div class={cls('bk-quote', q.approved ? 'ok' : 'ng')}>
            <Dl rows={[
              ['適用金利（年）', <b class="num">{pct(q.rate)}{kind !== 'card' ? `（${rtype === 'fixed' ? '固定' : '変動'}）` : ''}</b>],
              [kind === 'card' ? '最低返済（全額借りた場合）' : method === 'principal' ? '毎月の返済（初回→最終回）' : '毎月の返済額', <b class="num">{method === 'principal' && kind !== 'card' ? `${yen(q.plan.first)} → ${yen(q.plan.last)}` : yen(q.plan.first)}</b>],
              ['総返済額', yen(q.plan.total)], ['利息の総額', <span class="down">{yen(q.plan.interest)}</span>], ...(kind === 'card' ? [['最低額だけ返した場合の回数', `${q.plan.months}回`] as [string, string]] : []),
              ['借入可能上限', man(q.max)], ['審査結果', <b class={q.approved ? 'up' : 'down'}>{q.approved ? '承認の見込み' : '否決'}</b>],
            ]} />
            {!q.approved && q.reasons.length > 0 && <ul class="bk-reasons">{q.reasons.map((r) => <li>{r}</li>)}</ul>}
            <details><summary class="tiny">審査で見た項目</summary><ul class="bk-reasons ok">{q.checks.map((c) => <li class={c.ok ? '' : 'down'}>{c.ok ? '○' : '×'} {c.label}：{c.value}</li>)}</ul></details>
          </div>
          <button class="btn buy lg block" disabled={!q.approved} onClick={() => setConf(true)}>{kind === 'card' ? '契約する' : '借りる'}</button>
        </>}
      </div>
      {conf && (
        <Confirm title={`${LOAN_NAME[kind]}の契約`} okLabel="契約する" onOk={ok} onClose={() => setConf(false)}>
          <Dl rows={[['銀行', bk.bank(bid)?.name ?? ''], [kind === 'card' ? '限度額' : '借入額', yen(amount)], ['金利（年）', `${pct(q.rate)}（${kind === 'card' || rtype === 'variable' ? '変動。政策金利で毎月見直し' : '固定'}）`], ...(kind !== 'card' ? [['期間・返済方法', `${mo}回・${METHOD[method]}`] as [string, string], ['毎月の返済', method === 'principal' ? `${yen(q.plan.first)} → ${yen(q.plan.last)}` : yen(q.plan.first)] as [string, string]] : []), ['総返済額', yen(q.plan.total)], ['利息の総額', yen(q.plan.interest)], ['返済の負担（年収に対する割合）', `${Math.round(q.dti * 100)}%`]]} />
          <p class="small">メリット：今すぐ使えるお金が増えます。　デメリット：利息を含めて返す必要があり、返済が遅れると信用スコアが下がります。借りたお金を預けても、預金の金利はローンの金利より低いので増えません。</p>
        </Confirm>
      )}
    </section>
  );
}

// ===== 法人融資 =====
export function CorpPage() {
  rev.value;
  const g = game, firms = g.firm.active().filter((f) => g.firm.controls(f));
  const [fid, setFid] = useState(firms[0]?.id ?? '');
  const [kind, setKind] = useState<CorpKind>('working');
  const [bank, setBank] = useState('teito');
  const [amount, setAmount] = useState(10_000_000);
  const [conf, setConf] = useState(false);
  const f = firms.find((x) => x.id === fid) ?? firms[0];
  if (!f) return (<><Hint>法人融資は、あなたが経営する会社が銀行から借りるお金です。会社の現金に入り、返済も会社の口座から行います（個人のお金とは別）。</Hint><section class="panel"><div class="panel-body"><p class="small sub">経営している会社がありません。</p><a class="btn block" href={hrefOf('/firm/new')}><Factory size={14} />会社を設立する</a></div></section></>);
  const banks = g.bank.open().filter((b) => b.cty === 'mizuho' || b.kind === 'foreign');
  const bid = banks.some((b) => b.id === bank) ? bank : banks[0].id;
  const q = corpQuote(g, f, kind, bid, amount);
  const cmp = equityVsDebt(g, f, amount, q);
  const prod = CORP_PRODS.find((x) => x.kind === kind)!;
  const ok = () => { const r = corpBorrow(g, f, kind, bid, amount); if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return false; } sfx.play('coin'); toast(`${f.name}が${man(amount)}を借りました`, 'pos'); return true; };
  return (
    <>
      <Hint>法人融資は会社が借りるお金です。会社の現金に入り、毎月の返済も会社の口座から行います（個人のお金とは別）。黒字でも、借入が利益に比べて重すぎたり、資金繰りが悪化していたりすると断られます。</Hint>
      <section class="panel">
        <div class="panel-head"><h2><Factory />融資を申し込む</h2></div>
        <div class="panel-body bk-form">
          {firms.length > 1 && <select class="input" value={f.id} onChange={(e) => setFid((e.target as HTMLSelectElement).value)}>{firms.map((x) => <option value={x.id}>{x.name}</option>)}</select>}
          <p class="small" style={{ margin: 0 }}><b>{f.name}</b>　会社の現金 {man(f.cash)}・格付け {f.rating}</p>
          <div class="chips" role="group" aria-label="融資の種類">{CORP_PRODS.map((x) => <button class={cls('chip', kind === x.kind && 'on')} aria-pressed={kind === x.kind} onClick={() => setKind(x.kind)}>{x.name}</button>)}</div>
          <p class="tiny sub" style={{ margin: 0 }}>{prod.desc}</p>
          <select class="input" value={bid} onChange={(e) => setBank((e.target as HTMLSelectElement).value)}>{banks.map((b) => <option value={b.id}>{b.name}（{b.rating}）</option>)}</select>
          <AmountInput label="借入希望額" value={amount} onChange={setAmount} max={q.cap} presets={[1_000_000, 10_000_000, 100_000_000]} />
          <div class={cls('bk-quote', q.approved ? 'ok' : 'ng')}>
            <Dl rows={[['適用金利（年）', <b class="num">{pct(q.rate)}</b>], ['返済期間', `${q.months}か月`], ['毎月の返済（初回・元金均等）', yen(q.pay)], ['利息の総額', yen(q.interest)], ['借入可能上限', man(q.cap)], ['審査結果', <b class={q.approved ? 'up' : 'down'}>{q.approved ? '承認の見込み' : '否決'}</b>]]} />
            {!q.approved && <ul class="bk-reasons">{q.reasons.map((r) => <li>{r}</li>)}</ul>}
          </div>
          <table class="t bk-checks"><tbody>{q.checks.map((c) => <tr><td>{c.label}</td><td class="num">{c.value}</td><td class={c.grade === '×' ? 'down' : c.grade === '◎' ? 'up' : ''}>{c.grade}</td></tr>)}</tbody></table>
          <button class="btn buy lg block" disabled={!q.approved} onClick={() => setConf(true)}>借りる</button>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>株式発行（増資）と銀行融資の比較</h2></div>
        <div class="panel-body bk-cmp">
          <div><b>銀行融資</b><Dl rows={[['持株比率', `${(cmp.loan.control * 100).toFixed(1)}%のまま`], ['利息の総額', yen(cmp.loan.cost)], ['年間の返済', yen(cmp.loan.yearly)]]} /><p class="tiny sub">{cmp.loan.note}</p></div>
          <div><b>株式発行（増資）</b><Dl rows={[['持株比率', `${(cmp.loan.control * 100).toFixed(1)}% → ${(cmp.equity.after * 100).toFixed(1)}%`], ['企業価値（増資前）', man(cmp.equity.pre)], ['返済', 'なし']]} /><p class="tiny sub">{cmp.equity.note}{cmp.equity.why ? `（${cmp.equity.why}）` : ''}</p><a class="btn sm" href={hrefOf(`/firm/${f.id}/fund`)}>資金調達の画面へ</a></div>
        </div>
      </section>
      {conf && (
        <Confirm title={`${prod.name}の契約`} okLabel="契約する" onOk={ok} onClose={() => setConf(false)}>
          <Dl rows={[['会社', f.name], ['銀行', g.bank.bank(bid)?.name ?? ''], ['借入額', yen(amount)], ['金利（年）', pct(q.rate)], ['期間', `${q.months}か月`], ['利息の総額', yen(q.interest)], ['個人保証', prod.guarantee ? 'あり（会社が返せないときはあなたが返済）' : 'なし']]} />
        </Confirm>
      )}
    </>
  );
}
