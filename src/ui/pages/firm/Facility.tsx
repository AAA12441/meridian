// 施設投資（v26）：事業ごとの施設の一覧・管理（増設・改修・休止・再開・売却）と、投資前の試算・確認の画面
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Building2, ChevronDown, ChevronUp, Plus, Wrench, Pause, Play, Tag, TrendingUp, AlertTriangle, Check, X } from 'lucide-preact';
import { game, rev, holdTime } from '../../store';
import { cls, dayLabel } from '../../format';
import { Modal } from '../../components/common';
import { FIRM_IND } from '../../../engine/firm/industries';
import { ROLE_NAME, SIZE_NAME, facsOf, sizeLabel, type FacDef, type FacSize } from '../../../engine/firm/facdata';
import {
  FAC_LIMIT, HORIZON, defaultLoc, expandFacility, expandQuote, facAdvice, facQuote, facRows, idleFacility, locsFor, renoQuote, renovateFacility,
  reopenCost, reopenFacility, salePrice, sellFacility, buildFacility, type FacRow, type Quote, type ScenPath,
} from '../../../engine/firm/facility';
import type { Firm, Segment } from '../../../engine/firm/types';
import { Bar, F, KV, act, ask, pc, tn, yo } from './parts';

const dis = (f: Firm) => f.state !== 'active';
const mo = (v: number) => `${yo(v)}／月`;
const lvTone = (l: string) => (l === '高' ? 'neg' : l === '中' ? 'warn' : 'pos');

// ====================== 事業ごとの施設の一覧 ======================
export function FacilitySection({ f, s }: { f: Firm; s: Segment }) {
  rev.value;
  const sim = F();
  const [plan, setPlan] = useState(false);
  const defs = facsOf(s.ind);
  if (!defs.length) return null;
  const rows = facRows(sim, f, s);
  const revMo = rows.reduce((a, r) => a + r.revMo, 0), opMo = rows.reduce((a, r) => a + r.opMo, 0);
  const spent = rows.reduce((a, r) => a + r.spent, 0), recovered = rows.reduce((a, r) => a + r.recovered, 0);
  const adv = facAdvice(sim, f, s).filter((a) => a.id !== 'good');
  return (
    <div class="fac-sec" data-fac-seg={s.id}>
      <div class="fac-head">
        <div><Building2 /><b>施設</b><span class="sub small">（{rows.length}/{FAC_LIMIT}）</span></div>
        <button class="btn sm gold" disabled={dis(f) || rows.length >= FAC_LIMIT} onClick={() => setPlan(true)} data-fac-plan><Plus />施設に投資</button>
      </div>
      {rows.length > 0 && (
        <KV rows={[
          ['施設の売上（直近30日）', yo(revMo)],
          ['施設の営業利益（直近30日）', yo(opMo, true), tn(opMo)],
          ['累計の投資額', yo(spent)],
          ['累計の回収額（回収率）', `${yo(recovered)}（${pc(spent > 0 ? recovered / spent : 0, 0)}）`, tn(recovered)],
        ]} />
      )}
      {!rows.length && <p class="small sub">{FIRM_IND[s.ind].name}の施設（{defs.map((d) => d.name).join('・')}）に投資できます。費用・回収期間・リスクを試算してから決められます。</p>}
      {adv.length > 0 && <ul class="fac-adv">{adv.map((a) => <li class={a.tone}><b>{a.title}</b><span>{a.text}</span></li>)}</ul>}
      <div class="fac-cards">{rows.map((r) => <FacCard key={r.x.id} f={f} s={s} r={r} />)}</div>
      {plan && <Planner f={f} s={s} onClose={() => setPlan(false)} />}
    </div>
  );
}

function stateTone(r: FacRow) { return r.x.st === 'idle' ? 'neg' : r.x.st === 'build' || r.x.up || r.x.reno !== undefined ? 'gold' : r.loss ? 'neg' : r.low ? 'warn' : 'pos'; }

function FacCard({ f, s, r }: { f: Firm; s: Segment; r: FacRow }) {
  const sim = F();
  const [open, setOpen] = useState(false);
  const x = r.x;
  const day = game.day;
  const building = x.st === 'build' || !!x.up || x.reno !== undefined;
  const until = x.st === 'build' ? x.done : x.up ? x.up.done : x.reno;
  return (
    <div class={cls('fac-card', r.loss && 'loss', r.low && 'low', x.st === 'idle' && 'idle')} data-fac-id={x.id}>
      <button class="fac-card-top" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div class="fac-card-name">
          <b>{r.name}</b>
          <span class="sub small">{r.sizeName}{x.tech ? '・最新鋭' : ''}・{r.locName}</span>
        </div>
        <span class={cls('tag', stateTone(r))}>{r.state}{r.loss ? '・赤字' : r.low ? '・低稼働' : ''}</span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      <div class="fac-card-mid">
        {building ? (
          <><Bar v={r.progress} tone="gold" label="工事の進み具合" /><span class="num small">{pc(r.progress, 0)}・{until !== undefined && until > day ? `残り${until - day}日` : 'まもなく完了'}</span></>
        ) : x.cap > 0 ? (
          <><Bar v={r.util} tone={r.util < 0.7 ? 'neg' : 'pos'} label="稼働率" /><span class="num small">稼働率 {pc(r.util, 0)}</span></>
        ) : (
          <><Bar v={r.cond / 100} tone={r.cond < 45 ? 'neg' : 'pos'} label="設備の状態" /><span class="num small">状態 {Math.round(r.cond)}/100</span></>
        )}
      </div>
      <div class="fac-card-nums">
        <span><small>投資額</small><b class="num">{yo(r.spent)}</b></span>
        <span><small>月の売上</small><b class="num">{yo(r.revMo)}</b></span>
        <span><small>月の営業利益</small><b class={cls('num', tn(r.opMo))}>{yo(r.opMo, true)}</b></span>
      </div>
      {open && <FacDetail f={f} s={s} r={r} />}
      {open && <div class="row fm-btns fac-acts">
        {x.st === 'run' && !x.up && x.reno === undefined && (() => {
          const e = expandQuote(sim, f, s, x);
          return e && <button class="btn sm" disabled={dis(f) || f.cash < e.cost} title={f.cash < e.cost ? '会社の現金が足りません' : undefined}
            onClick={() => ask(`${r.name}を${SIZE_NAME[(x.size + 1) as FacSize]}に増設しますか？\n費用 ${yo(e.cost)}（土地 ${yo(e.land)}・建物 ${yo(e.bld)}・設備 ${yo(e.eq)}）・工期 約${e.days}日。\n能力 +${e.capAdd.toFixed(2)}・必要人員 +${Math.round(e.staffAdd)}人。工事中も稼働を続けます。`, () => act(() => expandFacility(sim, f, s, x.id), '増設を始めました'))}><TrendingUp />増設 {yo(e.cost)}</button>;
        })()}
        {x.st !== 'build' && x.reno === undefined && x.cond < 90 && (() => {
          const q = renoQuote(sim, f, x);
          return <button class="btn sm" disabled={dis(f) || f.cash < q.cost} onClick={() => ask(`${r.name}を改修しますか？\n費用 ${yo(q.cost)}・工期 約${q.days}日（工事中は能力が6割）。\n設備の状態が ${Math.round(x.cond)} → 100 に戻り、維持費が下がります。`, () => act(() => renovateFacility(sim, f, s, x.id), '改修を始めました'))}><Wrench />改修 {yo(q.cost)}</button>;
        })()}
        {x.st === 'run' && !x.up && x.reno === undefined && <button class="btn sm" disabled={dis(f)} onClick={() => ask(`${r.name}を休止（閉鎖）しますか？\n維持費は15%に減り、従業員は不要になります。設備の帳簿価額の半分（${yo(x.eqBook * 0.5)}）を減損として特別損失にします（現金は減りません）。\n再開には ${yo(reopenCost(x))} かかります。`, () => act(() => idleFacility(sim, f, s, x.id), '施設を閉鎖（休止）しました'))}><Pause />閉鎖（休止）</button>}
        {x.st === 'idle' && <button class="btn sm" disabled={dis(f) || f.cash < reopenCost(x)} onClick={() => ask(`${r.name}の稼働を再開しますか？費用 ${yo(reopenCost(x))}。`, () => act(() => reopenFacility(sim, f, s, x.id), '稼働を再開しました'))}><Play />再開 {yo(reopenCost(x))}</button>}
        {(() => {
          const sp = salePrice(sim, f, x);
          const g = sp.price - sp.book;
          return <button class="btn sm danger" disabled={dis(f)} onClick={() => ask(`${r.name}を売却しますか？\n売却額 ${yo(sp.price)}（帳簿価額 ${yo(sp.book)}）→ 特別${g >= 0 ? '利益' : '損失'} ${yo(Math.abs(g))}。\n${x.st === 'build' ? '建設中のため、建物・設備は大きく値引きされます。' : '能力と従業員の必要数が減ります。'}`, () => act(() => sellFacility(sim, f, s, x.id), '施設を売却しました'))}><Tag />売却 {yo(sp.price)}</button>;
        })()}
      </div>}
    </div>
  );
}

function FacDetail({ f, s, r }: { f: Firm; s: Segment; r: FacRow }) {
  const x = r.x;
  void f; void s;
  const age = x.st === 'build' ? 0 : Math.max(0, (game.day - x.done) / 240);
  return (
    <div class="fac-detail">
      {r.def && <p class="small sub">{ROLE_NAME[r.def.role]}：{r.def.desc}</p>}
      <KV rows={[
        ['着工', dayLabel(x.start)],
        [x.st === 'build' ? '完成予定' : '稼働開始', dayLabel(x.done)],
        ...(x.up ? [['増設の完了予定', `${dayLabel(x.up.done)}（${SIZE_NAME[x.up.size]}へ）`] as [string, string]] : []),
        ...(x.reno !== undefined ? [['改修の完了予定', dayLabel(x.reno)] as [string, string]] : []),
        ...(x.cap > 0 ? [['能力（拠点何個分）', x.cap.toFixed(2)] as [string, string]] : []),
        ['従業員', `${Math.round(x.staff)}人`],
        ['月の維持費（人件費を除く）', yo(r.fixedMo)],
        ['帳簿価額（土地＋建物＋設備）', yo(r.book)],
        ['累計の売上', yo(x.cumRev)],
        ['累計の営業利益', yo(x.cumOp, true), tn(x.cumOp)],
        ['累計の回収額（税引後＋減価償却）', `${yo(r.recovered)}（投資額の${pc(r.roi, 0)}）`, tn(r.recovered)],
        ['経過年数・設備の状態', `${age.toFixed(1)}年・${Math.round(r.cond)}/100${r.cond < 45 ? '（老朽化）' : ''}`, r.cond < 45 ? 'down' : ''],
        ['計画時の見込み', `売上 ${mo(x.plan.rev)}・営業利益 ${mo(x.plan.op)}・回収 ${x.plan.pay ? `${x.plan.pay.toFixed(1)}年` : '見込めず'}`],
      ]} />
      {r.loss && <p class="small down"><AlertTriangle />立ち上がり後も赤字です。需要が戻らない場合は休止か売却を検討しましょう。</p>}
      {!r.loss && r.low && <p class="small warn"><AlertTriangle />稼働率が70%を下回っています。能力が需要を上回っています。</p>}
    </div>
  );
}

// ====================== 投資の試算・確認 ======================
function Planner({ f, s, onClose }: { f: Firm; s: Segment; onClose: () => void }) {
  const sim = F();
  const defs = facsOf(s.ind);
  const [defId, setDefId] = useState(defs[0].id);
  const def = defs.find((d) => d.id === defId) ?? defs[0];
  const [size, setSize] = useState<FacSize>(1);
  const [tech, setTech] = useState<0 | 1>(0);
  const locs = useMemo(() => locsFor(sim, s), [s.id]);
  const [loc, setLoc] = useState(defaultLoc(f, s));
  const [step, setStep] = useState<'plan' | 'confirm'>('plan');
  // 確認・試算の画面を開いている間はゲームの時間を止める
  useEffect(() => holdTime(), []);
  const z: FacSize = def.sizes ? size : 1;
  const q = useMemo(() => facQuote(sim, f, s, { def: def.id, size: z, tech, loc }), [def.id, z, tech, loc, game.day, f.cash]);
  // 規模の比較（同じ施設の小・中・大）
  const sizes = useMemo(() => def.sizes ? ([0, 1, 2] as FacSize[]).map((k) => facQuote(sim, f, s, { def: def.id, size: k, tech, loc })) : [], [def.id, tech, loc, game.day]);
  if (!q) return <Modal title="施設に投資" onClose={onClose}><p>この事業では試算できません。</p></Modal>;
  const advice = facAdvice(sim, f, s, q);
  const go = () => { if (act(() => buildFacility(sim, f, s, { def: def.id, size: z, tech, loc }), '施設の建設を始めました')) onClose(); };
  return (
    <Modal title={step === 'plan' ? `施設に投資：${FIRM_IND[s.ind].name}` : '投資の確認'} onClose={onClose} wide>
      <div class="fac-planner" data-fac-step={step}>
        <p class="tiny sub fac-hold">ゲームの時間を止めています（この画面を閉じると再開）。数字はいまの経済の状態から計算した予測で、保証ではありません。</p>
        {step === 'plan' ? (
          <>
            <div class="fac-pick" role="radiogroup" aria-label="施設の種類">
              {defs.map((d) => <DefChoice f={f} s={s} d={d} on={d.id === def.id} tech={tech} loc={loc} pick={() => setDefId(d.id)} />)}
            </div>
            <div class="fac-opts">
              {def.sizes && <div class="field"><label>規模</label><div class="seg" role="radiogroup" aria-label="規模">{([0, 1, 2] as FacSize[]).map((k) => <button class={cls('seg-b', z === k && 'on')} role="radio" aria-checked={z === k} onClick={() => setSize(k)}>{SIZE_NAME[k]}{def.label ? <small>{sizeLabel(def, k)}</small> : null}</button>)}</div></div>}
              <div class="field"><label>技術水準</label><div class="seg" role="radiogroup" aria-label="技術水準">{(['標準', '最新鋭'] as const).map((t, i) => <button class={cls('seg-b', tech === i && 'on')} role="radio" aria-checked={tech === i} onClick={() => setTech(i as 0 | 1)}>{t}</button>)}</div></div>
              <div class="field"><label>建設地</label><select class="input" value={loc} onChange={(e) => setLoc((e.target as HTMLSelectElement).value)} aria-label="建設地">{locs.map((l) => <option value={l.id}>{l.name}（地価{pc(l.land, 0)}・賃金{pc(l.wage, 0)}）</option>)}</select></div>
            </div>
            <QuoteView q={q} f={f} />
            {sizes.length === 3 && <SizeCompare qs={sizes as Quote[]} cur={z} />}
            <Advice items={advice} />
            <div class="row fm-btns fac-foot">
              <button class="btn ghost" onClick={onClose}><X />キャンセル</button>
              <button class="btn gold" disabled={!!q.block || dis(f)} onClick={() => setStep('confirm')} data-fac-next>確認へ進む</button>
            </div>
            {q.block && <p class="small down fac-block"><AlertTriangle />{q.block}</p>}
          </>
        ) : (
          <Confirm q={q} f={f} onBack={() => setStep('plan')} onClose={onClose} onGo={go} />
        )}
      </div>
    </Modal>
  );
}

function DefChoice({ f, s, d, on, tech, loc, pick }: { f: Firm; s: Segment; d: FacDef; on: boolean; tech: 0 | 1; loc: string; pick: () => void }) {
  const q = useMemo(() => facQuote(F(), f, s, { def: d.id, size: 1, tech, loc }), [d.id, tech, loc, game.day]);
  return (
    <button class={cls('fac-def', on && 'on')} role="radio" aria-checked={on} onClick={pick} data-fac-def={d.id}>
      <span class="fac-def-t"><b>{d.name}</b><span class="tag">{ROLE_NAME[d.role]}</span></span>
      <span class="small sub">{d.desc}</span>
      {q && <span class="fac-def-n"><span>初期投資 <b class="num">{yo(q.cost.total)}</b></span><span>回収 <b class="num">{q.payYears !== null ? `${q.payYears.toFixed(1)}年` : '見込めず'}</b></span><span class={cls('tag', lvTone(q.risk.level))}>リスク{q.risk.level}</span></span>}
    </button>
  );
}

const COST_PARTS: { k: 'land' | 'bld' | 'eq' | 'other'; name: string; c: string }[] = [
  { k: 'land', name: '土地取得費', c: 'var(--gold)' },
  { k: 'bld', name: '建設費', c: 'var(--blue)' },
  { k: 'eq', name: '設備導入費', c: 'var(--up)' },
  { k: 'other', name: '設計・許認可・開業準備', c: 'var(--sub)' },
];

function QuoteView({ q, f }: { q: Quote; f: Firm }) {
  const st = q.std.steady;
  return (
    <div class="fac-quote" data-fac-quote>
      <h3>{q.title}</h3>
      <p class="small">{q.roleName}：{q.def.desc}</p>
      <p class="small sub">{q.effect}</p>
      <div class="fac-total"><span>初期投資の合計</span><b class="num">{yo(q.cost.total)}</b></div>
      <CostChart q={q} />
      <KV rows={[
        ['必要人員・人件費', `${Math.round(q.staff)}人・${mo(q.laborMo)}`],
        ['月間の維持費（人件費を除く）', mo(q.fixedMo)],
        ['月間の減価償却費', mo(q.depMo)],
        ['建設期間', `約${q.buildDays}日（${(q.buildDays / 20).toFixed(1)}か月）`],
        ['稼働開始予定日', dayLabel(q.startDay)],
        ...(q.def.role === 'cap' ? [['供給能力', `${q.capBefore.toFixed(1)} → ${q.capAfter.toFixed(1)}（+${q.capAdd.toFixed(2)}）`] as [string, string]] : []),
        ['予想の稼働率（標準）', pc(st.util, 0)],
        ['予想の売上増加（立ち上がり後）', mo(st.rev), 'up'],
        ['予想の営業利益増加（立ち上がり後）', mo(st.op), st.op >= 0 ? 'up' : 'down'],
        ['投資回収期間（標準）', q.payYears !== null ? `約${q.payYears.toFixed(1)}年` : `${HORIZON / 12}年以内には回収できない見込み`, q.payYears !== null && q.payYears <= 6 ? 'up' : 'down'],
        ['借入で賄う場合', `年利 ${q.borrow.rate.toFixed(2)}%・利息 年${yo(q.borrow.interestYr)}`],
      ]} />
      <div class="fac-risk">
        <span>投資リスク <b class={cls('tag', lvTone(q.risk.level))}>{q.risk.level}</b></span>
        <span>時期 <b class={cls('tag', q.timing.label === '投資に適した時期' ? 'pos' : q.timing.label === '平常' ? '' : 'neg')}>{q.timing.label}</b></span>
        <span>資金ショート <b class={cls('tag', lvTone(q.shortfall.level))}>{q.shortfall.level}</b></span>
      </div>
      {q.risk.reasons.length > 0 && <ul class="small fac-reasons">{q.risk.reasons.map((r) => <li>{r}</li>)}</ul>}
      <p class="small sub">{q.shortfall.text}</p>
      <details class="fac-more">
        <summary>建設費が変わる要因（世界経済・地域・規模・技術・金利）</summary>
        <table class="fac-tbl"><thead><tr><th>要因</th><th>いま</th><th>費用への影響</th></tr></thead>
          <tbody>{q.factors.map((x) => <tr><th>{x.name}<small class="sub">{x.note}</small></th><td class="num">{x.value}</td><td class={cls('num', x.delta > 0 ? 'down' : x.delta < 0 ? 'up' : '')}>{yo(x.delta, true)}</td></tr>)}</tbody>
        </table>
        <p class="tiny sub">時期の判断：{q.timing.reasons.join('・')}</p>
      </details>
      <Scenarios q={q} />
      <Compare q={q} />
      <p class="tiny sub">会社の現金 {yo(f.cash)}。予測は乱数を使わず、いまの需要・物価・金利・為替から計算しています。</p>
    </div>
  );
}

function CostChart({ q }: { q: Quote }) {
  const t = Math.max(1, q.cost.total);
  return (
    <div class="fac-cost" aria-label="費用の内訳">
      <div class="fac-stack">{COST_PARTS.map((p) => q.cost[p.k] > 0 && <i style={{ width: `${(q.cost[p.k] / t) * 100}%`, background: p.c }} title={`${p.name} ${yo(q.cost[p.k])}`} />)}</div>
      <ul class="fac-legend">{COST_PARTS.map((p) => <li><i style={{ background: p.c }} /><span>{p.name}</span><b class="num">{yo(q.cost[p.k])}</b><small class="num sub">{pc(q.cost[p.k] / t, 0)}</small></li>)}</ul>
    </div>
  );
}

const METRICS: { k: keyof Pick<ScenPath, 'cash' | 'facRev' | 'facOp' | 'util' | 'rev' | 'op'>; name: string }[] = [
  { k: 'cash', name: '会社の現金' }, { k: 'facOp', name: '施設の営業利益' }, { k: 'facRev', name: '施設の売上' }, { k: 'op', name: '会社の営業利益' }, { k: 'util', name: '稼働率' },
];
const SCEN_C: Record<ScenPath['id'], string> = { opt: 'var(--up)', std: 'var(--blue)', pess: 'var(--down)' };

function Scenarios({ q }: { q: Quote }) {
  const [m, setM] = useState<(typeof METRICS)[number]['k']>('cash');
  const W = 320, H = 140, P = 4;
  const all = q.scen.flatMap((s) => s[m]);
  let lo = Math.min(0, ...all), hi = Math.max(...all);
  if (m === 'util') { lo = 0; hi = 1; }
  if (hi - lo < 1e-9) hi = lo + 1;
  const n = q.scen[0][m].length;
  const X = (i: number) => P + (i / Math.max(1, n - 1)) * (W - 2 * P);
  const Y = (v: number) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const fmt = (v: number) => (m === 'util' ? pc(v, 0) : yo(v));
  return (
    <div class="fac-scen">
      <h4>シミュレーション（{HORIZON / 12}年・月ごと）</h4>
      <div class="seg fac-seg-s" role="tablist">{METRICS.map((x) => <button class={cls('seg-b', m === x.k && 'on')} role="tab" aria-selected={m === x.k} onClick={() => setM(x.k)}>{x.name}</button>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} class="fac-svg" role="img" aria-label={`${METRICS.find((x) => x.k === m)!.name}の推移（楽観・標準・悲観）`}>
        {lo < 0 && hi > 0 && <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} class="fac-zero" />}
        {[12, 24, 36, 48].filter((i) => i < n).map((i) => <line x1={X(i)} x2={X(i)} y1={P} y2={H - P} class="fac-grid" />)}
        {q.scen.map((s) => <polyline fill="none" stroke={SCEN_C[s.id]} stroke-width={s.id === 'std' ? 2.2 : 1.4} stroke-dasharray={s.id === 'std' ? undefined : '4 3'} points={s[m].map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} />)}
      </svg>
      <div class="fac-axis tiny sub"><span>今月</span><span>1年</span><span>2年</span><span>3年</span><span>4年</span><span>5年</span></div>
      <table class="fac-tbl">
        <thead><tr><th>シナリオ</th><th>月の売上</th><th>月の営業利益</th><th>稼働率</th><th>回収</th><th>最小の現金</th></tr></thead>
        <tbody>{q.scen.map((s) => (
          <tr><th><i class="fac-dot" style={{ background: SCEN_C[s.id] }} />{s.name}<small class="sub">需要{pc(s.dem, 0)}・費用{pc(s.costK, 0)}</small></th>
            <td class="num up">{yo(s.steady.rev)}</td><td class={cls('num', tn(s.steady.op))}>{yo(s.steady.op, true)}</td><td class="num">{pc(s.steady.util, 0)}</td>
            <td class="num">{s.payM !== null ? `${(s.payM / 12).toFixed(1)}年` : '—'}</td><td class={cls('num', s.short ? 'down' : '')}>{fmt(s.minCash)}{s.short ? '（不足）' : ''}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Compare({ q }: { q: Quote }) {
  return (
    <div class="fac-cmp">
      <h4>投資前と投資後（立ち上がり後・標準シナリオ）</h4>
      <table class="fac-tbl">
        <thead><tr><th></th><th>投資前</th><th>投資後</th><th>差</th></tr></thead>
        <tbody>{q.compare.map((c) => {
          const dlt = c.after - c.before;
          const good = c.good === 'up' ? dlt > 0 : dlt < 0;
          const isPeople = c.k.includes('従業員');
          const v = (x: number) => (isPeople ? `${Math.round(x).toLocaleString('ja-JP')}人` : yo(x));
          return <tr><th>{c.k}</th><td class="num">{v(c.before)}</td><td class="num">{v(c.after)}</td><td class={cls('num', dlt === 0 ? '' : good ? 'up' : 'down')}>{dlt === 0 ? '±0' : isPeople ? `${dlt > 0 ? '+' : '−'}${Math.abs(Math.round(dlt))}人` : yo(dlt, true)}</td></tr>;
        })}</tbody>
      </table>
    </div>
  );
}

function SizeCompare({ qs, cur }: { qs: Quote[]; cur: FacSize }) {
  return (
    <div class="fac-cmp">
      <h4>規模の比較（大きいほど良いとは限りません）</h4>
      <table class="fac-tbl">
        <thead><tr><th></th>{qs.map((q, i) => <th class={cls(i === cur && 'on')}>{SIZE_NAME[i]}</th>)}</tr></thead>
        <tbody>
          <tr><th>初期投資</th>{qs.map((q) => <td class="num">{yo(q.cost.total)}</td>)}</tr>
          <tr><th>月の維持費＋人件費</th>{qs.map((q) => <td class="num down">{yo(q.fixedMo + q.laborMo)}</td>)}</tr>
          <tr><th>建設期間</th>{qs.map((q) => <td class="num">{q.buildDays}日</td>)}</tr>
          <tr><th>稼働率（標準）</th>{qs.map((q) => <td class={cls('num', q.std.steady.util < 0.7 ? 'down' : '')}>{pc(q.std.steady.util, 0)}</td>)}</tr>
          <tr><th>月の営業利益（標準）</th>{qs.map((q) => <td class={cls('num', tn(q.std.steady.op))}>{yo(q.std.steady.op, true)}</td>)}</tr>
          <tr><th>月の営業利益（悲観）</th>{qs.map((q) => <td class={cls('num', tn(q.scen[2].steady.op))}>{yo(q.scen[2].steady.op, true)}</td>)}</tr>
          <tr><th>回収期間</th>{qs.map((q) => <td class="num">{q.payYears !== null ? `${q.payYears.toFixed(1)}年` : '—'}</td>)}</tr>
          <tr><th>リスク</th>{qs.map((q) => <td><span class={cls('tag', lvTone(q.risk.level))}>{q.risk.level}</span></td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

function Advice({ items }: { items: { tone: string; title: string; text: string }[] }) {
  if (!items.length) return null;
  const pros = items.filter((a) => a.tone === 'pos'), cons = items.filter((a) => a.tone !== 'pos');
  return (
    <div class="fac-pc">
      <h4>アドバイザーの見立て</h4>
      {pros.length > 0 && <ul class="fac-adv">{pros.map((a) => <li class="pos"><b><Check />{a.title}</b><span>{a.text}</span></li>)}</ul>}
      {cons.length > 0 && <ul class="fac-adv">{cons.map((a) => <li class={a.tone}><b><AlertTriangle />{a.title}</b><span>{a.text}</span></li>)}</ul>}
    </div>
  );
}

function Confirm({ q, f, onBack, onClose, onGo }: { q: Quote; f: Firm; onBack: () => void; onClose: () => void; onGo: () => void }) {
  const st = q.std.steady;
  const short = f.cash < q.cost.total;
  return (
    <div class="fac-confirm" data-fac-confirm>
      <h3>{q.title}</h3>
      <table class="fac-tbl fac-conf-t">
        <tbody>
          <tr><th>土地取得費</th><td class="num down">{yo(q.cost.land)}</td></tr>
          <tr><th>建設費</th><td class="num down">{yo(q.cost.bld + q.cost.other)}</td></tr>
          <tr><th>設備費</th><td class="num down">{yo(q.cost.eq)}</td></tr>
          <tr class="sum"><th>初期投資合計</th><td class="num down">{yo(q.cost.total)}</td></tr>
          <tr><th>月間維持費</th><td class="num down">{yo(q.fixedMo + q.laborMo)}<small class="sub">（人件費 {yo(q.laborMo)}を含む）</small></td></tr>
          <tr><th>月間予想売上増加</th><td class="num up">{yo(st.rev, true)}</td></tr>
          <tr><th>月間予想営業利益増加</th><td class={cls('num', tn(st.op))}>{yo(st.op, true)}</td></tr>
          <tr><th>投資回収期間</th><td class="num">{q.payYears !== null ? `約${q.payYears.toFixed(1)}年` : '回収できない見込み'}</td></tr>
          <tr><th>建設期間</th><td class="num">約{(q.buildDays / 20).toFixed(1)}か月（{dayLabel(q.startDay)}稼働予定）</td></tr>
          <tr><th>現在の会社資金</th><td class="num">{yo(q.cashNow)}</td></tr>
          <tr><th>投資後の会社資金</th><td class={cls('num', q.cashAfter < q.minCash ? 'down' : '')}>{yo(q.cashAfter)}</td></tr>
          <tr><th>投資リスク</th><td><span class={cls('tag', lvTone(q.risk.level))}>{q.risk.level}</span></td></tr>
        </tbody>
      </table>
      <p class="tiny sub">予想は標準シナリオです（楽観 月{yo(q.scen[0].steady.op, true)}／悲観 月{yo(q.scen[2].steady.op, true)}）。結果は保証されません。</p>
      {(q.block || short) && <p class="small down"><AlertTriangle />{q.block ?? '会社の現金が足りません'}</p>}
      <div class="row fm-btns fac-foot">
        <button class="btn ghost" onClick={onBack}>条件を変える</button>
        <button class="btn" onClick={onClose} data-fac-cancel>キャンセル</button>
        <button class="btn gold" disabled={!!q.block || short || dis(f)} onClick={onGo} data-fac-go>投資を実行</button>
      </div>
    </div>
  );
}
