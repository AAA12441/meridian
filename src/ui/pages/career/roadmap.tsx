// キャリアロードマップ（v26.4）：目標の選択・ルートの比較・進み具合と次の行動・自動受講・アドバイザーの提案。
// 縦長のスマートフォンで片手で操作できるよう、1列のカードと大きめのボタンを基本にする。色は CSS 変数だけを使う
import { useMemo, useState } from 'preact/hooks';
import {
  AlertTriangle, Award, BookOpen, Briefcase, Building2, Check, ChevronRight, Circle, Clock, Coins, Compass, Cpu, Flag, GraduationCap, Hourglass, Landmark,
  Lightbulb, Pause, Play, RefreshCw, Rocket, Route as RouteIcon, Sparkles, Square, Stethoscope, Target, TrendingUp, Trophy,
} from 'lucide-preact';
import { game, rev, toast, navigate, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Modal, Toggle } from '../../components/common';
import { sfx } from '../../sfx';
import { SKILL_MAP } from '../../../engine/career/skills';
import { COURSE_MAP } from '../../../engine/career/courses';
import { CERT_MAP, type CertId } from '../../../engine/career/certs';
import { JOB_MAP, FIELD_NAME } from '../../../engine/career/jobs';
import { PROGRAM_MAP } from '../../../engine/career/schools';
import { GOAL_CAT_NAME, ROAD_GOALS, ROUTE_INFO, ROUTE_KINDS, type GoalCat, type RoadStep, type RouteKind } from '../../../engine/career/roadmap_data';
import { goalDef, annualOf, type Route } from '../../../engine/career/roadmap';
import { dur, man, type RoadTip } from '../../../engine/career/roadmap_sim';
import '../../../styles/roadmap.css';
import { Meter, Rate, Section, SkillIcon, yenFull } from './parts';

const C = () => game.career;
const RM = () => game.career.road;
const r = (x: { ok: boolean; error?: string }, okMsg?: string) => { if (!x.ok) { toast(x.error ?? '実行できません', 'neg'); sfx.play('error'); } else if (okMsg) toast(okMsg, 'pos'); return x.ok; };
const CAT_ICON: Record<GoalCat, any> = { it: Cpu, finance: Landmark, biz: Rocket, pro: Stethoscope, work: Building2, purpose: Compass };
const STEP_ICON: Record<RoadStep['kind'], any> = { course: BookOpen, school: GraduationCap, cert: Award, exp: Hourglass, mgmt: Flag, job: Briefcase, biz: Rocket };
const STEP_KIND: Record<RoadStep['kind'], string> = { course: '講座', school: '学校', cert: '資格', exp: '実務経験', mgmt: '管理職経験', job: '就職・転職', biz: '事業' };
const when = (d: number) => (d <= 0 ? '今から' : `約${dur(d)}後`);

/** ルートのおすすめ（資金・仕事の有無から。公開情報だけ） */
function recommend(routes: Route[]): RouteKind {
  const c = C(), cash = game.s.cash;
  const bal = routes.find((x) => x.kind === 'balance')!;
  if (bal.cost > cash * 0.9) return 'save';
  if (c.st.job && bal.needQuit) return 'work';
  return 'balance';
}

// ===================== メイン =====================
export function RoadmapPage() {
  rev.value;
  const rm = RM(), R = rm.st;
  if (!R.goal) return <NoGoal />;
  const route = rm.current();
  if (!route) return <Empty>ロードマップを計算できません。</Empty>;
  return (
    <div class="stack rm">
      <Hero route={route} />
      <Notices />
      <NextAction route={route} />
      <AutoPanel />
      <Steps route={route} />
      <SkillGrowth route={route} />
      <Tips />
      <LogSection />
    </div>
  );
}

function NoGoal() {
  rev.value;
  const rm = RM(), R = rm.st;
  const last = R.achieved[0];
  const recent = last && game.day - last.d <= 60;
  return (
    <div class="stack rm">
      <div class="page-head"><div><h1>キャリアロードマップ</h1><p>なりたい職業や目的を選ぶと、今のスキル・資格・学歴・職歴・資産から、必要な講座・資格・実務経験を逆算して受講の順番を作ります。</p></div></div>
      {recent && (
        <section class="panel rm-done">
          <div class="panel-body">
            <div class="rm-done-head"><Trophy /><div><span class="tiny sub">{dayLabel(last.d)} 達成</span><h2>「{last.name}」を達成しました</h2></div></div>
            <p class="small">ここから、さらに上のキャリアを目指せます。身につけたスキルは会社経営・事業・投資の分析にも活きます（<a class="cr-link" href={hrefOf('/career/perks')}>スキル活用</a>）。</p>
            <NextGoals />
          </div>
        </section>
      )}
      <a class="rm-start" href={hrefOf('/career/roadmap/pick')}>
        <span class="ic"><Target /></span>
        <span class="grow"><b>目標を選ぶ</b><span class="tiny sub">職業・起業・「年収1,000万円」などの目的から</span></span>
        <ChevronRight />
      </a>
      <Tips />
      {R.achieved.length > 0 && <Section title={<><Trophy />達成した目標</>}>{R.achieved.map((a) => <div class="cr-mini"><Check class="up" /><span class="grow">{a.name}</span><span class="tiny sub">{dayLabel(a.d)}</span></div>)}</Section>}
      <LogSection />
    </div>
  );
}

function NextGoals() {
  rev.value;
  const list = RM().nextGoals();
  if (!list.length) return null;
  return <div class="rm-next">{list.map((g) => <a class="rm-next-item" href={hrefOf(`/career/roadmap/goal/${g.id}`)}><TrendingUp /><span class="grow"><b>{g.name}</b><span class="tiny sub">{g.why}</span></span><ChevronRight /></a>)}</div>;
}

function Hero({ route }: { route: Route }) {
  rev.value;
  const rm = RM(), R = rm.st, c = C();
  const g = goalDef(R.goal!)!;
  const pr = rm.progress(route);
  const now = route.incomeNow;
  const Icon = CAT_ICON[g.cat];
  return (
    <section class="rm-hero">
      <div class="rm-hero-top">
        <span class="rm-hero-ic"><Icon /></span>
        <div class="grow">
          <span class="rm-kicker">キャリアコース・{ROUTE_INFO[R.strat].name}</span>
          <h1>{rm.goalName(R.goal!)}</h1>
          <p class="tiny sub">最終目標：{route.job ? `「${JOB_MAP[route.job].name}」に就く` : g.biz ? (g.biz === 'solo' ? '個人事業を始める' : g.biz === 'firm' ? '自分の会社を設立する' : '自分の会社を上場させる') : '必要なスキルを身につける'}・開始 {dayLabel(R.set)}</p>
        </div>
      </div>
      <div class="rm-progress">
        <div class="row between"><span class="small">コース全体の達成率</span><b class="num">{Math.round(pr.pct * 100)}%</b></div>
        <div class="rm-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pr.pct * 100)} aria-label="達成率"><i style={{ width: `${pr.pct * 100}%` }} /></div>
        <span class="tiny sub">完了した工程 {pr.done}・残り {route.steps.length}</span>
      </div>
      <div class="rm-kpis">
        <div><span class="l"><Coins />残りの費用</span><b class="num">{man(pr.leftCost)}</b></div>
        <div><span class="l"><Clock />目標まで</span><b class="num">約{dur(pr.leftDays)}</b></div>
        <div class="wide"><span class="l"><TrendingUp />年収（今 → 達成後の想定）</span><b class="num">{now ? man(now) : '収入なし'} <span class="sub">→</span> <span class="gold">{route.job ? man(route.income) : '—'}</span></b>
          {route.job && <span class="tiny sub">採用見込み（1社あたり）{Math.round(route.chance * 100)}%・{FIELD_NAME[JOB_MAP[route.job].field]}の人材需要 {c.jobDemand(JOB_MAP[route.job]).toFixed(2)}倍</span>}</div>
      </div>
      <div class="rm-hero-actions">
        <a class="btn" href={hrefOf(`/career/roadmap/goal/${R.goal}`)}><RouteIcon />ルートを比べる</a>
        <a class="btn ghost" href={hrefOf('/career/roadmap/pick')}><Target />目標を変える</a>
      </div>
    </section>
  );
}

function Notices() {
  rev.value;
  const rm = RM(), R = rm.st;
  const [busy, setBusy] = useState(false);
  const ask = rm.askText();
  const listings = R.ask?.kind === 'job' ? rm.listingsFor(R.ask.ref).slice(0, 3) : [];
  return (
    <>
      {R.hold && <div class="rm-alert neg" role="status"><AlertTriangle /><div class="grow"><b>自動受講を一時停止中</b><div class="small">{R.hold}</div><div class="tiny sub">条件が整うと自動で再開します。</div></div></div>}
      {ask && (
        <section class="rm-ask" aria-label="確認が必要な工程">
          <div class="rm-ask-head"><Sparkles /><b>確認してください</b></div>
          <h3>{ask.title}</h3>
          <p class="small">{ask.body}</p>
          {listings.length > 0 && <div class="rm-listings">{listings.map(({ l, p }) => <a class="rm-listing" href={hrefOf(`/career/listing/${l.id}`)}><span class="grow"><b>{l.name}</b><span class="tiny sub">月給 {man(l.base)}・採用見込み {Math.round(p * 100)}%</span></span><ChevronRight /></a>)}</div>}
          <div class="rm-ask-actions">
            <button class="btn gold lg" disabled={busy} onClick={() => { setBusy(true); const x = rm.confirmAsk(); setBusy(false); if (r(x, R.ask?.kind === 'job' || R.ask?.kind === 'biz' ? undefined : '手続きをしました') && x.data?.go) navigate(x.data.go); }}>{ask.yes}</button>
            <button class="btn lg ghost" onClick={() => r(rm.laterAsk())}>あとで</button>
          </div>
        </section>
      )}
      {R.prop && (
        <section class="rm-prop" aria-label="アドバイザーの変更案">
          <div class="rm-ask-head"><Lightbulb /><b>アドバイザーからの変更案</b></div>
          <h3>{R.prop.kind === 'strat' ? `「${ROUTE_INFO[R.prop.to as RouteKind].name}」に変えませんか` : `目標を「${goalDef(R.prop.to)?.name}」に変えませんか`}</h3>
          <p class="small">{R.prop.why}</p>
          <p class="tiny sub">目標は自動では変わりません。選んだときだけ変更します。</p>
          <div class="rm-ask-actions">
            {R.prop.kind === 'goal' ? <a class="btn lg" href={hrefOf(`/career/roadmap/goal/${R.prop.to}`)}>ルートを比べる</a> : <button class="btn gold lg" onClick={() => r(rm.acceptProp(), 'ルートを変更しました')}>変更する</button>}
            <button class="btn lg ghost" onClick={() => r(rm.dismissProp())}>今のまま</button>
          </div>
        </section>
      )}
    </>
  );
}

function NextAction({ route }: { route: Route }) {
  rev.value;
  const c = C();
  // 受講中の講座と同じ講座の受け直しは、いま始められないので飛ばす
  const s = route.steps.find((x) => !x.active && !(x.kind === 'course' && c.st.courses.some((e) => e.id === x.ref)) && x.kind !== 'exp' && x.kind !== 'mgmt')
    ?? route.steps.find((x) => !x.active);
  const active = route.steps.filter((x) => x.active && x.kind === 'course');
  if (!s && !active.length) return null;
  return (
    <Section title={<><Play />次に行うこと</>}>
      {active.length > 0 && <div class="rm-now">{active.map((a) => <div class="rm-now-item"><BookOpen /><span class="grow"><b>{a.name}</b><span class="tiny sub">受講中・残り{Math.round(a.hours)}時間（約{dur(a.days)}）</span><Meter v={a.prog ?? 0} tone="teal" label="進捗" /></span></div>)}</div>}
      {s && !s.active && <StepCard s={s} primary />}
      {!c.st.sched.auto && <p class="cr-note small">自動学習がオフのため、講座が進みません。<a class="cr-link" href={hrefOf('/career/life')}>時間・生活でオンにする</a></p>}
    </Section>
  );
}

/** 工程の操作ボタン */
function StepAction({ s }: { s: RoadStep }) {
  rev.value;
  const c = C(), rm = RM();
  if (s.kind === 'course') {
    const cd = COURSE_MAP[s.ref];
    if (c.st.courses.some((e) => e.id === s.ref)) return <a class="btn" href={hrefOf('/learn/my')}>受講中の講座</a>;
    const fee = c.courseFee(cd);
    return (
      <div class="rm-act">
        <button class="btn gold" disabled={!!s.wait || c.st.courses.length >= 3} onClick={() => r(rm.enrollStep(s.ref), `「${cd.name}」の受講を始めました`)}>受講する（{fee ? yenFull(fee) : '無料'}）</button>
        <a class="btn ghost" href={hrefOf(`/learn/course/${s.ref}`)}>講座の詳細</a>
      </div>
    );
  }
  if (s.kind === 'cert') return <a class="btn" href={hrefOf('/learn/certs')}>資格試験の画面</a>;
  if (s.kind === 'school') return <a class="btn" href={hrefOf('/learn/schools')}>教育機関の画面</a>;
  if (s.kind === 'job') return <a class="btn" href={hrefOf(`/career/jobs/${s.ref}`)}>この職業の求人</a>;
  if (s.kind === 'biz') return <a class="btn" href={hrefOf(s.ref === 'solo' ? '/solo' : s.ref === 'ipo' ? '/firm' : '/firm/new')}>{s.ref === 'solo' ? '個人事業' : '会社'}の画面</a>;
  return <a class="btn ghost" href={hrefOf('/career/work')}>勤務先</a>;
}

function StepCard({ s, primary }: { s: RoadStep; primary?: boolean }) {
  rev.value;
  const Icon = STEP_ICON[s.kind];
  return (
    <div class={cls('rm-stepcard', primary && 'primary')}>
      <div class="row"><span class="rm-step-ic"><Icon /></span><div class="grow"><span class="tiny sub">{STEP_KIND[s.kind]}{s.rep && s.rep > 1 ? `・${s.rep}回` : ''}・{when(s.at)}</span><b>{s.name}</b></div></div>
      <p class="small sub">{s.why}</p>
      {s.wait && <p class="small warn"><Hourglass class="ic-inline" />{s.wait}</p>}
      <StepAction s={s} />
    </div>
  );
}

function AutoPanel() {
  rev.value;
  const rm = RM(), R = rm.st, c = C();
  return (
    <Section title={<><RefreshCw />受講の進め方</>}>
      <div class="rm-auto">
        <label class="rm-switch"><Toggle checked={R.auto} onChange={(v) => r(rm.setAuto(v), v ? '自動受講をオンにしました' : '手動受講に切り替えました')} label="自動受講" /><span><b>自動受講</b><span class="tiny sub">{R.auto ? '講座が終わると、次の講座を自動で始めます（受講料も自動で支払い）' : '講座はご自身で選んで始めます'}</span></span></label>
        {R.auto && <div class="tiny sub">受講枠 {c.st.courses.length}/3・手元に残す生活費 {man(rm.reserve())}・資格試験・学校・転職は必ず確認画面を出します</div>}
        <div class="rm-auto-btns">
          {R.auto && (R.paused ? <button class="btn" onClick={() => r(rm.resume(), '再開しました')}><Play />再開</button> : <button class="btn" onClick={() => r(rm.pause(), '一時停止しました')}><Pause />一時停止</button>)}
          <StopButton />
        </div>
        {R.paused && <p class="small warn">一時停止中です。受講中の講座は続きますが、次の講座は始めません。</p>}
      </div>
    </Section>
  );
}

function StopButton() {
  const [open, setOpen] = useState(false);
  const rm = RM();
  return (
    <>
      <button class="btn ghost danger" onClick={() => setOpen(true)}><Square />中止</button>
      {open && (
        <Modal title="ロードマップを中止しますか" onClose={() => setOpen(false)}>
          <p class="small">受講中の講座・申込済みの試験はそのまま続きます。修了した講座と取得した資格は失われません。</p>
          <div class="rm-ask-actions"><button class="btn lg danger" onClick={() => { setOpen(false); r(rm.stop(), '中止しました'); }}>中止する</button><button class="btn lg ghost" onClick={() => setOpen(false)}>戻る</button></div>
        </Modal>
      )}
    </>
  );
}

function Steps({ route }: { route: Route }) {
  rev.value;
  const rm = RM(), R = rm.st;
  const [sel, setSel] = useState<RoadStep | null>(null);
  const [all, setAll] = useState(false);
  // 完了した工程（同じ講座の繰り返しは1行にまとめる）
  const done = useMemo(() => {
    const m = new Map<string, { h: (typeof R.hist)[number]; n: number }>();
    for (const h of R.hist) if (h.goal === R.goal && h.d >= R.set) { const k = `${h.kind}:${h.ref}`, e = m.get(k); if (e) e.n++; else m.set(k, { h, n: 1 }); }
    return [...m.values()].slice(0, 20).reverse();
  }, [R.hist.length, R.hist[0], R.goal, R.set]);
  const list = all ? route.steps : route.steps.slice(0, 12);
  return (
    <Section title={<><RouteIcon />ロードマップ</>} right={<span class="tiny sub">タップで詳細</span>}>
      <ol class="rm-steps">
        {done.map(({ h, n }) => { const Icon = STEP_ICON[h.kind]; return <li class="done"><span class="dot"><Check /></span><div class="grow"><span class="tiny sub">{STEP_KIND[h.kind]}{n > 1 ? `×${n}` : ''}・{dayLabel(h.d)} 完了</span><b><Icon class="ic-inline" />{h.name}</b></div></li>; })}
        {list.map((s) => {
          const Icon = STEP_ICON[s.kind];
          return (
            <li class={cls(s.active ? 'active' : 'todo', s.wait && 'wait', s.kind === 'exp' || s.kind === 'mgmt' ? 'para' : '')}>
              <span class="dot">{s.active ? <Circle /> : <span class="n" />}</span>
              <button class="grow rm-step-btn" onClick={() => setSel(s)}>
                <span class="tiny sub">{STEP_KIND[s.kind]}{s.rep && s.rep > 1 ? `×${s.rep}` : ''}・{s.active ? '進行中' : when(s.at)}{s.kind === 'exp' || s.kind === 'mgmt' ? '・ほかの工程と並行' : ''}</span>
                <b><Icon class="ic-inline" />{s.name}</b>
                {s.prog !== undefined && s.prog > 0 && <Meter v={s.prog} tone="teal" label="進み具合" />}
                <span class="tiny sub">{s.cost ? man(s.cost) : s.kind === 'course' && !s.active ? '無料' : ''}{s.cost || (s.kind === 'course' && !s.active) ? '・' : ''}{dur(s.days)}{s.gives.length ? `・${s.gives.slice(0, 3).join('、')}` : ''}</span>
              </button>
            </li>
          );
        })}
        <li class="goal"><span class="dot"><Flag /></span><div class="grow"><span class="tiny sub">約{dur(route.days)}後</span><b>{rm.goalName(R.goal!)}</b></div></li>
      </ol>
      {!all && route.steps.length > 12 && <button class="btn ghost block" onClick={() => setAll(true)}>残りの{route.steps.length - 12}件を表示</button>}
      {route.short.length > 0 && <p class="small sub">講座だけでは届かないスキル（実務で伸ばします）：{route.short.map((x) => `${SKILL_MAP[x.id].name} Lv${x.need}（講座でLv${x.reach}まで）`).join('・')}</p>}
      {sel && <StepModal s={sel} onClose={() => setSel(null)} />}
    </Section>
  );
}

function StepModal({ s, onClose }: { s: RoadStep; onClose: () => void }) {
  rev.value;
  const c = C();
  const Icon = STEP_ICON[s.kind];
  let extra: any = null;
  if (s.kind === 'course') {
    const cd = COURSE_MAP[s.ref];
    extra = <><div><dt>前提スキル</dt><dd>{Object.entries(cd.pre).map(([k, v]) => `${SKILL_MAP[k as keyof typeof SKILL_MAP].name}Lv${v}`).join('・') || 'なし'}</dd></div><div><dt>伸ばせる上限</dt><dd>Lv{cd.cap}</dd></div><div><dt>学習時間</dt><dd>{cd.hours}時間{s.rep && s.rep > 1 ? `×${s.rep}回` : ''}</dd></div></>;
  } else if (s.kind === 'cert') {
    const cd = CERT_MAP[s.ref as CertId], rd = c.readiness(cd);
    extra = <><div><dt>合格の目安</dt><dd>{Object.entries(cd.skills).map(([k, v]) => `${SKILL_MAP[k as keyof typeof SKILL_MAP].name}Lv${v}`).join('・')}</dd></div><div><dt>いまの予想得点</dt><dd>{Math.round(rd.expect)}点（合格{cd.pass}点）</dd></div><div><dt>試験月</dt><dd>{cd.months.join('・')}月</dd></div></>;
  } else if (s.kind === 'school') {
    const p = PROGRAM_MAP[s.ref];
    extra = <><div><dt>修業年数</dt><dd>{p.years}年</dd></div><div><dt>取得できる学位</dt><dd>{p.grant.name}</dd></div><div><dt>入学の目安</dt><dd>{Object.entries(p.req.skills ?? {}).map(([k, v]) => `${SKILL_MAP[k as keyof typeof SKILL_MAP].name}Lv${v}`).join('・') || 'なし'}</dd></div></>;
  } else if (s.kind === 'job') {
    const j = JOB_MAP[s.ref];
    extra = <><div><dt>想定年収</dt><dd>{man(annualOf(c, j))}</dd></div><div><dt>人材需要</dt><dd>{c.jobDemand(j).toFixed(2)}倍</dd></div><div><dt>雇用の安定性</dt><dd><Rate n={j.stability} /></dd></div></>;
  }
  return (
    <Modal title={<span class="rm-mtitle"><Icon />{s.name}</span>} onClose={onClose}>
      <dl class="rm-dl">
        <div><dt>種類</dt><dd>{STEP_KIND[s.kind]}{s.mode ? '' : ''}</dd></div>
        <div><dt>必要な理由</dt><dd>{s.why}</dd></div>
        <div><dt>得られるもの</dt><dd>{s.gives.join('・') || '—'}</dd></div>
        <div><dt>費用</dt><dd>{s.active ? '支払い済み' : s.cost ? yenFull(s.cost) : '0円'}</dd></div>
        <div><dt>期間の目安</dt><dd>{dur(s.days)}（開始：{s.active ? '進行中' : when(s.at)}）</dd></div>
        {extra}
        {s.wait && <div><dt>まだ始められない理由</dt><dd class="warn">{s.wait}</dd></div>}
      </dl>
      {!s.active && <StepAction s={s} />}
    </Modal>
  );
}

function SkillGrowth({ route }: { route: Route }) {
  rev.value;
  if (!route.skills.length) return null;
  return (
    <Section title={<><Sparkles />このルートで伸びるスキル</>}>
      <div class="rm-skills">{route.skills.slice(0, 10).map((s) => (
        <a class="rm-skill" href={hrefOf(`/learn/tree/${s.id}`)}>
          <SkillIcon id={s.id} size={26} />
          <span class="grow"><b>{SKILL_MAP[s.id].name}</b><span class="rm-skillbar"><i class="from" style={{ width: `${s.from}%` }} /><i class="to" style={{ width: `${s.to - s.from}%` }} /></span></span>
          <span class="num small">{s.from}→<b class="gold">{s.to}</b></span>
        </a>
      ))}</div>
    </Section>
  );
}

function Tips() {
  rev.value;
  const day = game.day;
  const goal = RM().st.goal, strat = RM().st.strat;
  const tips = useMemo(() => RM().tips(), [day, goal, strat, rev.value >> 4]);
  if (!tips.length) return null;
  return (
    <Section title={<><Lightbulb />キャリアアドバイザー</>} right={<span class="tiny sub">公開情報から提案</span>}>
      <div class="rm-tips">{tips.map((t) => <TipCard t={t} />)}</div>
    </Section>
  );
}
function TipCard({ t }: { t: RoadTip }) {
  const rm = RM();
  const act = () => {
    const a = t.action!;
    if (a.kind === 'enroll') r(rm.enrollStep(a.ref), '受講を始めました');
    else if (a.kind === 'strat') r(rm.setStrat(a.ref as RouteKind), 'ルートを変更しました');
    else if (a.kind === 'goal') navigate(`/career/roadmap/goal/${a.ref}`);
    else navigate(a.ref);
  };
  return (
    <div class={cls('rm-tip', t.tone)}>
      <b>{t.title}</b>
      <p class="small sub">{t.body}</p>
      {t.action && <button class="btn sm" onClick={act}>{t.action.label}</button>}
    </div>
  );
}

function LogSection() {
  rev.value;
  const R = RM().st;
  if (!R.log.length) return null;
  return (
    <Section title={<><RefreshCw />再計算と変更の記録</>}>
      <ul class="rm-log">{R.log.slice(0, 8).map((l) => <li class={l.tone}><span class="tiny sub">{dayLabel(l.d)}</span><span class="small">{l.t}</span></li>)}</ul>
    </Section>
  );
}

// ===================== 目標の選択 =====================
export function RoadPickPage() {
  rev.value;
  const [cat, setCat] = useState<GoalCat | 'all'>('all');
  const month = Math.floor(game.day / 20);
  const rm = RM(), c = C();
  // 期間・費用の目安（バランスルート）。重い計算なので月に1回だけ作り直す
  const est = useMemo(() => {
    const m: Record<string, Route> = {};
    for (const g of ROAD_GOALS) m[g.id] = rm.route(g.id, 'balance');
    return m;
  }, [month, c.st.job?.job, c.st.certs.length, c.st.degrees.length, c.st.done.length]);
  const cats = Object.keys(GOAL_CAT_NAME) as GoalCat[];
  const list = ROAD_GOALS.filter((g) => cat === 'all' || g.cat === cat);
  return (
    <div class="stack rm">
      <div class="page-head"><div><h1>目標を選ぶ</h1><p>カードの期間と費用は「バランスルート」の目安です（今のスキル・資格・学歴・職歴から計算）。選ぶと6種類のルートを比べられます。</p></div></div>
      <div class="rm-cats" role="tablist" aria-label="分類">
        <button role="tab" class={cls(cat === 'all' && 'on')} aria-selected={cat === 'all'} onClick={() => setCat('all')}>すべて</button>
        {cats.map((k) => <button role="tab" class={cls(cat === k && 'on')} aria-selected={cat === k} onClick={() => setCat(k)}>{GOAL_CAT_NAME[k]}</button>)}
      </div>
      <div class="rm-goals">{list.map((g) => {
        const e = est[g.id];
        const Icon = CAT_ICON[g.cat];
        const j = e?.job ? JOB_MAP[e.job] : null;
        const dem = j ? c.jobDemand(j) : 1;
        const cur = rm.st.goal === g.id;
        const held = !!j && c.st.job?.job === j.id;
        return (
          <a class={cls('rm-goal', cur && 'on')} href={hrefOf(`/career/roadmap/goal/${g.id}`)}>
            <div class="rm-goal-head"><span class="rm-goal-ic"><Icon /></span><div class="grow"><b>{g.name}</b>{g.pick && j && <span class="tiny sub">→ {j.name}</span>}</div>
              {cur ? <span class="tag gold">進行中</span> : held ? <span class="tag pos">就業中</span> : dem >= 1.2 ? <span class="tag pos">需要↑</span> : dem <= 0.75 ? <span class="tag neg">需要↓</span> : null}</div>
            <p class="tiny sub">{g.desc}</p>
            {e && (e.feasible || e.steps.length) ? (
              <div class="rm-goal-kpi">
                <span><Clock />約{dur(e.days)}</span>
                <span><Coins />{man(e.cost)}</span>
                {e.job ? <span><TrendingUp />{man(e.income)}</span> : <span><Sparkles />スキル{e.skills.length}種</span>}
              </div>
            ) : <div class="tiny sub">{g.pick ? '今の状況で条件に合う職業がありません' : '—'}</div>}
          </a>
        );
      })}</div>
      <p class="tiny sub">ほかの職業も目標にできます：求人検索で職業を開き「この職業までのロードマップ」を選んでください。</p>
    </div>
  );
}

// ===================== ルートの比較 =====================
export function RoadComparePage({ id }: { id: string }) {
  rev.value;
  const rm = RM(), c = C();
  const g = goalDef(id);
  const [pick, setPick] = useState<RouteKind | null>(null);
  const day = game.day;
  const routes = useMemo(() => (g ? rm.routes(id) : []), [id, day, c.st.courses.length, c.st.certs.length, c.st.job?.job, rm.st.goal]);
  if (!g) return <Empty>目標が見つかりません。<div><a class="btn" href={hrefOf('/career/roadmap/pick')}>目標を選ぶ</a></div></Empty>;
  const job = routes[0]?.job ? JOB_MAP[routes[0].job] : null;
  if (g.pick && !job) return <Empty>いまの状況では「{g.name}」の条件に合う職業が見つかりません。<div><a class="btn" href={hrefOf('/career/roadmap/pick')}>ほかの目標を選ぶ</a></div></Empty>;
  if (job && c.st.job?.job === job.id) return <Empty>すでに「{job.name}」として働いています。<div><a class="btn" href={hrefOf('/career/roadmap')}>ロードマップへ</a></div></Empty>;
  const rec = recommend(routes);
  const best = {
    cost: Math.min(...routes.map((x) => x.cost)), days: Math.min(...routes.map((x) => x.days)), chance: Math.max(...routes.map((x) => x.chance)), income: Math.max(...routes.map((x) => x.income)),
  };
  const curStrat = rm.st.goal === id ? rm.st.strat : null;
  return (
    <div class="stack rm">
      <a class="cr-link small" href={hrefOf('/career/roadmap/pick')}>← 目標の一覧</a>
      <section class="panel rm-goalinfo">
        <div class="panel-body">
          <span class="rm-kicker">{GOAL_CAT_NAME[g.cat]}</span>
          <h1>{g.name}{g.pick && job ? <span class="sub small">（{job.name}）</span> : null}</h1>
          <p class="small sub">{g.desc}</p>
          {job && <div class="rm-jobinfo">
            <div><span class="l">月給の目安</span><b class="num">{man(job.pay * c.wageIdx())}〜</b></div>
            <div><span class="l">人材需要</span><b class={cls('num', c.jobDemand(job) >= 1.15 ? 'up' : c.jobDemand(job) < 0.8 ? 'down' : '')}>{c.jobDemand(job).toFixed(2)}倍</b></div>
            <div><span class="l">将来性</span><Rate n={c.outlook(job)} /></div>
            <div><span class="l">雇用の安定性</span><Rate n={job.stability} /></div>
          </div>}
        </div>
      </section>
      <div class="rm-routes">{routes.map((x) => (
        <section class={cls('rm-route', x.kind === rec && 'rec', curStrat === x.kind && 'cur')}>
          <div class="rm-route-head">
            <b>{ROUTE_INFO[x.kind].name}</b>
            {curStrat === x.kind ? <span class="tag gold">進行中</span> : x.kind === rec ? <span class="tag pos">おすすめ</span> : null}
          </div>
          <p class="tiny sub">{ROUTE_INFO[x.kind].desc}</p>
          <dl class="rm-route-kpi">
            <div class={cls(x.cost === best.cost && 'best')}><dt>総費用</dt><dd>{man(x.cost)}</dd></div>
            <div class={cls(x.days === best.days && 'best')}><dt>期間</dt><dd>約{dur(x.days)}</dd></div>
            <div><dt>講座</dt><dd>{x.courses}講座</dd></div>
            {x.job ? <div class={cls(x.income === best.income && 'best')}><dt>想定年収</dt><dd>{man(x.income)}</dd></div> : <div><dt>学位・資格</dt><dd>{x.degrees.length + x.certs.length}件</dd></div>}
            {x.job && <div class={cls(x.chance === best.chance && 'best')}><dt>採用見込み</dt><dd>{Math.round(x.chance * 100)}%</dd></div>}
            <div><dt>キャリアアップ</dt><dd><Rate n={x.upside} /></dd></div>
          </dl>
          <div class="rm-route-more">
            {x.certs.length > 0 && <div class="tiny"><Award class="ic-inline" />資格：{x.certs.map((k) => CERT_MAP[k].name).join('・')}</div>}
            {x.degrees.length > 0 && <div class="tiny"><GraduationCap class="ic-inline" />学位：{x.degrees.join('・')}</div>}
            {x.skills.length > 0 && <div class="tiny"><Sparkles class="ic-inline" />スキル：{x.skills.slice(0, 4).map((s) => `${SKILL_MAP[s.id].name}${s.from}→${s.to}`).join('・')}{x.skills.length > 4 ? ` ほか${x.skills.length - 4}種` : ''}</div>}
            {x.jobs.length > 0 && <div class="tiny"><Briefcase class="ic-inline" />就職できるようになる職業：{x.jobs.slice(0, 3).map((k) => JOB_MAP[k].name).join('・')}{x.jobs.length > 3 ? ` ほか${x.jobs.length - 3}種` : ''}</div>}
            <div class="tiny sub"><TrendingUp class="ic-inline" />{x.upsideText}</div>
            {x.template && <div class="tiny warn">学習時間を「{x.template === 'study' ? '学習集中（平日3時間・休日6時間）' : 'バランス（平日1.5時間・休日3時間）'}」にする前提です</div>}
            {x.needQuit && <div class="tiny warn">全日制の学校に通うため、今の仕事を辞める必要があります</div>}
            {x.notes.map((n) => <div class="tiny down">{n}</div>)}
          </div>
          <button class={cls('btn block lg', x.kind === rec ? 'gold' : '')} disabled={curStrat === x.kind} onClick={() => setPick(x.kind)}>{curStrat === x.kind ? '進行中のルート' : curStrat ? 'このルートに変更' : 'このルートで始める'}</button>
        </section>
      ))}</div>
      {pick && <StartModal id={id} route={routes.find((x) => x.kind === pick)!} onClose={() => setPick(null)} />}
    </div>
  );
}

function StartModal({ id, route, onClose }: { id: string; route: Route; onClose: () => void }) {
  rev.value;
  const rm = RM(), c = C();
  const [auto, setAuto] = useState(rm.st.goal ? rm.st.auto : true);
  const [tpl, setTpl] = useState(!!route.template);
  const changing = rm.st.goal && rm.st.goal !== id;
  return (
    <Modal title={`${ROUTE_INFO[route.kind].name}で始める`} onClose={onClose}>
      <dl class="rm-dl">
        <div><dt>目標</dt><dd>{route.name}{route.job && route.name !== JOB_MAP[route.job].name ? `（${JOB_MAP[route.job].name}）` : ''}</dd></div>
        <div><dt>総費用の目安</dt><dd>{man(route.cost)}（現金 {man(game.s.cash)}）</dd></div>
        <div><dt>期間の目安</dt><dd>約{dur(route.days)}</dd></div>
        <div><dt>最初の工程</dt><dd>{route.steps.find((s) => !s.active)?.name ?? '—'}</dd></div>
      </dl>
      {changing && <p class="small">いまの目標「{rm.goalName(rm.st.goal!)}」から変更します。修了した講座・取得した資格・受講中の講座はそのまま活かします。</p>}
      <label class="rm-switch"><Toggle checked={auto} onChange={setAuto} label="自動受講" /><span><b>自動受講</b><span class="tiny sub">前の講座が終わると、次の講座を自動で始めて受講料を払います。資金が足りないときは止まります</span></span></label>
      {route.template && <label class="rm-switch"><Toggle checked={tpl} onChange={setTpl} label="学習時間を変更" /><span><b>学習時間を「{route.template === 'study' ? '学習集中' : 'バランス'}」に変える</b><span class="tiny sub">変えないと期間が延びます（いまは平日{c.st.sched.wd.study}時間・休日{c.st.sched.we.study}時間）</span></span></label>}
      {route.needQuit && <p class="small warn">このルートは全日制の学校に通います。入学の手続きのときに確認します。</p>}
      <p class="tiny sub">資格試験の申込・学校の出願と入学・転職・起業は、自動では行わず、そのつど確認画面を出します。</p>
      <div class="rm-ask-actions">
        <button class="btn gold lg" onClick={() => { if (r(rm.start(id, route.kind, { auto, template: tpl }), 'ロードマップを開始しました')) { onClose(); navigate('/career/roadmap'); } }}>開始する</button>
        <button class="btn lg ghost" onClick={onClose}>戻る</button>
      </div>
    </Modal>
  );
}

export { ROUTE_KINDS };
