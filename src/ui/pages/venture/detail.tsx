// ベンチャー企業の詳細（v29）：評価額の推移・資金調達・出資・持分・調査・アドバイザー
import { useState } from 'preact/hooks';
import { ArrowRight, Search, Sparkles, TrendingDown, TrendingUp } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel, signedYen } from '../../format';
import { SeriesChart } from '../../components/charts';
import { Empty } from '../../components/common';
import { ATTR_NAME, RESEARCH, SEC, STAGES } from '../../../engine/vc/data';
import { RISK_NAME, scoreVenture, valuationCheck } from '../../../engine/vc/advice';
import type { AttrKey, Venture } from '../../../engine/vc/types';
import { AmountInput, Confirm, Dl, Hint } from '../bank/ui';
import { EstBar, Kpi, RiskDots, StageBadge, VLogo, WatchBtn, ageLabel, bornLabel, man, mult, oku, pctS } from './ui';

const EXIT_TEXT = { ipo: '上場', acq: '買収', dead: '倒産', liq: '清算' } as const;

export function VenturePage({ id }: { id: string }) {
  rev.value;
  const vc = game.vc;
  const v = vc.co(id);
  if (!v) return <Empty>この会社の情報はもうありません（出口から時間がたった会社は一覧から外れます）</Empty>;
  const s = scoreVenture(game, v);
  const p = vc.posOf(v.id, 'me');
  const fp = vc.posOf(v.id, 'fund');
  return (
    <>
      <section class="panel vx-head">
        <div class="vx-head-top">
          <VLogo v={v} size={48} />
          <div class="vx-head-main">
            <h2 class="vx-name">{v.n}</h2>
            <div class="tiny sub"><span aria-hidden="true">{vc.flag(v.iso)}</span> {vc.countryName(v.iso)}・{SEC[v.sec].name}</div>
            <div class="row wrap" style={{ gap: 6, marginTop: 4 }}>
              {v.status === 'active' ? <StageBadge st={v.st} /> : <span class={cls('tag', v.exit && (v.exit.k === 'ipo' || v.exit.k === 'acq') ? 'pos' : 'neg')}>{v.exit ? EXIT_TEXT[v.exit.k] : '終了'}</span>}
              {v.ipoDay !== undefined && <span class="tag gold">{dayLabel(v.ipoDay)}に上場予定</span>}
              {v.scandal && <span class="tag neg">会計不正が発覚</span>}
              {v.r && <span class="tag pos">資金調達中</span>}
            </div>
          </div>
          <WatchBtn v={v} />
        </div>
        <p class="small vx-desc">{v.desc}</p>
        <Dl rows={[
          ['創業者', v.fd],
          ['設立', `${bornLabel(v.born)}（${ageLabel(v)}）`],
          ['従業員', `${v.emp.toLocaleString('ja-JP')}人`],
          ['リスク', <span class="row" style={{ gap: 6 }}><RiskDots n={s.risk} /><span class="tiny">{RISK_NAME[s.risk]}</span></span>],
        ]} />
      </section>
      {v.status !== 'active' && v.exit && <ExitCard v={v} />}
      <section class="panel">
        <div class="panel-body vx-kpis">
          <Kpi label={v.status === 'active' ? '推定評価額' : '出口での評価額'} value={oku(vc.mark(v))} sub={v.status === 'active' ? '直近の調達をもとに推定' : undefined} />
          <Kpi label="調達総額" value={oku(v.raised)} sub={`${v.rounds.length}回`} />
          <Kpi label="売上（年）" value={v.rev > 0 ? oku(v.rev) : 'まだない'} sub={vc.revGrowth(v) !== null ? `前年比 ${Math.round(vc.revGrowth(v)! * 100)}%` : undefined} />
          <Kpi label="資金が尽きるまで" value={vc.runwayEst(v) !== null ? `約${vc.runwayEst(v)}か月` : '—'} sub={vc.research(v.id)?.runway !== undefined ? '調査の結果' : '公開情報からの推定'} />
        </div>
      </section>
      <ValueChart v={v} />
      {v.status === 'active' && v.r && game.day < v.r.close && <RoundCard v={v} />}
      {v.bb && game.day <= v.bb.until && p && <BuybackCard v={v} />}
      {p && <PositionCard v={v} own="me" />}
      {fp && <PositionCard v={v} own="fund" />}
      <AdvisorCard v={v} />
      {v.status === 'active' && <ResearchCard v={v} />}
      <section class="panel">
        <div class="panel-head"><h2>資金調達の履歴</h2></div>
        <div class="panel-body">
          {v.rounds.length ? (
            <ul class="vx-rounds">{[...v.rounds].reverse().map((r) => (
              <li>
                <div class="vx-rounds-l"><b class="small">{STAGES[r.st].name}{r.kind === 'down' ? '（減額）' : r.kind === 'ext' ? '（追加）' : ''}</b><span class="tiny sub">{r.d < 0 ? 'ゲーム開始前' : dayLabel(r.d)}・{r.lead}</span></div>
                <div class="vx-rounds-r"><b class="num small">{oku(r.amt)}</b><span class="tiny sub num">評価額 {oku(r.pre + r.amt)}</span></div>
              </li>
            ))}</ul>
          ) : <p class="small sub" style={{ margin: 0 }}>まだ外部から資金を集めていません（自己資金 {man(v.cap0)}）。</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>最近の出来事</h2></div>
        <div class="panel-body">
          {v.ev.length ? <ul class="vx-ev">{v.ev.slice(0, 20).map((e) => <li class={e.tone}><span class="tiny sub">{e.d < 0 ? '開始前' : dayLabel(e.d)}</span><span class="small">{e.t}</span></li>)}</ul> : <p class="small sub" style={{ margin: 0 }}>まだありません</p>}
        </div>
      </section>
    </>
  );
}

function ExitCard({ v }: { v: Venture }) {
  const x = v.exit!;
  const vc = game.vc;
  const c = x.cid ? game.company(x.cid) : undefined;
  const good = x.k === 'ipo' || x.k === 'acq';
  return (
    <section class={cls('panel vx-exit', good ? 'good' : 'bad')}>
      <div class="panel-body stack">
        <b>{dayLabel(x.d)}に{EXIT_TEXT[x.k]}{x.by ? `（買い手：${x.by}）` : ''}</b>
        <span class="small">{x.k === 'ipo' ? `上場時の時価総額 ${oku(x.val)}。` : x.k === 'acq' ? `買収額 ${oku(x.val)}。` : x.val > 0 ? `残った資産 ${oku(x.val)} を株主に分配しました。` : '株主に戻るお金はありませんでした。'}</span>
        {c && <a class="btn" href={hrefOf(`/stock/${c.id}`)}>上場後の株価を見る（{c.name}）<ArrowRight size={14} /></a>}
        {vc.lockedShares(x.cid ?? '') > 0 && <span class="tiny warn">ロックアップ中：{dayLabel(vc.st.lock[x.cid!].until)}まで {vc.lockedShares(x.cid!).toLocaleString()}株は売れません</span>}
      </div>
    </section>
  );
}

function ValueChart({ v }: { v: Venture }) {
  const data = v.vh.filter(([d]) => d >= 0).map(([d, val]) => ({ d, v: val / 1e8 }));
  if (data.length < 2) return null;
  return (
    <section class="panel">
      <div class="panel-head"><h2>推定評価額の推移</h2><span class="tiny sub">億円</span></div>
      <div class="panel-body"><SeriesChart height={180} fmt={(x) => `${x >= 100 ? Math.round(x).toLocaleString() : x.toFixed(1)}億`} series={[{ name: '推定評価額', color: '#7c8cff', area: true, data }]} /></div>
    </section>
  );
}

function RoundCard({ v }: { v: Venture }) {
  const vc = game.vc;
  const r = v.r!;
  const [amt, setAmt] = useState(0);
  const [own, setOwn] = useState<'me' | 'fund'>('me');
  const [ask, setAsk] = useState(false);
  const f = vc.st.fund;
  const fundOk = f?.phase === 'run';
  const a = vc.allocation(v, own);
  const q = amt > 0 ? vc.quote(v, amt, own) : null;
  const used = own === 'me' ? r.mine : r.fund;
  const left = Math.max(0, r.close - game.day);
  const cash = own === 'me' ? game.s.cash : f?.cash ?? 0;
  return (
    <section class="panel vx-round">
      <div class="panel-head"><h2>{STAGES[r.st].name}の資金調達{r.kind === 'down' ? '（評価額の引き下げ）' : r.kind === 'ext' ? '（追加の調達）' : ''}</h2><span class={cls('tiny', left <= 3 ? 'down' : 'sub')}>締切まであと{left}日</span></div>
      <div class="panel-body stack">
        <div class="vx-kpis">
          <Kpi label="調達前の評価額" value={oku(r.pre)} />
          <Kpi label="調達額" value={oku(r.amt)} sub={`調達後 ${oku(r.pre + r.amt)}`} />
          <Kpi label="1株の価格" value={`${Math.round(r.pps).toLocaleString('ja-JP')}円`} />
          <Kpi label="主な投資家" value={<span class="small">{r.lead}</span>} sub={r.hot > 0.7 ? '人気の案件（割当は小さめ）' : undefined} />
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>{STAGES[r.st].note}</p>
        {fundOk && <div class="seg" role="group" aria-label="出資する口座"><button class={cls(own === 'me' && 'on')} aria-pressed={own === 'me'} onClick={() => setOwn('me')}>個人で</button><button class={cls(own === 'fund' && 'on')} aria-pressed={own === 'fund'} onClick={() => setOwn('fund')}>{f!.name}で</button></div>}
        <Dl rows={[
          ['申込できる額', a.left > 0 ? `${man(Math.max(a.min - used, 1e4))} 〜 ${man(a.left)}` : '割当の上限に達しています'],
          ...(a.prorata > 0 ? [['持分を保つ額（プロラタ）', man(a.prorata)] as [string, string]] : []),
          ...(used > 0 ? [['申込済み', man(used)] as [string, string]] : []),
          [own === 'me' ? '手元の現金' : 'ファンドの現金', man(cash)],
        ]} />
        {a.left > 0 && <>
          <AmountInput label="申込額" value={amt} onChange={setAmt} max={Math.min(a.left, cash)} presets={[STAGES[r.st].minTicket, STAGES[r.st].minTicket * 4].filter((x) => x <= a.left)} />
          {q && <div class="vx-quote small">
            <span>受け取る株 <b class="num">{q.sh.toLocaleString('ja-JP')}株</b></span>
            <span>調達後の持株比率 <b class="num">{pctS(q.pct, q.pct < 0.001 ? 4 : 3)}</b></span>
            {q.pctBefore > 0 && <span class="tiny sub">追加しない場合 {pctS(q.pctDiluted, 3)}（いま {pctS(q.pctBefore, 3)}）</span>}
          </div>}
          <button class="btn buy" disabled={!(amt > 0)} onClick={() => setAsk(true)}>出資を申し込む</button>
        </>}
        {used > 0 && <button class="btn" onClick={() => { const x = vc.cancel(v.id, own); toast(x.ok ? '申込を取り消し、返金しました' : x.error!, x.ok ? 'neu' : 'neg'); }}>申込を取り消す（{man(used)}を返金）</button>}
        <p class="tiny sub" style={{ margin: 0 }}>申込額は締切の日に株に変わります。調達が失敗しても締切までは返金されません。人気の案件は割当が小さく、ベンチャー業界での評価が上がると大きくなります。</p>
      </div>
      {ask && q && (
        <Confirm title="出資の確認" okLabel={`${man(amt)}を出資する`} onClose={() => setAsk(false)} onOk={() => {
          const x = vc.invest(v.id, amt, own);
          if (!x.ok) { toast(x.error!, 'neg'); return false; }
          toast(`${v.n}に${man(amt)}の出資を申し込みました`, 'gold'); setAmt(0); return true;
        }}>
          <Dl rows={[['会社', v.n], ['段階', STAGES[r.st].name], ['出資額', man(amt)], ['調達前の評価額', oku(r.pre)], ['株数', `${q.sh.toLocaleString()}株`], ['持株比率', pctS(q.pct, 3)], ['出資元', own === 'me' ? '個人の現金' : f!.name]]} />
          <p class="small down" style={{ margin: '8px 0 0' }}>未上場株は自由に売れず、会社が倒産すると出資額をすべて失います。</p>
        </Confirm>
      )}
    </section>
  );
}

function BuybackCard({ v }: { v: Venture }) {
  const vc = game.vc;
  const p = vc.posOf(v.id, 'me')!;
  const got = Math.floor(p.sh * v.bb!.pps);
  return (
    <section class="panel vx-round">
      <div class="panel-head"><h2>株の買い戻しの提案</h2><span class="tiny sub">{dayLabel(v.bb!.until)}まで</span></div>
      <div class="panel-body stack">
        <p class="small" style={{ margin: 0 }}>{v.n}から、あなたの{p.sh.toLocaleString()}株を{man(got)}（投資額の{mult(got / Math.max(1, p.cost))}）で買い戻したいという提案があります。</p>
        <div class="row" style={{ gap: 8 }}>
          <button class="btn" onClick={() => vc.declineBuyback(v.id)}>断る</button>
          <button class="btn buy" onClick={() => { const x = vc.acceptBuyback(v.id); toast(x.ok ? `${man(x.got)}を受け取りました` : x.error!, x.ok ? 'gold' : 'neg'); }}>応じる</button>
        </div>
      </div>
    </section>
  );
}

function PositionCard({ v, own }: { v: Venture; own: 'me' | 'fund' }) {
  const vc = game.vc;
  const p = vc.posOf(v.id, own)!;
  const val = vc.posValue(p);
  const sq = vc.secondaryQuote(v, own);
  const [sell, setSell] = useState<0 | 0.5 | 1>(0);
  const first = p.buys[0];
  const pctNow = vc.pct(p);
  const r0 = first ? v.rounds.find((r) => r.d === first.d && Math.abs(r.pps - first.pps) < 1e-6) : undefined;
  const pctFirst = first && r0 ? first.sh / ((r0.pre + r0.amt) / r0.pps) : pctNow;
  const f = vc.st.fund;
  return (
    <section class="panel">
      <div class="panel-head"><h2>{own === 'me' ? 'あなたの持分' : `${f?.name ?? 'ファンド'}の持分`}</h2></div>
      <div class="panel-body stack">
        <div class="vx-kpis">
          <Kpi label="推定の価値" value={man(val)} tone={val >= p.cost ? 'up' : 'down'} sub={signedYen(val - p.cost)} />
          <Kpi label="倍率" value={mult(val / Math.max(1, p.cost))} />
          <Kpi label="持株比率" value={pctS(pctNow, 3)} sub={pctFirst > pctNow * 1.001 ? `最初は ${pctS(pctFirst, 3)}（希薄化）` : undefined} />
          <Kpi label="投資額" value={man(p.cost)} sub={`${p.sh.toLocaleString()}株`} />
        </div>
        <ul class="vx-buys tiny">{p.buys.map((b) => <li><span class="sub">{dayLabel(b.d)}</span><span>{STAGES[b.st].short}</span><span class="num">{man(b.amt)}</span><span class="num sub">{Math.round(b.pps).toLocaleString()}円/株</span></li>)}</ul>
        <p class="tiny sub" style={{ margin: 0 }}>価値は直近の資金調達をもとにした推定で、実際に売れる額ではありません。会社が売却されるときは、後から入った投資家から優先して払い戻されます（1倍の優先分配）。</p>
        {v.status === 'active' && (sq.ok
          ? <button class="btn" onClick={() => setSell(0.5)}>セカンダリー市場で売る（推定額の{Math.round(sq.disc * 100)}%引き）</button>
          : <p class="tiny sub" style={{ margin: 0 }}>セカンダリー市場：{sq.why}</p>)}
        {own === 'fund' && f?.phase === 'run' && v.status === 'active' && <button class="btn" onClick={() => { const x = vc.support(v.id); toast(x.ok ? '経営支援を始めました' : x.error!, x.ok ? 'neu' : 'neg'); }}>経営を支援する（担当者の時間を使う）</button>}
      </div>
      {sell > 0 && (
        <Confirm title="セカンダリー市場での売却" danger okLabel={`${sell === 1 ? 'すべて' : '半分'}を売る`} onClose={() => setSell(0)} onOk={() => {
          const x = vc.sellSecondary(v.id, sell, own);
          if (!x.ok) { toast(x.error!, 'neg'); return false; }
          toast(`${man(x.got)}で売却しました`, 'neu'); return true;
        }}>
          <div class="seg" role="group" aria-label="売る量"><button class={cls(sell === 0.5 && 'on')} onClick={() => setSell(0.5)}>半分</button><button class={cls(sell === 1 && 'on')} onClick={() => setSell(1)}>すべて</button></div>
          <Dl rows={[['売る株数', `${(sell === 1 ? p.sh : Math.floor(p.sh / 2)).toLocaleString()}株`], ['受け取る額（税引き前）', man(Math.floor((sell === 1 ? p.sh : Math.floor(p.sh / 2)) * sq.pps))], ['推定の価値からの割引', `${Math.round(sq.disc * 100)}%`]]} />
          <p class="small sub" style={{ margin: '8px 0 0' }}>未上場株は買い手が少ないため、推定の価値より安くしか売れません。</p>
        </Confirm>
      )}
    </section>
  );
}

function AdvisorCard({ v }: { v: Venture }) {
  const s = scoreVenture(game, v);
  const vchk = v.status === 'active' ? valuationCheck(game, v) : null;
  return (
    <section class="panel">
      <div class="panel-head"><h2><Sparkles size={15} /> アドバイザーの分析</h2><span class="tiny sub">公開情報{s.researched ? 'と調査の結果' : ''}から</span></div>
      <div class="panel-body stack">
        <div class="vx-kpis three">
          <Kpi label="注目度" value={`${s.score}点`} />
          <Kpi label="リスク" value={RISK_NAME[s.risk]} tone={s.risk >= 4 ? 'down' : ''} />
          {vchk && <Kpi label="評価額" value={vchk.verdict} tone={vchk.verdict === '割安' ? 'up' : vchk.verdict === '割高' ? 'down' : ''} />}
        </div>
        {vchk && <p class="tiny sub" style={{ margin: 0 }}>{vchk.why}</p>}
        {s.good.length > 0 && <ul class="vx-pts good">{s.good.slice(0, 5).map((t) => <li><TrendingUp size={13} />{t}</li>)}</ul>}
        {s.bad.length > 0 && <ul class="vx-pts bad">{s.bad.slice(0, 5).map((t) => <li><TrendingDown size={13} />{t}</li>)}</ul>}
        {!s.researched && v.status === 'active' && <p class="tiny sub" style={{ margin: 0 }}>技術力や経営者の能力は、調査をするまで分かりません。</p>}
        <p class="tiny sub" style={{ margin: 0 }}>確からしさ：{s.researched ? '中程度' : '低い'}。ベンチャー企業の将来は誰にも正確には分かりません。</p>
      </div>
    </section>
  );
}

const SHOW: AttrKey[] = ['tech', 'ceo', 'mkt', 'moat', 'fin', 'monet', 'rnd', 'raise', 'fraud'];
function ResearchCard({ v }: { v: Venture }) {
  const vc = game.vc;
  const res = vc.research(v.id);
  const [ask, setAsk] = useState<0 | 1 | 2 | 3>(0);
  return (
    <section class="panel">
      <div class="panel-head"><h2><Search size={15} /> 企業の調査</h2>{res && res.lv > 0 && <span class="tiny sub">{RESEARCH[res.lv]!.name}・{dayLabel(res.d)}</span>}</div>
      <div class="panel-body stack">
        {!res || res.lv === 0 ? <Hint title="調査とは">お金を払って会社を調べると、技術力・経営者の能力・市場の大きさなどの推定値が分かります。推定には誤差があり、深い調査ほど正確です。それでも将来を言い当てることはできません。</Hint> : null}
        <div class="vx-ests">
          <EstBar label={ATTR_NAME.fame} v={v.a.fame} err={0} />
          {SHOW.map((k) => <EstBar label={ATTR_NAME[k]} v={res?.est[k]} err={res?.err ?? 99} warn={k === 'fraud'} />)}
        </div>
        {res?.flags.length ? <ul class="vx-pts">{res.flags.map((f) => <li>・{f}</li>)}</ul> : null}
        {res?.pend ? <p class="small warn" style={{ margin: 0 }}>{RESEARCH[res.pend.lv]!.name}の結果は{dayLabel(res.pend.done)}に届きます。</p> : (
          <div class="vx-research">
            {([1, 2, 3] as const).map((lv) => (
              <button class="btn" onClick={() => setAsk(lv)}>
                <b>{RESEARCH[lv]!.name}</b><span class="tiny sub">{man(vc.researchCost(v, lv))}・{RESEARCH[lv]!.days}日</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {ask > 0 && (
        <Confirm title={RESEARCH[ask]!.name} okLabel={`${man(vc.researchCost(v, ask as 1 | 2 | 3))}で調査する`} onClose={() => setAsk(0)} onOk={() => {
          const x = vc.startResearch(v.id, ask as 1 | 2 | 3);
          if (!x.ok) { toast(x.error!, 'neg'); return false; }
          toast(`調査を始めました（${x.days}日後に結果）`, 'neu'); return true;
        }}>
          <Dl rows={[['分かること', RESEARCH[ask]!.keys.map((k) => ATTR_NAME[k]).join('・')], ['推定の誤差', `±${RESEARCH[ask]!.err}程度`], ['かかる日数', `${RESEARCH[ask]!.days}日（担当者がいると短く）`]]} />
        </Confirm>
      )}
    </section>
  );
}
