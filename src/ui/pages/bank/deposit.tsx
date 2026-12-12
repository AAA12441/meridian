// 預金（v27）：普通・定期・外貨。満期日・受取予定額・中途解約の条件・利息の受取履歴
import { useState } from 'preact/hooks';
import { PiggyBank } from 'lucide-preact';
import { game, rev, toast } from '../../store';
import { cls, dayLabel, yen } from '../../format';
import { sfx } from '../../sfx';
import { DEP_DESC, DEP_NAME, FX_CCYS, FX_TERMS, INSURED_LIMIT, INTEREST_TAX, TIME_TERMS, termLabel, type DepKind } from '../../../engine/bank';
import type { Deposit } from '../../../engine/bank/types';
import { COUNTRY_MAP } from '../../../engine/wx/countries';
import type { CountryId } from '../../../engine/wx/types';
import { AmountInput, BankName, Confirm, Dl, Hint, StatusBadge, man, pct } from './ui';

export function DepositPage() {
  rev.value;
  const bk = game.bank;
  const deps = [...bk.st.dep].sort((a, b) => (a.bank === b.bank ? a.id - b.id : a.bank < b.bank ? -1 : 1));
  const [wd, setWd] = useState<Deposit | null>(null);
  const interestLog = (game.s.ledger ?? []).filter((e) => e.cat === 'interest' && e.amount > 0).slice(0, 12);
  return (
    <>
      <Hint>普通預金はいつでも出し入れでき、利息は毎月1日に現金で受け取ります。定期預金は満期まで預けると金利が高くなります。利息には20.315%の税金がかかります（表示の受取額は税引後）。外貨預金は為替で円での価値が変わり、預金保険の対象外です。</Hint>
      <NewDeposit />
      <section class="panel">
        <div class="panel-head"><h2><PiggyBank />あなたの預金</h2><span class="tiny sub">合計 {man(bk.depositTotal())}</span></div>
        <div class="panel-body flush">
          {deps.length ? <ul class="bk-deps">{deps.map((d) => <DepRow d={d} onWd={() => setWd(d)} />)}</ul> : <div class="panel-body"><p class="small sub" style={{ margin: 0 }}>まだ預金はありません。上の画面から預けられます。</p></div>}
        </div>
      </section>
      <Insurance />
      <section class="panel">
        <div class="panel-head"><h2>利息の受取履歴</h2></div>
        <div class="panel-body">{interestLog.length ? <ul class="bk-news">{interestLog.map((e) => <li><span class="tiny sub">{dayLabel(e.day)}</span><span class="small">{e.label}</span><b class="num small up">+{yen(e.amount)}</b></li>)}</ul> : <p class="small sub" style={{ margin: 0 }}>まだ利息の受け取りはありません。</p>}</div>
      </section>
      {wd && <WithdrawDialog d={wd} onClose={() => setWd(null)} />}
    </>
  );
}

function DepRow({ d, onWd }: { d: Deposit; onWd: () => void }) {
  const bk = game.bank, b = bk.bank(d.bank);
  const fxName = d.ccy ? COUNTRY_MAP[d.ccy].ccy.name : '';
  const val = bk.depValue(d);
  return (
    <li>
      <div class="bk-dep-head"><BankName id={d.bank} />{b && b.status !== 'ok' && <StatusBadge b={b} />}<span class="bk-dep-kind">{DEP_NAME[d.kind]}{d.ccy ? `（${fxName}）` : ''}{d.term ? `・${termLabel(d.term)}` : ''}</span></div>
      <div class="bk-dep-body">
        <div><span class="tiny sub">残高</span><b class="num">{d.ccy ? `${d.bal.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} ${fxName}` : yen(d.bal)}</b>{d.ccy && <span class="tiny sub">円換算 {yen(val)}{d.fx0 ? `（買値 ${d.fx0.toFixed(2)}円）` : ''}</span>}</div>
        <div><span class="tiny sub">金利（年）</span><b class="num">{pct(d.rate, 3)}</b><span class="tiny sub">{d.kind === 'time' || (d.kind === 'fx' && d.term) ? '預けた日の金利で固定' : '毎月見直し'}</span></div>
        {d.due !== undefined && <div><span class="tiny sub">満期日</span><b>{dayLabel(d.due)}</b><span class="tiny sub">{d.roll ? '自動で継続' : '満期で受け取り'}</span></div>}
        {d.due !== undefined && <div><span class="tiny sub">満期の受取予定（税引後）</span><b class="num up">{d.ccy ? `${bk.maturityValue(d).toFixed(2)} ${fxName}` : yen(bk.maturityValue(d))}</b></div>}
        <div><span class="tiny sub">受け取った利息</span><b class="num">{d.ccy ? `${d.got.toFixed(2)} ${fxName}` : yen(d.got)}</b>{d.kind !== 'time' && <span class="tiny sub">経過利息 {d.ccy ? d.ai.toFixed(2) : yen(d.ai)}</span>}</div>
      </div>
      <div class="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button class="btn sm" onClick={onWd}>{d.kind === 'time' || (d.kind === 'fx' && d.term) ? '解約する' : '引き出す'}</button>
        {d.due !== undefined && <button class="btn sm ghost" onClick={() => { game.bank.setRoll(d.id, !d.roll); }}>{d.roll ? '自動継続をやめる' : '自動継続にする'}</button>}
      </div>
    </li>
  );
}

function NewDeposit() {
  rev.value;
  const bk = game.bank;
  const [kind, setKind] = useState<DepKind>('time');
  const banks = bk.open().filter((b) => bk.offers(b.id, kind) && (kind !== 'fx' || b.kind === 'foreign' || b.kind === 'major' || b.kind === 'net'));
  const [bank, setBank] = useState(banks[0]?.id ?? 'teito');
  const [amount, setAmount] = useState(1_000_000);
  const [term, setTerm] = useState(12);
  const [ccy, setCcy] = useState<CountryId>('armelia');
  const [roll, setRoll] = useState(true);
  const [conf, setConf] = useState(false);
  const bid = banks.some((b) => b.id === bank) ? bank : banks[0]?.id ?? bank;
  const tm = kind === 'ordinary' ? 0 : kind === 'fx' ? (FX_TERMS as readonly number[]).includes(term) ? term : 0 : (TIME_TERMS as readonly number[]).includes(term) ? term : 12;
  const rate = bk.rateFor(bid, kind, tm, ccy);
  const after = yen(amount * rate / 100 * (tm || 12) / 12 * (1 - INTEREST_TAX));
  const yenAt = bk.yenAt(bid);
  const over = kind !== 'fx' && yenAt + amount > INSURED_LIMIT;
  const ok = () => {
    const r = kind === 'ordinary' ? bk.depositOrdinary(bid, amount) : kind === 'time' ? bk.openTime(bid, amount, tm, roll) : bk.openFx(bid, ccy, amount, tm, roll);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return false; }
    sfx.play('coin'); toast(`${bk.bank(bid)?.name}の${DEP_NAME[kind]}に${man(amount)}を預けました`, 'pos');
    return true;
  };
  return (
    <section class="panel">
      <div class="panel-head"><h2>預ける</h2></div>
      <div class="panel-body bk-form">
        <div class="seg bk-seg" role="group" aria-label="預金の種類">{(['ordinary', 'time', 'fx'] as const).map((k) => <button class={cls(kind === k && 'on')} aria-pressed={kind === k} onClick={() => { setKind(k); setTerm(k === 'fx' ? 0 : 12); }}>{DEP_NAME[k]}</button>)}</div>
        <p class="tiny sub" style={{ margin: 0 }}>{DEP_DESC[kind]}</p>
        <label class="tiny sub">銀行</label>
        <select class="input" value={bid} onChange={(e) => setBank((e.target as HTMLSelectElement).value)}>
          {banks.map((b) => <option value={b.id}>{b.name}（{b.rating}）・{kind === 'fx' ? '' : `年${bk.rateFor(b.id, kind, tm || 12).toFixed(3)}%`}</option>)}
        </select>
        {kind === 'fx' && <><label class="tiny sub">通貨</label><div class="chips">{FX_CCYS.map((c) => <button class={cls('chip', ccy === c && 'on')} onClick={() => setCcy(c)}>{COUNTRY_MAP[c].ccy.name}</button>)}</div></>}
        {kind !== 'ordinary' && <><label class="tiny sub">期間</label><div class="chips">{(kind === 'fx' ? FX_TERMS : TIME_TERMS).map((t) => <button class={cls('chip', tm === t && 'on')} onClick={() => setTerm(t)}>{termLabel(t)}</button>)}</div></>}
        <AmountInput label={kind === 'fx' ? '預ける金額（円）' : '預ける金額'} value={amount} onChange={setAmount} max={game.s.cash} />
        {(kind === 'time' || (kind === 'fx' && tm > 0)) && <label class="row small" style={{ gap: 6 }}><input type="checkbox" checked={roll} onChange={(e) => setRoll((e.target as HTMLInputElement).checked)} />満期に同じ期間で自動継続する</label>}
        <Dl rows={[
          ['金利（年）', <b class="num">{pct(rate, 3)}</b>],
          [kind === 'ordinary' ? '1年の利息の目安（税引後）' : `${termLabel(tm || 12)}の利息の目安（税引後）`, after],
          ...(kind === 'fx' ? [['為替（円を外貨に替える値）', `1${COUNTRY_MAP[ccy].ccy.name}＝${(bk.rateCtx().fx(ccy) * (1 + (bk.bank(bid)?.kind === 'net' ? 0.0015 : 0.005))).toFixed(2)}円前後`] as [string, string]] : []),
          ['預金保険', kind === 'fx' ? <span class="down">対象外（破綻すると一部しか戻りません）</span> : over ? <span class="down">この銀行の円の預金が1,000万円を超えます</span> : '対象（1,000万円まで）'],
        ]} />
        <button class="btn buy lg block" disabled={amount < 10_000 || amount > game.s.cash} onClick={() => setConf(true)}>確認する</button>
      </div>
      {conf && (
        <Confirm title={`${DEP_NAME[kind]}に預ける`} okLabel="預ける" onOk={ok} onClose={() => setConf(false)}>
          <Dl rows={[['銀行', bk.bank(bid)?.name ?? ''], ['金額', yen(amount)], ['期間', kind === 'ordinary' ? 'いつでも' : termLabel(tm)], ['金利（年）', pct(rate, 3)], ['利息の目安（税引後）', after], ['中途解約', kind === 'time' ? '普通預金の金利で計算（利息が減ります）' : kind === 'fx' && tm ? '経過した分の利息は受け取れません' : 'いつでも引き出せます']]} />
          <p class="small">メリット：元本は減らず、利息が受け取れます。　デメリット：{kind === 'fx' ? '円高になると円での価値が減ります。両替の手数料もかかります' : '物価の上昇より金利が低いと、お金の実質的な価値は目減りします'}。</p>
        </Confirm>
      )}
    </section>
  );
}

function WithdrawDialog({ d, onClose }: { d: Deposit; onClose: () => void }) {
  const bk = game.bank;
  const partial = d.kind === 'ordinary' || (d.kind === 'fx' && !d.term);
  const [amt, setAmt] = useState(Math.floor(d.bal));
  const q = bk.withdrawQuote(d.id, partial ? amt : undefined);
  if (!q) return null;
  const ok = () => {
    const r = bk.withdraw(d.id, partial ? amt : undefined);
    if (!r.ok) { sfx.play('error'); toast(r.error, 'neg'); return false; }
    sfx.play('coin'); toast(`${yen(r.yen)}を受け取りました`, 'pos');
    return true;
  };
  return (
    <Confirm title={`${DEP_NAME[d.kind]}を${partial ? '引き出す' : '解約する'}`} okLabel={partial ? '引き出す' : '解約する'} danger={!partial} onOk={ok} onClose={onClose}>
      {partial && d.kind === 'ordinary' && <AmountInput label="引き出す金額" value={amt} onChange={(v) => setAmt(Math.min(v, Math.floor(d.bal)))} max={d.bal} presets={[100_000, 1_000_000]} />}
      {partial && d.kind === 'fx' && <p class="small">全額（{d.bal.toFixed(2)} {COUNTRY_MAP[d.ccy!].ccy.name}）を円に替えます。</p>}
      <Dl rows={[
        ['受け取る額', <b class="num">{yen(q.yen + Math.max(0, Math.floor(q.interest - q.tax)))}</b>],
        ...(q.interest > 0 ? [['利息（税引前・税）', `${yen(q.interest)}・${yen(q.tax)}`] as [string, string]] : []),
        ...(q.penalty > 0 ? [['満期まで預けた場合より少ない利息', <span class="down">{yen(q.penalty)}</span>] as [string, any]] : []),
      ]} />
      <p class="small sub">{q.note}</p>
    </Confirm>
  );
}

function Insurance() {
  const bk = game.bank;
  const rows = bk.open().map((b) => ({ b, yen: bk.yenAt(b.id), fx: bk.st.dep.filter((d) => d.bank === b.id && d.ccy).reduce((a, d) => a + bk.depValue(d), 0) })).filter((x) => x.yen + x.fx > 0);
  if (!rows.length) return null;
  return (
    <section class="panel">
      <div class="panel-head"><h2>預金保険の確認</h2></div>
      <div class="panel-body">
        <ul class="bk-news">{rows.map((r) => <li><b class="small">{r.b.name}</b><span class={cls('small', r.yen > INSURED_LIMIT && 'down')}>円 {man(r.yen)}{r.yen > INSURED_LIMIT ? `（保護されない ${man(r.yen - INSURED_LIMIT)}）` : '（全額保護）'}</span>{r.fx > 0 && <span class="small down">外貨 {man(r.fx)}（対象外）</span>}</li>)}</ul>
        <p class="tiny sub">銀行が破綻しても、円の預金は1つの銀行ごとに元本1,000万円とその利息まで守られます。超えた分と外貨預金は、破綻した銀行の財産から一部が支払われます。</p>
      </div>
    </section>
  );
}
