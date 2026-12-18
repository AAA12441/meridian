// 国家運営：軍備（v37）。概況／保有・編成／調達・生産／研究・設計／備蓄・動員／図鑑。
// 兵器の数値はすべてゲーム内評価（実測の性能・実際の価格ではない）。ほかの国の保有数は出さない（収録候補だけ）
import { useMemo, useState } from 'preact/hooks';
import { NATIONS, NDEF } from '../../../engine/nation/data';
import { RESEARCH, RES, FAC_OF, BLD } from '../../../engine/nation/content';
import { N, power } from '../../../engine/nation/core';
import { ARM, ARM_COL_NAME, ARM_MODELS, ARM_USERS, ARMS_NOTE, DOMS, DOM_NAME, GEN_NAME, NATION_ARMS, ROLES, ROLE_IDS, STAT_NOTE, isCombat, leadMonths, pickReasons, unitCost, unitUpkeep, upgradeRoom, type ArmModel, type Dom, type RoleId } from '../../../engine/nation/arms/catalog';
import { DESIGN_MODS, THEATER_NAME, armOf, availOf, coastal, equipFor, fvOf, misOf } from '../../../engine/nation/arms/force';
import { IMPORT_MARKUP, REFIT_COST, SELL_RATE, budgetOf, cancelLoss, capacity, compare, crewFree, genCap, orderCheck, reserveOf, sourceOf, upgradeIdeas, type Source } from '../../../engine/nation/arms/prod';
import type { ArmHold } from '../../../engine/nation/types';
import { cls } from '../../format';
import { act, nrev, sim } from '../nstore';
import { href } from '../Shell';
import { Bar, Flag, NModal, Stat, money, people } from '../parts';
import { Overview as StockPanel } from './Security';
import { qty } from './War';

const TABS: [string, string][] = [['ov', '概況'], ['own', '保有・編成'], ['buy', '調達・生産'], ['tech', '研究・設計'], ['stock', '備蓄・動員'], ['book', '図鑑']];
const SRC_NAME: Record<string, string> = { r: '総数は公開資料の参考値', e: 'ゲーム推定', b: 'ゲーム内で調達' };
const srcText = (_s: unknown, src: Source, name: (id: string) => string) => (src.kind === 'dom' ? '国内生産' : src.kind === 'imp' ? `${name(src.from)}から輸入（費用 ×${IMPORT_MARKUP}）` : `調達できません：${src.why}`);

export function ArmsPage({ tab, sub }: { tab?: string; sub?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const t = TABS.some((x) => x[0] === tab) ? tab! : 'ov';
  return (
    <div class="narms">
      <nav class="ntabs" aria-label="軍備の画面の切り替え">{TABS.map(([k, name]) => <a class={cls(t === k && 'on')} aria-current={t === k ? 'page' : undefined} href={href(`arms/${k}`)}>{name}</a>)}</nav>
      {!n.arm ? <section class="panel"><div class="panel-body"><p>このセーブには軍備のデータがありません。</p></div></section>
        : t === 'ov' ? <Ov /> : t === 'own' ? <Own id={sub} /> : t === 'buy' ? <Buy id={sub} /> : t === 'tech' ? <Tech /> : t === 'stock' ? <StockPanel /> : <Book id={sub} />}
      <p class="tiny sub narms-note">{ARMS_NOTE}</p>
    </div>
  );
}

const nmOf = (id: string) => N(sim!.s, id).name;

// ───── 概況
function Ov() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), a = n.arm!, fv = fvOf(s, n), b = budgetOf(s, n);
  const guard = !!NATION_ARMS[n.id]?.guard;
  const ideas = guard ? [] : upgradeIdeas(s, n);
  const sea = coastal(n.id);
  return (
    <div class="ngrid">
      <section class="panel ncol-7"><div class="panel-head"><h2>戦力の概況</h2><span class="tiny sub">配備して動いている装備だけを数えます</span></div><div class="panel-body">
        {guard && <p class="nnote">この国は「警備中心」の設定です。常備軍を持たず、警備・救難の装備は戦力に数えません（国別の軍事力の集計にも、別枠で出します）。</p>}
        <div class="nstats">
          <Stat k="装備の指数（総合）" v={equipFor(s, n, 'gen').toFixed(0)} sub="0〜100。戦闘の計算に使う値" />
          <Stat k={THEATER_NAME.land} v={equipFor(s, n, 'land').toFixed(0)} sub="艦艇は数えない" />
          <Stat k={THEATER_NAME.sea} v={sea ? equipFor(s, n, 'sea').toFixed(0) : '—'} sub={sea ? '艦艇と航空の比重が大きい' : '海に面していません'} />
          <Stat k="軍事力（指数）" v={Math.round(power(s, n)).toLocaleString('ja-JP')} sub="兵力・訓練・装備・士気から" />
          <Stat k="整備の水準" v={`${(a.rdy * 100).toFixed(0)}%`} tone={a.rdy < 0.75 ? 'down' : ''} sub="維持費が足りないと下がる" />
          <Stat k="乗員に回せる人員の残り" v={people(Math.max(0, crewFree(s, n)))} sub={`車両・航空・艦艇に ${people(fv.crew)}（兵の半分まで）`} />
        </div>
        <div class="ntable-wrap"><table class="ntable"><thead><tr><th>領域</th><th class="r">保有</th><th class="r">配備</th><th class="r">稼働</th><th class="r">充足</th><th class="r">指数</th></tr></thead><tbody>
          {DOMS.map((d) => { const x = fv.dom[d]; return <tr><td><a href={href(`arms/own/${d}`)}>{DOM_NAME[d]}</a></td><td class="r num">{qty(x.units)}</td><td class="r num">{qty(x.dep)}</td><td class="r num">{qty(x.oper)}</td><td class="r num">{d === 'sea' && !sea ? '—' : `${Math.min(999, x.fill * 100).toFixed(0)}%`}</td><td class="r num"><b>{d === 'sea' && !sea ? '—' : x.idx.toFixed(0)}</b></td></tr>; })}
        </tbody></table></div>
        <p class="tiny sub">「充足」は、現役の人数に対して必要な戦力点をどれだけ満たしているか。指数は充足が上がるほど伸びが鈍ります（数だけ増やしても頭打ち）。歩兵は千人分、車両は両、航空は機、艦艇は隻。</p>
      </div></section>
      <section class="panel ncol-5"><div class="panel-head"><h2>毎月の負担</h2></div><div class="panel-body">
        <dl class="nkv">
          <div><dt>防衛予算</dt><dd class="num">月 {money(b.defM)}</dd></div>
          <div><dt>うち装備の枠（半分）</dt><dd class="num">月 {money(b.env)}</dd></div>
          <div><dt>装備の維持に必要な額</dt><dd class={cls('num', b.r < 0.97 && 'nng')}>月 {money(b.need)}{b.r < 0.97 && `（枠の${(100 / Math.max(0.01, b.r)).toFixed(0)}%）`}</dd></div>
          <div><dt>調達に回る額</dt><dd class="num">月 {money(b.add)}</dd></div>
          <div><dt>調達に使える繰越</dt><dd class="num">{money(a.fund)}</dd></div>
          <div><dt>累計の損耗</dt><dd class="num">{Object.values(a.lost).reduce((x, y) => x + y, 0) > 0 ? `${Object.keys(a.lost).length}機種` : 'なし'}</dd></div>
        </dl>
        {b.r < 0.97 && <p class="small nng">維持費が枠を超えています。整備の水準が下がり、稼働が落ちます。防衛予算を上げるか、使わない装備を予備に回す・売却すると負担が減ります（予備は維持費が35%）。</p>}
        <p class="tiny sub">装備の費用は防衛予算の中から出ます（国庫から二重には払いません）。残りは人件費・訓練です。</p>
        <h3 class="nh3">任せる範囲</h3>
        <label class="ncheck"><input type="checkbox" checked={a.auto.buy} onChange={() => act(() => sim!.armAuto('buy', !a.auto.buy), true)} /> 調達と研究を任せる（繰越の範囲で、足りない領域を補う）</label>
        <label class="ncheck"><input type="checkbox" checked={a.auto.dep} onChange={() => act(() => sim!.armAuto('dep', !a.auto.dep), true)} /> 届いた装備の配備と、損耗の補充を任せる</label>
        <label class="ncheck"><input type="checkbox" checked={a.tre} onChange={() => act(() => sim!.armAuto('tre', !a.tre), true)} /> 繰越が足りないとき、国庫からも払う</label>
        <p class="tiny sub">任せても、宣戦・参戦・動員・講和は決めません。</p>
      </div></section>
      {!guard && <section class="panel ncol-12"><div class="panel-head"><h2>更新の候補</h2><span class="tiny sub">配備中の機種より任務の点が高く、いま調達できる機種</span></div><div class="panel-body">
        {ideas.length ? ideas.map((x) => { const f = armOf(s, x.from)!, to = armOf(s, x.to)!; return <div class="nidea"><span><b>{f.name}</b> → <b>{to.name}</b><small class="sub">{ROLES[to.role].name}・任務 +{x.gain}・1{ROLES[to.role].unit} {money(x.unit)}・{srcText(s, x.src, nmOf)}</small></span><a class="btn sm" href={href(`arms/buy/${x.to}`)}>比べて発注する</a></div>; }) : <p class="small sub">いま調達できる中に、配備中の機種より上の候補はありません（研究で世代の上限を上げると増えます）。</p>}
        <div class="row wrap" style={{ gap: 8, marginTop: 8 }}><a class="btn sm gold" href={href('arms/buy')}>装備を更新する</a><a class="btn sm" href={href('arms/own')}>部隊を編成する</a><a class="btn sm" href={href('arms/tech')}>研究・設計</a></div>
      </div></section>}
    </div>
  );
}

// ───── 保有・編成
function Own({ id }: { id?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), a = n.arm!;
  const [dom, setDom] = useState<Dom | 'all'>((DOMS as string[]).includes(id ?? '') ? (id as Dom) : 'all');
  const open = id && a.inv[id] ? id : null;
  const rows = Object.entries(a.inv).map(([k, h]) => ({ k, h, m: armOf(s, k) })).filter((x): x is { k: string; h: ArmHold; m: ArmModel } => !!x.m && x.h.n > 0 && (dom === 'all' || x.m.dom === dom))
    .sort((x, y) => DOMS.indexOf(x.m.dom) - DOMS.indexOf(y.m.dom) || ROLE_IDS.indexOf(x.m.role) - ROLE_IDS.indexOf(y.m.role) || y.h.n * unitCost(y.m) - x.h.n * unitCost(x.m));
  return (
    <div class="ngrid">
      <section class="panel ncol-12"><div class="panel-head"><h2>保有している装備</h2>
        <div class="seg sm nseg-wrap" role="group" aria-label="領域">{([['all', 'すべて'], ...DOMS.map((d) => [d, DOM_NAME[d]])] as [Dom | 'all', string][]).map(([k, t]) => <button class={dom === k ? 'on' : ''} aria-pressed={dom === k} onClick={() => setDom(k)}>{t}</button>)}</div></div>
        <div class="panel-body">
          <p class="tiny sub">配備した装備だけが戦力になります。予備は維持費が35%で済みますが、戦力には数えません。乗員に回せる人員の残り：{people(Math.max(0, crewFree(s, n)))}・歩兵装備を持たせられる残り：{people(Math.max(0, crewFree(s, n, 'inf')))}</p>
          <div class="narm-cards">{rows.map(({ k, h, m }) => <ArmCard key={k} id={k} h={h} m={m} open={open === k} />)}{!rows.length && <p class="small sub">この領域の装備は保有していません。</p>}</div>
        </div></section>
    </div>
  );
}

function ArmCard({ id, h, m, open }: { id: string; h: ArmHold; m: ArmModel; open: boolean }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const role = ROLES[m.role], av = availOf(n, m, h.ref ?? 0), res = reserveOf(h), room = upgradeRoom(m), up = h.up ?? 0;
  const upM = ((h.dep + (h.n - h.dep) * 0.35) * unitUpkeep(m)) / 12;
  const [ask, setAsk] = useState<null | 'sell' | 'scrap'>(null);
  const [k, setK] = useState(1);
  const combat = isCombat(m);
  return (
    <article class={cls('narm', open && 'open')} data-arm={id}>
      <header><a href={href(open ? 'arms/own' : `arms/own/${id}`)} aria-expanded={open}><b>{m.name}</b></a><span class="tiny sub">{DOM_NAME[m.dom]}・{role.name}{!m.id.startsWith('u_') && `・${GEN_NAME[m.gen]}`}{m.base && '・ゲーム独自改良型'}{up > 0 && `・改修 ${up}段階`}</span>{h.src && <span class="ntag tiny">{SRC_NAME[h.src]}</span>}</header>
      <div class="narm-nums">
        <div><span>保有</span><b class="num">{qty(h.n)}<small>{role.unit}</small></b></div>
        <div><span>配備</span><b class="num">{qty(h.dep)}</b></div>
        <div><span>稼働</span><b class={cls('num', av.rate < 0.5 && 'nng')}>{qty(h.dep * av.rate)}<small>{(av.rate * 100).toFixed(0)}%</small></b></div>
        <div><span>修理中</span><b class="num">{qty(h.rep)}</b></div>
        <div><span>予備</span><b class="num">{qty(res)}</b></div>
        <div><span>維持費</span><b class="num">月 {money(upM)}</b></div>
      </div>
      {combat ? <p class="tiny">実効の任務点 <b class="num">{(misOf(m, up) * av.rate).toFixed(0)}</b>（基準 {misOf(m, up)}×稼働 {(av.rate * 100).toFixed(0)}%）{av.why.length > 0 && <span class="nng">　下がっている理由：{av.why.join('、')}</span>}</p> : <p class="tiny sub">{role.task}</p>}
      <div class="row wrap narm-acts">
        <button class="btn sm" disabled={res < 1} onClick={() => act(() => sim!.armDeploy(id, h.dep + res))}>すべて配備</button>
        <button class="btn sm" disabled={h.dep < 1} onClick={() => act(() => sim!.armDeploy(id, Math.floor(h.dep / 2)))}>半分を予備へ</button>
        <button class="btn sm" disabled={h.dep < 1} onClick={() => act(() => sim!.armDeploy(id, 0))}>すべて予備へ</button>
        <a class="btn sm ghost" href={href(open ? 'arms/own' : `arms/own/${id}`)}>{open ? '閉じる' : '詳しく'}</a>
      </div>
      {open && <div class="narm-more">
        <ModelStats m={m} up={up} />
        <label class="nslider"><span>配備する数</span><input type="range" min={0} max={Math.max(0, Math.floor(h.n - h.rep))} step={1} value={Math.floor(h.dep)} onChange={(e) => act(() => sim!.armDeploy(id, Number((e.target as HTMLInputElement).value)))} aria-label={`${m.name}を配備する数`} /><span class="nslider-n num">{qty(h.dep)}／{qty(h.n - h.rep)}</span></label>
        <div class="row wrap narm-acts">
          {combat && room > 0 && <button class="btn sm" disabled={up >= room || (h.ref ?? 0) > 0} onClick={() => act(() => sim!.armRefit(id))}>{(h.ref ?? 0) > 0 ? `改修中（あと約${h.ref}か月）` : up >= room ? '改修の余地なし' : `改修する（任務 +3・費用 ${money(unitCost(m) * REFIT_COST * h.n)}）`}</button>}
          {!m.id.startsWith('u_') && <a class="btn sm" href={href(`arms/buy/${id}`)}>追加で発注</a>}
          <a class="btn sm" href={href(`arms/book/${m.base ?? id}`)}>図鑑で見る</a>
          <button class="btn sm" disabled={res < 1} onClick={() => { setK(Math.max(1, Math.floor(res))); setAsk('sell'); }}>売却</button>
          <button class="btn sm danger" disabled={res < 1} onClick={() => { setK(Math.max(1, Math.floor(res))); setAsk('scrap'); }}>廃棄</button>
        </div>
        <p class="tiny sub">売却・廃棄は予備にある分だけ。売却は調達費の{SELL_RATE * 100}%が国庫に入ります。</p>
      </div>}
      {ask && <NModal title={`${m.name}の${ask === 'sell' ? '売却' : '廃棄'}`} onClose={() => setAsk(null)} foot={<><button class="btn" data-safe onClick={() => setAsk(null)}>やめる</button><button class="btn danger" onClick={() => { const r = act(() => sim!.armScrap(id, k, ask === 'sell')); if (r.ok) setAsk(null); }}>{ask === 'sell' ? `売却する（+${money(unitCost(m) * SELL_RATE * k)}）` : '廃棄する'}</button></>}>
        <label class="nslider"><span>数</span><input type="range" min={1} max={Math.max(1, Math.floor(res))} step={1} value={k} onInput={(e) => setK(Number((e.target as HTMLInputElement).value))} aria-label="数" /><span class="nslider-n num">{k}{role.unit}</span></label>
        <p class="small">取り消せません。{combat ? '配備していない装備なので、いまの戦力は変わりません。' : ''}維持費が月 {money((unitUpkeep(m) * 0.35 * k) / 12)} 減ります。</p>
      </NModal>}
    </article>
  );
}

function ModelStats({ m, up = 0 }: { m: ArmModel; up?: number }) {
  nrev.value;
  return (
    <div class="nmstats">
      {STAT_NOTE.map(([k, name, note]) => { const v = k === 'mis' ? misOf(m, up) : (m[k] as number); const cost = k === 'buy' || k === 'upk' || k === 'fuel'; return <div title={note}><span>{name}</span><Bar v={v} max={cost ? 200 : 100} tone={cost ? '' : 'pos'} label={`${name} ${v}`} /><b class="num">{v}</b><small class="sub">{note}</small></div>; })}
    </div>
  );
}

// ───── 調達・生産
function Buy({ id }: { id?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), a = n.arm!;
  const first = id ? armOf(s, id) : undefined;
  const [role, setRole] = useState<RoleId>(first?.role ?? 'tank');
  const [pick, setPick] = useState<string[]>(first ? [first.id] : []);
  const [q, setQ] = useState(10);
  const [cont, setCont] = useState(false);
  const [bud, setBud] = useState(1);
  const [imp, setImp] = useState(false);
  const [cancel, setCancel] = useState<number | null>(null);
  const b = budgetOf(s, n);
  const guard = !!NATION_ARMS[n.id]?.guard;
  // 候補：自国の収録候補・一般の装備・自国の設計（＋輸入の候補を見るときは、同じ役割のすべての機種）
  const cands = useMemo(() => {
    const own = new Set([...(NATION_ARMS[n.id]?.all ?? []), ...Object.keys(a.inv)]);
    const list: ArmModel[] = [];
    for (const m of ARM_MODELS) if (m.role === role && (imp || own.has(m.id) || m.generic)) list.push(m);
    for (const d of Object.values(s.des ?? {})) { const m = armOf(s, d.id); if (m && d.by === n.id && m.role === role) list.push(m); }
    return list.map((m) => ({ m, src: sourceOf(s, n, m) })).sort((x, y) => (x.src.kind === 'no' ? 1 : 0) - (y.src.kind === 'no' ? 1 : 0) || y.m.mis - x.m.mis).slice(0, 40);
  }, [role, imp, nrev.value]);
  const budgets = [a.fund, b.defM * 3, b.defM * 12];
  const budget = Math.max(1, budgets[bud]);
  const cmp = pick.length ? compare(s, n, pick, budget, pickReasons) : [];
  const one = pick.length === 1 ? armOf(s, pick[0]) : undefined;
  const chk = one ? orderCheck(s, n, one.id, q) : null;
  const toggle = (k: string) => setPick(pick.includes(k) ? pick.filter((x) => x !== k) : [...pick, k].slice(-3));
  const co = cancel !== null ? a.orders.find((o) => o.id === cancel) : undefined;
  return (
    <div class="ngrid">
      <section class="panel ncol-12"><div class="panel-head"><h2>生産の能力と発注</h2><span class="tiny sub">調達に使える繰越 {money(a.fund)}・毎月 +{money(b.add)}{a.tre ? '・不足は国庫から' : ''}</span></div><div class="panel-body">
        <div class="nstats">{DOMS.map((d) => <Stat k={`${DOM_NAME[d]}の生産能力`} v={`月 ${money(capacity(n, d))}`} sub={`${BLD[FAC_OF[d]]?.name ?? '工場'} ${n.built[FAC_OF[d]] ?? 0}・作れる世代 ${genCap(n, d)}まで`} />)}</div>
        <h3 class="nh3">発注中（{a.orders.length}件）</h3>
        {a.orders.length ? <div class="norders">{[...a.orders].sort((x, y) => x.pri - y.pri).map((o) => { const m = armOf(s, o.m); const unit = m ? unitCost(m) * (o.imp ? IMPORT_MARKUP : 1) : 1; const total = o.kind === 'up' && m ? unitCost(m) * REFIT_COST * o.qty : unit * o.qty; return (
          <div class="norder" data-order={o.id}>
            <div><b>{m?.name ?? o.m}</b><small class="sub">{o.kind === 'up' ? '改修' : o.imp ? `${nmOf(o.imp)}から輸入` : '国内生産'}{o.cont ? '・続けて生産' : ''}{o.repl ? `・${armOf(s, o.repl)?.name ?? ''}を置き換え` : ''}</small></div>
            <div class="norder-p"><Bar v={Math.min(100, (o.prog / Math.max(1, total)) * 100)} tone="pos" label="進み" /><span class="num tiny">{o.kind === 'up' ? `${Math.min(100, (o.prog / Math.max(1, total)) * 100).toFixed(0)}%` : `${o.done}／${o.qty}${m ? ROLES[m.role].unit : ''}`}{o.wait > 0 ? `・準備 あと${o.wait}か月` : ''}</span></div>
            {(o.pause || o.why) && <small class={o.pause ? 'nwait' : 'nng'}>{o.pause ? '停止中' : o.why}</small>}
            <div class="row" style={{ gap: 4 }}>
              <button class="btn sm" onClick={() => act(() => sim!.armPri(o.id, -1), true)} aria-label="優先度を上げる">↑</button>
              <button class="btn sm" onClick={() => act(() => sim!.armPri(o.id, 1), true)} aria-label="優先度を下げる">↓</button>
              <button class="btn sm" onClick={() => act(() => sim!.armPause(o.id))}>{o.pause ? '再開' : '止める'}</button>
              <button class="btn sm danger" onClick={() => setCancel(o.id)}>中止</button>
            </div>
          </div>); })}</div> : <p class="small sub">発注中の装備はありません。</p>}
      </div></section>
      <section class="panel ncol-12"><div class="panel-head"><h2>機種を選ぶ</h2><label class="ncheck small"><input type="checkbox" checked={imp} onChange={() => setImp(!imp)} /> ほかの国の機種（輸入の候補）も見る</label></div><div class="panel-body">
        {guard && <p class="nnote">この国は常備軍を持たない設定のため、警備・救難の装備だけを調達できます。</p>}
        <div class="chips" role="group" aria-label="役割">{ROLE_IDS.filter((r) => !guard || ROLES[r].pw <= 0).map((r) => <button class={cls('chip', role === r && 'on')} aria-pressed={role === r} onClick={() => { setRole(r); setPick([]); }}>{ROLES[r].name}</button>)}</div>
        <p class="tiny sub">{DOM_NAME[ROLES[role].dom]}・{ROLES[role].task}。2〜3機種を選ぶと、同じ予算で比べられます。</p>
        <div class="ntable-wrap"><table class="ntable ncands"><thead><tr><th>比べる</th><th>機種</th><th class="r">任務</th><th class="r">防護</th><th class="r">機動</th><th class="r">稼働</th><th class="r">1{ROLES[role].unit}の費用</th><th>調達の方法</th></tr></thead><tbody>
          {cands.map(({ m, src }) => <tr class={cls(pick.includes(m.id) && 'on', src.kind === 'no' && 'off')}>
            <td><input type="checkbox" checked={pick.includes(m.id)} onChange={() => toggle(m.id)} aria-label={`${m.name}を選ぶ`} /></td>
            <td><a href={href(`arms/book/${m.base ?? m.id}`)}>{m.name}</a><small class="sub">{GEN_NAME[m.gen]}{a.inv[m.id]?.n ? `・保有 ${qty(a.inv[m.id].n)}` : ''}</small></td>
            <td class="r num">{m.mis}</td><td class="r num">{m.prot}</td><td class="r num">{m.mob}</td><td class="r num">{m.avail}</td>
            <td class="r num">{src.kind === 'no' ? '—' : money(unitCost(m) * (src.kind === 'imp' ? IMPORT_MARKUP : 1))}</td>
            <td class="small">{srcText(s, src, nmOf)}</td></tr>)}
          {!cands.length && <tr><td colSpan={8} class="sub">この役割の候補はありません。「ほかの国の機種も見る」で輸入の候補を探せます。</td></tr>}
        </tbody></table></div>
      </div></section>
      {cmp.length > 0 && <section class="panel ncol-12" data-testid="arms-compare"><div class="panel-head"><h2>{cmp.length > 1 ? '同じ予算で比べる' : '発注の見積もり'}</h2>
        <div class="seg sm nseg-wrap" role="group" aria-label="比べる予算">{['いまの繰越', '防衛予算の3か月分', '防衛予算の1年分'].map((t, i) => <button class={bud === i ? 'on' : ''} aria-pressed={bud === i} onClick={() => setBud(i)}>{t}（{money(budgets[i])}）</button>)}</div></div><div class="panel-body">
        <div class="ntable-wrap"><table class="ntable"><thead><tr><th>機種</th><th class="r">この予算で買える数</th><th class="r">12か月で届く数</th><th class="r">配備後の維持費</th><th class="r">いま動かせる割合</th><th class="r">装備の指数の変化（総合／陸／海）</th></tr></thead><tbody>
          {cmp.map((r) => { const m = armOf(s, r.id)!; return <tr><td><b>{r.name}</b><small class="sub">{srcText(s, r.src, nmOf)}・準備 {r.lead}か月</small>{r.reasons.map((x) => <small class="sub">・{x}</small>)}</td>
            <td class="r num">{r.src.kind === 'no' ? '—' : `${r.nBudget.toLocaleString('ja-JP')}${ROLES[m.role].unit}`}</td><td class="r num">{r.src.kind === 'no' ? '—' : r.n12.toLocaleString('ja-JP')}</td><td class="r num">月 {money(r.upkeepM)}</td><td class="r num">{(r.oper * 100).toFixed(0)}%</td>
            <td class="r num">{isCombat(m) ? `+${r.d.gen.toFixed(1)}／+${r.d.land.toFixed(1)}／${coastal(n.id) ? `+${r.d.sea.toFixed(1)}` : '—'}` : '戦力には数えない'}</td></tr>; })}
        </tbody></table></div>
        <p class="tiny sub">指数の変化は、この予算の数をすべて配備したときの実際の計算です（人員と維持費が足りる場合）。数値はゲーム内評価です。</p>
        {one && chk && <div class="norder-new">
          <h3 class="nh3">{one.name}を発注する</h3>
          <label class="nslider"><span>数</span><input type="number" min={1} max={99999} value={q} onInput={(e) => setQ(Math.max(1, Math.floor(Number((e.target as HTMLInputElement).value) || 1)))} aria-label="発注する数" /><span class="nslider-n">{ROLES[one.role].unit}</span></label>
          <label class="ncheck"><input type="checkbox" checked={cont} onChange={() => setCont(!cont)} /> 完了しても同じ数を続けて生産する</label>
          {chk.ok ? <dl class="nkv">
            <div><dt>費用の合計</dt><dd class="num">{money(chk.total)}<small class="sub">（繰越 {money(a.fund)}{chk.total > a.fund ? '。足りない分は毎月の枠で少しずつ進みます' : ''}）</small></dd></div>
            <div><dt>生産の準備</dt><dd class="num">{chk.lead}か月</dd></div>
            <div><dt>配備後の維持費</dt><dd class="num">月 +{money(chk.upkeepM)}</dd></div>
            <div><dt>動かす人員</dt><dd class="num">{people(ROLES[one.role].crew * q)}（残り {people(Math.max(0, crewFree(s, n, one.dom)))}）</dd></div>
          </dl> : <p class="nng small">✕ {chk.why}</p>}
          <button class="btn gold" disabled={!chk.ok} onClick={() => act(() => sim!.armOrder(one.id, q, { cont }))}>発注する</button>
        </div>}
        {cmp.length > 1 && <p class="small sub">発注するには、1機種だけを選んでください。</p>}
      </div></section>}
      {co && <NModal title="発注の中止" onClose={() => setCancel(null)} foot={<><button class="btn" data-safe onClick={() => setCancel(null)}>やめる</button><button class="btn danger" onClick={() => { act(() => sim!.armCancel(co.id)); setCancel(null); }}>中止する</button></>}>
        <p>{armOf(s, co.m)?.name}の{co.kind === 'up' ? '改修' : '発注'}を中止します。</p>
        <p class="small">完成した分（{co.done}）は残ります。作りかけの分の費用 {money(cancelLoss(s, co))} は戻りません。</p>
      </NModal>}
    </div>
  );
}

// ───── 研究・設計
function Tech() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), a = n.arm!;
  const running = Object.entries(n.res).filter(([, v]) => v < 1);
  const mil = RESEARCH.filter((r) => r.mil);
  const bases = Object.keys(a.inv).map((k) => ARM[k]).filter((m): m is ArmModel => !!m && !m.generic && isCombat(m)).sort((x, y) => x.name.localeCompare(y.name, 'ja'));
  const [base, setBase] = useState(bases[0]?.id ?? '');
  const [mods, setMods] = useState<string[]>([]);
  const [name, setName] = useState('');
  const chk = base ? sim!.designCheck(base, mods) : null;
  const des = Object.values(s.des ?? {}).filter((d) => d.by === n.id);
  return (
    <div class="ngrid">
      <section class="panel ncol-6"><div class="panel-head"><h2>軍事研究</h2><span class="tiny sub">研究は同時に2つまで（民生と共通。進行中 {running.length}）</span></div><div class="panel-body nlist">
        <div class="nstats">{DOMS.map((d) => <Stat k={DOM_NAME[d]} v={`第${genCap(n, d)}世代まで`} sub="国内で作れる上限" />)}</div>
        {mil.map((r) => { const v = n.res[r.id], done = (v ?? 0) >= 1, lock = !!r.need && !((n.res[r.need] ?? 0) >= 1); return (
          <div class={`nitem ${done ? 'done' : ''}`}>
            <div class="nitem-h"><b>{r.name}</b><span class="tiny sub">{r.months}か月（研究予算で前後）</span></div>
            <small>{r.note}</small>
            {v !== undefined && !done && <Bar v={v * 100} tone="pos" label={`${r.name}の進み`} />}
            <div class="nitem-f">{done ? <span class="nok">✓ 完了</span> : v !== undefined ? <span class="nwait">… 研究中 {(v * 100).toFixed(0)}%</span> : lock ? <span class="sub tiny">🔒 先に「{RES[r.need!].name}」</span> : <button class="btn sm" disabled={running.length >= 2} onClick={() => act(() => sim!.startResearch(r.id))}>{running.length >= 2 ? '枠がありません' : '研究を始める'}</button>}</div>
          </div>); })}
        <p class="tiny sub">内政をおまかせにしていても、研究の枠の1つは軍事研究のために空けてあります。民生の研究は <a href={href('build')}>内政 → 技術・建設</a> から。</p>
      </div></section>
      <section class="panel ncol-6"><div class="panel-head"><h2>独自設計</h2><span class="tiny sub">保有している機種を基本型に、方針を選んで試作する</span></div><div class="panel-body">
        {des.length > 0 && <div class="nlist" style={{ marginBottom: 10 }}>{des.map((d) => { const m = armOf(s, d.id); return <div class="nitem"><div class="nitem-h"><b>{d.name}</b><span class="tiny sub">{ARM[d.base]?.name}のゲーム独自改良型</span></div><small>{d.mods.map((k) => DESIGN_MODS[k]?.name).join('・')}{m && `・任務 ${m.mis}・防護 ${m.prot}・機動 ${m.mob}・稼働 ${m.avail}`}</small><div class="nitem-f">{d.st === 'ready' ? <><span class="nok">✓ 生産できます</span><a class="btn sm" href={href(`arms/buy/${d.id}`)}>発注する</a></> : <span class="nwait">… {d.st === 'proto' ? '試作中' : '評価中'}（あと{d.left}か月）</span>}</div></div>; })}</div>}
        {bases.length ? <>
          <label class="nfield"><span>基本型</span><select value={base} onChange={(e) => setBase((e.target as HTMLSelectElement).value)} aria-label="基本型">{bases.map((m) => <option value={m.id}>{m.name}（{ROLES[m.role].name}）</option>)}</select></label>
          <div class="nmods" role="group" aria-label="設計の方針（2つまで）">{Object.entries(DESIGN_MODS).map(([k, d]) => <label class="ncheck"><input type="checkbox" checked={mods.includes(k)} disabled={!mods.includes(k) && mods.length >= 2} onChange={() => setMods(mods.includes(k) ? mods.filter((x) => x !== k) : [...mods, k])} /> <b>{d.name}</b><small class="sub">　{d.note}</small></label>)}</div>
          <label class="nfield"><span>名称</span><input type="text" value={name} maxLength={24} placeholder="例：24式改" onInput={(e) => setName((e.target as HTMLInputElement).value)} aria-label="設計の名称" /></label>
          {chk && (chk.ok ? <p class="small">試作の費用 <b class="num">{money(chk.cost)}</b>・試作と評価で <b class="num">{chk.months}か月</b>。完成すると別の機種として生産できます（元の機種と在庫は変わりません）。</p> : <p class="small nng">✕ {chk.why}</p>)}
          <button class="btn gold sm" disabled={!chk?.ok || !name.trim()} onClick={() => { const r = act(() => sim!.design(base, name, mods)); if (r.ok) { setName(''); setMods([]); } }}>試作を始める</button>
        </> : <p class="small sub">基本型にできる機種（型式のある戦闘用の装備）を保有していません。</p>}
        <p class="tiny sub">独自設計はゲームの中だけの改良型で、実在の機種の性能を示すものではありません。</p>
      </div></section>
    </div>
  );
}

// ───── 図鑑（519モデル・194か国の収録候補）。ほかの国の保有数は出さない
const ST_NAME: Record<string, string> = { dep: '保有中（配備）', res: '備蓄（予備だけ）', proto: '試作中', dom: '国内で生産できる', need: '研究が必要', imp: '輸入の候補', gone: '退役・損耗', no: '調達できない' };
function statusOf(m: ArmModel): { k: string; why?: string } {
  const s = sim!.s, n = N(s, s.player), h = n.arm?.inv[m.id];
  if (h && h.dep > 0) return { k: 'dep' };
  if (h && h.n > 0) return { k: 'res' };
  const src = sourceOf(s, n, m);
  if (src.kind === 'dom') return { k: 'dom' };
  if (src.kind === 'imp') return { k: 'imp', why: `${nmOf(src.from)}から` };
  if (n.arm?.lost[m.id]) return { k: 'gone', why: src.why };
  if (NATION_ARMS[n.id]?.all.includes(m.id) && m.gen > genCap(n, m.dom)) return { k: 'need', why: src.why };
  return { k: 'no', why: src.why };
}
function Book({ id }: { id?: string }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<RoleId | ''>('');
  const [iso, setIso] = useState('');
  const [limit, setLimit] = useState(40);
  const sel = id ? ARM[id] : undefined;
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    const set = iso ? new Set(NATION_ARMS[iso]?.all ?? []) : null;
    return ARM_MODELS.filter((m) => (!role || m.role === role) && (!set || set.has(m.id)) && (!k || m.name.toLowerCase().includes(k)));
  }, [q, role, iso]);
  const na = iso ? NATION_ARMS[iso] : undefined;
  return (
    <div class="ngrid">
      <section class="panel ncol-7"><div class="panel-head"><h2>兵器の図鑑</h2><span class="tiny sub">{ARM_MODELS.length}モデル・{Object.keys(NATION_ARMS).length}か国</span></div><div class="panel-body">
        <div class="nfilter nbook-f">
          <input type="search" value={q} placeholder="名称で探す" aria-label="名称で探す" onInput={(e) => { setQ((e.target as HTMLInputElement).value); setLimit(40); }} />
          <select value={role} aria-label="役割" onChange={(e) => { setRole((e.target as HTMLSelectElement).value as RoleId | ''); setLimit(40); }}><option value="">すべての役割</option>{ROLE_IDS.map((r) => <option value={r}>{DOM_NAME[ROLES[r].dom]}：{ROLES[r].name}</option>)}</select>
          <select value={iso} aria-label="国で絞る" onChange={(e) => { setIso((e.target as HTMLSelectElement).value); setLimit(40); }}><option value="">すべての国</option><option value={n.id}>自国（{n.name}）</option>{NATIONS.map((d) => <option value={d.id}>{d.name}</option>)}</select>
        </div>
        {na && <div class="nbook-nat">
          <p class="small"><Flag n={N(s, iso)} size={14} /> <b>{NDEF[iso].name}</b>の収録候補{na.guard && <span class="ntag">警備中心（常備軍なし）</span>}<span class="ntag tiny">ゲーム設定</span></p>
          <dl class="nkv">{na.cols.map((c, i) => <div><dt>{ARM_COL_NAME[i]}</dt><dd>{c.length ? c.map((k) => <a class="nbook-l" href={href(`arms/book/${k}`)}>{ARM[k]?.name}</a>) : '—'}</dd></div>)}</dl>
          <p class="tiny sub">この一覧はゲームの収録候補です。現実の保有・配備を示すものではなく、数量は表示しません。</p>
        </div>}
        <p class="tiny sub">{list.length}件</p>
        <ul class="nbook-list">{list.slice(0, limit).map((m) => { const st = statusOf(m); return <li class={cls(sel?.id === m.id && 'on')}><a href={href(`arms/book/${m.id}`)}><b>{m.name}</b><small class="sub">{DOM_NAME[m.dom]}・{ROLES[m.role].name}・{GEN_NAME[m.gen]}・収録 {ARM_USERS[m.id]?.length ?? 0}か国</small></a><span class={`ntag tiny st-${st.k}`}>{ST_NAME[st.k]}</span></li>; })}</ul>
        {list.length > limit && <button class="btn sm" onClick={() => setLimit(limit + 60)}>さらに表示（残り {list.length - limit}）</button>}
        {!list.length && <p class="small sub">当てはまる機種はありません。</p>}
      </div></section>
      <section class="panel ncol-5 nbook-d"><div class="panel-head"><h2>{sel ? sel.name : '機種の詳細'}</h2></div><div class="panel-body">
        {sel ? <BookDetail m={sel} /> : <p class="small sub">一覧から機種を選ぶと、性能（ゲーム内評価）・調達の方法・収録している国が出ます。</p>}
      </div></section>
    </div>
  );
}
function BookDetail({ m }: { m: ArmModel }) {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), st = statusOf(m), role = ROLES[m.role], users = ARM_USERS[m.id] ?? [], h = n.arm?.inv[m.id];
  const src = sourceOf(s, n, m);
  return (
    <>
      <p class="small">{DOM_NAME[m.dom]}・{role.name}（{role.task}）・{GEN_NAME[m.gen]}{m.generic && '・一般的な装備（特定の型式ではありません）'}</p>
      <p><span class={`ntag st-${st.k}`}>{ST_NAME[st.k]}</span>{st.why && <small class="sub">　{st.why}</small>}　<span class="ntag tiny">ゲーム設定</span></p>
      <ModelStats m={m} />
      <dl class="nkv">
        <div><dt>1{role.unit}の調達費</dt><dd class="num">{money(unitCost(m))}{src.kind === 'imp' && `（輸入 ${money(unitCost(m) * IMPORT_MARKUP)}）`}</dd></div>
        <div><dt>1{role.unit}の維持費</dt><dd class="num">年 {money(unitUpkeep(m))}</dd></div>
        <div><dt>生産の準備</dt><dd class="num">{leadMonths(m)}か月</dd></div>
        <div><dt>動かす人員</dt><dd class="num">{role.crew.toLocaleString('ja-JP')}人／{role.unit}</dd></div>
        <div><dt>改修の余地</dt><dd class="num">{upgradeRoom(m)}段階</dd></div>
        {h && <div><dt>自国の保有</dt><dd class="num">{qty(h.n)}{role.unit}（配備 {qty(h.dep)}）</dd></div>}
      </dl>
      <ul class="nbul small">{pickReasons(m).map((x) => <li>{x}</li>)}</ul>
      <div class="row wrap" style={{ gap: 8 }}>{h ? <a class="btn sm" href={href(`arms/own/${m.id}`)}>保有・編成で見る</a> : null}{src.kind !== 'no' && <a class="btn sm gold" href={href(`arms/buy/${m.id}`)}>比べて発注する</a>}</div>
      <h3 class="nh3">収録している国（{users.length}）</h3>
      {users.length ? <div class="nbook-users">{users.map((u) => <span><Flag n={N(s, u)} size={12} /> {NDEF[u]?.name}</span>)}</div> : <p class="small sub">{m.generic ? '国を問わず使える一般的な装備です。' : '収録している国はありません。'}</p>}
      <p class="tiny sub">数値はゲーム内評価です（実測の性能・実際の価格・現実の優劣ではありません）。収録している国はゲームの収録候補で、現実の保有は確認していません。</p>
    </>
  );
}
