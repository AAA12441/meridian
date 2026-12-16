// ライバルの人物の画面（v31）：プロフィール・資産（推定）・保有・事業・不動産・比較・人間関係・交流
// 親しくなるほど（rel.intel：0 公開情報だけ → 1 面識 → 2 親しい → 3 親友）多くのことが分かる。数字は「公表」と「推定」を書き分ける
import { useState } from 'preact/hooks';
import { ArrowLeft, Lock, MessageCircle } from 'lucide-preact';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, dayLabel } from '../../format';
import { Donut, Empty, Modal } from '../../components/common';
import { SeriesChart } from '../../components/charts';
import { SECTOR_MAP } from '../../../engine/data';
import { ABIL_NAME, FACTOR_NAME, type Abil, type ChKind, type Factor, type Rival } from '../../../engine/rivals/types';
import { ACTS, blockReason, dinnerCost, peaceCost, type ActId } from '../../../engine/rivals/interaction';
import { relLabel, rrLabel } from '../../../engine/rivals/relationship';
import { regionName, typeName } from '../../../engine/rivals/estate';
import { bizEquity } from '../../../engine/rivals/accounting';
import { CH_DAYS, CH_KINDS } from '../../../engine/rivals/challenge';
import type { SectorId } from '../../../engine/types';
import { RivalAvatar } from '../../components/rivals/RivalAvatar';
import { Flag, Kpi, Meter, RelBadge, ST_NAME, StTag, TIER_NAME, WatchBtn, man, pctS, styleName } from './ui';

const INTEL = ['公開情報だけ', '面識あり', '親しい', '親友'];
const secName = (s: SectorId) => SECTOR_MAP[s]?.name ?? s;

export function RivalPage({ id }: { id: string }) {
  rev.value;
  const rv = game.rivals;
  const r = rv.rival(id);
  if (!r) return <div class="stack rv"><a class="btn" href={hrefOf('/rivals')}><ArrowLeft size={14} />ランキングへ</a><Empty>人物が見つかりません</Empty></div>;
  const iv = r.rel.intel;
  return (
    <div class="stack rv">
      <Head r={r} />
      <Assets r={r} />
      <Compare r={r} />
      <Relation r={r} />
      <Actions r={r} />
      <Holdings r={r} iv={iv} />
      <Abilities r={r} iv={iv} />
      <Timeline r={r} />
    </div>
  );
}

function Head({ r }: { r: Rival }) {
  const iv = r.rel.intel;
  const rv = game.rivals;
  const heir = r.heir ? rv.rival(r.heir) : undefined, from = r.from ? rv.rival(r.from) : undefined;
  return (
    <section class="panel rv-head">
      <div class="rv-head-top">
        <RivalAvatar r={r} size={84} />
        <div class="rv-head-main">
          <h1 class="rv-name">{r.nm} <Flag nat={r.nat} /></h1>
          <span class="small sub">{r.age}歳・{r.job}</span>
          <span class="small">{r.title}</span>
          <div class="rv-row-tags"><RelBadge r={r} /><StTag r={r} /><span class="tag">{TIER_NAME[r.tier]}</span><span class="tag">{styleName(r)}</span>{r.rel.tags.includes('mentor') && <span class="tag pos">師</span>}{r.rel.tags.includes('pupil') && <span class="tag pos">弟子</span>}</div>
        </div>
        <WatchBtn r={r} />
      </div>
      <p class="small rv-desc">{r.prof}</p>
      <p class="tiny sub rv-desc">{r.bio}</p>
      <div class="rv-facts">
        <span class="tiny sub">性格</span><span class="small">{r.pers.join('・')}</span>
        <span class="tiny sub">得意な分野</span><span class="small">{r.fav.map(secName).join('・')}</span>
        <span class="tiny sub">目標</span><span class="small">{iv >= 2 ? r.goal : <Locked n={2} />}</span>
        <span class="tiny sub">弱点</span><span class="small">{iv >= 3 ? r.weak : <Locked n={3} />}</span>
        <span class="tiny sub">現在の状況</span><span class="small">{r.st === 'active' ? r.now : `${ST_NAME[r.st]}${r.out ? `（${r.out.why}）` : ''}`}</span>
        {from && <><span class="tiny sub">先代</span><a class="small" href={hrefOf(`/rivals/p/${from.id}`)}>{from.nm}</a></>}
        {heir && <><span class="tiny sub">後継者</span><a class="small" href={hrefOf(`/rivals/p/${heir.id}`)}>{heir.nm}</a></>}
        <span class="tiny sub">分かること</span><span class="small">{INTEL[r.rel.intel]}</span>
      </div>
    </section>
  );
}
function Locked({ n }: { n: number }) { return <span class="tiny sub rv-locked"><Lock size={12} aria-hidden="true" />{INTEL[n]}になると分かります</span>; }

function Assets({ r }: { r: Rival }) {
  const rv = game.rivals;
  const sh = rv.sheetOf(r);
  const slices = [
    { label: '現金・預金', value: sh.cash + sh.dep, color: '#7a8aa0' }, { label: '株式・投信', value: sh.st + sh.fd, color: '#3b82f6' }, { label: '債券', value: sh.bd, color: '#2fae7a' },
    { label: '不動産', value: sh.es, color: '#e0703c' }, { label: '事業', value: sh.bz + sh.pf, color: '#9b59d0' }, { label: 'ベンチャー', value: sh.vc, color: '#d94f6b' }, { label: '貸付など', value: sh.ot, color: '#d4a72c' },
  ];
  return (
    <section class="panel">
      <div class="panel-head"><h2>資産（推定）</h2><span class="tiny sub">公開情報からの推定。順位 {r.rank ? `${r.rank}位` : '対象外'}</span></div>
      <div class="panel-body stack">
        <div class="rv-kpis">
          <Kpi label="純資産" value={man(r.nw)} sub={`総資産 ${man(sh.gross)}・負債 ${man(sh.debt)}`} />
          <Kpi label="前月比" value={pctS(r.mchg)} tone={r.mchg >= 0 ? 'up' : 'down'} sub="入金を除く運用の成績" />
          <Kpi label="直近1年の運用成績" value={pctS(r.ret)} tone={r.ret >= 0 ? 'up' : 'down'} sub="給与・入金を除く" />
          <Kpi label="過去最高" value={man(r.peak)} sub={`${dayLabel(r.peakD)}・最大下落 ${(r.mdd * 100).toFixed(0)}%`} />
        </div>
        <div class="rv-mix">
          <Donut slices={slices} size={132} center={<span class="tiny sub">構成</span>} />
          <ul class="rv-mix-list">{slices.filter((x) => x.value > 0).map((x) => <li><i style={{ background: x.color }} /><span class="small">{x.label}</span><b class="num small">{man(x.value)}</b></li>)}</ul>
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>累計：配当 {man(r.div)}・家賃 {man(r.rent)}・事業からの配当 {man(r.bizI)}・給与 {man(r.salI)}・確定した売買損益 {man(r.real)}・破産 {r.bk}回</p>
      </div>
    </section>
  );
}

function Compare({ r }: { r: Rival }) {
  const me = game.rivals.st.me;
  const ser = (h: [number, number, number][], hy: [number, number, number][]) => [...hy, ...h].map((p) => ({ d: p[0], v: p[1] }));
  const a = ser(me.h, me.hy), b = ser(r.h, r.hy);
  const nw = game.totalAssets();
  return (
    <section class="panel">
      <div class="panel-head"><h2>あなたとの比較</h2></div>
      <div class="panel-body stack">
        <div class="rv-kpis">
          <Kpi label="純資産の差" value={man(nw - r.nw)} tone={nw >= r.nw ? 'up' : 'down'} sub={nw >= r.nw ? 'あなたが多い' : '相手が多い'} />
          <Kpi label="1年の運用成績" value={`${pctS(me.ret)} / ${pctS(r.ret)}`} sub="あなた / 相手" />
        </div>
        {a.length >= 2 || b.length >= 2 ? <SeriesChart series={[{ name: 'あなた', color: '#c9a227', data: a }, { name: r.nm, color: '#3b82f6', data: b }]} height={200} fmt={man} /> : <Empty>1か月たつと推移を比べられます</Empty>}
      </div>
    </section>
  );
}

function Relation({ r }: { r: Rival }) {
  const rv = game.rivals;
  const x = r.rel;
  const others = Object.entries(r.rr).map(([id, v]) => ({ o: rv.rival(id), v })).filter((y) => y.o && (Math.abs(y.v.like) >= 15 || y.v.comp >= 35)).sort((p, q) => Math.abs(q.v.like) + q.v.comp - Math.abs(p.v.like) - p.v.comp).slice(0, 8);
  const mem = r.mem.filter((m) => /あなた/.test(m.t));
  return (
    <section class="panel">
      <div class="panel-head"><h2>あなたとの関係：{relLabel(x)}</h2><span class="tiny sub">交流 {x.n}回{x.last >= 0 ? `・最後 ${dayLabel(x.last)}` : ''}</span></div>
      <div class="panel-body stack">
        <div class="rv-meters">
          <Meter label="好感度" v={x.like} min={-100} max={100} tone={x.like >= 0 ? 'pos' : 'neg'} />
          <Meter label="信頼度" v={x.trust} tone="pos" />
          <Meter label="競争意識" v={x.comp} />
          <Meter label="警戒度" v={x.wary} tone="neg" />
          <Meter label="恩義" v={x.owe} tone="pos" />
        </div>
        <p class="tiny sub" style={{ margin: 0 }}>取引 {x.deals}回・協力 {x.coop}回・対立 {x.fights}回</p>
        {x.log.length > 0 && <ul class="rv-log">{x.log.slice(0, 8).map((l) => <li class={l.v > 0 ? 'pos' : l.v < 0 ? 'neg' : ''}><span class="tiny sub">{dayLabel(l.d)}</span><span class="small">{l.t}</span></li>)}</ul>}
        {mem.length > 0 && (r.rel.intel >= 2 ? <div class="stack" style={{ gap: 4 }}><span class="tiny sub">相手が覚えていること</span><ul class="rv-log">{mem.slice(0, 6).map((m) => <li class={m.v > 0 ? 'pos' : m.v < 0 ? 'neg' : ''}><span class="tiny sub">{dayLabel(m.d)}</span><span class="small">{m.t}</span></li>)}</ul></div> : <Locked n={2} />)}
        {others.length > 0 && <div class="stack" style={{ gap: 4 }}><span class="tiny sub">ほかのライバルとの関係</span><ul class="rv-pairs">{others.map(({ o, v }) => <li><a href={hrefOf(`/rivals/p/${o!.id}`)}><RivalAvatar r={o} size={26} /><span class="ellipsis small">{o!.nm}</span></a><span class={cls('tag', v.like <= -30 ? 'neg' : v.like >= 20 ? 'pos' : '')}>{rrLabel(v)}</span></li>)}</ul></div>}
      </div>
    </section>
  );
}

// ================= 交流 =================
function Actions({ r }: { r: Rival }) {
  const rv = game.rivals;
  const [open, setOpen] = useState<ActId | null>(null);
  const [line, setLine] = useState<{ t: string; l?: string; tone: string } | null>(null);
  const done = (x: { ok: boolean; text: string; line?: string; tone: string }) => { setLine({ t: x.text, l: x.line, tone: x.tone }); toast(x.text, x.ok ? (x.tone === 'pos' ? 'gold' : 'neu') : 'neg'); setOpen(null); };
  const run = (a: ActId) => {
    if (['joint', 'offerInvest', 'loanReq', 'aid', 'buyout', 'duel'].includes(a)) { setOpen(a); return; }
    done(rv.act(r.id, a));
  };
  const cost = (a: ActId) => (a === 'dinner' ? `費用 ${man(dinnerCost(r))}` : a === 'peace' ? `費用 ${man(peaceCost(r))}` : '');
  return (
    <section class="panel">
      <div class="panel-head"><h2>交流する</h2><span class="tiny sub">結果は相手の性格・関係・状況しだい（必ず成功するわけではありません）</span></div>
      <div class="panel-body stack">
        {line && <div class={cls('rv-say', line.tone)} role="status"><MessageCircle size={16} aria-hidden="true" /><div><span class="small">{line.t}</span>{line.l && <span class="small rv-quote">{r.nm}「{line.l}」</span>}</div></div>}
        <div class="rv-acts">{ACTS.map((a) => {
          const why = blockReason(rv, r, a.id);
          return (
            <button class="rv-act" disabled={!!why} onClick={() => run(a.id)} aria-describedby={`rv-act-${a.id}`}>
              <b class="small">{a.label}</b>
              <span id={`rv-act-${a.id}`} class="tiny sub">{why ?? (cost(a.id) || a.desc)}</span>
            </button>
          );
        })}</div>
      </div>
      {open && <ActModal r={r} a={open} onClose={() => setOpen(null)} onDone={done} />}
    </section>
  );
}

function ActModal({ r, a, onClose, onDone }: { r: Rival; a: ActId; onClose: () => void; onDone: (x: { ok: boolean; text: string; line?: string; tone: string }) => void }) {
  const rv = game.rivals;
  const def = ACTS.find((x) => x.id === a)!;
  const biz = r.biz.filter((b) => b.st !== 'closed' && b.own > 0);
  const [amt, setAmt] = useState(a === 'loanReq' || a === 'aid' ? 1_000_000 : 3_000_000);
  const [sec, setSec] = useState<SectorId>(r.fav[0]);
  const [bid, setBid] = useState(biz[0]?.id ?? '');
  const [kind, setKind] = useState<'gift' | 'loan'>('loan');
  const [ck, setCk] = useState<ChKind>('ret');
  const [days, setDays] = useState(60);
  const b = biz.find((x) => x.id === bid);
  const fair = b ? Math.max(0, bizEquity(rv.view(), b) * b.own) : 0;
  const [price, setPrice] = useState(Math.round(fair * 1.2 / 1e4) * 1e4);
  const cash = game.s.cash;
  const amtInput = (label: string) => (
    <label class="rv-field"><span class="tiny sub">{label}（現金 {man(cash)}）</span>
      <input class="input num" type="number" inputMode="numeric" min={100000} step={100000} value={amt} onInput={(e) => setAmt(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)))} />
      <span class="tiny sub">{man(amt)}</span>
    </label>
  );
  const go = () => {
    if (a === 'duel') { onDone(rv.challenge(r.id, ck, days)); return; }
    onDone(rv.act(r.id, a, { amt, sec, bizId: bid, kind, price }));
  };
  const SECS: SectorId[] = ['ai', 'semi', 'telecom', 'consumer', 'food', 'finance', 'realestate', 'industrial', 'pharma', 'logistics', 'energy', 'robotics', 'cyber', 'space', 'biotech'];
  return (
    <Modal title={`${r.nm}に${def.label.replace('する', '').replace('を申し込む', '')}`} onClose={onClose}>
      <div class="stack">
        <p class="small sub" style={{ margin: 0 }}>{def.desc}</p>
        {a === 'joint' && <>{amtInput('あなたの出資額')}<label class="rv-field"><span class="tiny sub">事業の分野</span><select class="input" value={sec} onChange={(e) => setSec((e.target as HTMLSelectElement).value as SectorId)}>{SECS.map((s) => <option value={s}>{secName(s)}{r.fav.includes(s) ? '（相手の得意分野）' : ''}</option>)}</select></label><p class="tiny sub" style={{ margin: 0 }}>相手も出資します（同じくらいの額）。出資金は事業の資金になり、持分に応じて配当を受けます。失敗すると失います</p></>}
        {a === 'offerInvest' && <><label class="rv-field"><span class="tiny sub">出資先</span><select class="input" value={bid} onChange={(e) => setBid((e.target as HTMLSelectElement).value)}>{biz.map((x) => <option value={x.id}>{x.nm}（売上 年{man(x.rev)}）</option>)}</select></label>{amtInput('出資額')}<p class="tiny sub" style={{ margin: 0 }}>会社の推定の株主価値 {man(b ? bizEquity(rv.view(), b) : 0)}。新株を引き受けて持分を持ちます</p></>}
        {a === 'loanReq' && <>{amtInput('借りたい額')}<p class="tiny sub" style={{ margin: 0 }}>金利は相手との関係と金利の水準で決まります（24回で返済）。返済が滞ると信頼を失います</p></>}
        {a === 'aid' && <>{amtInput('金額')}<div class="seg" role="radiogroup" aria-label="援助の方法">{([['loan', '貸す（年2%・36回で返済）'], ['gift', '贈る（返済なし）']] as const).map(([k, l]) => <button role="radio" aria-checked={kind === k} class={cls(kind === k && 'on')} onClick={() => setKind(k)}>{l}</button>)}</div></>}
        {a === 'buyout' && <><label class="rv-field"><span class="tiny sub">買収する会社</span><select class="input" value={bid} onChange={(e) => { setBid((e.target as HTMLSelectElement).value); const nb = biz.find((x) => x.id === (e.target as HTMLSelectElement).value); if (nb) setPrice(Math.round(Math.max(0, bizEquity(rv.view(), nb) * nb.own) * 1.2 / 1e4) * 1e4); }}>{biz.map((x) => <option value={x.id}>{x.nm}（{r.nm}の持分 {(x.own * 100).toFixed(0)}%）</option>)}</select></label>
          <label class="rv-field"><span class="tiny sub">提示する価格（現金 {man(cash)}）</span><input class="input num" type="number" inputMode="numeric" min={0} step={100000} value={price} onInput={(e) => setPrice(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)))} /><span class="tiny sub">{man(price)}・推定の評価 {man(fair)}（{fair > 0 ? `${Math.round(price / fair * 100)}%` : '—'}）</span></label>
          <p class="tiny sub" style={{ margin: 0 }}>評価より高いほど、相手が困っているほど応じやすくなります。成立すると相手の持分をすべて買い取ります</p></>}
        {a === 'duel' && <><label class="rv-field"><span class="tiny sub">勝負の内容</span><select class="input" value={ck} onChange={(e) => setCk((e.target as HTMLSelectElement).value as ChKind)}>{CH_KINDS.map((k) => <option value={k.k}>{k.name}</option>)}</select><span class="tiny sub">{CH_KINDS.find((k) => k.k === ck)?.desc}</span></label>
          <label class="rv-field"><span class="tiny sub">期間</span><select class="input" value={days} onChange={(e) => setDays(Number((e.target as HTMLSelectElement).value))}>{CH_DAYS.map((d) => <option value={d.d}>{d.name}</option>)}</select></label>
          <p class="tiny sub" style={{ margin: 0 }}>賞品はお金ではなく、称号・名声・人脈です。借入で増やした分は成績に入りません</p></>}
        <div class="rv-modal-btns"><button class="btn" onClick={onClose}>やめる</button><button class="btn buy" disabled={(a !== 'duel' && a !== 'buyout' && amt <= 0) || ((a === 'offerInvest' || a === 'buyout') && !b)} onClick={go}>申し込む</button></div>
      </div>
    </Modal>
  );
}

// ================= 保有・事業・不動産 =================
function Holdings({ r, iv }: { r: Rival; iv: number }) {
  const g = game;
  const v = g.rivals.view();
  const pos = r.pos.map((p) => { const c = g.company(p.cid); return { p, c, val: c ? p.q * c.price * g.fxOf(c) : 0 }; }).filter((x) => x.c).sort((a, b) => b.val - a.val);
  const bySec = new Map<string, number>();
  for (const x of pos) bySec.set(x.c!.sector, (bySec.get(x.c!.sector) ?? 0) + x.val);
  const biz = r.biz.filter((b) => b.st !== 'closed');
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>株式</h2><span class="tiny sub">{iv >= 2 ? `保有 ${pos.length}銘柄` : '業種別（推定）'}</span></div>
        <div class="panel-body stack">
          {iv >= 2 ? (
            <table class="rv-table"><thead><tr><th>銘柄</th><th class="r">評価額</th><th class="r">損益</th></tr></thead>
              <tbody>{pos.slice(0, 12).map((x) => { const pl = x.val / Math.max(1, x.p.cost) - 1; return <tr><td class="ellipsis"><a href={hrefOf(`/stock/${x.c!.id}`)}>{x.c!.name}</a></td><td class="r num">{man(x.val)}</td><td class={cls('r num', pl >= 0 ? 'up' : 'down')}>{pctS(pl)}</td></tr>; })}</tbody></table>
          ) : (
            <ul class="rv-mix-list">{[...bySec.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s, val]) => <li><span class="small">{secName(s as SectorId)}</span><b class="num small">{man(val)}</b></li>)}</ul>
          )}
          {!pos.length && <Empty>株式は持っていません</Empty>}
          {iv < 2 && pos.length > 0 && <Locked n={2} />}
          {r.fund.length > 0 && <p class="tiny sub" style={{ margin: 0 }}>投資信託：{r.fund.map((f) => `${f.k === 'jp' ? '国内株' : '世界株'}の指数 ${man(f.u * (f.k === 'jp' ? v.idxJp : v.idxWd))}`).join('・')}</p>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>事業</h2><span class="tiny sub">{biz.length}社</span></div>
        <div class="rv-list panel-body">
          {biz.map((b) => (
            <div class="rv-row">
              <div class="rv-row-main">
                <div class="rv-row-top"><b class="ellipsis small">{b.nm}</b>{b.st === 'listed' && <span class="tag gold">上場</span>}{b.kind === 'jv' && <span class="tag">共同事業</span>}{b.pOwn > 0 && <span class="tag pos">あなたの持分 {(b.pOwn * 100).toFixed(1)}%</span>}{b.ally && <span class="tag pos">提携中</span>}</div>
                <span class="tiny sub">{secName(b.sec)}・売上 年{man(b.rev)}・利益率 {(b.mg * 100).toFixed(1)}%・従業員 約{b.emp}人</span>
              </div>
              <div class="rv-row-right"><b class="num small">{man(Math.max(0, bizEquity(v, b)) * b.own)}</b><span class="tiny sub">持分 {(b.own * 100).toFixed(0)}%</span></div>
            </div>
          ))}
          {!biz.length && <Empty>事業は持っていません</Empty>}
        </div>
      </section>
      {r.prop.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>不動産</h2><span class="tiny sub">{r.prop.length}件</span></div>
          <div class="rv-list panel-body">
            {iv >= 1 ? r.prop.map((p) => <div class="rv-row"><div class="rv-row-main"><b class="small ellipsis">{p.nm}</b><span class="tiny sub">{regionName(p.reg)}・{typeName(p.type)}・入居率 {Math.round(p.occ * 100)}%・表面利回り {(p.gy * 100).toFixed(1)}%</span></div><div class="rv-row-right"><b class="num small">{man(p.val)}</b><span class="tiny sub">取得 {man(p.price)}</span></div></div>)
              : <p class="small sub" style={{ margin: 0 }}>{r.prop.length}件の物件を持っています（地域 {[...new Set(r.prop.map((p) => regionName(p.reg)))].join('・')}）。<Locked n={1} /></p>}
          </div>
        </section>
      )}
    </>
  );
}

function Abilities({ r, iv }: { r: Rival; iv: number }) {
  const lv = (x: number) => (x >= 75 ? '高い' : x >= 50 ? 'ふつう' : '低い');
  const top = (Object.keys(r.w) as Factor[]).sort((a, b) => (r.w[b] ?? 0) - (r.w[a] ?? 0)).slice(0, 3);
  return (
    <section class="panel">
      <div class="panel-head"><h2>能力と投資の方針</h2><span class="tiny sub">{iv >= 3 ? '本人から聞いた内容' : iv >= 2 ? 'おおよその評価' : '公開情報からの評判'}</span></div>
      <div class="panel-body stack">
        <p class="small" style={{ margin: 0 }}>投資スタイル：{styleName(r)}{iv >= 1 && <>・重視：{top.map((k) => FACTOR_NAME[k]).join('・')}</>}</p>
        {iv >= 2 ? (
          <div class="rv-abil">{(Object.keys(ABIL_NAME) as (keyof Abil)[]).map((k) => iv >= 3 ? <Meter label={ABIL_NAME[k]} v={r.ab[k]} /> : <div class="rv-abil-row"><span class="tiny sub">{ABIL_NAME[k]}</span><b class="small">{lv(r.ab[k])}</b></div>)}</div>
        ) : <Locked n={2} />}
        {iv >= 3 && <p class="tiny sub" style={{ margin: 0 }}>損切りの目安 {Math.round(r.pr.stop * 100)}%・利益確定 +{Math.round(r.pr.take * 100)}%・1銘柄の上限 資産の{Math.round(r.pr.maxPos * 100)}%・現金比率 {Math.round(r.pr.cashR * 100)}%・借入の上限 {Math.round(r.pr.lev * 100)}%・判断の間隔 約{r.pr.every}日</p>}
        <p class="tiny sub" style={{ margin: 0 }}>能力は判断の誤差・頻度・交渉に効きますが、成功を保証しません。相場が逆に動けば損をします</p>
      </div>
    </section>
  );
}

function Timeline({ r }: { r: Rival }) {
  return (
    <section class="panel">
      <div class="panel-head"><h2>主な取引・出来事</h2></div>
      <ul class="rv-log panel-body">
        {r.tl.map((t) => <li class={t.pl !== undefined ? (t.pl > 0 ? 'pos' : t.pl < 0 ? 'neg' : '') : ''}><span class="tiny sub">{dayLabel(t.d)}</span><span class="small">{t.t}{t.pl !== undefined && t.pl !== 0 && Math.abs(t.pl) > 1 ? `（${t.pl > 0 ? '+' : ''}${man(t.pl)}）` : ''}</span></li>)}
        {!r.tl.length && <li><Empty>まだ記録はありません</Empty></li>}
      </ul>
    </section>
  );
}
