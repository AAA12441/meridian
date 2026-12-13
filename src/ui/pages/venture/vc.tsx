// 自分のVCファンドの運営（v29）：ファンドの組成・外部の投資家・担当者・管理報酬・成功報酬・実績
import { useState } from 'preact/hooks';
import { Lock } from 'lucide-preact';
import { game, rev, toast } from '../../store';
import { dayLabel } from '../../format';
import { STAFF_PAY } from '../../../engine/vc/sim';
import { AmountInput, Confirm, Dl, Hint } from '../bank/ui';
import { Kpi, VRow, man, mult, oku } from './ui';

export function VcPage() {
  rev.value;
  const vc = game.vc;
  const f = vc.st.fund;
  const past = vc.st.funds.filter((x) => x.result);
  return (
    <>
      <Hint title="VCファンドとは">外部の投資家（LP）からお金を集めて、ベンチャー企業に投資するファンドです。運用者のあなたは毎年、ファンドの規模の2%を管理報酬として受け取り、ファンドを清算するときに利益の20%を成功報酬として受け取ります。実績と業界での評価が上がるほど、大きなファンドを集めやすくなり、人気の案件にも多く出資できます。</Hint>
      {f && f.phase !== 'closed' ? <FundCard /> : <NewFund />}
      <section class="panel">
        <div class="panel-head"><h2>運用の実績</h2></div>
        <div class="panel-body stack">
          <div class="vx-kpis">
            <Kpi label="業界での評価" value={`${Math.round(vc.st.rep)} / 100`} sub="成功した投資で上がり、失敗で下がる" />
            <Kpi label="投資した会社" value={`${vc.netDeals()}社`} />
            <Kpi label="集められる規模" value={oku(vc.maxFundSize())} sub="評価と過去の実績から" />
          </div>
          {past.length ? (
            <ul class="vx-done">{past.map((x) => <li><span class="ellipsis"><b>{x.name}</b><span class="tiny sub"> {dayLabel(x.start)}〜{dayLabel(x.result!.d)}・{oku(x.gp + x.lp)}</span></span><span class="vx-done-r"><b class="num">{mult(x.result!.tvpi)}</b><span class="tiny sub">成功報酬 {man(x.result!.carryGot)}</span></span></li>)}</ul>
          ) : <p class="small sub" style={{ margin: 0 }}>まだ清算したファンドはありません。</p>}
        </div>
      </section>
    </>
  );
}

function NewFund() {
  const vc = game.vc;
  const u = vc.fundUnlock();
  const max = vc.maxFundSize();
  const [name, setName] = useState(`メリディアン・ベンチャーズ${vc.st.funds.length + 1}号`);
  const [target, setTarget] = useState(Math.min(max, 20e8));
  const minGp = Math.max(2000e4, target * 0.01);
  const [gp, setGp] = useState(minGp);
  const [ask, setAsk] = useState(false);
  if (!u.ok) {
    return (
      <section class="panel">
        <div class="panel-head"><h2><Lock size={15} /> ファンドを作る条件</h2></div>
        <div class="panel-body stack">
          <p class="small" style={{ margin: 0 }}>外部の投資家から信頼されるには、資産と投資の経験が必要です。</p>
          <ul class="vx-pts bad">{u.why.map((w) => <li>・{w}</li>)}</ul>
        </div>
      </section>
    );
  }
  return (
    <section class="panel">
      <div class="panel-head"><h2>新しいファンドを作る</h2></div>
      <div class="panel-body stack">
        <label class="tiny sub" for="vx-fname">ファンドの名前</label>
        <input id="vx-fname" class="input" value={name} maxLength={24} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <AmountInput label={`目標額（10億円〜${oku(max)}）`} value={target} onChange={setTarget} presets={[10e8, 50e8]} max={max} />
        <AmountInput label={`あなたの出資（GP。${man(minGp)}以上）`} value={gp} onChange={setGp} presets={[1000e4, 1e8]} max={game.s.cash} />
        <Dl rows={[['管理報酬', '年2%（毎月ファンドから受け取る）'], ['成功報酬', '清算時、外部の投資家の利益の20%'], ['募集期間', '40日（評価と資金調達の環境で集まる額が変わる）'], ['担当者の給与', `1人 月${man(STAFF_PAY)}（あなたが払う）`]]} />
        <button class="btn buy" disabled={target < 10e8 || target > max || gp < minGp} onClick={() => setAsk(true)}>投資家の募集を始める</button>
      </div>
      {ask && (
        <Confirm title="ファンドの組成" okLabel={`${man(gp)}を出資して募集を始める`} onClose={() => setAsk(false)} onOk={() => {
          const x = vc.createFund(name, target, gp);
          if (!x.ok) { toast(x.error!, 'neg'); return false; }
          toast('外部の投資家の募集を始めました', 'gold'); return true;
        }}>
          <Dl rows={[['名前', name], ['目標額', oku(target)], ['あなたの出資', man(gp)]]} />
          <p class="small sub" style={{ margin: '8px 0 0' }}>出資したお金はファンドを清算するまで引き出せません。</p>
        </Confirm>
      )}
    </section>
  );
}

function FundCard() {
  const vc = game.vc;
  const f = vc.st.fund!;
  const nav = vc.fundNav(f);
  const [ask, setAsk] = useState(false);
  const pos = vc.positions('fund').map((p) => ({ p, v: vc.co(p.vid)! })).filter((x) => x.v);
  const size = f.gp + f.lp;
  if (f.phase === 'raise') {
    return (
      <section class="panel">
        <div class="panel-head"><h2>{f.name}（募集中）</h2><span class="tiny sub">{dayLabel(f.closeDay)}に締切</span></div>
        <div class="panel-body vx-kpis">
          <Kpi label="集まった額" value={oku(f.gp + f.lp)} sub={`目標 ${oku(f.target)}`} />
          <Kpi label="外部の投資家" value={oku(f.lp)} />
        </div>
      </section>
    );
  }
  const yrs = (game.day - f.start) / 240;
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>{f.name}</h2><span class="tiny sub">運用{yrs.toFixed(1)}年目</span></div>
        <div class="panel-body stack">
          <div class="vx-kpis">
            <Kpi label="純資産（推定）" value={oku(nav.nav)} sub={`倍率 ${mult(nav.nav / Math.max(1, size))}`} />
            <Kpi label="ファンドの現金" value={man(f.cash)} sub="投資に使える額" />
            <Kpi label="投資額の合計" value={man(f.invested)} sub={`${pos.length}社`} />
            <Kpi label="受け取った管理報酬" value={man(f.paidFee)} />
          </div>
          <Dl rows={[['規模', `${oku(size)}（外部 ${oku(f.lp)}・あなた ${oku(f.gp)}）`], ['上場株', man(nav.listed)], ['回収した額', man(f.realized)]]} />
          <div class="row" style={{ gap: 8, alignItems: 'center' }}>
            <span class="small">投資担当者 <b class="num">{f.staff}人</b></span>
            <button class="btn" onClick={() => { const x = vc.hire(-1); if (!x.ok) toast(x.error!, 'neg'); }}>減らす</button>
            <button class="btn" onClick={() => { const x = vc.hire(1); if (!x.ok) toast(x.error!, 'neg'); }}>雇う</button>
          </div>
          <p class="tiny sub" style={{ margin: 0 }}>担当者がいると調査が安く早くなり、人気の案件の割当が増え、投資先の経営支援ができます（1人 月{man(STAFF_PAY)}）。案件への出資は各社の画面で「{f.name}で」を選びます。</p>
          <button class="btn sell" onClick={() => setAsk(true)}>ファンドを清算する</button>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>ファンドの投資先</h2></div>
        <div class="panel-body vx-list">{pos.length ? pos.map(({ p, v }) => <VRow v={v} right={<><b class="num">{mult(vc.posValue(p) / Math.max(1, p.cost))}</b><span class="tiny sub">{man(vc.posValue(p))}</span></>} />) : <p class="small sub" style={{ margin: 0 }}>まだ投資先はありません。</p>}</div>
      </section>
      {ask && (
        <Confirm title="ファンドの清算" danger okLabel="清算する" onClose={() => setAsk(false)} onOk={() => {
          const x = vc.closeFund();
          if (!x.ok) { toast(x.error!, 'neg'); return false; }
          toast(`清算しました。あなたの受取 ${man(x.gpGot)}（うち成功報酬 ${man(x.carry)}）`, 'gold'); return true;
        }}>
          <p class="small" style={{ margin: 0 }}>未上場株はセカンダリー市場で割引して売り、上場株は市場で売ります。外部の投資家に元本を返してから、利益の20%を成功報酬として受け取ります。</p>
          <Dl rows={[['推定の純資産', oku(nav.nav)]]} />
        </Confirm>
      )}
    </>
  );
}
