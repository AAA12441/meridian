// 政治・選挙（v30）：世界の政治・選挙の予定・国の一覧・国の詳細・通知の設定。世界の分類から開く（下部ナビは増やさない）
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { AlertTriangle, ArrowRight, Landmark, Vote } from 'lucide-preact';
import { game, hrefOf, rev } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Modal, useKept } from '../../components/common';
import {
  AXIS_ENDS, AXIS_SHORT, EL_KIND, GOV_KIND_NAME, LAW_STAGE, POL_BASE, PRES_SYS_NAME, REGIME_NAME, REGION_NAME, RULE_NAME,
  approvalSeries, basisOf, chamberRows, chamberSummary, compLabel, countryRows, ctyFlag, ctyName, featLabel, govText, lawDesc, lawName, lawSectors, lawsOf,
  leadersOf, lineage, nextElection, partyColor, partyName, policyRows, recentChanges, recentLaws, regimesOf, roleOf, srcLabel, supportSeries, sysLabel,
  uncLabel, uncertainRanking, upcoming, type CountryRow, type RegimeKey,
} from '../../../engine/politics/view';
import { POL_SOURCES, instOf } from '../../../engine/politics/data_inst';
import { DEFAULT_POL_SETTINGS, type NoteMode, type PolSettings } from '../../../engine/politics/sim';
import { SECTOR_MAP } from '../../../engine/data';
import type { Chamber, ElRec, PCountry, Party, PolState } from '../../../engine/politics/types';
import { Hemicycle, LineChart } from './charts';
import { LeaderHistory, PeopleTab, PersonPage } from './people';
import { Avatar } from './Avatar';
import { Calendar, PledgeCompare, PledgeTrack } from './agenda';
import { ageOf, nameOf } from '../../../engine/politics/people/sim';
import '../../../styles/politics.css';

export const PL_NAV: { path: string; label: string }[] = [
  { path: '/politics', label: '世界の政治' },
  { path: '/politics/elections', label: '選挙の予定・結果' },
  { path: '/politics/cal', label: '政治カレンダー' },
  { path: '/politics/list', label: '国・地域の一覧' },
  { path: '/politics/settings', label: '通知の設定' },
];
const pol = (): PolState => game.wx.pol();
const views = () => game.wx.viewsCached();
const days = (d: number) => { const x = d - game.day; return x <= 0 ? '今日' : x < 20 ? `${x}日後` : x < 240 ? `約${Math.round(x / 20)}か月後` : `約${(x / 240).toFixed(1)}年後`; };
const pct = (x: number) => `${x.toFixed(1)}%`;

function Shell({ path, children }: { path: string; children: ComponentChildren }) {
  const active = (p: string) => (p === '/politics' ? path === '/politics' : path === p || path.startsWith(p + '/'));
  return (
    <div class="stack pl">
      <nav class="bk-nav" aria-label="政治・選挙のメニュー">
        {PL_NAV.map((n) => <a class={cls('bk-nav-link', active(n.path) && 'on')} aria-current={active(n.path) ? 'page' : undefined} href={hrefOf(n.path)}>{n.label}</a>)}
      </nav>
      {children}
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string }) {
  return <div class="pl-kpi"><span class="tiny sub">{label}</span><b class={cls('num', tone)}>{value}</b>{sub && <span class="tiny sub">{sub}</span>}</div>;
}

function Note() {
  return (
    <p class="tiny sub pl-note">
      開始時点の政党・議席・政権は{POL_BASE.label}の公開資料（各国の議会・選挙管理機関・IPU Parline など）にもとづき、確認できなかった国は「推定」と表示しています。
      その後の選挙・政権交代・支持率・法案はすべて<strong>ゲーム内の架空の出来事</strong>で、現実の予測ではありません。特定の政党や考え方を良い・悪いと評価するものでもありません。
    </p>
  );
}

function CountryLine({ r, right }: { r: CountryRow; right?: ComponentChildren }) {
  return (
    <a class="pl-row" href={hrefOf(`/politics/c/${r.iso}`)}>
      <span class="pl-flag" aria-hidden="true">{r.flag}</span>
      <div class="pl-row-main">
        <b class="ellipsis">{r.name}</b>
        <span class="tiny sub ellipsis">{r.gov}</span>
      </div>
      <div class="pl-row-right">{right ?? (r.comp >= 1 ? <><b class="num">{pct(r.appr)}</b><span class="tiny sub">政権支持率（推定）</span></> : <span class="tiny sub">{r.kind}</span>)}</div>
    </a>
  );
}

function Home() {
  rev.value;
  const st = pol();
  const vs = views();
  const rows = countryRows(st, vs);
  const major = rows.filter((r) => r.rank <= 15).sort((a, b) => a.rank - b.rank);
  const up = upcoming(st, vs, 6, true);
  const ch = recentChanges(st, 6);
  const unc = uncertainRanking(st, vs, 5);
  const laws = recentLaws(st, 6);
  const comp = rows.filter((r) => r.comp === 2).length;
  return (
    <>
      <Note />
      <section class="panel">
        <div class="panel-body pl-kpis">
          <Kpi label="国・地域" value={`${rows.length}`} sub={`競争的な選挙 ${comp}か国`} />
          <Kpi label="1年以内の選挙" value={`${rows.filter((r) => r.next && r.next.d - game.day <= 240).length}件`} />
          <Kpi label="ゲーム開始後の政権交代" value={`${rows.reduce((a, r) => a + (st.c[r.iso].govs.length - 1), 0)}回`} />
          <Kpi label="施行中の政策（法案）" value={`${st.laws.filter((l) => l.st === 'active').length}件`} />
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>主要国の政権</h2><span class="tiny sub">名目GDPの上位15</span></div>
        <div class="panel-body pl-list">{major.map((r) => <CountryLine r={r} />)}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Vote size={15} /> 近づく主要国の選挙</h2><a class="tiny" href={hrefOf('/politics/elections')}>すべて <ArrowRight size={12} /></a></div>
        <div class="panel-body pl-list">
          {up.length ? up.map((r) => <CountryLine r={r} right={<><b>{days(r.next!.d)}</b><span class="tiny sub">{r.next!.name}{r.next!.snap ? '（解散）' : ''}</span></>} />) : <Empty>予定はありません</Empty>}
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>最近の政権交代</h2></div>
        <div class="panel-body pl-list">{ch.length ? ch.map((e) => <EvLine iso={e.iso} d={e.d} t={e.t} />) : <Empty>ゲーム開始後の政権交代はまだありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><AlertTriangle size={15} /> 政治の不確実性が高い国</h2></div>
        <div class="panel-body pl-list">{unc.map((r) => <CountryLine r={r} right={<><b class={cls(r.unc >= 0.4 && 'down')}>{uncLabel(r.unc)}</b><span class="tiny sub">不確実性</span></>} />)}</div>
        <p class="tiny sub pl-pad">選挙の前・連立交渉中・少数与党などで高まり、その国の株価・為替の値動きが大きくなりやすくなります。</p>
      </section>
      <section class="panel">
        <div class="panel-head"><h2><Landmark size={15} /> 最近成立した主な政策</h2></div>
        <div class="panel-body pl-list">{laws.length ? laws.map((l) => (
          <a class="pl-row" href={hrefOf(`/politics/c/${l.iso}`)}>
            <span class="pl-flag" aria-hidden="true">{ctyFlag(l.iso)}</span>
            <div class="pl-row-main"><b class="ellipsis">{lawName(l)}</b><span class="tiny sub ellipsis">{ctyName(l.iso)}・{LAW_STAGE[l.st]}</span></div>
            <div class="pl-row-right"><span class="tiny sub">{dayLabel(l.dv)}</span></div>
          </a>
        )) : <Empty>まだありません</Empty>}</div>
      </section>
    </>
  );
}

function EvLine({ iso, d, t }: { iso: string; d: number; t: string }) {
  return (
    <a class="pl-row" href={hrefOf(`/politics/c/${iso}`)}>
      <span class="pl-flag" aria-hidden="true">{ctyFlag(iso)}</span>
      <div class="pl-row-main"><b class="ellipsis">{ctyName(iso)}</b><span class="tiny sub">{t}</span></div>
      <div class="pl-row-right"><span class="tiny sub">{dayLabel(d)}</span></div>
    </a>
  );
}

function Elections() {
  rev.value;
  const st = pol();
  const [major, setMajor] = useKept<boolean>('pl.el.major', true);
  const up = upcoming(st, views(), 60, major);
  const res = st.feed.filter((e) => e.k === 'election' && (!major || st.top.indexOf(e.iso) < 20)).slice(0, 30);
  return (
    <>
      <div class="seg" role="tablist">
        <button role="tab" aria-selected={major} class={cls(major && 'on')} onClick={() => setMajor(true)}>主要国（上位20）</button>
        <button role="tab" aria-selected={!major} class={cls(!major && 'on')} onClick={() => setMajor(false)}>すべての国</button>
      </div>
      <section class="panel">
        <div class="panel-head"><h2>今後の選挙</h2><span class="tiny sub">{up.length}件</span></div>
        <div class="panel-body pl-list">{up.length ? up.map((r) => <CountryLine r={r} right={<><b>{days(r.next!.d)}</b><span class="tiny sub">{r.next!.name}</span></>} />) : <Empty>予定はありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>最近の選挙の結果</h2></div>
        <div class="panel-body pl-list">{res.length ? res.map((e) => <EvLine iso={e.iso} d={e.d} t={e.t} />) : <Empty>ゲーム開始後の選挙はまだありません</Empty>}</div>
      </section>
    </>
  );
}

type Sort = 'gdp' | 'name' | 'next' | 'appr' | 'unc';
function List() {
  rev.value;
  const st = pol();
  const [q, setQ] = useKept<string>('pl.q', '');
  const [reg, setReg] = useKept<string>('pl.reg', '');
  const [rg, setRg] = useKept<string>('pl.rg', '');
  const [sort, setSort] = useKept<Sort>('pl.sort', 'gdp');
  let rows = countryRows(st, views());
  const qq = q.trim();
  if (qq) rows = rows.filter((r) => r.name.includes(qq) || r.iso.toLowerCase() === qq.toLowerCase() || r.gov.includes(qq));
  if (reg) rows = rows.filter((r) => r.region === reg);
  if (rg) rows = rows.filter((r) => r.regimes.includes(rg as RegimeKey));
  rows.sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'ja') : sort === 'next' ? (a.next?.d ?? 1e9) - (b.next?.d ?? 1e9) : sort === 'appr' ? b.appr - a.appr : sort === 'unc' ? b.unc - a.unc : a.rank - b.rank);
  return (
    <section class="panel">
      <div class="panel-head"><h2>国・地域の政治</h2><span class="tiny sub">{rows.length}件</span></div>
      <div class="panel-body stack">
        <div class="pl-filters">
          <input class="input" type="search" placeholder="国名・政党で探す" aria-label="国名・政党で探す" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          <select class="input" aria-label="地域" value={reg} onChange={(e) => setReg((e.target as HTMLSelectElement).value)}>
            <option value="">すべての地域</option>{Object.entries(REGION_NAME).map(([k, v]) => <option value={k}>{v}</option>)}
          </select>
          <select class="input" aria-label="体制" value={rg} onChange={(e) => setRg((e.target as HTMLSelectElement).value)}>
            <option value="">すべての体制</option>{Object.entries(REGIME_NAME).map(([k, v]) => <option value={k}>{v}</option>)}
          </select>
          <select class="input" aria-label="並べ替え" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)}>
            <option value="gdp">経済規模の順</option><option value="name">名前の順</option><option value="next">次の選挙が近い順</option><option value="appr">政権支持率の高い順</option><option value="unc">不確実性の高い順</option>
          </select>
        </div>
        <div class="pl-list">{rows.length ? rows.slice(0, 120).map((r) => <CountryLine r={r} />) : <Empty>条件に合う国はありません</Empty>}</div>
        {rows.length > 120 && <p class="tiny sub">上位120件を表示しています。絞り込むとほかの国も見られます。</p>}
      </div>
    </section>
  );
}

// ========================= 国の詳細 =========================
function Country({ iso, sub }: { iso: string; sub?: string }) {
  rev.value;
  const st = pol();
  const pc = st.c[iso];
  const [tab, setTab] = useKept<string>('pl.c.tab', 'parl');
  // 通知・検索から人物タブを直接開く（#politics-c-JP-people）
  useEffect(() => { if (sub && ['parl', 'support', 'pledge', 'track', 'policy', 'people', 'history'].includes(sub)) setTab(sub); }, [iso, sub]);
  const [chk, setChk] = useState<'lo' | 'up'>('lo');
  const [party, setParty] = useState<string | null>(null);
  if (!pc) return <Empty>この国・地域の政治の情報はありません</Empty>;
  const ld = leadersOf(pc, st);
  const nx = nextElection(pc);
  const def = instOf(iso);
  const ch = pc.ch.find((c) => c.k === chk) ?? pc.ch[0];
  const tabs: [string, string][] = [['parl', '議会'], ['support', '支持率'], ...(pc.comp === 2 ? [['pledge', '公約比較']] as [string, string][] : []), ['track', pc.comp === 2 ? '公約追跡' : '指導部・施策'], ['policy', '政策・法案'], ['people', '人物'], ['history', '履歴']];
  const lp = (id: number | null) => (id !== null && st.pp?.p[id]) || null;
  const offs = st.pp?.o[iso];
  const leadK = (k: 'hos' | 'hog' | 'sec', label: string) => {
    const p = lp(offs?.[k]?.p ?? null);
    if (!p) return null;
    return (
      <a class="pl-kpi pl-kpi-p" href={hrefOf(`/politics/p/${p.i}`)}>
        <span class="tiny sub">{label}</span>
        <span class="pl-kpi-pp"><Avatar p={p} age={ageOf(p, st.last)} size={30} /><b class="ellipsis">{nameOf(p)}</b></span>
      </a>
    );
  };
  return (
    <>
      <section class="panel pl-head">
        <div class="pl-head-top">
          <span class="pl-flag" aria-hidden="true">{ctyFlag(iso)}</span>
          <div style={{ minWidth: 0 }}>
            <h1 class="pl-name">{ctyName(iso)}</h1>
            <span class="tiny sub">{featLabel(pc)}・{compLabel(pc)}</span>
          </div>
        </div>
        <div class="pl-chips">
          <span class="pl-chip">{GOV_KIND_NAME[pc.gov.kind]}</span>
          {pc.talks && <span class="pl-chip warn">連立交渉中</span>}
          {pc.unc >= 0.4 && <span class="pl-chip warn">不確実性 {uncLabel(pc.unc)}</span>}
          {pc.q === 'E' && <span class="pl-chip">資料が乏しく一部は推定</span>}
          {pc.gov.est && <span class="pl-chip">政権の構成は推定</span>}
        </div>
        <div class="pl-lead">
          {offs?.hos ? leadK('hos', ld.hosT) : <Kpi label={ld.hosT} value={ld.hos} />}
          {offs?.sec && offs.sec.p !== offs.hos?.p && leadK('sec', '党の最高職')}
          {offs?.hog ? leadK('hog', ld.hogT) : !ld.same && <Kpi label={ld.hogT} value={ld.hog} />}
          <Kpi label="政権" value={govText(pc, st.p)} />
          {pc.comp >= 1 && <Kpi label="政権支持率（ゲーム内推定）" value={pct(pc.appr)} tone={pc.appr < 30 ? 'down' : pc.appr >= 50 ? 'up' : ''} />}
          <Kpi label="次の選挙" value={nx ? days(nx.d) : pc.comp === 0 ? '競争的な選挙なし' : '未定'} sub={nx ? `${nx.name}・${dayLabel(nx.d)}` : undefined} />
        </div>
      </section>
      <div class="seg wrap" role="tablist">{tabs.map(([k, l]) => <button role="tab" aria-selected={tab === k} class={cls(tab === k && 'on')} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'parl' && (
        <>
          {pc.ch.length > 1 && (
            <div class="seg" role="tablist" aria-label="議院">{pc.ch.map((c) => <button role="tab" aria-selected={ch.k === c.k} class={cls(ch.k === c.k && 'on')} onClick={() => setChk(c.k)}>{c.name}</button>)}</div>
          )}
          {ch ? <Parliament st={st} pc={pc} ch={ch} onParty={setParty} /> : <section class="panel"><div class="panel-body"><Empty>議会はありません（またはゲーム開始時点で活動が停止しています）</Empty></div></section>}
          <section class="panel">
            <div class="panel-head"><h2>制度</h2></div>
            <div class="panel-body stack tiny">
              {pc.ch.map((c) => <div>{c.name}：定数{c.n}・{sysLabel(c.sys)}・{c.term ? `任期${c.term}年` : '任期なし'}{c.part && c.part < 1 ? `・${Math.round(c.part * 100)}%ずつ改選` : ''}{c.k === 'up' ? `・権限${c.power === 's' ? 'は強い' : 'は限られる'}` : ''}</div>)}
              {pc.pres && <div>大統領：任期{pc.pres.term}年・{PRES_SYS_NAME[pc.pres.sys] ?? pc.pres.sys}</div>}
              {def && <div>議会の解散：{def.diss ? 'できる' : 'できない'}・{RULE_NAME[def.rules]}</div>}
              <div class="sub">開始時点のデータ：{POL_BASE.label}・品質 {pc.q === 'A' ? 'A（2025〜2026年の結果を確認）' : pc.q === 'B' ? 'B（おおむね2025年時点の資料）' : 'E（資料が乏しく推定を含む）'}</div>
            </div>
          </section>
        </>
      )}
      {tab === 'support' && <Support st={st} pc={pc} onParty={setParty} />}
      {tab === 'pledge' && pc.comp === 2 && <PledgeCompare st={st} pc={pc} />}
      {tab === 'track' && <PledgeTrack st={st} pc={pc} />}
      {tab === 'policy' && <Policy st={st} pc={pc} />}
      {tab === 'people' && <PeopleTab st={st} pc={pc} />}
      {tab === 'history' && <History st={st} pc={pc} onParty={setParty} />}
      {party && st.p[party] && <PartySheet st={st} pc={pc} p={st.p[party]} onClose={() => setParty(null)} />}
    </>
  );
}

function Parliament({ st, pc, ch, onParty }: { st: PolState; pc: PCountry; ch: Chamber; onParty: (id: string) => void }) {
  const rows = chamberRows(st, pc, ch);
  const sm = chamberSummary(pc, ch);
  // 半円は政策の位置（経済の軸）の順に左から並べる。無所属・欠員は右端
  const order = [...rows].sort((a, b) => (a.party && b.party ? a.party.p[0] - b.party.p[0] : a.party ? -1 : b.party ? 1 : 0));
  const appointed = ch.sys === 'ap' || (!Object.keys(ch.seats).length && ch.ind === ch.n);
  return (
    <section class="panel">
      <div class="panel-head"><h2>{ch.name}の構成</h2><span class="tiny sub">定数 {ch.n}</span></div>
      <div class="panel-body pl-hemi">
        <Hemicycle n={ch.n} maj={sm.maj} label={`${ch.name}の議席：${rows.map((r) => `${r.abbr}${r.seats}`).join('、')}`} seats={order.map((r) => ({ id: r.id, color: r.color, n: r.seats, vac: r.role === 'vac', dim: r.role === 'ind' }))} />
        {appointed ? <p class="tiny sub" style={{ margin: 0 }}>議員は任命・間接選挙などで選ばれ、政党ごとの内訳は資料がありません。</p> : (
          <div class="pl-hemi-sum">
            <div><span class="tiny sub">与党</span><b class={cls('num', sm.hasMaj ? 'up' : '')}>{sm.gov}</b><span class="tiny sub">{sm.hasMaj ? '過半数' : sm.withSup ? '閣外協力で過半数' : '過半数に届かず'}</span></div>
            <div><span class="tiny sub">閣外協力</span><b class="num">{sm.sup}</b><span class="tiny sub">&nbsp;</span></div>
            <div><span class="tiny sub">野党ほか</span><b class="num">{sm.opp + sm.ind}</b><span class="tiny sub">{sm.vac ? `欠員${sm.vac}` : ' '}</span></div>
          </div>
        )}
        <ul class="pl-legend">
          {rows.map((r) => (
            <li>
              <button onClick={() => r.party && onParty(r.id)} disabled={!r.party} aria-label={`${r.name} ${r.seats}議席`}>
                <span class="pl-sw" style={{ background: r.role === 'vac' ? 'transparent' : r.color }} />
                <span class="nm"><span class="ellipsis">{r.name}{r.role === 'gov' && <span class="pl-role gov">与党</span>}{r.role === 'sup' && <span class="pl-role sup">閣外協力</span>}</span>
                  <span class="tiny sub">{pct(r.pct)}{r.party ? `・支持 ${pct(r.party.sup)}` : ''}</span></span>
                <span class="seat"><b class="num">{r.seats}</b>{r.prev !== null && <span class={cls('tiny num', r.seats - r.prev > 0 ? 'up' : r.seats - r.prev < 0 ? 'down' : 'sub')}>{r.seats - r.prev > 0 ? '+' : ''}{r.seats - r.prev}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
        <p class="tiny sub" style={{ margin: 0 }}>政党を押すと詳しい情報を表示します。増減は前回の選挙との比較です。支持率はゲーム内の推定値です。</p>
      </div>
    </section>
  );
}

function Support({ st, pc, onParty }: { st: PolState; pc: PCountry; onParty: (id: string) => void }) {
  const ser = supportSeries(st, pc, 6);
  const ap = approvalSeries(pc);
  const ps = Object.values(st.p).filter((p) => p.iso === pc.iso && p.alive).sort((a, b) => b.sup - a.sup);
  if (pc.comp === 0) return <section class="panel"><div class="panel-body"><Empty>この国では競争的な選挙が行われないため、政党の支持率を推定していません。</Empty></div></section>;
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>政党の支持率の推移</h2><span class="tiny sub">ゲーム内の推定値</span></div>
        <div class="panel-body stack pl-chart">
          <LineChart label="政党の支持率の推移" series={ser.map((s) => ({ color: s.color, pts: s.pts, name: s.abbr }))} />
          <div class="pl-keys">{ser.map((s) => <span><i class="pl-sw" style={{ background: s.color }} />{s.abbr}</span>)}</div>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>政権支持率の推移</h2></div>
        <div class="panel-body pl-chart"><LineChart label="政権支持率の推移" series={[{ color: 'var(--accent)', pts: ap, name: '政権支持率' }]} h={120} /></div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>政党の支持率（いま）</h2></div>
        <div class="panel-body pl-list">
          {ps.map((p) => (
            <button class="pl-row" style={{ all: 'unset', boxSizing: 'border-box', display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', width: '100%', cursor: 'pointer', minHeight: 44 }} onClick={() => onParty(p.id)}>
              <span class="pl-sw" style={{ background: partyColor(p) }} />
              <div class="pl-row-main"><b class="ellipsis">{p.ja}</b><span class="tiny sub">{roleOf(pc, p.id)}{p.poll ? `・公表値 ${p.poll.v}%（${p.poll.src}）` : '・公表された支持率の資料なし'}</span></div>
              <div class="pl-row-right"><b class="num">{pct(p.sup)}</b><span class="tiny sub">ゲーム内推定</span></div>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function Policy({ st, pc }: { st: PolState; pc: PCountry }) {
  const laws = lawsOf(st, pc.iso);
  const pr = policyRows(pc);
  const open = laws.filter((l) => l.st === 'prop' || l.st === 'debate' || l.st === 'vote');
  const act = laws.filter((l) => l.st === 'passed' || l.st === 'active');
  const done = laws.filter((l) => l.st === 'failed' || l.st === 'ended').slice(0, 12);
  const groups: [string, string][] = [['econ', '経済・財政'], ['trade', '貿易・外交・安全保障'], ['ind', '産業']];
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>審議中の法案</h2></div>
        <div class="panel-body pl-list">{open.length ? open.map((l) => <LawLine l={l} />) : <Empty>審議中の法案はありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>成立・施行中の政策</h2></div>
        <div class="panel-body pl-list">{act.length ? act.map((l) => <LawLine l={l} />) : <Empty>ゲーム開始後に成立した法案はありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>政策の現状</h2><span class="tiny sub">ゲーム内の水準</span></div>
        <div class="panel-body stack">
          {groups.map(([g, name]) => (
            <div class="stack" style={{ gap: 6 }}>
              <b class="tiny">{name}</b>
              <div class="pl-pol">{pr.filter((x) => x.g === g).map((x) => <><span class="tiny">{x.name}</span><span class={cls('v', x.label === '中立' ? 'sub' : '')}>{x.label}</span></>)}</div>
            </div>
          ))}
          <p class="tiny sub" style={{ margin: 0 }}>政権が変わっても政策はすぐには変わらず、法案が成立・施行されて初めて変わります。中央銀行の金利は政府から独立して決まります。</p>
        </div>
      </section>
      {done.length > 0 && (
        <section class="panel">
          <div class="panel-head"><h2>否決・終了した法案</h2></div>
          <div class="panel-body pl-list">{done.map((l) => <LawLine l={l} />)}</div>
        </section>
      )}
    </>
  );
}

function LawLine({ l }: { l: import('../../../engine/politics/types').Law }) {
  const sec = lawSectors(l);
  const when = l.st === 'passed' ? `施行 ${dayLabel(l.de)}` : l.st === 'active' ? `効果は${dayLabel(l.du)}まで` : l.st === 'failed' || l.st === 'ended' ? dayLabel(l.dv) : `採決 ${dayLabel(l.dv)}ごろ`;
  return (
    <div class="pl-law">
      <div class="pl-law-top"><b>{lawName(l)}</b><span class={cls('pl-chip', l.st === 'active' && 'gold', l.st === 'failed' && 'warn')}>{LAW_STAGE[l.st]}</span>{l.amend > 0 && <span class="pl-chip">修正あり</span>}{l.byRef && <span class="pl-chip">国民投票</span>}</div>
      <span class="tiny sub">{lawDesc(l)}</span>
      <span class="tiny sub">{when}{l.yes + l.no > 0 ? `・賛成${l.yes} 反対${l.no}` : ''}{l.yesUp !== null ? `（上院 賛成${l.yesUp} 反対${l.noUp}）` : ''}</span>
      {sec.length > 0 && <span class="tiny">関係する業種：{sec.map((s) => <span class={cls(s.dir > 0 ? 'up' : 'down')}>{SECTOR_MAP[s.s]?.name ?? s.s}{s.dir > 0 ? '（追い風）' : '（向かい風）'} </span>)}</span>}
    </div>
  );
}

function History({ st, pc, onParty }: { st: PolState; pc: PCountry; onParty: (id: string) => void }) {
  const govs = [...pc.govs].reverse();
  const els = [...pc.els].reverse();
  const lin = lineage(st, pc.iso);
  return (
    <>
      <LeaderHistory st={st} pc={pc} />
      <section class="panel">
        <div class="panel-head"><h2>選挙の結果</h2></div>
        <div class="panel-body pl-list">{els.length ? els.map((e) => <ElLine st={st} e={e} />) : <Empty>ゲーム開始後の選挙はまだありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>歴代の政権</h2><span class="tiny sub">開始時と終了時の成長率・物価・失業率</span></div>
        <div class="panel-body pl-list">{govs.map((g) => (
          <div class="pl-ev">
            <b>{g.label}</b>
            <span class="tiny sub">{g.d0 <= st.start ? `ゲーム開始時点（${POL_BASE.label}）` : dayLabel(g.d0)} 〜 {g.d1 === null ? '現在' : `${dayLabel(g.d1)}（${g.end}）`}</span>
            <span class="tiny sub">成長率 {g.e0[0].toFixed(1)}%→{g.e1 ? `${g.e1[0].toFixed(1)}%` : '—'}・物価 {g.e0[1].toFixed(1)}%→{g.e1 ? `${g.e1[1].toFixed(1)}%` : '—'}・失業率 {g.e0[2].toFixed(1)}%→{g.e1 ? `${g.e1[2].toFixed(1)}%` : '—'}</span>
          </div>
        ))}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>政党の系譜</h2><span class="tiny sub">結成・分裂・合併・解散</span></div>
        <div class="panel-body pl-list">{lin.length ? lin.slice(0, 30).map(({ p, from, into }) => (
          <button class="pl-ev" style={{ all: 'unset', boxSizing: 'border-box', display: 'grid', gap: 2, padding: '9px 0', cursor: 'pointer', width: '100%' }} onClick={() => onParty(p.id)}>
            <b>{p.ja}{!p.alive && <span class="pl-role">{p.end?.why === 'merge' ? '合併' : p.end?.why === 'absorb' ? '合流' : '解散'}</span>}</b>
            <span class="tiny sub">{p.born != null && p.born > st.start ? `${dayLabel(p.born)}に結成` : '開始時点から存在'}{from.length ? `（${from.map((x) => x.abbr).join('・')}から）` : ''}{into ? `→ ${into.abbr}へ` : ''}{p.end ? `・${dayLabel(p.end.d)}` : ''}</span>
          </button>
        )) : <Empty>ゲーム開始後の政党の変化はまだありません</Empty>}</div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>政治の出来事</h2></div>
        <div class="panel-body pl-list">{[...pc.ev].reverse().slice(0, 40).map((e) => <div class="pl-ev"><span class="t">{e.t}</span><span class="tiny sub">{dayLabel(e.d)}</span></div>)}</div>
      </section>
    </>
  );
}

function ElLine({ st, e }: { st: PolState; e: ElRec }) {
  const top = e.r.filter((x) => x[2] > 0 || e.k === 'pres').slice(0, 5);
  return (
    <div class="pl-ev">
      <b>{EL_KIND[e.k]}{e.change && <span class="pl-role gov">政権交代</span>}</b>
      <span class="tiny sub">{dayLabel(e.d)}{e.turnout ? `・投票率 ${e.turnout}%` : ''}</span>
      {e.k !== 'ref' && e.k !== 'lead' && <span class="tiny">{top.map((x) => `${st.p[x[0]]?.abbr ?? x[0]} ${e.k === 'pres' ? `${x[1]}%` : `${x[2]}議席（${x[1]}%）${x[3] ? `${x[3] > 0 ? '+' : ''}${x[3]}` : ''}`}`).join('・')}</span>}
      {e.note && <span class="tiny sub">{e.note}</span>}
      {e.mkt && (e.mkt.stk !== 0 || e.mkt.fx !== 0) && <span class="tiny sub">市場の反応：株価 {e.mkt.stk > 0 ? '+' : ''}{e.mkt.stk}%・通貨 {e.mkt.fx > 0 ? '+' : ''}{e.mkt.fx}%（予想との差 {Math.round(e.surprise * 100)}%）</span>}
    </div>
  );
}

function PartySheet({ st, pc, p, onClose }: { st: PolState; pc: PCountry; p: Party; onClose: () => void }) {
  const seat = (k: 'lo' | 'up') => pc.ch.find((c) => c.k === k)?.seats[p.id] ?? 0;
  const lo = pc.ch.find((c) => c.k === 'lo');
  return (
    <Modal title={p.ja} onClose={onClose}>
      <div class="stack">
        <div class="row" style={{ gap: 8, alignItems: 'center' }}><span class="pl-sw" style={{ background: partyColor(p), width: 18, height: 18 }} /><span class="tiny sub">{partyName(p)}{p.abbr !== p.ja ? `（${p.abbr}）` : ''}</span></div>
        <div class="pl-kpis">
          <Kpi label={lo?.name ?? '議席'} value={`${seat('lo')}議席`} sub={lo?.prev ? `前回 ${lo.prev[p.id] ?? 0}` : p.seat0 ? `開始時 ${p.seat0.lo}` : undefined} />
          {pc.ch.some((c) => c.k === 'up') && <Kpi label={pc.ch.find((c) => c.k === 'up')!.name} value={`${seat('up')}議席`} />}
          <Kpi label="支持率（ゲーム内推定）" value={pct(p.sup)} />
          <Kpi label="公表された支持率" value={p.poll ? `${p.poll.v}%` : '資料なし'} sub={p.poll ? `${p.poll.src}・${p.poll.d}` : undefined} />
          <Kpi label="立場" value={roleOf(pc, p.id)} />
          <Kpi label="設立" value={p.founded ? `${p.founded}年` : p.born != null && p.born > st.start ? dayLabel(p.born) : '不明'} />
        </div>
        <div class="stack" style={{ gap: 8 }}>
          <b class="tiny">政策の位置（ゲーム内の簡略化した設定）</b>
          {AXIS_SHORT.map((name, i) => (
            <div class="pl-axis">
              <span class="tiny">{name}</span>
              <div class="pl-axis-track"><i style={{ left: `${i === 3 ? (p.p[i] / 2) * 100 : ((p.p[i] + 2) / 4) * 100}%` }} /></div>
              <div class="pl-axis-ends tiny sub"><span>{AXIS_ENDS[i][0]}</span><span>{AXIS_ENDS[i][1]}</span></div>
            </div>
          ))}
        </div>
        <div class="tiny">主な支持基盤：{basisOf(p).join('・')}</div>
        <div class="tiny sub">{srcLabel(p)}{!p.alive && p.end ? `。${dayLabel(p.end.d)}に${p.end.why === 'merge' ? '合併' : p.end.why === 'absorb' ? '他党に合流' : '解散'}` : ''}</div>
        <p class="tiny sub" style={{ margin: 0 }}>政策の位置は政党の公約をゲーム用に単純化したもので、政党の良し悪しを評価するものではありません。</p>
      </div>
    </Modal>
  );
}

// ========================= 通知の設定 =========================
const MODES: [NoteMode, string, string][] = [
  ['major', '主要国だけ（おすすめ）', '名目GDPの上位15か国。ゲーム内の経済規模に合わせて見直します'],
  ['top10', '上位10か国', ''], ['top20', '上位20か国', ''],
  ['list', '指定した国だけ', ''],
  ['change', '政権交代だけ', '主要国の政権交代'],
  ['policy', '重要な政策だけ', '主要国の税・関税・経済対策・予算など'],
  ['all', 'すべての国', '通知が多くなります'],
  ['off', '通知しない', '出来事は各国の履歴に残ります'],
];
function Settings() {
  rev.value;
  const st = pol();
  const set: PolSettings = { ...DEFAULT_POL_SETTINGS, ...st.set };
  const save = (patch: Partial<PolSettings>) => { st.set = { ...st.set, ...patch }; game.afterChange(); };
  const [add, setAdd] = useState('');
  const all = countryRows(st, views()).sort((a, b) => a.rank - b.rank);
  return (
    <>
      <section class="panel">
        <div class="panel-head"><h2>通知する国と出来事</h2></div>
        <div class="panel-body stack">
          {MODES.map(([k, label, sub]) => (
            <label class="row" style={{ gap: 10, alignItems: 'flex-start', minHeight: 44 }}>
              <input type="radio" name="pl-mode" checked={set.mode === k} onChange={() => save({ mode: k })} />
              <span><b>{label}</b>{sub && <span class="tiny sub" style={{ display: 'block' }}>{sub}</span>}</span>
            </label>
          ))}
          {set.mode === 'list' && (
            <div class="stack" style={{ gap: 6 }}>
              <div class="row wrap" style={{ gap: 6 }}>{set.list.map((iso) => <button class="pl-chip" onClick={() => save({ list: set.list.filter((x) => x !== iso) })} aria-label={`${ctyName(iso)}を外す`}>{ctyFlag(iso)} {ctyName(iso)} ×</button>)}</div>
              <select class="input" aria-label="通知する国を追加" value={add} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setAdd(''); if (v && !set.list.includes(v)) save({ list: [...set.list, v] }); }}>
                <option value="">国を追加…</option>{all.map((r) => <option value={r.iso}>{r.name}</option>)}
              </select>
            </div>
          )}
          <p class="tiny sub" style={{ margin: 0 }}>すべての国の政治はいつも動いています。通知しない国の出来事も、各国の画面と「世界の政治」に記録されます。同じ出来事は二度通知しません。</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>そのほか</h2></div>
        <div class="panel-body stack">
          <label class="row" style={{ gap: 10, alignItems: 'flex-start', minHeight: 44 }}><input type="checkbox" checked={set.bigExc} onChange={(e) => save({ bigExc: (e.target as HTMLInputElement).checked })} /><span><b>世界経済への影響が大きい出来事は、対象外の国でも通知する</b><span class="tiny sub" style={{ display: 'block' }}>初期設定はオフです</span></span></label>
          <label class="row" style={{ gap: 10, alignItems: 'flex-start', minHeight: 44 }}><input type="checkbox" checked={set.live} onChange={(e) => save({ live: (e.target as HTMLInputElement).checked })} /><span><b>主要国の選挙で開票速報を表示する</b><span class="tiny sub" style={{ display: 'block' }}>開票の進み方と市場の反応を見られます（いつでも飛ばせます）</span></span></label>
          <label class="row" style={{ gap: 10, alignItems: 'flex-start', minHeight: 44 }}><input type="checkbox" checked={set.pause} onChange={(e) => save({ pause: (e.target as HTMLInputElement).checked })} /><span><b>主要国の選挙の結果が出たら時間を止める</b><span class="tiny sub" style={{ display: 'block' }}>初期設定はオフ（ふだんの選挙では止まりません）</span></span></label>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>データの出典</h2></div>
        <div class="panel-body stack tiny">
          <div>基準日：{POL_BASE.label}（開発時に確認：{POL_BASE.fetched}）。ゲームの実行中に外部へは接続しません。</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{POL_SOURCES.map((s) => <li>{s}</li>)}</ul>
          <div class="sub">国名・国旗・政党名・開始時点の議席は実在のもの、それ以降はゲーム内の架空の出来事です。</div>
        </div>
      </section>
    </>
  );
}

export function PoliticsApp({ path }: { path: string }) {
  if (!game.wx.ready) return <Empty>世界経済の準備中です</Empty>;
  const parts = path.split('/').filter(Boolean);
  let body: ComponentChildren;
  if (parts[1] === 'c' && parts[2]) body = <Country iso={parts[2]} sub={parts[3]} />;
  else if (parts[1] === 'p' && parts[2]) body = <PersonPage id={Number(parts[2])} />;
  else if (parts[1] === 'elections') body = <Elections />;
  else if (parts[1] === 'cal') body = <Calendar />;
  else if (parts[1] === 'list') body = <List />;
  else if (parts[1] === 'settings') body = <Settings />;
  else body = <Home />;
  return <Shell path={path}>{body}</Shell>;
}

export { regimesOf };
