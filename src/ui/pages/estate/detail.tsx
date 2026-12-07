// 物件詳細：全指標・価格推移・購入（現金/ローン）・家賃設定・募集・リフォーム・売却・コンビニ出店
import { CONV_ENABLED } from '../../../engine/features';
import { useState } from 'preact/hooks';
import { AlertTriangle, ArrowLeft, Check, Hammer, Megaphone, Store as StoreIcon, Tag } from 'lucide-preact';
import {
  BANKS, BANK_MAP, CYCLE_NAME, REGION_MAP, RENOS, RENO_MAP, TYPE_MAP, ageYears, growthRank, growthScore, loanDebt, loanRate, maxYears, minDown,
  type BankId, type Prop, type RenoId,
} from '../../../engine/estate';
import { AREA_MAP, STORE_TYPES, TYPE_MAP as CONV_TYPES, type StoreTypeId } from '../../../engine/conv/data';
import { game, hrefOf, navigate, toast } from '../../store';
import { cls } from '../../format';
import { Modal, Stepper } from '../../components/common';
import { sfx } from '../../sfx';
import { BuildingArt } from './art';
import { LineChart } from './charts';
import { estateSfx } from './sound';
import { CondBar, GrowthBadge, Kpi, man, pct1, signedMan, yenFull } from './ui';

const err = (e?: string) => { sfx.play('error'); toast(e ?? 'できませんでした', 'neg'); };

export function DetailPage({ p }: { p: Prop }) {
  const es = game.estate;
  const t = TYPE_MAP[p.type];
  const owned = !!p.owned;
  const m = es.metrics(p);
  const [buying, setBuying] = useState(false);
  const diff = owned ? p.value / p.owned!.buyPrice - 1 : p.ask / p.value - 1;
  const l = es.loanOf(p);
  const age = ageYears(p, game.day);
  const g = growthScore(es.st, game.s, p.region);
  return (
    <div class="stack" style={{ gap: 14 }}>
      <a class="link" href={hrefOf(owned ? '/estate/owned' : '/estate/search')}><ArrowLeft />{owned ? '保有物件へ戻る' : '物件検索へ戻る'}</a>
      <div class="es-detail-top">
        <div class="es-detail-img">
          <BuildingArt type={p.type} seed={p.seed} label={`${p.name}の外観イラスト`} />
          <div class="es-card-tags"><span class="es-tag navy">{t.name}</span><span class="es-tag">{REGION_MAP[p.region].name}</span>{owned && <span class="es-tag gold">保有中</span>}</div>
        </div>
        <section class="es-panel es-price-panel">
          <span class="es-eyebrow">{owned ? 'CURRENT VALUATION' : 'FOR SALE'}</span>
          <div class="es-price-big"><b class="num">{man(owned ? p.value : p.ask)}</b><span>{owned ? '評価額' : '販売価格'}</span></div>
          <p class="es-muted small">
            {owned ? <>購入価格 {man(p.owned!.buyPrice)}（<span class={diff >= 0 ? 'up' : 'down'}>{diff >= 0 ? '+' : ''}{pct1(diff)}</span>）・評価額が上がっても、売却するまで現金は増えません。</>
              : <>評価額 {man(p.value)}・評価額より<span class={diff <= 0 ? 'up' : 'down'}>{pct1(Math.abs(diff))}{diff <= 0 ? '安い' : '高い'}</span>価格です。</>}
          </p>
          <div class="es-yields">
            <div><span>表面利回り</span><b class="num">{pct1(m.gross, 2)}</b><small>満室想定の年間家賃÷価格</small></div>
            <div><span>実質利回り</span><b class={cls('num', m.net < 0 && 'down')}>{pct1(m.net, 2)}</b><small>（想定家賃−経費）÷（価格＋諸費用）</small></div>
          </div>
          {!owned && <button class="btn lg block es-btn-gold" onClick={() => setBuying(true)}>この物件を購入する</button>}
          {!owned && <p class="es-muted tiny">掲載終了まで約{Math.max(0, p.expires - game.day)}日。他の投資家に先に買われることもあります。</p>}
          {owned && <div class="es-kpis tight"><Kpi label="含み損益" value={signedMan(es.unrealized(p))} tone={es.unrealized(p) >= 0 ? 'up' : 'down'} /><Kpi label="ローン残高" value={l ? man(loanDebt(l)) : 'なし'} /></div>}
        </section>
      </div>

      <section class="es-panel">
        <h3 class="es-panel-h">物件概要</h3>
        <dl class="es-spec">
          <div><dt>物件名</dt><dd>{p.name}</dd></div>
          <div><dt>所在地域</dt><dd><a href={hrefOf(`/estate/area/${p.region}`)}>{REGION_MAP[p.region].name}</a></dd></div>
          <div><dt>物件タイプ</dt><dd>{t.name}</dd></div>
          <div><dt>販売価格</dt><dd class="num">{owned ? '—' : yenFull(p.ask)}</dd></div>
          <div><dt>現在の評価額</dt><dd class="num">{yenFull(p.value)}</dd></div>
          <div><dt>購入時価格</dt><dd class="num">{owned ? yenFull(p.owned!.buyPrice) : '—'}</dd></div>
          <div><dt>築年数</dt><dd class="num">{age.toFixed(1)}年（耐用 {t.life}年）</dd></div>
          <div><dt>建物面積</dt><dd class="num">{p.area.toLocaleString()}㎡</dd></div>
          <div><dt>{p.type === 'hotel' ? '客室数' : '部屋数・区画数'}</dt><dd class="num">{p.units}{t.unitLabel}</dd></div>
          <div><dt>{p.type === 'hotel' ? '稼働室数' : '入居者数'}</dt><dd class="num">{p.occ}{t.unitLabel}</dd></div>
          <div><dt>{p.type === 'hotel' ? '稼働率' : '入居率'}</dt><dd class="num">{pct1(m.occNow)}（想定 {pct1(m.expOcc)}）</dd></div>
          <div><dt>{p.type === 'hotel' ? '1室あたり月間売上' : '1戸あたり家賃'}</dt><dd class="num">{yenFull(m.unitRent)}（相場 {yenFull(es.marketUnitRent(p))}）</dd></div>
          <div><dt>月間家賃収入（現在）</dt><dd class="num">{yenFull(m.monthlyNow)}</dd></div>
          <div><dt>年間家賃収入（想定）</dt><dd class="num">{yenFull(Math.round(m.expAnnual))}</dd></div>
          <div><dt>表面利回り</dt><dd class="num">{pct1(m.gross, 2)}</dd></div>
          <div><dt>実質利回り</dt><dd class="num">{pct1(m.net, 2)}</dd></div>
          <div><dt>管理費（年）</dt><dd class="num">{yenFull(Math.round(m.mgmt))}（家賃の{pct1(t.mgmt, 0)}{p.type === 'hotel' ? '・運営委託' : ''}）</dd></div>
          <div><dt>修繕費（年）</dt><dd class="num">{yenFull(Math.round(m.repair))}</dd></div>
          <div><dt>固定資産税（年）</dt><dd class="num">{yenFull(Math.round(m.tax))}（評価額の1.4%）</dd></div>
          <div><dt>維持費（保険・共用部{p.type === 'dc' ? '・電力' : ''}）</dt><dd class="num">{yenFull(Math.round(m.other))}</dd></div>
          <div><dt>物件状態</dt><dd><CondBar v={p.cond} /> <span class="num">{p.cond.toFixed(0)}</span></dd></div>
          <div><dt>将来的な成長性</dt><dd><GrowthBadge p={p} /> <span class="es-muted small">{g >= 0.4 ? '地域の発展が期待できる' : g <= -0.3 ? '人口減少・衰退に注意' : '標準的'}</span></dd></div>
          <div><dt>還元利回り（cap rate）</dt><dd class="num">{pct1(es.capRate(p), 2)}（{CYCLE_NAME[game.s.economy.state]}）</dd></div>
          <div><dt>景気感応度・需要</dt><dd>{['低', '中', '高'][t.sens < 0.5 ? 0 : t.sens < 1 ? 1 : 2]}・{t.feature}</dd></div>
        </dl>
      </section>

      <section class="es-panel">
        <h3 class="es-panel-h">価格推移（評価額・月末）</h3>
        <LineChart data={[...p.hist, ...(p.hist.length && p.hist[p.hist.length - 1].d !== game.day ? [{ d: game.day, v: p.value }] : [])]} label={`${p.name}の評価額`} format={(v) => man(v)} base={owned ? p.owned!.buyPrice : undefined} />
        {owned && <p class="es-muted tiny">点線は購入価格です。</p>}
      </section>

      {owned && <Manage p={p} />}
      {buying && <BuyModal p={p} onClose={() => setBuying(false)} />}
    </div>
  );
}

// ===== 購入 =====
function BuyModal({ p, onClose }: { p: Prop; onClose: () => void }) {
  const es = game.estate;
  const [useLoan, setUseLoan] = useState(false);
  const [bank, setBank] = useState<BankId>('wangan');
  const [kind, setKind] = useState<'fixed' | 'variable'>('variable');
  const my = maxYears(p, bank, game.day);
  const [years, setYears] = useState(20);
  const md = minDown(bank, es.st.score);
  const [down, setDown] = useState(0.2);
  const y = Math.max(5, Math.min(years, my));
  const dn = Math.max(md, Math.min(1, down));
  const q = es.quoteBuy(p, useLoan ? { bank, kind, years: y, down: dn } : undefined);
  const m = es.metrics(p);
  const monthlyRent = m.expAnnual / 12, monthlyExp = m.opex / 12;
  const cf = monthlyRent - monthlyExp - (q.loan?.payment ?? 0);
  const ok = q.cashNeeded <= game.s.cash && (!q.loan || q.loan.approved);
  const equity = q.cashNeeded;
  const go = () => {
    const r = es.buy(p.id, useLoan ? { bank, kind, years: y, down: dn } : undefined);
    if (!r.ok) return err(r.error);
    estateSfx.buy();
    toast(`${p.name}を購入しました`, 'gold', useLoan ? `${BANK_MAP[bank].name}から${man(q.loan!.amount)}を借入` : '現金で購入');
    onClose();
    navigate(`/estate/p/${p.id}`);
  };
  return (
    <Modal title="購入の確認" onClose={onClose} wide>
      <div class="es-buy">
        <div>
          <div class="seg es-seg" role="group" aria-label="支払い方法">
            <button class={cls(!useLoan && 'on')} aria-pressed={!useLoan} onClick={() => setUseLoan(false)}>現金で購入</button>
            <button class={cls(useLoan && 'on')} aria-pressed={useLoan} onClick={() => setUseLoan(true)}>ローンを利用</button>
          </div>
          {useLoan && (
            <div class="stack" style={{ gap: 10, marginTop: 12 }}>
              <div class="es-banks">{BANKS.map((b) => (
                <button class={cls('es-bank', bank === b.id && 'on')} onClick={() => setBank(b.id)} aria-pressed={bank === b.id}>
                  <b>{b.name}</b><span>変動 {loanRate(game.s.economy, b.id, 'variable', y, es.st.score).toFixed(2)}%・固定 {loanRate(game.s.economy, b.id, 'fixed', y, es.st.score).toFixed(2)}%</span><small>{b.desc}</small>
                </button>
              ))}</div>
              <div class="seg" role="group" aria-label="金利タイプ"><button class={cls(kind === 'variable' && 'on')} onClick={() => setKind('variable')}>変動金利</button><button class={cls(kind === 'fixed' && 'on')} onClick={() => setKind('fixed')}>固定金利</button></div>
              <p class="es-muted tiny">{kind === 'variable' ? '変動金利は政策金利に連動し、利上げで毎月の返済額が増えます。' : '固定金利は完済まで金利が変わりません（変動より高め）。'}</p>
              <div class="field"><label>借入期間（築年数により最長{my}年）</label><Stepper value={y} onChange={(v) => setYears(Math.max(5, v))} max={my} label="借入期間" /></div>
              <div class="field"><label>頭金 {pct1(dn, 0)}（最低{pct1(md, 0)}・信用スコアで変動）</label>
                <input type="range" class="range" min={Math.round(md * 100)} max={100} step={5} value={Math.round(dn * 100)} onInput={(e) => setDown(Number((e.target as HTMLInputElement).value) / 100)} aria-label="頭金の割合" /></div>
            </div>
          )}
        </div>
        <div>
          <dl class="es-break">
            <div><dt>物件価格</dt><dd>{yenFull(q.price)}</dd></div>
            {q.loan && <div><dt>ローン借入額（売主へ直接支払い）</dt><dd>−{yenFull(q.loan.amount)}</dd></div>}
            {q.loan && <div><dt>頭金</dt><dd>{yenFull(q.downAmt)}</dd></div>}
            <div><dt>仲介手数料（3%＋6万円・税込）</dt><dd>{yenFull(q.costs.broker)}</dd></div>
            <div><dt>登録免許税{q.loan ? '（抵当権を含む）' : ''}</dt><dd>{yenFull(q.costs.reg)}</dd></div>
            <div><dt>不動産取得税</dt><dd>{yenFull(q.costs.acq)}</dd></div>
            <div><dt>司法書士・印紙</dt><dd>{yenFull(q.costs.judicial)}</dd></div>
            {q.loan && <div><dt>融資手数料（2.2%）</dt><dd>{yenFull(q.costs.loanFee)}</dd></div>}
            <div><dt>諸費用の合計</dt><dd>{yenFull(q.costs.total)}（{pct1(q.costs.total / q.price)}）</dd></div>
            <div class="total"><dt>現金から支払う額</dt><dd>{yenFull(q.cashNeeded)}</dd></div>
            <div><dt>現在の現金</dt><dd class={q.cashNeeded > game.s.cash ? 'down' : ''}>{yenFull(game.s.cash)}</dd></div>
          </dl>
          <h4 class="es-mini-h">収支シミュレーション（月額・想定入居率 {pct1(m.expOcc, 0)}）</h4>
          <dl class="es-break">
            <div><dt>家賃収入</dt><dd class="up">+{yenFull(Math.round(monthlyRent))}</dd></div>
            <div><dt>管理費・修繕・税・維持費</dt><dd>−{yenFull(Math.round(monthlyExp))}</dd></div>
            {q.loan && <div><dt>ローン返済（年{q.loan.rate.toFixed(2)}%・{y}年）</dt><dd>−{yenFull(q.loan.payment)}</dd></div>}
            <div class="total"><dt>月間キャッシュフロー</dt><dd class={cf >= 0 ? 'up' : 'down'}>{cf >= 0 ? '+' : '−'}{yenFull(Math.abs(Math.round(cf)))}</dd></div>
            <div><dt>自己資金の年間利回り（CF÷現金支出）</dt><dd class={cf >= 0 ? 'up' : 'down'}>{equity > 0 ? pct1((cf * 12) / equity, 1) : '—'}</dd></div>
            {q.loan && <div><dt>総支払利息</dt><dd>{yenFull(q.loan.totalInterest)}</dd></div>}
          </dl>
          {q.loan && (
            <div class={cls('es-judge', q.loan.approved ? 'ok' : 'ng')}>
              <b>{q.loan.approved ? <><Check size={14} />融資審査：承認見込み</> : <><AlertTriangle size={14} />融資審査：否決</>}</b>
              <span>返済比率 {pct1(q.loan.dsr, 0)}（上限 {pct1(q.loan.maxDsr, 0)}）・担保評価 {man(q.loan.collateral)}・LTV {pct1(q.loan.ltv, 0)}・信用スコア {es.st.score}</span>
              {!q.loan.approved && <ul>{q.loan.reasons.map((r) => <li>{r}</li>)}</ul>}
            </div>
          )}
          {q.loan && <p class="es-muted tiny">返済できない月は延滞となり、3か月続くと物件は評価額の70%で競売にかけられます。ローン資金は物件代金に直接充てられ、カジノなど他の用途には使えません。</p>}
        </div>
      </div>
      <div class="es-modal-actions"><button class="btn" onClick={onClose}>やめる</button><button class="btn lg es-btn-gold" disabled={!ok} onClick={go}>{ok ? `${yenFull(q.cashNeeded)}を支払って購入` : q.cashNeeded > game.s.cash ? '現金が不足しています' : '審査に通りません'}</button></div>
    </Modal>
  );
}

// ===== 保有物件の管理 =====
type Tab = 'rent' | 'ad' | 'reno' | 'sell' | 'conv';
function Manage({ p }: { p: Prop }) {
  const t = TYPE_MAP[p.type];
  const [tab, setTab] = useState<Tab>('rent');
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'rent', label: '家賃設定', show: true }, { id: 'ad', label: p.type === 'hotel' ? '販促' : '入居者募集', show: true }, { id: 'reno', label: 'リフォーム', show: true },
    { id: 'sell', label: '売却', show: true }, { id: 'conv', label: 'コンビニ出店', show: t.tenant && CONV_ENABLED },
  ];
  return (
    <section class="es-panel es-manage">
      <div class="tabs" role="tablist">{tabs.filter((x) => x.show).map((x) => <button role="tab" aria-selected={tab === x.id} class={cls(tab === x.id && 'on')} onClick={() => setTab(x.id)}>{x.label}</button>)}</div>
      <div class="es-manage-body">
        {tab === 'rent' && <RentTab p={p} />}
        {tab === 'ad' && <AdTab p={p} />}
        {tab === 'reno' && <RenoTab p={p} />}
        {tab === 'sell' && <SellTab p={p} />}
        {tab === 'conv' && <ConvTab p={p} />}
      </div>
    </section>
  );
}

function RentTab({ p }: { p: Prop }) {
  const es = game.estate;
  const levels = [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3];
  const rows = levels.map((lv) => { const occ = es.stableOcc(p, lv); const ur = es.unitRent(p, lv); return { lv, occ, ur, rev: ur * p.units * occ }; });
  const best = rows.reduce((a, b) => (b.rev > a.rev ? b : a));
  const maxRev = Math.max(...rows.map((r) => r.rev));
  return (
    <div class="stack" style={{ gap: 10 }}>
      <p class="es-muted small">家賃は相場（{yenFull(es.marketUnitRent(p))}/{TYPE_MAP[p.type].unitLabel}・月）の80〜130%で設定できます。高くすると空室が増え、安くすると満室でも収益が減ります。</p>
      <div class="es-rent-grid" role="radiogroup" aria-label="家賃水準">
        {rows.map((r) => (
          <button role="radio" aria-checked={Math.abs(p.rentLevel - r.lv) < 0.001} class={cls('es-rent', Math.abs(p.rentLevel - r.lv) < 0.001 && 'on', r === best && 'best')}
            onClick={() => { es.setRentLevel(p.id, r.lv); sfx.play('click'); }}>
            <b>{Math.round(r.lv * 100)}%</b>
            <span class="num">{yenFull(r.ur)}</span>
            <i><em style={{ height: `${(r.rev / maxRev) * 100}%` }} /></i>
            <small>{p.type === 'hotel' ? '稼働' : '入居'} {pct1(r.occ, 0)}</small>
          </button>
        ))}
      </div>
      <p class="es-muted tiny">棒の高さ＝想定の月間収入（家賃×入居率の目安）。金色の枠は収入が最大になる水準です。退去・入居は日々確率で起こり、物件状態・設備・地域の需要でも変わります。</p>
      <dl class="es-break cols">
        <div><dt>今月の退去</dt><dd>{p.owned!.cur.out}</dd></div><div><dt>今月の入居</dt><dd>{p.owned!.cur.in}</dd></div><div><dt>今月の契約更新</dt><dd>{p.owned!.cur.renew}</dd></div>
      </dl>
    </div>
  );
}

function AdTab({ p }: { p: Prop }) {
  const es = game.estate;
  const active = p.ad && p.ad.until >= game.day;
  const vac = es.rentable(p) - p.occ;
  const plans: { lv: 1 | 2 | 3; name: string; desc: string }[] = [
    { lv: 1, name: '標準募集', desc: p.type === 'hotel' ? '旅行サイトへの掲載' : '空室1つあたり家賃0.5か月分の広告料。決まりやすさ×1.5' },
    { lv: 2, name: '強化募集', desc: p.type === 'hotel' ? '広告とプランの強化' : '家賃1か月分の広告料。決まりやすさ×2.1' },
    { lv: 3, name: '大規模キャンペーン', desc: p.type === 'hotel' ? '大型プロモーション' : '家賃2か月分の広告料。決まりやすさ×2.8' },
  ];
  const go = (lv: 1 | 2 | 3) => { const r = es.startAd(p.id, lv); if (!r.ok) return err(r.error); sfx.play('coin'); toast('入居者募集を開始しました（20日間）', 'pos'); };
  return (
    <div class="stack" style={{ gap: 10 }}>
      <p class="es-muted small">{p.type === 'hotel' ? `稼働率 ${pct1(p.occ / p.units)}。販促で稼働率を上げます（20日間）。` : `空室 ${Math.max(0, vac)}${TYPE_MAP[p.type].unitLabel}。広告費をかけると入居が決まりやすくなります（20日間）。`}</p>
      {active && <div class="es-judge ok"><b><Megaphone size={14} />募集キャンペーン中（あと{p.ad!.until - game.day}日）</b></div>}
      <div class="es-plans">{plans.map((x) => (
        <div class="es-plan"><b>{x.name}</b><span>{x.desc}</span><em class="num">{yenFull(es.adCost(p, x.lv))}</em>
          <button class="btn sm" disabled={!!active || (p.type !== 'hotel' && vac <= 0) || es.adCost(p, x.lv) > game.s.cash} onClick={() => go(x.lv)}>実施する</button></div>
      ))}</div>
    </div>
  );
}

function RenoTab({ p }: { p: Prop }) {
  const es = game.estate;
  const [conf, setConf] = useState<RenoId | null>(null);
  const w = es.working(p);
  const slots = TYPE_MAP[p.type].renoSlots;
  const eff = (id: RenoId) => {
    const d = RENO_MAP[id];
    const a: string[] = [];
    if (d.rent) a.push(`家賃 ${d.rent > 0 ? '+' : ''}${Math.round(d.rent * 100)}%`);
    if (d.fill) a.push(`入居 ${d.fill > 0 ? '+' : ''}${Math.round(d.fill * 100)}%`);
    if (d.out) a.push(`退去 ${d.out > 0 ? '+' : ''}${Math.round(d.out * 100)}%`);
    if (d.cond) a.push(`状態 +${d.cond}`);
    if (d.opex) a.push(`維持費 ${d.opex > 0 ? '+' : ''}${Math.round(d.opex * 100)}%`);
    if (d.repair) a.push(`修繕費 ${d.repair > 0 ? '+' : ''}${Math.round(d.repair * 100)}%`);
    if (d.value) a.push(`評価額 +${(d.value * 100).toFixed(1)}%`);
    return a.join('・');
  };
  return (
    <div class="stack" style={{ gap: 10 }}>
      <p class="es-muted small">リフォームは物件ごとに{slots}件まで（同じ工事は1回）。工事中は一部の{TYPE_MAP[p.type].unitLabel}が使えず、他の工事もできません。実施済み {p.renos.length}/{slots}。</p>
      {w && <div class="es-judge ok"><b><Hammer size={14} />{RENO_MAP[w.id].name} 工事中（あと{w.until - game.day}日）</b></div>}
      <div class="es-renos">{RENOS.map((d) => {
        const block = es.renoBlock(p, d.id);
        const done = p.renos.find((r) => r.id === d.id);
        return (
          <div class={cls('es-reno', done && 'done')}>
            <div class="row between"><b>{d.name}</b>{done ? <span class="es-tag gold">{done.until > game.day ? '工事中' : '実施済み'}</span> : <span class="num small">{man(es.renoCost(p, d.id))}</span>}</div>
            <span class="es-muted tiny">{d.desc}</span>
            <span class="tiny">{eff(d.id)}・工期{d.days}日</span>
            {!done && <button class="btn sm" disabled={!!block || es.renoCost(p, d.id) > game.s.cash} title={block ?? undefined} onClick={() => setConf(d.id)}>{block ?? '実施する'}</button>}
          </div>
        );
      })}</div>
      {conf && (
        <Modal title={`${RENO_MAP[conf].name}の確認`} onClose={() => setConf(null)}>
          <p class="es-muted small">{RENO_MAP[conf].desc}</p>
          <dl class="es-break">
            <div><dt>工事費（現金）</dt><dd>{yenFull(es.renoCost(p, conf))}</dd></div>
            <div><dt>工期</dt><dd>{RENO_MAP[conf].days}日（完了 {RENO_MAP[conf].days}日後）</dd></div>
            <div><dt>工事中に使えない{TYPE_MAP[p.type].unitLabel}</dt><dd>{Math.ceil(p.units * RENO_MAP[conf].share)}</dd></div>
            <div><dt>効果（完了後）</dt><dd style={{ whiteSpace: 'normal' }}>{eff(conf)}</dd></div>
            <div class="total"><dt>支払後の現金</dt><dd>{yenFull(game.s.cash - es.renoCost(p, conf))}</dd></div>
          </dl>
          <p class="es-muted tiny">工事費は取得費に加算され、売却時の譲渡益の計算で差し引かれます。</p>
          <div class="es-modal-actions"><button class="btn" onClick={() => setConf(null)}>やめる</button>
            <button class="btn es-btn-gold" onClick={() => { const r = es.renovate(p.id, conf); if (!r.ok) return err(r.error); estateSfx.build(); toast(`${RENO_MAP[conf].name}を開始しました`, 'pos'); setConf(null); }}>工事を発注する</button></div>
        </Modal>
      )}
    </div>
  );
}

function SaleBreak({ q }: { q: ReturnType<typeof game.estate.quoteSale> }) {
  return (
    <dl class="es-break">
      <div><dt>売却価格</dt><dd>{yenFull(q.price)}</dd></div>
      <div><dt>仲介手数料</dt><dd>−{yenFull(q.broker)}</dd></div>
      <div><dt>取得費（購入価格＋諸費用＋リフォーム）</dt><dd>{yenFull(q.cost)}</dd></div>
      <div><dt>譲渡所得</dt><dd class={q.taxable >= 0 ? 'up' : 'down'}>{q.taxable >= 0 ? '' : '−'}{yenFull(Math.abs(q.taxable))}</dd></div>
      <div><dt>譲渡所得税（{q.taxRate === 0.39 ? '短期・39%' : '長期・20%'}／保有{q.holdDays}日）</dt><dd>−{yenFull(q.tax)}</dd></div>
      <div><dt>ローン残債の精算</dt><dd>−{yenFull(q.payoff)}</dd></div>
      <div class="total"><dt>手取り（現金に入る額）</dt><dd class={q.net >= 0 ? 'up' : 'down'}>{q.net >= 0 ? '' : '−'}{yenFull(Math.abs(q.net))}</dd></div>
      <div><dt>売却損益（税引後）</dt><dd class={q.gain >= 0 ? 'up' : 'down'}>{q.gain >= 0 ? '+' : '−'}{yenFull(Math.abs(q.gain))}</dd></div>
    </dl>
  );
}

function SellTab({ p }: { p: Prop }) {
  const es = game.estate;
  const o = p.owned!;
  const [mode, setMode] = useState<'instant' | 'list' | null>(null);
  const [ask, setAsk] = useState(Math.round(p.value * 1.02 / 10000) * 10000);
  const inst = es.instantPrice(p);
  const qi = es.quoteSale(p, inst, 'instant');
  const ql = es.quoteSale(p, ask, 'listing');
  return (
    <div class="stack" style={{ gap: 10 }}>
      <p class="es-muted small">評価額 {yenFull(p.value)}。即時売却は買取業者に評価額の90〜95%で売ります。希望価格で売り出すと、買い手が見つかるまで日数がかかります（高いほど売れにくい）。保有{o.buyDay + 1200 - game.day > 0 ? `あと${o.buyDay + 1200 - game.day}日で長期譲渡（税率20%）になります` : '5年以上：長期譲渡（税率20%）'}。</p>
      {o.sale ? (
        <div class="es-judge ok"><b><Tag size={14} />{man(o.sale.ask)}で売り出し中（{game.day - o.sale.since}日経過・目安あと約{es.expectedSellDays(p, o.sale.ask)}日）</b>
          <button class="btn sm" onClick={() => { es.unlist(p.id); toast('売り出しを取り下げました', 'neu'); }}>取り下げる</button></div>
      ) : (
        <div class="es-plans">
          <div class="es-plan"><b>即時売却</b><span>すぐに現金化（評価額の{pct1(inst / p.value, 0)}）</span><em class="num">{man(inst)}</em><button class="btn sm sell" onClick={() => setMode('instant')}>内訳を確認</button></div>
          <div class="es-plan"><b>希望価格で売り出し</b><span>買い手を募集（取り下げ可）</span>
            <div class="field"><Stepper value={ask} onChange={setAsk} step={Math.max(10000, Math.round(p.value / 100 / 10000) * 10000)} label="希望価格" /></div>
            <span class="tiny">評価額の{pct1(ask / p.value, 0)}・売却まで約{es.expectedSellDays(p, ask)}日</span>
            <button class="btn sm" onClick={() => setMode('list')}>内訳を確認</button></div>
        </div>
      )}
      {mode === 'instant' && (
        <Modal title="即時売却の確認" onClose={() => setMode(null)}>
          <SaleBreak q={qi} />
          {qi.net < 0 && <div class="es-reject"><AlertTriangle size={14} />手取りがマイナスです。不足分 {yenFull(-qi.net)} は現金から支払います。</div>}
          <div class="es-modal-actions"><button class="btn" onClick={() => setMode(null)}>やめる</button>
            <button class="btn sell" disabled={qi.net < 0 && game.s.cash < -qi.net} onClick={() => { const r = es.sellNow(p.id); if (!r.ok) return err(r.error); estateSfx.contract(); toast(`${p.name}を売却しました`, r.rec!.gain >= 0 ? 'gold' : 'neg', `手取り ${yenFull(r.rec!.net)}・売却損益 ${signedMan(r.rec!.gain)}`); setMode(null); navigate('/estate/owned'); }}>売却する</button></div>
        </Modal>
      )}
      {mode === 'list' && (
        <Modal title="売り出しの確認" onClose={() => setMode(null)}>
          <p class="es-muted small">この価格で売れた場合の内訳です（売却時点の残債・税率で精算します）。売れるまでは家賃収入と経費が続きます。</p>
          <SaleBreak q={ql} />
          <div class="es-modal-actions"><button class="btn" onClick={() => setMode(null)}>やめる</button>
            <button class="btn es-btn-gold" onClick={() => { const r = es.listForSale(p.id, ask); if (!r.ok) return err(r.error); sfx.play('click'); toast(`${man(ask)}で売り出しました`, 'pos'); setMode(null); }}>売り出す</button></div>
        </Modal>
      )}
    </div>
  );
}

function ConvTab({ p }: { p: Prop }) {
  const es = game.estate, conv = game.conv;
  const block = es.convBlock(p);
  const hosted = es.hostedStores(p);
  const area = es.convArea(p);
  const [type, setType] = useState<StoreTypeId>('standard');
  const [conf, setConf] = useState(false);
  const cost = conv.openCost(type, area);
  const lost = es.unitRent(p);
  const normalRent = Math.round(CONV_TYPES[type].rentBase * AREA_MAP[area].rent * game.s.conv.priceLevel * 20);
  const go = () => {
    const r = conv.openStore(type, area, { estateId: p.id, initialStock: true, hireStaff: true, manager: true, name: `${p.name}店` });
    if (!r.ok) return err(r.error);
    estateSfx.contract();
    toast(`${p.name}に自社コンビニを出店しました`, 'gold', '家賃は発生しません（内部取引）');
    setConf(false);
  };
  return (
    <div class="stack" style={{ gap: 10 }}>
      <p class="es-muted small">自社の物件の空き区画にコンビニを出店できます（{es.convMax(p)}店舗まで）。コンビニの家賃は0円になりますが、その区画は外部テナントの家賃を生みません（内部取引で利益は増えません）。地域の人口・再開発の変化は客数に反映されます。</p>
      {hosted.length > 0 && <ul class="es-hosted">{hosted.map((s) => <li><StoreIcon size={14} /><b>{s.name}</b><span class="es-muted tiny">（{CONV_TYPES[s.type].name}）・区画の家賃相場 {yenFull(lost)}/月は機会費用</span><a class="link" href={hrefOf('/conv')}>店舗を見る</a></li>)}</ul>}
      {block ? <div class="es-reject"><AlertTriangle size={14} />{block}</div> : (
        <div class="stack" style={{ gap: 8 }}>
          <div class="es-chips">{STORE_TYPES.filter((t) => conv.canOpen(t.id)).map((t) => <button class={cls('es-chip', type === t.id && 'on')} onClick={() => setType(t.id)}>{t.name}</button>)}</div>
          <button class="btn es-btn-gold" disabled={cost > game.s.cash} onClick={() => setConf(true)}><StoreIcon />この物件に出店する（{man(cost)}）</button>
        </div>
      )}
      {conf && (
        <Modal title="自社物件への出店" onClose={() => setConf(false)}>
          <dl class="es-break">
            <div><dt>出店費用（内装・設備。初期在庫・人件費は別途）</dt><dd>{yenFull(cost)}</dd></div>
            <div><dt>コンビニの家賃</dt><dd>0円（通常は約{yenFull(normalRent)}/月）</dd></div>
            <div><dt>物件側で失う家賃（1区画）</dt><dd>−{yenFull(lost)}/月</dd></div>
            <div><dt>立地（コンビニの地域区分）</dt><dd>{REGION_MAP[p.region].name}</dd></div>
            <div class="total"><dt>支払後の現金</dt><dd>{yenFull(game.s.cash - cost)}</dd></div>
          </dl>
          <p class="es-muted tiny">初期在庫・アルバイト・店長も手配します。物件を売却すると、店舗は新しいオーナーに通常の家賃を払うテナントになります。</p>
          <div class="es-modal-actions"><button class="btn" onClick={() => setConf(false)}>やめる</button><button class="btn es-btn-gold" onClick={go}>出店する</button></div>
        </Modal>
      )}
    </div>
  );
}
