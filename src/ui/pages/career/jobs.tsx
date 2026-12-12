// 求人検索・求人詳細（転職サイト風）
import { useMemo, useState } from 'preact/hooks';
import { ArrowLeft, BookOpen, Clock, MapPin, Send, Users, Building2, Route as RouteIcon } from 'lucide-preact';
import { game, rev, toast, navigate, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, isMobile, useKept } from '../../components/common';
import { CountryLink } from '../../components/wx/util';
import { sfx } from '../../sfx';
import { FIELD_NAME, JOB_MAP, DEGREE_LEVEL_NAME, ladderOf, type Field, type JobDef } from '../../../engine/career/jobs';
import { SKILL_MAP, type SkillId } from '../../../engine/career/skills';
import { CERT_MAP } from '../../../engine/career/certs';
import { COURSE_DEFS } from '../../../engine/career/courses';
import type { Listing } from '../../../engine/career/types';
import { specName } from '../../../engine/career/sim';
import { expFieldsOf } from '../../../engine/career/roadmap';
import { ChanceTag, CertBadge, EmployerLogo, NeedChip, Rate, Section, yenFull, yenM } from './parts';

const C = () => game.career;
const TYPE_NAME: Record<string, string> = { full: '正社員', contract: '契約社員', part: 'アルバイト・パート' };

function annual(l: Listing) {
  const j = JOB_MAP[l.job];
  const p = l.base * ladderOf(j)[C().startRank(j)]?.mult;
  return Math.round(p * 12 + (l.type === 'part' ? 0 : p * l.traits.bonusMonths * (l.type === 'contract' ? 0.5 : 1)));
}

export function JobsPage({ job }: { job?: string }) {
  rev.value;
  const c = C();
  const [q, setQ] = useKept('jobs.q', '');
  const [field, setField] = useKept<'all' | Field>('jobs.field', 'all');
  const [only, setOnly] = useKept('jobs.only', false);
  const [type, setType] = useKept<'all' | 'full' | 'contract' | 'part'>('jobs.type', 'all');
  const [loc, setLoc] = useKept<'all' | 'home' | 'abroad'>('jobs.loc', 'all');
  const [sort, setSort] = useKept<'pay' | 'chance' | 'new'>('jobs.sort', 'pay');
  const jf = job && JOB_MAP[job] ? job : null;
  const rows = useMemo(() => {
    let L = c.st.listings.map((l) => ({ l, j: JOB_MAP[l.job], ch: c.check(JOB_MAP[l.job], l), p: c.chance(l) }));
    if (jf) L = L.filter((x) => x.l.job === jf);
    if (q.trim()) { const k = q.trim(); L = L.filter((x) => x.j.name.includes(k) || x.l.name.includes(k) || x.j.desc.includes(k)); }
    if (field !== 'all') L = L.filter((x) => x.j.field === field);
    if (only) L = L.filter((x) => x.ch.ok);
    if (type !== 'all') L = L.filter((x) => x.l.type === type);
    if (loc !== 'all') L = L.filter((x) => (loc === 'home') === (x.l.cty === 'mizuho'));
    L.sort((a, b) => (sort === 'pay' ? b.l.base - a.l.base : sort === 'chance' ? b.p - a.p : b.l.posted - a.l.posted));
    return L;
  }, [rev.value, q, field, only, type, loc, sort, jf]);
  const fields = [...new Set(c.st.listings.map((l) => JOB_MAP[l.job].field))];
  const hm = c.hiringMult();
  return (
    <div class="stack">
      <div class="page-head">
        <div><h1>求人検索</h1><p>株式市場の企業と病院・事務所などが求人を掲載。業績が悪い企業は採用を絞り、好景気では求人が増えます。</p></div>
        <div class="cr-market"><span class="l">求人の多さ</span><span class={cls('num', hm >= 1.1 ? 'up' : hm < 0.8 ? 'down' : '')}>{hm >= 1.2 ? '売り手市場' : hm >= 1 ? 'ふつう' : hm >= 0.7 ? 'やや少ない' : '就職難'}</span><span class="tiny sub">掲載{c.st.listings.length}件</span></div>
      </div>
      {jf && <JobSummary j={JOB_MAP[jf]} />}
      <div class="cr-filters">
        <input class="input" type="search" placeholder="職種・企業名で検索" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="キーワード" />
        <select class="input" value={field} onChange={(e) => setField(e.currentTarget.value as any)} aria-label="分野"><option value="all">すべての分野</option>{fields.map((f) => <option value={f}>{FIELD_NAME[f]}</option>)}</select>
        <select class="input" value={type} onChange={(e) => setType(e.currentTarget.value as any)} aria-label="雇用形態"><option value="all">雇用形態：すべて</option><option value="full">正社員</option><option value="contract">契約社員</option><option value="part">アルバイト・パート</option></select>
        <select class="input" value={loc} onChange={(e) => setLoc(e.currentTarget.value as any)} aria-label="勤務地"><option value="all">勤務地：すべて</option><option value="home">国内（瑞穂国）</option><option value="abroad">海外</option></select>
        <div class="seg" role="group" aria-label="並び順">{([['pay', '月給'], ['chance', '採用見込み'], ['new', '新着']] as const).map(([k, l]) => <button class={cls(sort === k && 'on')} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
        <label class="cr-check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.currentTarget.checked)} />応募できる求人だけ</label>
      </div>
      {jf && <a class="cr-link small" href={hrefOf('/career/jobs')}>← すべての求人を表示</a>}
      {rows.length ? <div class="cr-jobs">{rows.map(({ l, j, ch, p }) => <JobCard l={l} j={j} ok={ch.ok} gaps={ch.gaps.length} p={p} />)}</div>
        : <Empty>{jf ? '現在この職業の求人はありません。景気や業績が回復すると掲載されます。' : '条件に合う求人はありません。'}</Empty>}
    </div>
  );
}

function JobCard({ l, j, ok, gaps, p }: { l: Listing; j: JobDef; ok: boolean; gaps: number; p: number }) {
  rev.value;
  const c = C();
  const applied = c.st.apps.some((a) => a.listing.id === l.id && ['doc', 'interview', 'offer'].includes(a.stage));
  const isNew = c.day - l.posted <= 3;
  return (
    <a class={cls('cr-job', !ok && 'locked')} href={hrefOf(`/career/listing/${l.id}`)}>
      <div class="cr-job-top">
        <EmployerLogo e={l.emp} size={isMobile.value ? 38 : 44} />
        <div class="grow">
          <div class="cr-job-title">{j.name}{l.intern && <span class="tag gold">インターン</span>}{isNew && <span class="tag pos">NEW</span>}</div>
          <div class="cr-job-co ellipsis">{l.name}</div>
        </div>
        <div class="cr-job-pay"><span class="v num">{yenM(l.base)}</span><span class="tiny sub">月給〜</span></div>
      </div>
      <div class="cr-job-meta">
        <span><MapPin />{l.cty === 'mizuho' ? l.city : `海外・${l.city}`}</span>
        <span><Building2 />{TYPE_NAME[l.type]}</span>
        <span><Clock />{l.intern ? 4 : j.hours}h＋残業{Math.round(j.ot * l.traits.otMult * 10) / 10}h</span>
        <span><Users />募集{l.openings}名・倍率{l.ratio}倍</span>
      </div>
      <div class="cr-job-needs">
        {(Object.entries(j.skills) as [SkillId, number][]).slice(0, 4).map(([k, v]) => <NeedChip id={k} need={v} link={false} />)}
        {(j.certs ?? []).map((x) => <span class={cls('cr-need', c.hasCert(x) ? 'ok' : 'ng')}>資格：{CERT_MAP[x].name}</span>)}
      </div>
      <div class="cr-job-foot">
        {applied ? <span class="tag gold">応募済み</span> : <ChanceTag p={p} />}
        {ok && gaps > 0 && <span class="tiny sub">推奨スキルに{gaps}項目不足（経験で補える可能性あり）</span>}
        <span class="tiny sub grow right">締切 {dayLabel(l.until)}</span>
      </div>
    </a>
  );
}

/** 職業の解説（求人の有無にかかわらず） */
function JobSummary({ j }: { j: JobDef }) {
  rev.value;
  const c = C();
  const ch = c.check(j);
  return (
    <section class="panel cr-jobsum">
      <div class="panel-body">
        <div class="row wrap between">
          <div><h2 style={{ fontSize: 17 }}>{j.name}</h2><p class="small sub">{FIELD_NAME[j.field]}・{j.desc}</p></div>
          <div class="right"><span class="num gold" style={{ fontSize: 20 }}>{yenM(j.pay * c.wageIdx())}〜</span><div class="tiny sub">月給の目安（一般社員）</div></div>
        </div>
        <div class="cr-jobsum-grid">
          <div><span class="l">将来性</span><Rate n={c.outlook(j)} /></div>
          <div><span class="l">雇用安定性</span><Rate n={j.stability} /></div>
          <div><span class="l">疲労度</span><Rate n={j.fatigue} /></div>
          <div><span class="l">ストレス</span><Rate n={j.stress} /></div>
        </div>
        <Requirements j={j} />
        {!ch.ok && <p class="small down" style={{ marginTop: 6 }}>{ch.blocks.join('／')}</p>}
        {c.st.job?.job !== j.id && <a class="btn block" style={{ marginTop: 10 }} href={hrefOf(`/career/roadmap/goal/job:${j.id}`)}><RouteIcon />この職業までのロードマップ</a>}
      </div>
    </section>
  );
}

function Requirements({ j, l }: { j: JobDef; l?: Listing }) {
  rev.value;
  const c = C();
  const fields = expFieldsOf(j);
  const ex = c.expYears(fields);
  return (
    <div class="cr-reqs">
      <div class="cr-req"><span class="l">必要スキル（推奨）</span><div class="cr-job-needs">{(Object.entries(j.skills) as [SkillId, number][]).map(([k, v]) => <NeedChip id={k} need={v} />)}{!Object.keys(j.skills).length && <span class="small sub">未経験歓迎</span>}{l?.lang && <NeedChip id={l.lang.skill} need={l.lang.lv} />}</div></div>
      <div class="cr-req"><span class="l">必須資格</span><div class="row wrap">{j.certs?.length ? j.certs.map((x) => <span class={cls('cr-need', c.hasCert(x) ? 'ok' : 'ng')}><CertBadge id={x} size={18} held={c.hasCert(x)} />{CERT_MAP[x].name}</span>) : <span class="small sub">なし</span>}{j.expOrCert && <span class="small sub">（実務経験の代わりに：{j.expOrCert.certs.map((x) => CERT_MAP[x].name).join('・')}）</span>}</div></div>
      <div class="cr-req"><span class="l">必要学歴</span><span class={cls('small', j.degree !== undefined && c.degreeLevel() < j.degree && 'down')}>{j.degree !== undefined ? `${DEGREE_LEVEL_NAME[j.degree]}以上` : '不問'}{j.spec?.length ? `（${j.spec.map(specName).join('・')}の学位）` : ''}</span></div>
      <div class="cr-req"><span class="l">実務経験</span><span class={cls('small', (j.exp ?? 0) > ex && 'down')}>{j.exp || j.expOrCert ? `${fields.map((f) => FIELD_NAME[f]).join('・')}で${j.exp ?? j.expOrCert!.years}年以上（あなた：${ex.toFixed(1)}年）` : '不問'}{j.mgmtExp ? `・管理職経験${j.mgmtExp}年以上（あなた：${((c.st.exp.mgmt ?? 0) / 240).toFixed(1)}年）` : ''}</span></div>
    </div>
  );
}

export function ListingPage({ id }: { id: number }) {
  rev.value;
  const c = C();
  const l = c.st.listings.find((x) => x.id === id) ?? c.st.apps.find((a) => a.listing.id === id)?.listing;
  if (!l) return <Empty>求人が見つかりません（掲載が終了した可能性があります）。<div><a class="btn" href={hrefOf('/career/jobs')}>求人検索へ</a></div></Empty>;
  const j = JOB_MAP[l.job];
  const ch = c.check(j, l);
  const p = c.chance(l);
  const open = c.st.listings.some((x) => x.id === id);
  const applied = c.st.apps.some((a) => a.listing.id === l.id && ['doc', 'interview', 'offer'].includes(a.stage));
  const rank = c.startRank(j);
  const lad = ladderOf(j);
  const t = l.traits;
  const missing = ch.gaps.map((g) => g.skill);
  const courses = COURSE_DEFS.filter((x) => missing.some((k) => (x.gains[k] ?? 0) >= 0.3) && x.cap > c.level(Object.keys(x.gains)[0] as SkillId) && x.cat !== 'cert').sort((a, b) => a.diff - b.diff || a.cost - b.cost).slice(0, 4);
  const apply = () => { const x = c.apply(l.id); if (!x.ok) { toast(x.error ?? '応募できません', 'neg'); sfx.play('error'); } else { toast(`${l.name}に応募しました。書類選考の結果は2日後`, 'pos'); navigate('/career/apps'); } };
  return (
    <div class="stack">
      <a class="cr-link small" href={hrefOf('/career/jobs')}><ArrowLeft style={{ width: 14, height: 14, verticalAlign: -2 }} /> 求人一覧に戻る</a>
      <section class="panel cr-listing">
        <div class="cr-listing-head">
          <EmployerLogo e={l.emp} size={64} />
          <div class="grow">
            <div class="tiny sub">{FIELD_NAME[j.field]}・{TYPE_NAME[l.type]}{l.intern ? '・インターンシップ' : ''}</div>
            <h1>{j.name}</h1>
            <div class="row wrap small">{l.emp.kind === 'co' ? <a class="cr-link" href={hrefOf(`/stock/${l.emp.id}`)}>{l.name}</a> : <span>{l.name}（非上場）</span>}<CountryLink id={l.cty} />・{l.city}</div>
          </div>
          <div class="cr-listing-pay">
            <span class="l">月給</span><span class="v num">{yenFull(l.base)}〜</span>
            <span class="s">想定年収 <b class="num">{yenM(annual(l))}</b>（入社時の役職：{lad[rank].name}）</span>
          </div>
        </div>
        <div class="cr-listing-cta">
          {applied ? <span class="tag gold">応募済み・選考中</span> : <ChanceTag p={p} />}
          <span class="small sub">募集{l.openings}名・応募倍率{l.ratio}倍・掲載 {dayLabel(l.posted)}〜{dayLabel(l.until)}</span>
          <button class="btn gold lg" disabled={!open || applied || !ch.ok} onClick={apply} data-sfx="none"><Send />{ch.ok ? 'この求人に応募する' : '応募条件を満たしていません'}</button>
        </div>
        {!ch.ok && <ul class="cr-blocks">{ch.blocks.map((b) => <li>{b}</li>)}</ul>}
      </section>
      <div class="grid g-12">
        <Section class="span-7" title="仕事内容と応募条件">
          <p class="small" style={{ marginBottom: 10 }}>{j.desc}</p>
          <Requirements j={j} l={l} />
          {courses.length > 0 && (
            <div class="cr-suggest">
              <h3 class="cr-h3"><BookOpen />不足スキルを習得できる講座</h3>
              {courses.map((x) => <a class="cr-reach-row" href={hrefOf(`/learn/course/${x.id}`)}><span class="grow"><b>{x.name}</b><span class="tiny sub">{x.hours}時間・難易度{x.diff}・上限Lv{x.cap}</span></span><span class="num">{x.cost ? yenFull(x.cost) : '無料'}</span></a>)}
            </div>
          )}
        </Section>
        <Section class="span-5" title="待遇・働き方">
          <dl class="cr-dl">
            <dt>賞与</dt><dd>{l.type === 'part' ? 'なし' : `年${t.bonusMonths}か月分（業績連動）`}</dd>
            <dt>労働時間</dt><dd>{l.intern ? 4 : j.hours}時間／日・平均残業{Math.round(j.ot * t.otMult * 10) / 10}時間</dd>
            <dt>福利厚生</dt><dd>{t.benefits.join('・')}</dd>
            <dt>企業文化</dt><dd>{t.culture}</dd>
            {t.stock > 0 && l.emp.kind === 'co' && <><dt>株式報酬</dt><dd>年収の約{Math.round(t.stock * 100)}%（自社株）</dd></>}
          </dl>
          <div class="cr-jobsum-grid" style={{ marginTop: 10 }}>
            <div><span class="l">企業の成長性</span><Rate n={t.growth} /></div>
            <div><span class="l">雇用安定性</span><Rate n={Math.round((t.stability + j.stability) / 2)} /></div>
            <div><span class="l">昇進可能性</span><Rate n={j.track === 'none' ? 1 : t.promo} /></div>
            <div><span class="l">社員教育</span><Rate n={t.training} /></div>
            <div><span class="l">従業員満足度</span><Rate n={t.sat} /></div>
            <div><span class="l">職業の将来性</span><Rate n={c.outlook(j)} /></div>
          </div>
          <p class="tiny sub" style={{ marginTop: 8 }}>職業の将来性は産業の需要（世界経済）とAI・ロボットによる自動化の進み具合から計算しています。</p>
        </Section>
      </div>
    </div>
  );
}
