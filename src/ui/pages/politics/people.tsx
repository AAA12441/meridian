// 政治家・指導者（v30.1）：人物のプロフィール・国の人物タブ・歴代の指導者
// ・実在の人物は基準日時点の公表資料だけ（能力・性格・個人の方針は出さない）。架空の人物ははっきり「架空」と表示する
// ・在任中の経済指標は国全体の値で、指導者個人の成果・責任を示すものではない
import type { ComponentChildren } from 'preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty } from '../../components/common';
import type { PCountry, PolState } from '../../../engine/politics/types';
import type { Person } from '../../../engine/politics/people/types';
import { ageOf, nameOf } from '../../../engine/politics/people/sim';
import { AXIS_ENDS, ctyFlag, ctyName } from '../../../engine/politics/view';
import {
  calOf, factionsOf, lawLabel, leaderHistory, officeRows, partyLeaders, personView, ruleNotes, successors, yearsOf, type HistRow,
} from '../../../engine/politics/people/view';
import { Avatar } from './Avatar';
import { LineChart } from './charts';

const pol = (): PolState => game.wx.pol();
/** ゲーム開始前の日は暦の年月、開始後はゲーム内の日付 */
export function when(st: PolState, d: number): string {
  if (d >= st.start) return dayLabel(d);
  const c = calOf(st, d);
  return `${c.y}年${c.m}月`;
}
const yrs = (d: number) => { const y = yearsOf(d); return y < 1 ? `${Math.max(1, Math.round(d / 20))}か月` : `${y}年`; };
const KIND_CHIP: Record<Person['s'], [string, string]> = { r: ['実在の人物', 'gold'], g: ['架空の人物', ''], u: ['資料なし', 'warn'] };

export function PersonLink({ p, sub, right }: { p: Person | null; sub?: ComponentChildren; right?: ComponentChildren }) {
  const st = pol();
  if (!p) return <div class="pl-row"><Avatar p={null} size={40} /><div class="pl-row-main"><b>不明</b>{sub && <span class="tiny sub ellipsis">{sub}</span>}</div></div>;
  const age = ageOf(p, st.last);
  return (
    <a class="pl-row" href={hrefOf(`/politics/p/${p.i}`)}>
      <Avatar p={p} age={age} size={40} />
      <div class="pl-row-main">
        <b class="ellipsis">{nameOf(p)}{age !== null && <span class="tiny sub">（{Math.floor(age)}歳）</span>}</b>
        {sub && <span class="tiny sub ellipsis">{sub}</span>}
      </div>
      {right && <div class="pl-row-right">{right}</div>}
    </a>
  );
}

// ========================= 人物のプロフィール =========================
export function PersonPage({ id }: { id: number }) {
  rev.value;
  const st = pol();
  const v = personView(st, id);
  if (!v) return <Empty>この人物の記録はありません（引退してから時間がたった人物は、記録を整理して主な経歴だけを残します）</Empty>;
  const { p } = v;
  const [chip, tone] = KIND_CHIP[p.s];
  return (
    <>
      <section class="panel pl-head">
        <div class="pl-head-top">
          <Avatar p={p} age={v.age} size={72} />
          <div style={{ minWidth: 0 }}>
            <h1 class="pl-name">{v.name}</h1>
            <span class="tiny sub">{ctyFlag(p.c)} {ctyName(p.c)}・{v.age !== null ? `${v.age}歳` : '年齢不明'}・{v.sex}</span>
          </div>
        </div>
        <div class="pl-chips">
          <span class={cls('pl-chip', tone)}>{chip}</span>
          <span class={cls('pl-chip', p.st !== 'a' && 'warn')}>{v.status}</span>
          {v.party && <a class="pl-chip" href={hrefOf(`/politics/c/${p.c}`)}>{v.party}</a>}
          {v.faction && <span class="pl-chip">{v.faction}（派閥・ゲーム内の設定）</span>}
          {p.tech && <span class="pl-chip">専門家（政党に属さない）</span>}
        </div>
        <div class="pl-lead">
          {v.offices.length ? v.offices.map((o) => (
            <div class="pl-kpi">
              <span class="tiny sub">{o.title}{o.ac ? '（代行）' : ''}</span>
              <b>在任 {yrs(st.last - o.d)}</b>
              <span class="tiny sub">{when(st, o.d)}就任{o.n > 1 ? `・${o.n}期目` : ''}{o.e ? `・任期満了 ${dayLabel(o.e)}` : ''}</span>
            </div>
          )) : <div class="pl-kpi"><span class="tiny sub">現在の役職</span><b>{p.st === 'a' ? 'なし' : v.status}</b>{p.rs && <span class="tiny sub">{p.rs}</span>}</div>}
          {v.partyLead.map((x) => <div class="pl-kpi"><span class="tiny sub">党首</span><b class="ellipsis">{x}</b></div>)}
          <div class="pl-kpi"><span class="tiny sub">生年</span><b>{v.birth}</b></div>
          {p.s === 'g' && p.st === 'a' && <div class="pl-kpi"><span class="tiny sub">国民の支持・党内の支持（ゲーム内推定）</span><b class="num">{Math.round(p.u)}・{Math.round(p.q)}</b></div>}
        </div>
        {v.realNote && <p class="tiny sub pl-note">{v.realNote}</p>}
        {p.s === 'g' && <p class="tiny sub pl-note">ゲーム内で作った架空の人物です。名前・経歴・能力・方針は実在の人物とは関係ありません。</p>}
      </section>

      {v.approval.length > 1 && (
        <section class="panel">
          <div class="panel-head"><h2>支持率の推移</h2><span class="tiny sub">ゲーム内の推定</span></div>
          <div class="panel-body pl-chart"><LineChart label="支持率の推移" series={[{ color: 'var(--accent)', pts: v.approval, name: '支持率' }]} h={120} /></div>
        </section>
      )}

      {v.stance && (
        <section class="panel">
          <div class="panel-head"><h2>政策の方針</h2><span class="tiny sub">ゲーム内の設定</span></div>
          <div class="panel-body stack" style={{ gap: 8 }}>
            {v.stance.map((s, i) => (
              <div class="pl-axis">
                <span class="tiny">{s.axis}</span>
                <div class="pl-axis-track"><i style={{ left: `${i === 3 ? (s.v / 2) * 100 : ((s.v + 2) / 4) * 100}%` }} /></div>
                <div class="pl-axis-ends tiny sub"><span>{AXIS_ENDS[i][0]}</span><span>{AXIS_ENDS[i][1]}</span></div>
              </div>
            ))}
            {v.abil && (
              <div class="pl-kpis">
                <Stat label="指導力" v={v.abil.lead} /><Stat label="交渉力" v={v.abil.nego} /><Stat label="政策の実行力" v={v.abil.exec} /><Stat label="柔軟性" v={v.abil.flex} />
              </div>
            )}
            <p class="tiny sub" style={{ margin: 0 }}>方針と能力はゲームのために作った架空の値で、考え方や人物の良し悪しを評価するものではありません。</p>
          </div>
        </section>
      )}

      <section class="panel">
        <div class="panel-head"><h2>経歴</h2>{v.bio && <span class="tiny sub">{v.bio.edu}・前職 {v.bio.job}（ゲーム内の設定）</span>}</div>
        <div class="panel-body pl-list">
          {v.career.length ? v.career.map((c) => <div class="pl-ev"><span class="t">{c.t}</span><span class="tiny sub">{when(st, c.d)}{c.pre ? '（概略）' : ''}</span></div>) : <Empty>{p.s === 'r' ? 'ゲーム開始後の経歴はまだありません（開始前の経歴は公表資料を参照してください）' : '経歴の記録はありません'}</Empty>}
        </div>
      </section>

      {v.recs.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>在任の記録</h2></div>
          <div class="panel-body pl-list">{leaderHistory(st, p.c).filter((x) => x.r.p === p.i).map((x) => <RecLine st={st} r={x} self />)}</div>
        </section>
      )}
      {v.laws.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>在任中に成立した主な政策</h2></div>
          <div class="panel-body tiny">{v.laws.map(lawLabel).join('・')}</div>
        </section>
      )}
      <a class="btn" href={hrefOf(`/politics/c/${p.c}/people`)}>{ctyName(p.c)}の政治家の一覧へ</a>
    </>
  );
}
function Stat({ label, v }: { label: string; v: number }) {
  return <div class="pl-kpi"><span class="tiny sub">{label}</span><b class="num">{v}</b></div>;
}

// ========================= 国の人物タブ =========================
export function PeopleTab({ st, pc }: { st: PolState; pc: PCountry }) {
  const rows = officeRows(st, pc.iso);
  if (!st.pp) return <Empty>政治家の情報はまだありません</Empty>;
  const pls = partyLeaders(st, pc.iso).filter((x) => x.sup >= 1 || pc.gov.parties.includes(x.party)).slice(0, 8);
  const lead = pc.gov.parties[0];
  const fs = lead ? factionsOf(st, lead) : [];
  const cands = successors(st, pc.iso);
  const rn = ruleNotes(st, pc.iso);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>主な役職</h2><span class="tiny sub">名前を押すとプロフィール</span></div>
        <div class="panel-body pl-list">
          {rows.map((r) => <PersonLink p={r.p} sub={`${r.title}${r.ac ? '（代行）' : ''}・${when(st, r.d)}から${r.e ? `・任期満了 ${dayLabel(r.e)}` : ''}`} right={r.p && <span class={cls('pl-chip', r.p.s === 'r' && 'gold', r.p.s === 'u' && 'warn')}>{KIND_CHIP[r.p.s][0]}</span>} />)}
        </div>
      </section>
      {pls.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>政党の党首</h2></div>
          <div class="panel-body pl-list">{pls.map((x) => <PersonLink p={x.p} sub={`${x.abbr}の党首${!x.p ? '（選出中）' : x.p.s === 'u' ? '（基準日時点の資料なし。交代後は新しい党首を表示）' : `・${when(st, x.d)}から`}`} />)}</div>
        </section>
      )}
      {fs.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>{st.p[lead]?.abbr}の派閥</h2><span class="tiny sub">ゲーム内で設定した架空の政策グループ</span></div>
          <div class="panel-body pl-list">{fs.map((f) => (
            <div class="pl-row">
              <div class="pl-row-main"><b>{f.name}</b><div class="pl-bar"><i style={{ width: `${f.w}%` }} /></div></div>
              <div class="pl-row-right"><b class="num">{f.w}%</b><span class={cls('tiny', f.dw > 0 ? 'up' : f.dw < 0 ? 'down' : 'sub')}>1年で{f.dw > 0 ? '+' : ''}{f.dw}</span></div>
            </div>
          ))}</div>
        </section>
      )}
      <section class="panel">
        <div class="panel-head"><h2>将来の指導者の候補</h2><span class="tiny sub">架空の人物だけ・ゲーム内の評価</span></div>
        <div class="panel-body pl-list">{cands.length ? cands.map((c) => <PersonLink p={c.p} sub={`${c.party}・${c.p.t >= 3 ? '最有力の候補群' : c.p.t === 2 ? '党の要職' : '若手'}`} right={<><b class="num">{c.score}</b><span class="tiny sub">評価</span></>} />) : <Empty>候補はまだいません（必要になったときに選ばれます）</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>指導者の選び方</h2></div>
        <div class="panel-body stack tiny">
          {rn.formal.map((x) => <div>{x}</div>)}
          {rn.game.map((x) => <div class="sub">{x}</div>)}
          <div class="sub">実在の人物の引退・辞任・死去などは、すべてゲーム内の架空の出来事として起こります。</div>
        </div>
      </section>
    </>
  );
}

// ========================= 歴代の指導者 =========================
const HIST_TABS: [string, string][] = [['ex', '首脳'], ['hos', '元首'], ['sec', '党の最高職'], ['pl', '党首'], ['cb', '中央銀行']];
export function LeaderHistory({ st, pc }: { st: PolState; pc: PCountry }) {
  const all = leaderHistory(st, pc.iso);
  if (!all.length) return null;
  const ex = st.pp?.o[pc.iso]?.hog ? 'hog' : 'hos';
  const groups = HIST_TABS.map(([k, l]) => [l, all.filter((x) => (k === 'ex' ? x.r.o === ex : x.r.o === k) && !(k === 'hos' && ex === 'hos'))] as [string, HistRow[]]).filter(([, xs]) => xs.length);
  return (
    <section class="panel">
      <div class="panel-head"><h2>歴代の指導者</h2><span class="tiny sub">退任した人の記録も残します</span></div>
      <div class="panel-body stack">
        {groups.map(([l, xs]) => (
          <div class="stack" style={{ gap: 0 }}>
            <b class="tiny">{l}</b>
            <div class="pl-list">{xs.slice(0, 20).map((x) => <RecLine st={st} r={x} />)}</div>
          </div>
        ))}
        <p class="tiny sub" style={{ margin: 0 }}>在任中の成長率・物価・失業率・株価は国全体の動きで、世界経済・前の政権の政策・偶然の出来事なども影響します。指導者個人の成果や責任を示すものではありません。開始時点の在任者は、ゲーム開始からの値です。</p>
      </div>
    </section>
  );
}
function RecLine({ st, r, self }: { st: PolState; r: HistRow; self?: boolean }) {
  const x = r.r;
  const e1 = x.e1;
  const body = (
    <>
      <b>{self ? r.title : r.name}</b>
      <span class="tiny sub">{when(st, x.d0)} 〜 {x.d1 === null ? '現在' : when(st, x.d1)}{x.d1 !== null ? `（${x.w1}）` : ''}・就任：{x.w0}</span>
      {e1 && <span class="tiny sub">成長率 {x.e0[0].toFixed(1)}→{e1[0].toFixed(1)}%・物価 {x.e0[1].toFixed(1)}→{e1[1].toFixed(1)}%・失業率 {x.e0[2].toFixed(1)}→{e1[2].toFixed(1)}%{x.e0[3] ? `・株価 ${((e1[3] / x.e0[3] - 1) * 100).toFixed(0)}%` : ''}</span>}
      {x.law.length > 0 && <span class="tiny">成立した主な政策：{x.law.slice(0, 4).map(lawLabel).join('・')}</span>}
    </>
  );
  if (self || !r.p) return <div class="pl-ev">{body}</div>;
  return <a class="pl-ev pl-link" href={hrefOf(`/politics/p/${r.p.i}`)}>{body}</a>;
}
