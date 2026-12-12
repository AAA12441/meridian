// 学習・スキル：スキル一覧・スキルツリー・講座・受講中・教育機関・資格試験・学習履歴
import { useMemo, useState } from 'preact/hooks';
import { ArrowDown, ArrowLeft, ArrowUp, Award, BookOpen, CalendarClock, CalendarPlus, Clock, GraduationCap, Lock, Play, Repeat, School, Star, Users, X } from 'lucide-preact';
import { game, rev, toast, navigate, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Toggle, isMobile, useKept } from '../../components/common';
import { sfx } from '../../sfx';
import { SKILL_CAT_NAME, SKILL_DEFS, SKILL_MAP, TIERS, levelOf, tierOf, xpAt, type SkillCat, type SkillId } from '../../../engine/career/skills';
import { COURSE_CAT_NAME, COURSE_DEFS, COURSE_MAP, PROVIDER_MAP, PROVIDERS, type CourseCat, type CourseDef } from '../../../engine/career/courses';
import { CERT_DEFS, CERT_MAP, type CertDef } from '../../../engine/career/certs';
import { JOB_DEFS, JOB_MAP, FIELD_NAME, DEGREE_LEVEL_NAME, type JobDef } from '../../../engine/career/jobs';
import { MODE_NAME, PROGRAMS, PROGRAM_MAP, SCHOOLS, SCHOOL_KIND_NAME, SCHOOL_MAP, HOURS_PER_YEAR, type ProgramDef, type StudyMode } from '../../../engine/career/schools';
import { MAX_QUEUE, specName } from '../../../engine/career/sim';
import { CAT_HUE, CertBadge, CourseThumb, Meter, NeedChip, Section, SkillIcon, SkillLevel, hrs, yenFull, yenM } from './parts';

const C = () => game.career;
const r = (x: { ok: boolean; error?: string }, okMsg?: string) => { if (!x.ok) { toast(x.error ?? '実行できません', 'neg'); sfx.play('error'); } else if (okMsg) toast(okMsg, 'pos'); return x.ok; };
const feeLabel = (v: number) => (v > 0 ? yenFull(v) : '無料');

function skillState(id: SkillId): 'own' | 'open' | 'lock' {
  const c = C();
  if (c.level(id) >= 20) return 'own';
  return SKILL_MAP[id].pre.every((p) => c.level(p) >= 10) ? 'open' : 'lock';
}
function jobsNeeding(id: SkillId) { return JOB_DEFS.filter((j) => (j.skills[id] ?? 0) > 0).sort((a, b) => a.pay - b.pay); }
function coursesFor(id: SkillId) { return COURSE_DEFS.filter((c) => (c.gains[id] ?? 0) >= 0.25).sort((a, b) => a.diff - b.diff || a.cost - b.cost); }

// ===================== スキル一覧 =====================
export function SkillsPage() {
  rev.value;
  const c = C();
  const cats = Object.keys(SKILL_CAT_NAME) as SkillCat[];
  const total = SKILL_DEFS.reduce((a, d) => a + c.level(d.id), 0);
  const top = [...SKILL_DEFS].sort((a, b) => c.level(b.id) - c.level(a.id)).slice(0, 3);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>スキル一覧</h1><p>各スキルはLv0〜100。レベルが上がるほど次のレベルに必要な経験値が増えます。講座・学校・実務・副業で経験値を得ます。</p></div>
        <div class="cr-market"><span class="l">合計レベル</span><span class="num gold">{total}</span><span class="tiny sub">得意：{top.map((d) => d.name).join('・')}</span></div></div>
      <div class="cr-tiers">{TIERS.map((t, i) => <span><b class="num">{t.min}{TIERS[i + 1] ? `〜${TIERS[i + 1].min - 1}` : '〜100'}</b>{t.name}</span>)}</div>
      <div class="grid g-12">
        {cats.map((k) => (
          <Section class="span-6" title={<><span class="cr-catdot" style={{ background: `hsl(${CAT_HUE[k]} 60% 55%)` }} />{SKILL_CAT_NAME[k]}</>}>
            <ul class="cr-skills">
              {SKILL_DEFS.filter((d) => d.cat === k).map((d) => (
                <li><a href={hrefOf(`/learn/tree/${d.id}`)}>
                  <SkillIcon id={d.id} size={32} state={skillState(d.id)} />
                  <span class="grow"><b>{d.name}</b><span class="tiny sub ellipsis">{d.desc}</span></span>
                  <SkillLevel id={d.id} />
                </a></li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </div>
  );
}

// ===================== スキルツリー =====================
const TREE_JOBS = ['it_architect', 'ai_engineer', 'security_eng', 'fund_mgr', 'quant', 'cfo', 'ceo', 'area_mgr', 'scm_head', 'doctor', 'lawyer', 'ui_designer', 'cpa'];
function depthOf(id: SkillId, memo: Map<string, number> = new Map()): number {
  if (memo.has(id)) return memo.get(id)!;
  const d = SKILL_MAP[id].pre.length ? 1 + Math.max(...SKILL_MAP[id].pre.map((p) => depthOf(p, memo))) : 0;
  memo.set(id, d);
  return d;
}
const CAT_ORDER: SkillCat[] = ['it', 'biz', 'work', 'pro'];
function treeLayout() {
  const memo = new Map<string, number>();
  const cols: SkillId[][] = [];
  for (const d of [...SKILL_DEFS].sort((a, b) => CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat))) { const k = depthOf(d.id, memo); (cols[k] ??= []).push(d.id); }
  const W = 180, H = 58, top = 34;
  const pos = new Map<string, { x: number; y: number }>();
  const maxRows = Math.max(...cols.map((c) => c.length), TREE_JOBS.length);
  cols.forEach((col, ci) => { const off = (maxRows - col.length) * H / 2; col.forEach((id, ri) => pos.set(id, { x: 16 + ci * W, y: top + off + ri * H })); });
  const jx = 16 + cols.length * W + 30;
  const joff = (maxRows - TREE_JOBS.length) * H / 2;
  TREE_JOBS.forEach((j, i) => pos.set(`job:${j}`, { x: jx, y: top + joff + i * H }));
  return { pos, width: jx + 190, height: top + maxRows * H + 10, cols: cols.length, W };
}
export function TreePage({ sel }: { sel?: string }) {
  rev.value;
  const c = C();
  const L = useMemo(treeLayout, []);
  const cur = sel && SKILL_MAP[sel as SkillId] ? (sel as SkillId) : null;
  const NW = 150, NH = 40;
  const edges: { a: string; b: string; on: boolean; job?: boolean }[] = [];
  for (const d of SKILL_DEFS) for (const p of d.pre) edges.push({ a: p, b: d.id, on: c.level(p) >= 10 });
  for (const jid of TREE_JOBS) { const j = JOB_MAP[jid]; for (const [k] of Object.entries(j.skills).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 2)) edges.push({ a: k, b: `job:${jid}`, on: c.check(j).ok, job: true }); }
  const hl = (id: string) => cur && (id === cur || SKILL_MAP[cur].pre.includes(id as SkillId) || SKILL_MAP[id as SkillId]?.pre.includes(cur));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>スキルツリー</h1><p>左から右へ、前提となるスキルから応用スキル、そして到達できる職業へ。スキルを選ぶと関連講座・資格・職業・想定給与を表示します。</p></div>
        <div class="cr-legend"><span><i class="own" />習得済み（Lv20〜）</span><span><i class="open" />習得可能</span><span><i class="lock" />未解放（前提Lv10未満）</span></div></div>
      <div class={cls('cr-tree-layout', cur && 'has-sel')}>
        <div class="cr-tree-wrap">
          <svg class="cr-tree" width={L.width} height={L.height} viewBox={`0 0 ${L.width} ${L.height}`} role="group" aria-label="スキルツリー">
            <defs>
              <pattern id="crgrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#141c29" stroke-width="1" /></pattern>
              <filter id="crglow" x="-30%" y="-50%" width="160%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            </defs>
            <rect width={L.width} height={L.height} fill="url(#crgrid)" />
            {Array.from({ length: L.cols }, (_, i) => <text x={16 + i * L.W} y="20" class="cr-tree-col">{['基礎', '応用 I', '応用 II', '専門', '高度専門', '最上位'][i] ?? ''}</text>)}
            <text x={L.pos.get(`job:${TREE_JOBS[0]}`)!.x} y="20" class="cr-tree-col">到達できる職業</text>
            {edges.map((e) => {
              const a = L.pos.get(e.a)!, b = L.pos.get(e.b)!;
              const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
              return <path d={`M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} class={cls('cr-edge', e.on && 'on', e.job && 'job', cur && (e.a === cur || e.b === cur) && 'hl')} />;
            })}
            {SKILL_DEFS.map((d) => {
              const p = L.pos.get(d.id)!, s = skillState(d.id), lv = c.level(d.id);
              const h = CAT_HUE[d.cat];
              return (
                <a href={hrefOf(cur === d.id ? '/learn/tree' : `/learn/tree/${d.id}`)} class={cls('cr-node', s, cur === d.id && 'sel', cur && !hl(d.id) && 'dim')} aria-label={`${d.name} Lv${lv}`}>
                  <g transform={`translate(${p.x} ${p.y})`}>
                    <rect width={NW} height={NH} rx="9" class="bg" style={{ '--h': h } as any} filter={s === 'own' && lv >= 60 ? 'url(#crglow)' : undefined} />
                    <rect x="1" y={NH - 4} width={(NW - 2) * Math.min(1, lv / 100)} height="3" rx="1.5" class="bar" style={{ '--h': h } as any} />
                    <g transform="translate(5 5)"><SkillIcon id={d.id} size={30} state={s} /></g>
                    <text x="42" y="18" class="nm">{d.name.length > 8 ? d.name.slice(0, 8) + '…' : d.name}</text>
                    <text x="42" y="31" class="lv">{s === 'lock' ? '未解放' : `Lv${lv}・${tierOf(lv).name}`}</text>
                  </g>
                </a>
              );
            })}
            {TREE_JOBS.map((jid) => {
              const j = JOB_MAP[jid], p = L.pos.get(`job:${jid}`)!, ok = c.check(j).ok, now = c.st.job?.job === jid;
              return (
                <a href={hrefOf(`/career/jobs/${jid}`)} class={cls('cr-jobnode', ok && 'ok', now && 'now')} aria-label={`${j.name}（月給${yenM(j.pay)}〜）`}>
                  <g transform={`translate(${p.x} ${p.y})`}>
                    <path d={`M8 0H${150} L${162} ${NH / 2} L${150} ${NH} H8 A8 8 0 0 1 0 ${NH - 8} V8 A8 8 0 0 1 8 0Z`} class="bg" />
                    <text x="12" y="17" class="nm">{j.name.length > 10 ? j.name.slice(0, 10) + '…' : j.name}</text>
                    <text x="12" y="31" class="lv">{now ? '就業中' : ok ? '応募できる' : `月給${yenM(j.pay)}〜`}</text>
                  </g>
                </a>
              );
            })}
          </svg>
        </div>
        {cur && <SkillDetail id={cur} />}
      </div>
    </div>
  );
}
function SkillDetail({ id }: { id: SkillId }) {
  rev.value;
  const c = C(), d = SKILL_MAP[id];
  const lv = c.level(id);
  const xp = c.st.xp[id] ?? 0;
  const next = lv < 100 ? xpAt(lv + 1) - xp : 0;
  const courses = coursesFor(id).slice(0, 6);
  const certs = CERT_DEFS.filter((x) => (x.skills[id] ?? 0) > 0);
  const jobs = jobsNeeding(id);
  return (
    <aside class="panel cr-skill-detail">
      <div class="panel-head"><h2><SkillIcon id={id} size={22} state={skillState(id)} />{d.name}</h2><a class="icon-btn" href={hrefOf('/learn/tree')} aria-label="閉じる"><X /></a></div>
      <div class="panel-body stack">
        <div><SkillLevel id={id} /><p class="tiny sub">{d.desc}。次のレベルまで経験値{Math.round(next).toLocaleString()}（約{hrs(Math.ceil(next / 10))}の学習）</p></div>
        {d.pre.length > 0 && <div><h3 class="cr-h3">前提スキル</h3><div class="cr-job-needs">{d.pre.map((p) => <NeedChip id={p} need={10} />)}</div></div>}
        <div><h3 class="cr-h3"><BookOpen />関連講座</h3>{courses.map((x) => <a class="cr-reach-row" href={hrefOf(`/learn/course/${x.id}`)}><span class="grow"><b>{x.name}</b><span class="tiny sub">難易度{x.diff}・{x.hours}時間・Lv{x.cap}まで</span></span><span class="num small">{feeLabel(x.cost)}</span></a>)}</div>
        {certs.length > 0 && <div><h3 class="cr-h3"><Award />取得可能な資格</h3><div class="cr-certs">{certs.map((x) => <a class="cr-cert-item" href={hrefOf('/learn/certs')}><CertBadge id={x.id} size={32} held={c.hasCert(x.id)} /><span class="tiny">{x.name}（Lv{x.skills[id]}）</span></a>)}</div></div>}
        <div><h3 class="cr-h3">就職可能な職業と想定給与</h3>{jobs.slice(0, 8).map((j) => <a class="cr-reach-row" href={hrefOf(`/career/jobs/${j.id}`)}><span class="grow"><b>{j.name}</b><span class={cls('tiny', lv >= (j.skills[id] ?? 0) ? 'up' : 'sub')}>{d.name}Lv{j.skills[id]}{lv >= (j.skills[id] ?? 0) ? '（達成）' : ''}</span></span><span class="num small gold">{yenM(j.pay * c.wageIdx())}〜</span></a>)}</div>
      </div>
    </aside>
  );
}

// ===================== 講座一覧 =====================
export function CoursesPage({ skill }: { skill?: string }) {
  rev.value;
  const c = C();
  const sk = skill && SKILL_MAP[skill as SkillId] ? (skill as SkillId) : null;
  const [cat, setCat] = useKept<'all' | CourseCat>('courses.cat', 'all');
  const [prov, setProv] = useKept('courses.prov', 'all');
  const [free, setFree] = useKept('courses.free', false);
  const [q, setQ] = useKept('courses.q', '');
  const [sort, setSort] = useKept<'rec' | 'cheap' | 'rating' | 'short'>('courses.sort', 'rec');
  const list = useMemo(() => {
    let L = COURSE_DEFS.slice();
    if (sk) L = L.filter((x) => (x.gains[sk] ?? 0) >= 0.2);
    if (cat !== 'all') L = L.filter((x) => x.cat === cat);
    if (prov !== 'all') L = L.filter((x) => x.provider === prov);
    if (free) L = L.filter((x) => x.cost === 0);
    if (q.trim()) L = L.filter((x) => x.name.includes(q.trim()) || x.desc.includes(q.trim()));
    // おすすめ：いまのレベルで効率よく学べて、上限まで伸びしろのある講座
    const score = (x: CourseDef) => { const main = Object.keys(x.gains)[0] as SkillId; const lv = c.level(main); return (x.cap > lv ? 1 : 0) * 10 + c.courseEff(x) * 5 - x.diff * 0.3 - Math.abs(lv - x.cap + 15) / 30; };
    L.sort((a, b) => (sort === 'cheap' ? a.cost - b.cost : sort === 'rating' ? b.rating - a.rating : sort === 'short' ? a.hours - b.hours : score(b) - score(a)));
    return L;
  }, [rev.value, sk, cat, prov, free, q, sort]);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>講座一覧</h1><p>オンライン講座・社会人講座・資格対策講座 {COURSE_DEFS.length}本。受講料を払っただけではスキルは上がりません。学習時間を使って進めます。</p></div></div>
      {sk && <div class="cr-note row wrap"><SkillIcon id={sk} size={22} /><span>「{SKILL_MAP[sk].name}」を学べる講座（現在Lv{c.level(sk)}）</span><a class="cr-link small" href={hrefOf('/learn/courses')}>すべての講座</a></div>}
      <div class="cr-filters">
        <input class="input" type="search" placeholder="講座名で検索" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="講座名" />
        <select class="input" value={cat} onChange={(e) => setCat(e.currentTarget.value as any)} aria-label="カテゴリ"><option value="all">すべてのカテゴリ</option>{(Object.keys(COURSE_CAT_NAME) as CourseCat[]).map((k) => <option value={k}>{COURSE_CAT_NAME[k]}</option>)}</select>
        <select class="input" value={prov} onChange={(e) => setProv(e.currentTarget.value)} aria-label="教育機関"><option value="all">すべての提供元</option>{PROVIDERS.map((p) => <option value={p.id}>{p.name}</option>)}</select>
        <div class="seg" role="group" aria-label="並び順">{([['rec', 'おすすめ'], ['cheap', '安い順'], ['rating', '評価'], ['short', '短い順']] as const).map(([k, l]) => <button class={cls(sort === k && 'on')} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
        <label class="cr-check"><input type="checkbox" checked={free} onChange={(e) => setFree(e.currentTarget.checked)} />無料のみ</label>
      </div>
      <div class="cr-courses">{list.slice(0, 90).map((x) => <CourseCard x={x} />)}</div>
      {list.length > 90 && <p class="small sub">ほか{list.length - 90}本。条件を絞り込んでください。</p>}
      {!list.length && <Empty>条件に合う講座はありません。</Empty>}
    </div>
  );
}
function CourseCard({ x }: { x: CourseDef }) {
  rev.value;
  const c = C();
  const enrolled = c.st.courses.find((e) => e.id === x.id);
  const done = c.st.done.some((d) => d.id === x.id);
  const main = Object.keys(x.gains)[0] as SkillId;
  const capped = c.level(main) >= x.cap;
  const eff = c.courseEff(x);
  return (
    <a class="cr-course" href={hrefOf(`/learn/course/${x.id}`)}>
      <CourseThumb c={x} />
      <div class="cr-course-body">
        <b class="cr-course-name">{x.name}</b>
        <span class="tiny sub">{PROVIDER_MAP[x.provider].name}・講師 {x.instructor}</span>
        <span class="cr-course-rate"><Star /> <b class="num">{x.rating.toFixed(1)}</b><span class="tiny sub">（{x.reviews.toLocaleString()}件）</span></span>
        <span class="tiny sub"><Clock style={{ width: 12, height: 12, verticalAlign: -2 }} /> {x.hours}時間・難易度{'●'.repeat(x.diff)}{'○'.repeat(5 - x.diff)}・Lv{x.cap}まで</span>
        <div class="row between" style={{ marginTop: 'auto' }}>
          <span class={cls('num', x.cost ? 'cr-price' : 'up')}>{feeLabel(c.courseFee(x))}</span>
          {enrolled ? <span class="tag gold">受講中 {Math.round(enrolled.h / x.hours * 100)}%{enrolled.repeat ? '・自動再受講' : ''}</span> : (c.st.queue ?? []).includes(x.id) ? <span class="tag">予約中</span> : done ? <span class="tag pos">修了</span> : capped ? <span class="tag">上限に到達済み</span> : eff < 0.9 ? <span class="tag neg">前提不足（効率{Math.round(eff * 100)}%）</span> : null}
        </div>
      </div>
    </a>
  );
}
export function CoursePage({ id }: { id: string }) {
  rev.value;
  const c = C();
  const x = COURSE_MAP[id];
  if (!x) return <Empty>講座が見つかりません。</Empty>;
  const enrolled = c.st.courses.find((e) => e.id === x.id);
  const done = c.st.done.filter((d) => d.id === x.id);
  const eff = c.courseEff(x) * c.efficiency();
  const days = c.st.sched.wd.study * 5 + c.st.sched.we.study * 2;
  const weeks = days > 0 ? Math.ceil((x.hours - (enrolled?.h ?? 0)) / days) : null;
  const enroll = () => { if (r(c.enroll(x.id), `「${x.name}」の受講を開始しました`)) navigate('/learn/my'); };
  const q = c.st.queue ?? [];
  const qi = q.indexOf(x.id);
  const full = c.st.courses.length >= 3;
  return (
    <div class="stack">
      <a class="cr-link small" href={hrefOf('/learn/courses')}><ArrowLeft style={{ width: 14, height: 14, verticalAlign: -2 }} /> 講座一覧に戻る</a>
      <section class="panel cr-course-hero">
        <CourseThumb c={x} />
        <div class="grow stack" style={{ gap: 6 }}>
          <span class="tiny sub">{COURSE_CAT_NAME[x.cat]}・{PROVIDER_MAP[x.provider].name}</span>
          <h1>{x.name}</h1>
          <p class="small">{x.desc}</p>
          <span class="small sub">講師：{x.instructor}・<Star style={{ width: 13, height: 13, verticalAlign: -2, color: 'var(--gold)' }} /> {x.rating.toFixed(1)}（{x.reviews.toLocaleString()}件の評価）</span>
          <div class="row wrap" style={{ marginTop: 6 }}>
            <span class={cls('num', x.cost ? 'cr-price lg' : 'up')} style={{ fontSize: 22 }}>{feeLabel(c.courseFee(x))}</span>
            {c.courseFee(x) < x.cost && <span class="tiny sub"><s>{yenFull(x.cost)}</s>（交渉スキルの割引）</span>}
            {enrolled ? <><span class="tag gold">受講中</span><button class="btn sm ghost danger" onClick={() => r(c.dropCourse(x.id))}>受講をやめる</button></>
              : <>
                {!full && <button class="btn gold lg" onClick={enroll} data-sfx="none"><Play />{done.length ? 'もう一度受講する' : '受講を始める'}</button>}
                {qi >= 0
                  ? <><span class="tag">予約中（{qi + 1}番目）</span><button class="btn sm ghost" onClick={() => r(c.unqueueCourse(x.id), '予約を取り消しました')}>予約を取り消す</button></>
                  : <button class={cls('btn', full ? 'gold lg' : '')} onClick={() => r(c.queueCourse(x.id), full ? `「${x.name}」を予約しました。受講枠が空くと自動で始まります` : `「${x.name}」を予約しました`)}><CalendarPlus />次に受講する講座として予約</button>}
              </>}
          </div>
          {enrolled && <label class="row small" style={{ gap: 8 }}><Toggle checked={!!enrolled.repeat} onChange={(v) => r(c.setRepeat(x.id, v), v ? '修了したら自動で再受講します' : '自動再受講をやめました')} label="修了したら自動で再受講する" />修了したら自動で再受講する<span class="tiny sub">（受講料はその都度かかります）</span></label>}
          {!enrolled && full && qi < 0 && <p class="tiny sub">受講枠（同時に3講座）がいっぱいです。予約しておくと、空いたときに予約順で自動的に受講が始まります。</p>}
          {enrolled && <div class="row"><Meter v={enrolled.h / x.hours} tone="teal" label="学習の進捗" /><span class="num small">{hrs(Math.round(enrolled.h * 10) / 10)}／{hrs(x.hours)}</span></div>}
        </div>
      </section>
      <div class="grid g-12">
        <Section class="span-7" title="この講座で伸びるスキル">
          <ul class="cr-skills">{(Object.entries(x.gains) as [SkillId, number][]).map(([k, w]) => (
            <li><a href={hrefOf(`/learn/tree/${k}`)}><SkillIcon id={k} size={30} state={skillState(k)} /><span class="grow"><b>{SKILL_MAP[k].name}</b><span class="tiny sub">学習時間の{Math.round(w * 100)}%・Lv{x.cap}まで（この講座の上限）{c.level(k) >= x.cap ? '・すでに上限に到達' : ''}</span></span><SkillLevel id={k} /></a></li>
          ))}</ul>
          <p class="tiny sub" style={{ marginTop: 6 }}>学習1時間ごとに少しずつ経験値を得て、修了時に追加の経験値（学習時間の25%ぶん・初回のみ）が入ります。上限を超えて伸ばすには上位の講座や実務が必要です。</p>
        </Section>
        <Section class="span-5" title="受講の条件と見込み">
          <dl class="cr-dl">
            <dt>必要学習時間</dt><dd>{hrs(x.hours)}</dd>
            <dt>難易度</dt><dd>{'●'.repeat(x.diff)}{'○'.repeat(5 - x.diff)}</dd>
            <dt>前提スキル</dt><dd>{Object.keys(x.pre).length ? <div class="cr-job-needs">{(Object.entries(x.pre) as [SkillId, number][]).map(([k, v]) => <NeedChip id={k} need={v} />)}</div> : 'なし'}</dd>
            <dt>いまの学習効率</dt><dd class={cls('num', eff < 0.8 ? 'down' : 'up')}>{Math.round(eff * 100)}%{c.courseEff(x) < 1 ? '（前提スキル不足で低下）' : ''}</dd>
            <dt>修了の目安</dt><dd>{weeks === null ? '学習時間が0です（時間・生活で設定）' : `約${weeks}週間（今の学習時間：週${days}時間）`}</dd>
            <dt>修了条件</dt><dd>全{hrs(x.hours)}の学習を終える</dd>
            {x.cert && <><dt>対応する資格</dt><dd><a class="cr-link" href={hrefOf('/learn/certs')}>{CERT_MAP[x.cert].name}</a>（修了すると試験の準備度が最大に）</dd></>}
            {done.length > 0 && <><dt>修了履歴</dt><dd>{done.map((d) => dayLabel(d.d)).join('・')}</dd></>}
          </dl>
        </Section>
      </div>
    </div>
  );
}

/** 予約中の講座（受講枠が空くと先頭から自動で始まる） */
function QueueSection() {
  rev.value;
  const c = C(), st = c.st;
  const q = st.queue ?? [];
  const total = q.reduce((a, id) => a + c.courseFee(COURSE_MAP[id]), 0);
  return (
    <Section title={<><CalendarPlus />次に受講する講座（予約）<span class="tiny sub" style={{ marginLeft: 6 }}>{q.length}／{MAX_QUEUE}</span></>}>
      {st.queueNote && <p class="cr-note">{st.queueNote}</p>}
      {q.length ? (
        <>
          <ol class="cr-queue">
            {q.map((id, i) => { const x = COURSE_MAP[id]; return (
              <li>
                <span class="num tiny sub">{i + 1}</span>
                <span class="grow"><a class="cr-link" href={hrefOf(`/learn/course/${x.id}`)}>{x.name}</a><span class="tiny sub">{COURSE_CAT_NAME[x.cat]}・{x.hours}時間・{feeLabel(c.courseFee(x))}</span></span>
                <button class="icon-btn" aria-label={`${x.name}を前へ`} disabled={i === 0} onClick={() => r(c.moveQueue(id, -1))}><ArrowUp /></button>
                <button class="icon-btn" aria-label={`${x.name}を後ろへ`} disabled={i === q.length - 1} onClick={() => r(c.moveQueue(id, 1))}><ArrowDown /></button>
                <button class="icon-btn" aria-label={`${x.name}の予約を取り消す`} onClick={() => r(c.unqueueCourse(id))}><X /></button>
              </li>
            ); })}
          </ol>
          <p class="tiny sub">受講枠（同時に3講座）が空くと、上から順に自動で受講が始まります。受講料は始まるときに払います（予約分の合計 {feeLabel(total)}）。お金が足りないときは、足りるようになるまで待ちます。</p>
        </>
      ) : <p class="small sub">予約はありません。講座のページの「次に受講する講座として予約」で追加できます。</p>}
    </Section>
  );
}

// ===================== 受講中 =====================
export function MyStudyPage() {
  rev.value;
  const c = C(), st = c.st;
  const sch = st.school;
  const p = sch ? PROGRAM_MAP[sch.prog] : null;
  const wk = st.sched.wd.study * 5 + st.sched.we.study * 2;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>受講中の講座</h1><p>学習は「時間・生活」で設定した時間でゲーム内時間とともに自動で進みます。働きながらでも受講できます。</p></div>
        <a class="btn" href={hrefOf('/career/life')}><CalendarClock />学習時間：週{wk}時間</a></div>
      {!st.sched.auto && <p class="cr-note">自動学習がオフのため、学習は進みません。<a class="cr-link" href={hrefOf('/career/life')}>オンにする</a></p>}
      {sch && p && (
        <Section title={<><GraduationCap />在学中の学校</>}>
          <div class="cr-school-now">
            <div class="grow"><b>{SCHOOL_MAP[p.school].name}「{p.name}」</b><div class="tiny sub">{MODE_NAME[sch.mode]}・入学 {dayLabel(sch.start)}・修業年数{p.years}年{sch.leave ? '・休学中（学費未納）' : ''}</div>
              <div class="row"><Meter v={sch.h / c.schoolNeed(p)} tone="teal" label="単位の進み具合" /><span class="num small">{Math.round(sch.h)}／{c.schoolNeed(p)}時間</span></div>
              <div class="tiny sub">卒業：{p.grant.name}（{dayLabel(sch.start + Math.round(p.years * 240))}以降、必要時間を満たしたとき）</div>
            </div>
            <button class="btn sm ghost danger" onClick={() => r(c.dropSchool())}>退学</button>
          </div>
        </Section>
      )}
      {st.courses.length ? (
        <div class="cr-mycourses">{st.courses.map((e) => {
          const x = COURSE_MAP[e.id];
          const left = x.hours - e.h;
          return (
            <section class="panel cr-mycourse">
              <CourseThumb c={x} size="sm" />
              <div class="grow">
                <a class="cr-link" href={hrefOf(`/learn/course/${x.id}`)}><b>{x.name}</b></a>
                <div class="tiny sub">{PROVIDER_MAP[x.provider].name}・開始 {dayLabel(e.start)}・獲得経験値 {Math.round(e.xp).toLocaleString()}</div>
                <div class="row"><Meter v={e.h / x.hours} tone="teal" label="進捗" /><span class="num small">{Math.round(e.h / x.hours * 100)}%</span></div>
                <div class="tiny sub">残り{hrs(Math.round(left * 10) / 10)}{wk > 0 ? `・あと約${Math.ceil(left / (wk / Math.max(1, st.courses.length)))}週` : ''}・効率{Math.round(c.courseEff(x) * c.efficiency() * 100)}%</div>
                <label class="row tiny" style={{ gap: 6, marginTop: 4 }}><Toggle checked={!!e.repeat} onChange={(v) => r(c.setRepeat(x.id, v))} label={`${x.name}を修了したら自動で再受講`} /><Repeat style={{ width: 13, height: 13 }} />修了したら自動で再受講</label>
              </div>
              <button class="icon-btn" aria-label="受講をやめる" onClick={() => r(c.dropCourse(x.id))}><X /></button>
            </section>
          );
        })}</div>
      ) : !sch && <Empty>受講中の講座はありません。<div><a class="btn gold" href={hrefOf('/learn/courses')}><BookOpen />講座を探す</a></div></Empty>}
      <QueueSection />
      {!st.courses.length && !sch && st.sched.self && <p class="small sub">講座がないあいだは「{SKILL_MAP[st.sched.self].name}」を自習しています（Lv30まで）。</p>}
      {st.exams.length > 0 && <Section title="申込済みの資格試験">{st.exams.map((x) => { const rd = c.readiness(CERT_MAP[x.id]); return <div class="cr-mini"><CertBadge id={x.id} size={28} /><span class="grow">{CERT_MAP[x.id].name}<span class="tiny sub">・試験日 {dayLabel(x.day)}</span></span><span class={cls('num small', rd.expect >= CERT_MAP[x.id].pass ? 'up' : 'down')}>予想{Math.round(rd.expect)}点</span></div>; })}</Section>}
    </div>
  );
}

// ===================== 教育機関 =====================
export function SchoolsPage() {
  rev.value;
  const c = C(), st = c.st;
  const [mode, setMode] = useState<Record<string, StudyMode>>({});
  const apps = st.schoolApps;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>教育機関</h1><p>専門学校・大学・大学院で学位を取ると、受験資格や応募条件が広がります。夜間・通信なら働きながら通えます（必要時間＝修業年数×{HOURS_PER_YEAR}時間）。</p></div></div>
      {apps.some((a) => a.result === 'pass' && (a.until ?? 0) >= c.day) && (
        <Section title="合格した学校（入学手続き待ち）">
          {apps.filter((a) => a.result === 'pass' && (a.until ?? 0) >= c.day).map((a) => { const p = PROGRAM_MAP[a.prog]; return <div class="cr-mini"><School /><span class="grow"><b>{SCHOOL_MAP[p.school].name}「{p.name}」</b><span class="tiny sub">{MODE_NAME[a.mode]}・手続き期限 {dayLabel(a.until!)}・入学金{yenFull(p.entry)}＋1年目学費{yenFull(c.programFee(p, a.mode))}</span></span><button class="btn sm gold" onClick={() => r(c.enrollSchool(a.prog), '入学しました')}>入学する</button></div>; })}
        </Section>
      )}
      {SCHOOLS.map((s) => (
        <Section title={<><span class="cr-school-mark" style={{ background: `hsl(${s.hue} 45% 22%)`, color: `hsl(${s.hue} 70% 72%)` }}>{s.name.slice(0, 1)}</span>{s.name}<span class="tag">{SCHOOL_KIND_NAME[s.kind]}</span></>} right={<span class="tiny sub hide-sm">{s.desc}</span>}>
          <div class="cr-progs">{PROGRAMS.filter((p) => p.school === s.id).map((p) => {
            const m = mode[p.id] ?? p.modes[0];
            const ch = c.programCheck(p, m);
            const app = apps.find((a) => a.prog === p.id && (!a.result || (a.result === 'pass' && (a.until ?? 0) >= c.day)));
            const inSchool = st.school?.prog === p.id;
            return (
              <div class="cr-prog">
                <div class="row between wrap"><b>{p.name}</b><span class="tag gold">{p.grant.name}</span></div>
                <div class="tiny sub">修業{p.years}年・学費 年{feeLabel(c.programFee(p, m))}・入学金{feeLabel(p.entry)}{p.allowance ? `・失業中は訓練手当 月${yenM(p.allowance)}` : ''}</div>
                <div class="tiny sub">入学条件：{[p.req.degree !== undefined ? `${DEGREE_LEVEL_NAME[p.req.degree]}以上` : '', p.req.exp ? `実務経験${p.req.exp}年` : '', ...Object.entries(p.req.skills ?? {}).map(([k, v]) => `${SKILL_MAP[k as SkillId].name}${v}`)].filter(Boolean).join('・') || '不問'}</div>
                <div class="tiny sub">伸びるスキル：{p.gains.map(([k, , cap]) => `${SKILL_MAP[k].name}（〜Lv${cap}）`).join('・')}</div>
                <div class="row wrap" style={{ marginTop: 4 }}>
                  {p.modes.length > 1 && <div class="seg">{p.modes.map((md) => <button class={cls(m === md && 'on')} aria-pressed={m === md} onClick={() => setMode({ ...mode, [p.id]: md })}>{MODE_NAME[md]}</button>)}</div>}
                  {p.modes.length === 1 && <span class="tag">{MODE_NAME[p.modes[0]]}のみ</span>}
                  {inSchool ? <span class="tag pos">在学中</span> : app ? <span class="tag gold">{app.result === 'pass' ? '合格・手続き待ち' : `選考中（結果 ${dayLabel(app.decide)}）`}</span>
                    : <button class="btn sm" disabled={!ch.ok || !!st.school} onClick={() => r(c.applySchool(p.id, m), '出願しました')}>出願する{c.examFeeFor(p) ? `（検定料${yenFull(c.examFeeFor(p))}）` : ''}</button>}
                </div>
                {!ch.ok && !inSchool && <div class="tiny down">{ch.blocks[0]}</div>}
                {ch.ok && ch.gaps.length > 0 && <div class="tiny sub">入試の目安に不足：{ch.gaps.map((g) => `${SKILL_MAP[g.skill].name}${g.have}/${g.need}`).join('・')}（合格しにくい）</div>}
              </div>
            );
          })}</div>
        </Section>
      ))}
    </div>
  );
}

// ===================== 資格試験 =====================
export function CertsPage() {
  rev.value;
  const c = C(), st = c.st;
  const [field, setField] = useState<string>('all');
  const fields = [...new Set(CERT_DEFS.map((x) => x.field))];
  const list = CERT_DEFS.filter((x) => field === 'all' || x.field === field);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>資格試験</h1><p>現実の資格をモチーフにしたゲーム内の架空資格です（実在の資格・団体とは関係ありません）。結果は知識（スキル）と準備状況で決まります。</p></div></div>
      {st.examLog.length > 0 && (
        <Section title="最近の試験結果">
          <ul class="cr-log">{st.examLog.slice(0, 6).map((x) => <li class={x.pass ? 'pos' : 'neg'}><span class="d num">{dayLabel(x.d)}</span><span>{CERT_MAP[x.id].name}：{x.pass ? '合格' : '不合格'}（{x.score}点／合格{CERT_MAP[x.id].pass}点）{!x.pass && x.weak.length ? `・不足分野：${x.weak.map((k) => SKILL_MAP[k].name).join('・')}` : ''}</span></li>)}</ul>
        </Section>
      )}
      <div class="chips">{['all', ...fields].map((f) => <button class={cls('chip', field === f && 'on')} onClick={() => setField(f)}>{f === 'all' ? 'すべて' : FIELD_NAME[f as keyof typeof FIELD_NAME]}</button>)}</div>
      <div class="cr-certlist">{list.map((x) => <CertCard x={x} />)}</div>
    </div>
  );
}
function CertCard({ x }: { x: CertDef }) {
  rev.value;
  const c = C();
  const held = c.st.certs.find((h) => h.id === x.id && c.hasCert(h.id));
  const reg = c.st.exams.find((e) => e.id === x.id);
  const el = c.certElig(x);
  const rd = c.readiness(x);
  const next = c.nextExamDay(x);
  const jobs = JOB_DEFS.filter((j) => (j.certs ?? []).includes(x.id) || (j.expOrCert?.certs ?? []).includes(x.id));
  return (
    <section class={cls('panel cr-certcard', held && 'held')}>
      <div class="row" style={{ alignItems: 'flex-start' }}>
        <CertBadge id={x.id} size={52} held={!!held} />
        <div class="grow">
          <b>{x.name}</b>
          <div class="tiny sub">{x.body}・{FIELD_NAME[x.field]}・合格率の参考値{x.rate}%</div>
          <p class="tiny" style={{ marginTop: 2 }}>{x.desc}</p>
        </div>
      </div>
      <div class="cr-job-needs">{(Object.entries(x.skills) as [SkillId, number][]).map(([k, v]) => <NeedChip id={k} need={v} />)}</div>
      <dl class="cr-dl sm">
        <dt>受験料</dt><dd class="num">{yenFull(c.examFee(x))}</dd>
        <dt>試験日</dt><dd>{x.months.length === 12 ? '毎月' : x.months.map((m) => `${m}月`).join('・')}15日（次回 {dayLabel(next)}）</dd>
        <dt>合格基準</dt><dd>{x.pass}点以上・推奨学習{x.hours}時間</dd>
        <dt>受験資格</dt><dd class={el.length ? 'down' : ''}>{x.elig ? (el.length ? `不足：${el.join('・')}` : '満たしている') : 'なし'}</dd>
        <dt>有効期間</dt><dd>{x.valid ? `${x.valid}年（更新料${yenFull(x.renewFee ?? x.fee)}・知識が基準を満たせば自動更新）` : '無期限'}</dd>
        {x.allowance > 0 && <><dt>資格手当</dt><dd>月{yenFull(x.allowance)}（関連する職の場合）</dd></>}
        {jobs.length > 0 && <><dt>就職できる職業</dt><dd>{jobs.map((j) => j.name).join('・')}</dd></>}
      </dl>
      {!held && <div class="row"><span class="small sub">予想得点</span><Meter v={rd.expect / 100} tone={rd.expect >= x.pass ? 'pos' : 'neg'} label="予想得点" /><span class={cls('num small', rd.expect >= x.pass ? 'up' : 'down')}>{Math.round(rd.expect)}点</span></div>}
      <div class="row wrap between">
        <a class="cr-link small" href={hrefOf(`/learn/course/p_${x.id}`)}>対策講座{c.st.done.some((d) => d.id === `p_${x.id}`) ? '（修了）' : ''}</a>
        {held ? <span class="tag pos"><Award />取得済み{held.until ? `（${dayLabel(held.until)}まで）` : ''}</span>
          : reg ? <span class="row"><span class="tag gold">申込済み {dayLabel(reg.day)}</span><button class="btn sm ghost" onClick={() => r(c.cancelExam(x.id))}>取消</button></span>
            : <button class="btn sm gold" disabled={el.length > 0} onClick={() => r(c.registerExam(x.id), `受験を申し込みました（${dayLabel(next)}）`)}>受験を申し込む</button>}
      </div>
    </section>
  );
}

// ===================== 学習履歴 =====================
export function LearnHistoryPage() {
  rev.value;
  const c = C(), st = c.st;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>学習履歴</h1><p>修了した講座・卒業した学校・資格試験の記録。</p></div></div>
      <div class="kpis">
        <div class="kpi"><div class="label">修了した講座</div><div class="value">{st.done.length}本</div></div>
        <div class="kpi"><div class="label">取得した資格</div><div class="value">{st.certs.filter((h) => c.hasCert(h.id)).length}</div></div>
        <div class="kpi"><div class="label">学位</div><div class="value">{st.degrees.length}</div></div>
        <div class="kpi"><div class="label">教育費の累計</div><div class="value">{yenM(st.totals.edu)}</div></div>
      </div>
      <div class="grid g-12">
        <Section class="span-6" title="修了した講座">{st.done.length ? <ul class="cr-log">{st.done.map((d) => <li><span class="d num">{dayLabel(d.d)}</span><a class="cr-link" href={hrefOf(`/learn/course/${d.id}`)}>{COURSE_MAP[d.id]?.name}</a><span class="num tiny sub">+{d.xp.toLocaleString()}XP</span></li>)}</ul> : <p class="small sub">まだありません。</p>}</Section>
        <Section class="span-6" title="学校・資格試験">
          {st.schoolLog.length > 0 && <ul class="cr-log">{st.schoolLog.map((x) => <li class={x.result === 'grad' ? 'pos' : 'neg'}><span class="d num">{dayLabel(x.end)}</span><span>{SCHOOL_MAP[PROGRAM_MAP[x.prog].school].name}「{PROGRAM_MAP[x.prog].name}」{x.result === 'grad' ? '卒業' : '退学'}</span></li>)}</ul>}
          {st.examLog.length ? <ul class="cr-log">{st.examLog.map((x) => <li class={x.pass ? 'pos' : 'neg'}><span class="d num">{dayLabel(x.d)}</span><span>{CERT_MAP[x.id].name}</span><span class="num">{x.score}点 {x.pass ? '合格' : '不合格'}</span></li>)}</ul> : <p class="small sub">試験の記録はまだありません。</p>}
        </Section>
      </div>
    </div>
  );
}
export { levelOf, specName, Users, Lock, isMobile };
